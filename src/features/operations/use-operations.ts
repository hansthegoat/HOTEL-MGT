import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/mock-data";
import type { Operations } from "@/lib/operations";
export const operationsKey = ["operations"] as const;
export function useOperations() {
  return useQuery({ queryKey: operationsKey, queryFn: api.operations, refetchInterval: 5000 });
}
export function useSave() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: api.saveOperations,
    onMutate: async (next: Operations) => {
      await client.cancelQueries({ queryKey: operationsKey });
      const previous = client.getQueryData<Operations>(operationsKey);
      client.setQueryData(operationsKey, next);
      return { previous };
    },
    onError: (_error, _next, context) => {
      if (context?.previous) client.setQueryData(operationsKey, context.previous);
      toast.error("Changes could not be saved. Please retry.");
    },
    onSettled: () => client.invalidateQueries({ queryKey: operationsKey }),
  });
  return {
    saving: mutation.isPending,
    save: (next: Operations, message: string, undo = true) => {
      const previous = client.getQueryData<Operations>(operationsKey);
      mutation.mutate(next, {
        onSuccess: () =>
          toast.success(message, {
            duration: 4000,
            action:
              undo && previous
                ? {
                    label: "Undo",
                    onClick: () =>
                      mutation.mutate(previous, {
                        onSuccess: () => toast.success("Change undone"),
                      }),
                  }
                : undefined,
          }),
      });
    },
  };
}
/** One interval per page; every timer receives this shared timestamp. */
export function usePageClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
      if (!document.hidden) {
        setNow(Date.now());
        timer = setInterval(() => setNow(Date.now()), 1000);
      }
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}
