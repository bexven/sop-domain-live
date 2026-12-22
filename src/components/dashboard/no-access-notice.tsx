import Link from "next/link";
import { LockIcon, XIcon } from "lucide-react";

/** Shown on Home after someone opened a page their permissions don't include. */
export function NoAccessNotice({ area }: { area: string }) {
  return (
    <div role="status" className="mb-4 flex items-start gap-2.5 rounded-panel border border-amber-200 bg-amber-50 px-3 py-2.5 text-body text-amber-900">
      <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">You don&apos;t have access to {area}.</span> If you need it for your work, ask the Master Admin.
      </p>
      <Link href="/dashboard" replace scroll={false} aria-label="Close" className="-m-1 rounded-md p-1.5 outline-none hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-ring">
        <XIcon className="size-4" aria-hidden />
      </Link>
    </div>
  );
}
