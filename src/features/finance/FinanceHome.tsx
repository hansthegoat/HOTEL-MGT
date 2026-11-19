import { HandCoins, Landmark, TriangleAlert, Undo2, Wallet } from "lucide-react";
import { PageTransition } from "@/components/motion/PageTransition";
import { QuickAction } from "@/components/dashboard/Dashboard";
import { getStaff } from "@/lib/auth";
import { canVisitAny } from "@/lib/operations";

const TILES = [
  { to: "/finance/payments", label: "Payments", icon: Wallet, tone: "green" },
  { to: "/finance/outstanding", label: "Still owed", icon: HandCoins, tone: "gold" },
  { to: "/finance/reconciliation", label: "Did the money arrive?", icon: Landmark, tone: "blue" },
  { to: "/finance/exceptions", label: "Things that don't add up", icon: TriangleAlert, tone: "red" },
  { to: "/finance/refunds", label: "Refunds", icon: Undo2, tone: "purple" },
] as const;

/** The finance landing: one big tile per job. */
export function FinanceHome() {
  const { roles } = getStaff();
  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div>
          <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Money</h1>
          <p className="mt-1 text-[16px] text-muted-foreground">Payments in, money still owed, Paystack payouts, and anything that does not add up.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {TILES.filter((t) => canVisitAny(roles, t.to)).map((t) => (
            <QuickAction key={t.to} to={t.to} label={t.label} icon={t.icon} tone={t.tone} />
          ))}
        </div>
      </div>
    </PageTransition>
  );
}
