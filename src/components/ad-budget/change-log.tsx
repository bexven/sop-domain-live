import { UserAvatar } from "@/components/common/user-avatar";
import { formatDate, formatDateTime } from "@/lib/format";
import type { AdBudget } from "@/lib/server/queries/ad-budget";
import { cn } from "@/lib/utils";

const ACTION = {
  ADDED: { label: "Added", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  EDITED: { label: "Edited", cls: "bg-sky-50 text-sky-800 ring-sky-200" },
  DELETED: { label: "Deleted", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
} as const;

/** Who added, edited or deleted what, newest first. Deleted records keep their details here. */
export function ChangeLog({ log }: { log: AdBudget["log"] }) {
  if (log.length === 0) {
    return <p className="surface rounded-panel px-4 py-8 text-center text-body text-slate-600">Every time someone adds, edits or deletes something on Ad budget, it will be listed here with their name and the time.</p>;
  }
  const days = [...new Set(log.map((l) => formatDate(new Date(l.at))))];
  return (
    <div className="grid gap-5">
      {days.map((day) => (
        <section key={day} aria-label={day} className="grid gap-2">
          <h2 className="text-section text-slate-900">{day}</h2>
          <ol className="surface divide-y divide-slate-900/[0.06] rounded-panel">
            {log
              .filter((l) => formatDate(new Date(l.at)) === day)
              .map((l) => (
                <li key={l.id} className="flex gap-3 px-4 py-3">
                  <UserAvatar name={l.actor.name} color={l.actor.avatarColor} imageId={l.actor.avatarAssetId} size="xs" />
                  <div className="grid min-w-0 flex-1 gap-1.5">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-slate-700">
                      <span className="font-medium text-slate-900">{l.actor.name}</span>
                      <span className={cn("rounded-[5px] px-1.5 py-0.5 text-meta ring-1 ring-inset", ACTION[l.action].cls)}>{ACTION[l.action].label}</span>
                      <span className="font-medium text-slate-900">{l.item}</span>
                      <time dateTime={l.at} className="num text-meta font-normal text-slate-500 sm:ml-auto">
                        {formatDateTime(new Date(l.at))}
                      </time>
                    </p>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-meta font-normal text-slate-600">
                      {l.changes.map((c) => (
                        <li key={c.label} className="[overflow-wrap:anywhere]">
                          {c.label}:{" "}
                          {l.action === "EDITED" ? (
                            <>
                              <span className="num text-slate-600 line-through">{c.from ?? "empty"}</span> → <span className="num font-medium text-slate-900">{c.to ?? "empty"}</span>
                            </>
                          ) : (
                            <span className="num font-medium text-slate-900">{c.to ?? c.from}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
