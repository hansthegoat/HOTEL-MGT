import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowRight, Banknote, BedDouble, CalendarDays, ChevronRight, History, UserCog, type LucideIcon } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { Panel } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getAuditPage, getAuditPeople, type AuditFilters, type AuditRange } from "@/lib/api/audit";
import { cn } from "@/lib/utils";
import { KIND_WORD, auditChanges, describeAudit, kindOfTable, type AuditFilterKind, type AuditKind, type AuditRow } from "./describe";

const KIND_ICON: Record<AuditKind, LucideIcon> = {
  money: Banknote,
  bookings: CalendarDays,
  rooms: BedDouble,
  staff: UserCog,
  other: History,
};
const KIND_TILE: Record<AuditKind, string> = {
  money: "bg-[#e3f4ec] text-[var(--verd)]",
  bookings: "bg-[#e7ecfc] text-[var(--guest)]",
  rooms: "bg-[#fbf0dc] text-[var(--ochre-ink)]",
  staff: "bg-[#efe9fa] text-[var(--sand)]",
  other: "bg-hover text-muted-foreground",
};
const KINDS: { id: AuditFilterKind; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "money", label: "Money" },
  { id: "bookings", label: "Bookings" },
  { id: "rooms", label: "Rooms" },
  { id: "staff", label: "Staff" },
];
const RANGES: { id: AuditRange; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
];

export function AuditPage() {
  const [filters, setFilters] = useState<AuditFilters>({ kind: "all", range: "7", personId: null });
  const people = useQuery({ queryKey: ["audit-people"], queryFn: getAuditPeople, staleTime: 5 * 60_000 });
  const q = useInfiniteQuery({
    queryKey: ["audit", filters],
    queryFn: ({ pageParam }) => getAuditPage(filters, pageParam),
    initialPageParam: null as Awaited<ReturnType<typeof getAuditPage>>["next"],
    getNextPageParam: (last) => last.next,
  });
  return (
    <AuditView
      rows={q.data?.pages.flatMap((p) => p.rows)}
      loading={q.isPending}
      error={q.isError}
      retry={() => q.refetch()}
      hasMore={Boolean(q.hasNextPage)}
      loadingMore={q.isFetchingNextPage}
      onMore={() => q.fetchNextPage()}
      filters={filters}
      onFilters={setFilters}
      people={people.data ?? []}
    />
  );
}

const exact = (iso: string) => format(new Date(iso), "EEE d MMM yyyy, HH:mm");

function RowsSkeleton() {
  return (
    <div className="grid gap-2.5" aria-hidden>
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-[76px] w-full rounded-xl" />
      ))}
    </div>
  );
}

