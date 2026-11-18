import { useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BedDouble, ChevronRight, DoorOpen, HandCoins, Phone } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { StatCard } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/errors";
import { cn, formatCedis } from "@/lib/utils";
import { getOutstanding, type OwingRow } from "@/lib/api/outstanding";
import { daysWord, owingLines, telHref, type OwingLine } from "./outstanding";

export function OutstandingPage() {
  const q = useQuery({ queryKey: ["outstanding"], queryFn: getOutstanding, refetchInterval: 60_000, staleTime: 30_000 });
  return <OutstandingView rows={q.data} loading={q.isPending} error={q.isError ? q.error : undefined} retry={() => q.refetch()} />;
}

export function OutstandingView({
  rows,
  loading,
  error,
  retry,
}: {
  rows: OwingRow[] | undefined;
  loading: boolean;
  error: unknown;
  retry: () => void;
}) {
  const lines = useMemo(() => (rows ? owingLines(rows) : undefined), [rows]);
  const left = lines?.filter((l) => l.status === "checked_out") ?? [];
  const inHouse = lines?.filter((l) => l.status === "checked_in") ?? [];
  const sum = (ls: OwingLine[]) => ls.reduce((t, l) => t + l.owed, 0);

  let body: ReactNode;
  if (error) body = <ErrorAlert message={`Couldn't load who still owes. ${friendlyError(error)}`} onRetry={retry} />;
  else if (loading || !lines)
    body = (
      <div className="grid gap-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    );
  else if (lines.length === 0) body = <EmptyState icon={HandCoins} title="Nobody owes money." description="Every guest in the house and every guest who left has paid in full." />;
  else
    body = (
      <ul className="content-reveal grid gap-2.5">
        {lines.map((l) => (
          <OwingItem key={l.reservationId} l={l} />
        ))}
      </ul>
    );

  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div>
          <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Still owed</h1>
          <p className="mt-1 text-[16px] text-muted-foreground">Guests who still owe money, oldest first. Tap the number to call.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard icon={DoorOpen} tone="red" value={lines ? formatCedis(sum(left)) : "…"} label="Owed by guests who left" note={lines ? `${left.length} ${left.length === 1 ? "guest" : "guests"}` : ""} />
          <StatCard icon={BedDouble} tone="gold" value={lines ? formatCedis(sum(inHouse)) : "…"} label="Owed by guests still here" note={lines ? `${inHouse.length} ${inHouse.length === 1 ? "guest" : "guests"}` : ""} />
        </div>
        {body}
      </div>
    </PageTransition>
  );
}

function OwingItem({ l }: { l: OwingLine }) {
  const leftAlready = l.status === "checked_out";
  return (
    <li className="rounded-xl bg-card p-4 ring-1 ring-border">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="font-display text-[18px] leading-tight font-semibold">{l.guest}</p>
          <p className="mt-0.5 text-[14px] text-muted-foreground">
            {l.room} · {leftAlready ? "left" : "still here"} · owed {daysWord(l.days)}
          </p>
        </div>
        <p className="num text-[22px] font-bold text-[var(--ochre-ink)]">{formatCedis(l.owed)}</p>
      </div>
      {leftAlready && (
        <p className={cn("mt-2 text-[14.5px]", l.why ? "text-foreground" : "font-semibold text-danger")}>
          {l.why ? `Reason given at checkout: ${l.why}` : "No reason was recorded at checkout."}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {l.phone ? (
          <Button asChild size="lg">
            <a href={telHref(l.phone)}>
              <Phone aria-hidden /> Call {l.phone}
            </a>
          </Button>
        ) : (
          <span className="text-[14px] text-muted-foreground">No phone number on file</span>
        )}
        <Link
          to="/reservations/$id"
          params={{ id: l.reservationId }}
          className="inline-flex h-11 items-center gap-1 rounded-lg px-3 text-[15px] font-semibold text-[var(--guest)] transition-colors duration-150 hover:bg-hover active:bg-hover"
        >
          Open booking <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
    </li>
  );
}
