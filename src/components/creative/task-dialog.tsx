"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  CalendarIcon,
  CircleDotIcon,
  PackageIcon,
  UserRoundIcon,
  CheckCircle2Icon,
  Loader2Icon,
  LockIcon,
  PlusIcon,
  RotateCcwIcon,
  SendIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { FollowUpKind } from "@/generated/prisma/enums";
import { BrandPill, DuePill, TaskStatusPill } from "@/components/common/pills";
import { PropertyRow } from "@/components/common/property-row";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChecklistPanel } from "@/components/task/checklist-panel";
import { DueOverride } from "@/components/task/due-override";
import { MoreTimeButton } from "@/components/task/more-time";
import { ReassignMenu } from "@/components/task/reassign-menu";
import { Discussion } from "@/components/product/discussion";
import { LinkCard } from "@/components/common/link-card";
import { TaskContext } from "./task-context";
import type { Viewer } from "@/components/product/product-view";
import { brandThemeStyle } from "@/lib/brand-color";
import { FOLLOW_UP_KINDS, FOLLOW_UP_LABELS, laneOf, SUBMIT_PROMPT, TASK_TYPE_LABELS, videosRequired } from "@/lib/domain/labels";
import { can } from "@/lib/domain/permissions";
import { canWorkOnTask } from "@/lib/domain/workflow";
import { formatDateTime } from "@/lib/format";
import { approveTaskAction, markReadyAction, requestRevisionAction } from "@/lib/server/actions/task";
import type { ProductDetail, TaskDTO } from "@/lib/server/queries/product";
import { cn } from "@/lib/utils";

type Result = { ok: boolean; message?: string; error?: string };

/**
 * Everything about one creative task in one place: the work (links), the
 * Senior's decision (Approve / Needs changes), and the task's own discussion.
 */
