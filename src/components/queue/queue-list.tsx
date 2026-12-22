import Link from "next/link";
import { BrandPill, DuePill, PriorityPill, TaskStatusPill } from "@/components/common/pills";
import { cn } from "@/lib/utils";
import { AssignQuickAction, MyTaskQuickAction, ReviewQuickActions } from "./quick-actions";
import { SubmittedLinks } from "./submitted-links";
import { ListColumns, ListGroup, type GroupTone } from "@/components/common/list-view";
import { Thumbnail } from "@/components/common/thumbnail";
import { UserAvatar } from "@/components/common/user-avatar";
import { FOLLOW_UP_LABELS, TASK_TYPE_LABELS } from "@/lib/domain/labels";
import type { QueueItem } from "@/lib/server/queries/queue";

const GROUPS = {
  overdue: { title: "Late — 3 days or more", tone: "rose" },
  late: { title: "1–2 days late", tone: "rose" },
  review: { title: "Waiting for my review", tone: "violet" },
  revision: { title: "Needs changes", tone: "orange" },
  today: { title: "Due today", tone: "amber" },
  upcoming: { title: "Upcoming", tone: "sky" },
  unassigned: { title: "Unassigned — needs a person", tone: "slate" },
  sent: { title: "Sent for review", tone: "indigo" },
  done: { title: "Done — last 14 days", tone: "emerald" },
} as const satisfies Record<string, { title: string; tone: GroupTone }>;

export type QueueGroupKey = keyof typeof GROUPS;

/** Task · Product · Status · Due · Person (one template for the header and every row). */
export const WORK_COLS = 
  "md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7.5rem_10rem_minmax(2rem,auto)] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7.5rem_9.5rem_13rem]";

export function WorkColumns() {
  return (
    <ListColumns className={WORK_COLS}>
      <span>Task</span>
      <span>Product</span>
      <span>Status</span>
      <span>Due</span>
      <span className="sr-only">Actions</span>
    </ListColumns>
  );
}

type AssignPerson = Parameters<typeof AssignQuickAction>[0]["people"][number];

/**
 * One ClickUp-style group of workflow tasks on the Home page. The whole row opens the task (link overlay);
 * quick actions sit above it: Approve / Changes (reviews), the task's next step (own work: Send for review / Launch / Open research), Assign (unassigned).
 */
export function QueueGroup({
  group,
  items,
  showAssignee,
  people = [],
  viewerIsAdmin = false,
  canAssign = false,
  watchOnly = false,
  title,
  defaultOpen = true,
}: {
  group: QueueGroupKey;
  items: QueueItem[];
  showAssignee?: boolean;
  people?: AssignPerson[];
  viewerIsAdmin?: boolean;
  canAssign?: boolean;
  /** Admin overview of reviews: show how long work has waited instead of Approve / Changes. */
  watchOnly?: boolean;
  title?: string;
  defaultOpen?: boolean;
}) {
  if (items.length === 0) return null;
  const g = GROUPS[group];
  return (
    <ListGroup id={`q-${group}`} label={title ?? g.title} tone={g.tone} count={items.length} columns={<WorkColumns />} defaultOpen={defaultOpen}>
      {items.map((t) => {
        const label = TASK_TYPE_LABELS[t.type];
        const mineOpen = group !== "review" && group !== "unassigned" && (t.status === "TODO" || t.status === "REVISION");
        return (
          <li
            key={t.id}
            className={cn(
              "group/row relative grid min-h-11 items-center gap-x-3 gap-y-1.5 px-3 py-2 text-body transition-colors duration-100 hover:bg-hover",
              WORK_COLS,
              group === "overdue" && "shadow-[inset_3px_0_0_var(--color-rose-500)]",
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Thumbnail src={t.product.imageUrl} alt="" className="size-7 rounded-[6px]" />
              <span className="min-w-0">
                <Link
                  href={`/products/${t.product.id}?task=${t.id}`}
                  className="block truncate font-medium text-slate-900 outline-none after:absolute after:inset-0 group-hover/row:text-primary focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                >
                  {group === "review" ? "Review: " : ""}
                  {label}
                  {t.requestKind ? <span className="font-normal text-indigo-700"> · {FOLLOW_UP_LABELS[t.requestKind]}</span> : null}
                </Link>
                {t.batch || t.briefPending ? (
                  <span className="block truncate text-meta font-normal text-slate-600">
                    {t.batch}
                    {t.briefPending ? <span className="text-amber-800">{t.batch ? " · " : ""}Brief pending</span> : null}
                  </span>
                ) : null}
                {t.revisionNote && t.status === "REVISION" ? <span className="block truncate text-meta font-normal text-rose-700">“{t.revisionNote}”</span> : null}
                <span className="block truncate text-meta font-normal text-slate-500 md:hidden">{t.product.name}</span>
                {group === "review" ? <SubmittedLinks links={t.links} label={`${label}, ${t.product.name}`} /> : null}
              </span>
            </span>
            <span className="hidden min-w-0 items-center gap-2 md:flex">
              <span className="truncate text-slate-700">{t.product.name}</span>
              <BrandPill brand={t.product.brand} className="shrink-0" />
            </span>
            <span className="flex flex-wrap items-center gap-2 md:contents">
              <span>
                <TaskStatusPill status={t.status} />
              </span>
              <span className="flex items-center gap-2">
                {group === "done" && t.approvedAt ? (
                  <span className="text-meta text-emerald-800">Approved {shortDate(t.approvedAt)}</span>
                ) : (group === "sent" || group === "review") && t.submittedAt ? (
                  <span className="text-meta text-slate-600">Sent {shortDate(t.submittedAt)}</span>
                ) : (
                  <DuePill dueAt={t.dueAt} />
                )}
                {t.priority === "URGENT" || t.priority === "HIGH" ? <PriorityPill priority={t.priority} className="md:hidden" /> : null}
              </span>
              <span className="relative z-10 flex items-center justify-end gap-2 max-md:ml-auto">
                {group === "review" && !watchOnly ? <ReviewQuickActions taskId={t.id} label={`${label}, ${t.product.name}`} /> : null}
                {group === "review" && watchOnly ? <WaitingFor days={t.waitingDays} /> : null}
                {mineOpen ? <MyTaskQuickAction type={t.type} productId={t.product.id} taskId={t.id} label={`${label}, ${t.product.name}`} /> : null}
                {group === "unassigned" && canAssign ? (
                  <AssignQuickAction taskId={t.id} taskRole={t.role} brand={t.product.brand} people={people} viewerIsAdmin={viewerIsAdmin} />
                ) : null}
                {showAssignee && t.assignee ? <UserAvatar name={t.assignee.name} color={t.assignee.avatarColor} imageId={t.assignee.avatarAssetId} size="xs" /> : null}
              </span>
            </span>
          </li>
        );
      })}
    </ListGroup>
  );
}

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short" }).format(new Date(iso));

/** Admin view of a review: how long it has waited (amber after a day, rose after three). */
function WaitingFor({ days }: { days: number | null }) {
  if (days === null) return null;
  const tone = days >= 3 ? "bg-rose-50 text-rose-700 ring-rose-200" : days >= 1 ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-slate-50 text-slate-700 ring-slate-200";
  return (
    <span className={cn("inline-flex h-6 items-center rounded-[6px] px-2 text-meta whitespace-nowrap ring-1 ring-inset", tone)}>
      {days === 0 ? "Sent today" : `Waiting ${days} day${days === 1 ? "" : "s"}`}
    </span>
  );
}