/** The screen itself, fed with data so it can be previewed and tested. Nothing on it can change a record. */
export function AuditView({
  rows,
  loading,
  error,
  retry,
  hasMore,
  loadingMore,
  onMore,
  filters,
  onFilters,
  people,
  initialOpen = null,
}: {
  rows: AuditRow[] | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  filters: AuditFilters;
  onFilters: (f: AuditFilters) => void;
  people: { id: string; name: string }[];
  initialOpen?: number | null;
}) {
  const [openId, setOpenId] = useState<number | null>(initialOpen);
  const open = rows?.find((r) => r.id === openId) ?? null;

  const chip = (active: boolean) =>
    cn(
      "inline-flex h-11 items-center rounded-full px-4 text-[15px] font-semibold ring-1 transition-[background-color,transform] duration-150 active:scale-[0.97]",
      active ? "bg-foreground text-background ring-foreground" : "bg-card text-foreground ring-border hover:bg-hover",
    );

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div>
          <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Audit log</h1>
          <p className="mt-1 text-[16px] text-muted-foreground">Who did what, and when. This is a record only: nothing here can be changed.</p>
        </div>

        <Panel title="Filter" bodyClassName="grid gap-4 md:mt-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of change">
            {KINDS.map((k) => (
              <button key={k.id} type="button" aria-pressed={filters.kind === k.id} onClick={() => onFilters({ ...filters, kind: k.id })} className={chip(filters.kind === k.id)}>
                {k.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="How far back">
            {RANGES.map((r) => (
              <button key={r.id} type="button" aria-pressed={filters.range === r.id} onClick={() => onFilters({ ...filters, range: r.id })} className={chip(filters.range === r.id)}>
                {r.label}
              </button>
            ))}
            {people.length > 0 && (
              <label className="ml-auto flex w-full items-center gap-2 text-[15px] sm:w-auto">
                <span className="font-semibold">Who</span>
                <select
                  value={filters.personId ?? ""}
                  onChange={(e) => onFilters({ ...filters, personId: e.target.value || null })}
                  className="h-11 min-w-0 flex-1 rounded-lg bg-card px-3 text-[15px] ring-1 ring-border sm:flex-none"
                >
                  <option value="">Everyone</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </Panel>

        {error ? (
          <ErrorAlert message="Couldn't load the audit log." onRetry={retry} />
        ) : loading || !rows ? (
          <RowsSkeleton />
        ) : rows.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-sm ring-1 ring-border">
            <EmptyState icon={History} title="Nothing was recorded for these filters." />
          </div>
        ) : (
          <>
            <ul className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
              {rows.map((r, i) => {
                const kind = kindOfTable(r.table);
                const Icon = KIND_ICON[kind];
                return (
                  <li key={r.id} className="content-reveal border-t border-border first:border-t-0" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                    <button
                      type="button"
                      onClick={() => setOpenId(r.id)}
                      className="flex min-h-[72px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors duration-150 hover:bg-hover active:bg-hover"
                    >
                      <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", KIND_TILE[kind])}>
                        <Icon className="size-5.5" strokeWidth={1.9} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] leading-snug font-semibold">{describeAudit(r)}</span>
                        <span className="mt-0.5 block text-[14px] text-muted-foreground">
                          {r.actorName ?? "The system"} ·{" "}
                          <time dateTime={r.at} title={exact(r.at)}>
                            {formatDistanceToNow(new Date(r.at), { addSuffix: true })}
                          </time>
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
            {hasMore && (
              <Button variant="outline" size="lg" className="justify-self-center" disabled={loadingMore} onClick={onMore}>
                {loadingMore ? "Loading…" : "Load more"}
              </Button>
            )}
          </>
        )}
      </div>

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          {open && <AuditDetail row={open} />}
        </SheetContent>
      </Sheet>
    </PageTransition>
  );
}

export function AuditDetail({ row }: { row: AuditRow }) {
  const changes = auditChanges(row);
  const heading = row.action === "update" ? "What changed" : row.action === "insert" ? "What was recorded" : "What was removed";
  return (
    <>
      <SheetHeader className="text-left">
        <SheetTitle className="font-display text-[22px] leading-snug font-bold">{describeAudit(row)}</SheetTitle>
        <SheetDescription className="text-[15px]">
          {row.actorName ?? "The system"} · {exact(row.at)}
        </SheetDescription>
      </SheetHeader>
      <h3 className="mt-6 mb-2 font-display text-[17px] font-bold">{heading}</h3>
      {changes.length === 0 ? (
        <p className="text-[15px] text-muted-foreground">No details were recorded for this one.</p>
      ) : (
        <dl className="grid gap-2.5">
          {changes.map((c) => (
            <div key={c.label} className="rounded-xl p-3.5 ring-1 ring-border">
              <dt className="text-[14px] font-semibold text-muted-foreground">{c.label}</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[16px]">
                {c.before !== null && c.after !== null ? (
                  <>
                    <span className="text-muted-foreground line-through decoration-1">{c.before}</span>
                    <ArrowRight className="size-4 text-muted-foreground" aria-label="changed to" />
                    <b className="font-semibold">{c.after}</b>
                  </>
                ) : (
                  <b className="font-semibold">{c.after ?? c.before}</b>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