export function TaskDialog({
  task,
  product,
  viewer,
  parentLabel,
  batchLabel,
  open,
  onOpenChange,
  startReady,
}: {
  task: TaskDTO | null;
  product: ProductDetail;
  viewer: Viewer;
  parentLabel: string | null;
  batchLabel: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Open with the "ready" form already ticked (from the Creative page). */
  startReady?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] max-w-6xl flex-col gap-0 overflow-hidden p-0 outline-none md:h-[min(52rem,calc(100dvh-4rem))] max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[92dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:data-[state=open]:slide-in-from-bottom-8 sm:max-h-[calc(100dvh-4rem)]"
        style={brandThemeStyle(product.brand?.color)}
        aria-describedby={undefined}
        tabIndex={-1}
        // Focus the window itself (not the first button) so nothing shows a focus ring on open.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        {task ? (
          <TaskBody
            key={task.id + task.status}
            task={task}
            product={product}
            viewer={viewer}
            parentLabel={parentLabel}
            batchLabel={batchLabel}
            startReady={startReady}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TaskBody({
  task,
  product,
  viewer,
  parentLabel,
  batchLabel,
  startReady,
  onDone,
}: {
  task: TaskDTO;
  product: ProductDetail;
  viewer: Viewer;
  parentLabel: string | null;
  batchLabel: string;
  startReady?: boolean;
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const mine = canWorkOnTask(viewer, { assigneeId: task.assignee?.id ?? null });
  const senior = can(viewer, "task.review");
  const workable = mine && (task.status === "TODO" || task.status === "REVISION");
  const locked = task.status === "LOCKED";
  const latest = task.submissions[0];
  const lane = laneOf(task.type);
  const reviewing = task.status === "SUBMITTED" || task.status === "APPROVED";
  const missingChecklist = task.checklist.filter((c) => c.required && !c.checked).length;

  function act(fn: () => Promise<Result>, close = false) {
    startTransition(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(r.message ?? "Saved");
        router.refresh();
        if (close) onDone();
      } else toast.error(r.error ?? "Something went wrong");
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-w-0 items-center gap-1.5 border-b border-[var(--line)] py-2.5 pr-12 pl-5 text-meta font-normal text-slate-500 sm:pl-6">
        <span className="truncate">{product.name}</span>
        <span aria-hidden>›</span>
        <span className="shrink-0">{lane === "videos" ? "Video creative" : "Image creative"}</span>
        <span aria-hidden>›</span>
        <span className="truncate font-medium text-slate-700">{batchLabel}</span>
      </div>
      <header className="grid shrink-0 gap-3 px-5 pt-4 pb-3 sm:px-6">
        <DialogTitle className="text-[22px] leading-8 font-semibold text-slate-900">
          {TASK_TYPE_LABELS[task.type]}
          {task.requestKind ? <span className="text-primary"> · {FOLLOW_UP_LABELS[task.requestKind]}</span> : null}
        </DialogTitle>
        <DialogDescription className="sr-only">Work, review and discussion for this task.</DialogDescription>
        <div className="grid gap-x-8 gap-y-0.5 sm:grid-cols-2">
          <PropertyRow icon={CircleDotIcon} label="Status">
            <TaskStatusPill status={task.status} />
          </PropertyRow>
          <PropertyRow icon={UserRoundIcon} label="Assignee">
            <span className="flex items-center gap-1.5 text-body text-slate-800">
              <ReassignMenu
                taskId={task.id}
                assignee={task.assignee}
                people={product.people}
                taskRole={task.role}
                canReassign={!locked && task.status !== "APPROVED" && (viewer.role === "ADMIN" || can(viewer, "task.reassignAny") || task.assignee?.id === viewer.id)}
                viewerIsAdmin={viewer.role === "ADMIN" || can(viewer, "task.reassignAny")}
              />
              {task.assignee?.name ?? "Unassigned"}
            </span>
          </PropertyRow>
          <PropertyRow icon={CalendarIcon} label="Due">
            {!locked && task.status !== "APPROVED" && task.dueAt ? <DuePill dueAt={task.dueAt} /> : <span className="text-body text-slate-400">—</span>}
          </PropertyRow>
          <PropertyRow icon={PackageIcon} label="Product">
            <span className="flex min-w-0 items-center gap-2 text-body text-slate-800">
              <span className="truncate">{product.name}</span>
              <BrandPill brand={product.brand} className="shrink-0" />
            </span>
          </PropertyRow>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto overscroll-contain border-t border-[var(--line)] md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:overflow-hidden">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 px-5 py-5 sm:px-6 md:overflow-x-hidden md:overflow-y-auto">
          {locked ? (
            <Notice tone="slate" icon={LockIcon}>
              Unlocks when {parentLabel ? parentLabel.toLowerCase() : "the step before"} {parentLabel?.endsWith("s") ? "are" : "is"} approved by a Senior.
            </Notice>
          ) : null}
          {task.requestNote ? <Notice tone="indigo" icon={PlusIcon}>Asked for: “{task.requestNote}”</Notice> : null}
          {task.status === "REVISION" && task.revisionNote ? (
            <Notice tone="rose" icon={RotateCcwIcon}>
              <span className="font-semibold">Needs changes:</span> “{task.revisionNote}”
            </Notice>
          ) : null}

          {/* Makers read first, then work; reviewers see the work first. */}
          {!reviewing ? <TaskContext product={product} task={task} /> : null}

          {latest?.links.length ? (
            <section aria-label="Submitted links" className="grid gap-2">
              <h3 className="text-meta text-slate-700">
                {task.status === "REVISION" ? "Last version" : "Submitted"}
                <span className="font-normal text-slate-500">
                  {" "}
                  · {latest.submittedBy?.name ?? "—"} · <span className="num">{formatDateTime(new Date(latest.createdAt))}</span>
                </span>
              </h3>
              {latest.videoCount ? (
                <p className="text-body text-slate-800">
                  <span className="num font-semibold">{latest.videoCount}</span> video{latest.videoCount === 1 ? "" : "s"} in the folder
                </p>
              ) : null}
              <ul className="grid gap-2">
                {latest.links.map((l, i) => (
                  <li key={l + i} className="min-w-0">
                    <LinkCard url={l} index={latest.links.length > 1 ? i + 1 : undefined} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {task.status === "APPROVED" ? (
            <Notice tone="emerald" icon={CheckCircle2Icon}>
              Approved{task.approvedBy ? ` by ${task.approvedBy}` : ""}
              {task.approvedAt ? <span className="num"> · {formatDateTime(new Date(task.approvedAt))}</span> : null}
            </Notice>
          ) : null}

          {workable ? (
            <ReadyForm
              task={task}
              startOpen={Boolean(startReady)}
              blocked={missingChecklist ? `Tick ${missingChecklist} checklist item${missingChecklist === 1 ? "" : "s"} first` : null}
              initial={latest?.links ?? []}
              minVideos={videosRequired(task.type, product.brand?.minVideos)}
              initialCount={latest?.videoCount ?? null}
              pending={pending}
              onSend={(links, videoCount) => act(() => markReadyAction({ taskId: task.id, ready: true, links, videoCount }))}
            />
          ) : null}
          {!mine && (task.status === "TODO" || task.status === "REVISION") ? (
            <p className="text-body text-slate-600">Waiting for {task.assignee?.name ?? "someone to be assigned"} to send this for review.</p>
          ) : null}

          {task.status === "SUBMITTED" ? (
            senior ? (
              <ReviewBox pending={pending} onApprove={(followUp) => act(() => approveTaskAction({ taskId: task.id, followUp }))} onRevision={(note) => act(() => requestRevisionAction({ taskId: task.id, note }))} />
            ) : (
              <Notice tone="indigo" icon={SendIcon}>
                In review — waiting for a Senior to approve or ask for changes.
              </Notice>
            )
          ) : null}
          {task.status === "SUBMITTED" && mine ? (
            <Button variant="ghost" size="sm" className="w-fit" disabled={pending} onClick={() => act(() => markReadyAction({ taskId: task.id, ready: false }))}>
              <Undo2Icon /> Take it back to edit
            </Button>
          ) : null}

          {task.checklist.length && !locked ? (
            <ChecklistPanel items={task.checklist} editable={workable} />
          ) : null}

          {reviewing ? <TaskContext product={product} task={task} /> : null}

          {workable ? <MoreTimeButton taskId={task.id} dueAt={task.dueAt} /> : null}
          {viewer.role === "ADMIN" && !locked && task.status !== "APPROVED" ? <DueOverride taskId={task.id} dueAt={task.dueAt} /> : null}
        </div>

        <aside className="min-w-0 border-t border-[var(--line)] bg-[#f9fafb] px-5 py-5 sm:px-6 md:overflow-x-hidden md:overflow-y-auto md:border-t-0 md:border-l">
          <Discussion product={product} viewer={viewer} phase={lane === "videos" ? "VIDEOS" : "IMAGES"} taskId={task.id} title="Activity" />
        </aside>
      </div>
    </div>
  );
}

const NOTICE_TONE = {
  slate: "bg-slate-100 text-slate-700",
  indigo: "bg-indigo-50 text-indigo-900",
  rose: "bg-rose-50 text-rose-800",
  emerald: "bg-emerald-50 text-emerald-800",
} as const;

function Notice({ tone, icon: Icon, children }: { tone: keyof typeof NOTICE_TONE; icon: typeof LockIcon; children: React.ReactNode }) {
  return (
    <p className={cn("flex items-start gap-2 rounded-control px-3 py-2.5 text-body", NOTICE_TONE[tone])}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function ReadyForm({
  task,
  startOpen,
  blocked,
  initial,
  minVideos,
  initialCount,
  pending,
  onSend,
}: {
  task: TaskDTO;
  startOpen: boolean;
  blocked: string | null;
  initial: string[];
  /** Brands with a video count (e.g. Mr.WOW): the folder must hold at least this many videos. */
  minVideos: number | null;
  initialCount: number | null;
  pending: boolean;
  onSend: (links: string[], videoCount?: number) => void;
}) {
  const reduce = useReducedMotion();
  const prompt = SUBMIT_PROMPT[task.type];
  const [open, setOpen] = useState(startOpen);
  const [links, setLinks] = useState<string[]>(initial.length ? initial : [""]);
  const [count, setCount] = useState(initialCount ? String(initialCount) : "");
  const first = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (open) first.current?.focus();
  }, [open]);
  if (!prompt) return null;
  const clean = links.map((l) => l.trim()).filter(Boolean);
  const invalid = clean.some((l) => !/^https?:\/\/\S+\.\S+/.test(l));
  const id = `ready-${task.id}`;
  const countNum = /^\d+$/.test(count.trim()) ? Number(count.trim()) : null;
  const countError = minVideos === null ? null : countNum === null ? "Say how many videos are in the folder" : countNum < minVideos ? `At least ${minVideos} videos needed for this brand` : null;

  return (
    <section className="grid gap-3 rounded-control border border-slate-200 bg-white p-3.5" aria-label="Send for review">
      <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5 text-body font-medium text-slate-900">
        <Checkbox id={id} checked={open} onCheckedChange={(v) => setOpen(v === true)} />
        {prompt.ready}
      </label>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.form
            key="form"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reduce ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="grid gap-2 overflow-hidden"
            onSubmit={(e) => {
              e.preventDefault();
              if (clean.length && !invalid && !blocked && !countError) onSend(clean, minVideos === null ? undefined : countNum!);
            }}
          >
            <p className="text-meta text-slate-700">{prompt.field}</p>
            {links.map((l, i) => (
              <div key={i} className="flex gap-1.5">
                <Input
                  ref={i === 0 ? first : undefined}
                  value={l}
                  onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={prompt.placeholder}
                  inputMode="url"
                  aria-label={`${prompt.field} ${i + 1}`}
                />
                {links.length > 1 ? (
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove link ${i + 1}`} onClick={() => setLinks(links.filter((_, j) => j !== i))}>
                    <XIcon />
                  </Button>
                ) : null}
              </div>
            ))}
            {prompt.many && links.length < 20 ? (
              <Button type="button" variant="brandSoft" size="sm" className="w-fit" onClick={() => setLinks([...links, ""])}>
                <PlusIcon /> Add another link
              </Button>
            ) : null}
            {invalid ? <p className="text-meta text-rose-700">Each link must be a full https:// address.</p> : null}
            {minVideos !== null ? (
              <div className="grid gap-1">
                <label htmlFor={`${id}-count`} className="text-meta text-slate-700">
                  How many videos are in the folder? * <span className="font-normal text-slate-500">· at least {minVideos} for this brand</span>
                </label>
                <Input
                  id={`${id}-count`}
                  value={count}
                  onChange={(e) => setCount(e.target.value.replace(/[^0-9]/g, ""))}
                  inputMode="numeric"
                  placeholder={String(minVideos)}
                  className="w-28"
                  aria-invalid={count !== "" && Boolean(countError)}
                  aria-describedby={count !== "" && countError ? `${id}-count-error` : undefined}
                />
                {count !== "" && countError ? (
                  <p id={`${id}-count-error`} className="text-meta text-rose-700">
                    {countError}
                  </p>
                ) : null}
              </div>
            ) : null}
            {blocked ? <p className="text-meta text-amber-800">{blocked}</p> : null}
            <Button type="submit" className="w-fit" disabled={pending || !clean.length || invalid || Boolean(blocked) || Boolean(countError)}>
              {pending ? <Loader2Icon className="animate-spin" /> : <SendIcon />} Send for review
            </Button>
          </motion.form>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function ReviewBox({
  pending,
  onApprove,
  onRevision,
}: {
  pending: boolean;
  onApprove: (followUp?: { kind: FollowUpKind }) => void;
  onRevision: (note: string) => void;
}) {
  const [mode, setMode] = useState<"choose" | "changes">("choose");
  const [note, setNote] = useState("");
  return (
    <section className="grid gap-3 rounded-control border border-primary/25 bg-accent/60 p-3.5" aria-label="Review">
      <h3 className="text-body font-semibold text-slate-900">Your review</h3>
      {mode === "choose" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={pending} onClick={() => onApprove()}>
              {pending ? <Loader2Icon className="animate-spin" /> : <CheckCircle2Icon />} Approve
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => setMode("changes")}>
              <RotateCcwIcon /> Needs changes
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-meta font-normal text-slate-600">
            Approve and also ask for:
            {FOLLOW_UP_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                disabled={pending}
                onClick={() => onApprove({ kind: k })}
                className="rounded-full bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-200 transition-[background-color,box-shadow,transform] duration-150 hover:bg-slate-50 hover:ring-slate-300 active:scale-95"
              >
                {FOLLOW_UP_LABELS[k]}
              </button>
            ))}
          </div>
        </>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim().length >= 3) onRevision(note.trim());
          }}
        >
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="What needs to change?" aria-label="What needs to change" autoFocus />
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={pending || note.trim().length < 3}>
              <RotateCcwIcon /> Send back for changes
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMode("choose")}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

