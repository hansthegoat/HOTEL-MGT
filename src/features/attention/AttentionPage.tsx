import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SourceId } from "@/lib/api/attention";
import { GROUP_WORD, type AttentionGroup, type AttentionItem } from "./build";
import { AttentionList, useSeenItems } from "./AttentionList";
import { AllClear, CountBadge } from "./AttentionPanel";
import { useAttention } from "./use-attention";

type Show = "new" | "seen" | "all";
const SOURCE_WORD: Partial<Record<SourceId, string>> = {
  reconciliation: "Paystack payout checks are not switched on yet, so payouts are not in this list.",
};

export function AttentionPage({
  title = "Needs your attention",
  intro = "Everything unusual, in one list. Tap Mark as seen when you know about it or have dealt with it.",
  only,
}: {
  title?: string;
  intro?: string;
  /** Show only these groups (the finance exceptions list shows only Money). */
  only?: readonly AttentionGroup[];
} = {}) {
  const a = useAttention();
  const items = only && a.items ? a.items.filter((i) => only.includes(i.group)) : a.items;
  const { seenIds, markSeen, markAllSeen } = useSeenItems(a.userId);
  return (
    <AttentionView
      title={title}
      intro={intro}
      items={items}
      loading={a.loading}
      error={a.error}
      retry={a.retry}
      skipped={a.skipped}
      refreshedAt={a.refreshedAt}
      seenIds={seenIds}
      onSeen={markSeen}
      onAllSeen={markAllSeen}
    />
  );
}

export function AttentionView({
  title = "Needs your attention",
  intro = "Everything unusual, in one list. Tap Mark as seen when you know about it or have dealt with it.",
  items,
  loading,
  error,
  retry,
  skipped,
  refreshedAt,
  seenIds,
  onSeen,
  onAllSeen,
}: {
  title?: string;
  intro?: string;
  items: AttentionItem[] | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
  skipped: SourceId[];
  refreshedAt?: number;
  seenIds: string[];
  onSeen: (id: string) => void;
  onAllSeen: (ids: string[]) => void;
}) {
  const [show, setShow] = useState<Show>("new");
  const [group, setGroup] = useState<AttentionGroup | "all">("all");
  const all = useMemo(() => items ?? [], [items]);
  const isNew = (i: AttentionItem) => !seenIds.includes(i.id);
  const groups = useMemo(() => [...new Set(all.map((i) => i.group))], [all]);
  const shown = all.filter((i) => (show === "all" || (show === "new") === isNew(i)) && (group === "all" || i.group === group));
  const newCount = all.filter(isNew).length;

  const chip = (active: boolean) =>
    cn(
      "inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold ring-1 transition-[background-color,transform] duration-150 active:scale-[0.97]",
      active ? "bg-foreground text-background ring-foreground" : "bg-card text-foreground ring-border hover:bg-hover",
    );

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 font-display text-[30px] leading-tight font-bold sm:text-[36px]">
              {title} {newCount > 0 && <CountBadge n={newCount} />}
            </h1>
            <p className="mt-1 text-[16px] text-muted-foreground">{intro}</p>
            {!!refreshedAt && (
              <p className="mt-1 text-sm text-muted-foreground">
                Last checked at <time dateTime={new Date(refreshedAt).toISOString()}>{new Date(refreshedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
              </p>
            )}
          </div>
          {shown.filter(isNew).length > 1 && (
            <Button variant="outline" size="lg" onClick={() => onAllSeen(shown.filter(isNew).map((i) => i.id))}>
              <Check aria-hidden /> Mark shown items as seen
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {(
            [
              ["new", "New"],
              ["seen", "Seen"],
              ["all", "All"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} className={chip(show === id)}>
              {label}
            </button>
          ))}
          {groups.length > 1 && <span className="mx-1 hidden w-px bg-border sm:block" aria-hidden />}
          {groups.length > 1 &&
            groups.map((g) => (
              <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(group === g ? "all" : g)} className={chip(group === g)}>
                {GROUP_WORD[g]}
              </button>
            ))}
        </div>

        {skipped.length > 0 && !error && (
          <ErrorAlert message="Some checks are unavailable. This list may be incomplete." onRetry={retry} />
        )}
        {error ? (
          <ErrorAlert message="Couldn't load the list." onRetry={retry} />
        ) : loading || !items ? (
          <div className="grid gap-2.5" aria-hidden>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-xl" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-sm ring-1 ring-border">
            {skipped.length > 0 || group !== "all" || show === "seen" ? (
              <p className="p-5 text-muted-foreground">No items match this view.</p>
            ) : (
              <AllClear seen={show === "new" ? all.length - newCount : 0} />
            )}
          </div>
        ) : (
          <div key={`${show}-${group}`}>
            <AttentionList items={shown} seenIds={seenIds} onSeen={onSeen} />
          </div>
        )}

        {skipped.map((s) =>
          SOURCE_WORD[s] ? (
            <p key={s} className="text-[14px] text-muted-foreground">
              {SOURCE_WORD[s]}
            </p>
          ) : null,
        )}
      </div>
    </PageTransition>
  );
}
