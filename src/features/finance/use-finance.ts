import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { friendlyError } from "@/lib/errors";
import { getStaff } from "@/lib/auth";
import { api } from "@/lib/mock-data";
import type { Finance } from "@/lib/finance";
export const financeKey = ["finance"] as const;
export function useFinance() {
  const role = getStaff().role;
  return useQuery({
    queryKey: [...financeKey, role],
    queryFn: () => api.finance.read(role),
    refetchInterval: 1000,
  });
}
export function useFinanceAction() {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: async (action: () => unknown | Promise<unknown>) => action(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: financeKey });
      qc.invalidateQueries({ queryKey: ["reservations"] });
    },
    onError: (e: unknown) => toast.error(friendlyError(e)),
  });
  return {
    busy: m.isPending,
    run: (action: () => unknown | Promise<unknown>, message?: string, done?: () => void) =>
      m.mutate(action, {
        onSuccess: () => {
          if (message) toast.success(message);
          done?.();
        },
      }),
  };
}
export function useFinanceNotifications(data?: Finance) {
  const previous = useRef<Finance | undefined>(undefined);
  useEffect(() => {
    if (data && previous.current) {
      for (const p of data.payments) {
        const before = previous.current.payments.find((x) => x.id === p.id);
        if (p.status === "Confirmed" && (!before || before.status !== "Confirmed"))
          toast.success("Payment confirmed", { description: `GHS ${p.amount.toFixed(2)}` });
      }
      for (const r of data.refunds) {
        const before = previous.current.refunds.find((x) => x.id === r.id);
        if (r.status === "Completed" && before?.status === "Processing")
          toast.success("Refund completed", {
            description: `GHS ${r.amount.toFixed(2)} returned to source`,
          });
      }
    }
    if (data) previous.current = data;
  }, [data]);
}
