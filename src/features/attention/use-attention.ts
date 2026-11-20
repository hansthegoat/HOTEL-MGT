import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAttentionInputs } from "@/lib/api/attention";
import { getStaff } from "@/lib/auth";
import { buildAttentionItems, groupsFor, itemsFor } from "./build";

/** The owner's list, built from live tables. Refreshes every minute and when the tab comes back. */
export function useAttention() {
  const staff = getStaff();
  const allowed = groupsFor(staff.roles).length > 0;
  const q = useQuery({
    queryKey: ["attention"],
    queryFn: getAttentionInputs,
    refetchInterval: 60_000,
    staleTime: 30_000,
    enabled: allowed,
  });
  const items = useMemo(() => (q.data ? itemsFor(buildAttentionItems(q.data), staff.roles) : undefined), [q.data, staff.roles]);
  return {
    userId: staff.id,
    allowed,
    items: allowed ? items : [],
    skipped: q.data?.skipped ?? [],
    loading: allowed && q.isPending,
    error: q.isError,
    refreshedAt: q.dataUpdatedAt,
    retry: () => q.refetch(),
  };
}
