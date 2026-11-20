import { Link } from "@tanstack/react-router";
import { CircleCheck } from "lucide-react";
import { Panel } from "@/components/dashboard/Dashboard";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import type { AttentionItem } from "./build";
import { AttentionList, useSeenItems } from "./AttentionList";
import { useAttention } from "./use-attention";

/** Overview shows the top three; the attention page shows everything. */
const SHOWN = 3;

export function CountBadge({ n }: { n: number }) {
  return (
    <span
      className="num inline-grid h-6 min-w-6 place-items-center rounded-full bg-danger px-1.5 text-[13px] font-bold text-white"
      aria-label={`${n} need you`}
    >
      {n}
    </span>
  );
}

export function AllClear({ seen = 0 }: { seen?: number }) {
  return (
    <div className="content-reveal flex flex-col items-center gap-2 py-8 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-[#e3f4ec] text-[var(--verd)]">
        <CircleCheck className="size-7" strokeWidth={1.9} aria-hidden />
      </span>
      <p className="font-display text-[17px] font-bold">Nothing needs you right now</p>
      <p className="text-[14px] text-muted-foreground">
        {seen > 0 ? `${seen} you have already seen are still open.` : "Anything unusual will show up here."}
      </p>
    </div>
  );
}

/** The panel itself, fed with data so it can be previewed and tested. */
export function AttentionPanelView({
  items,
  loading,
  error,
  retry,
  seenIds,
  onSeen,
  partial = false,
}: {
  items: AttentionItem[] | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
  seenIds: string[];
  onSeen: (id: string) => void;
  partial?: boolean;
}) {
  const fresh = (items ?? []).filter((i) => !seenIds.includes(i.id));
  const seenCount = (items?.length ?? 0) - fresh.length;
  return (
    <Panel
      title="Needs your attention"
      // Phones: the coloured attention rows sit straight on the grey ground, not boxed inside a white group
      bodyClassName="max-md:bg-transparent max-md:p-0"
      action={
        <span className="flex items-center gap-3">
          {fresh.length > 0 && <CountBadge n={fresh.length} />}
          <Link to="/attention" className="inline-flex h-10 items-center rounded-lg px-2 text-[14px] font-semibold text-[var(--guest)] underline-offset-4 hover:underline">
            See all
          </Link>
        </span>
      }
    >
      {error ? (
        <ErrorAlert message="Couldn't load the list." onRetry={retry} />
      ) : loading || !items ? (
        <div className="grid gap-2.5" aria-hidden>
          <Skeleton className="h-[68px] w-full rounded-xl" />
          <Skeleton className="h-[68px] w-full rounded-xl" />
        </div>
      ) : fresh.length === 0 && !partial ? (
        <AllClear seen={seenCount} />
      ) : (
        <>
          {partial && <ErrorAlert message="Some checks are unavailable. This list may be incomplete." onRetry={retry} />}
          <AttentionList items={fresh.slice(0, SHOWN)} seenIds={seenIds} onSeen={onSeen} />
          {fresh.length > SHOWN && (
            <Link to="/attention" className="mt-3 inline-flex h-11 items-center text-[15px] font-semibold text-[var(--guest)] hover:underline">
              and {fresh.length - SHOWN} more
            </Link>
          )}
        </>
      )}
    </Panel>
  );
}

/** Owner, manager and finance only: other roles get nothing at all. */
export function AttentionPanel() {
  const a = useAttention();
  const { seenIds, markSeen } = useSeenItems(a.userId);
  if (!a.allowed) return null;
  return <AttentionPanelView items={a.items} loading={a.loading} error={a.error} retry={a.retry} seenIds={seenIds} onSeen={markSeen} partial={a.skipped.length > 0} />;
}
