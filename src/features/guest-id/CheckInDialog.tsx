import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextSwap } from "@/components/motion/TextSwap";
import { RoomOpening } from "@/components/shared/RoomOpening";
import { Skeleton } from "@/components/shared/Skeleton";
import { useShake } from "@/components/motion/useShake";
import { checkInReservation } from "@/lib/api/reservations";
import { getGuestIdentity } from "@/lib/api/guest-id";
import { getStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import type { Role } from "@/lib/operations";
import { useOnline, OFFLINE_REASON } from "@/hooks/use-online";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { normalisePhone } from "@/features/walkin/walkin-logic";
import { GuestIdFields, IdOnFileCard, NoIdOverride } from "./GuestIdFields";
import { canOverrideNoId, emptyIdDraft, resolveCheckInId, type IdDraft } from "./id-rules";

/** The signed-in person's roles, or none (tests, previews). */
export function safeRoles(): Role[] {
  try {
    return getStaff().roles;
  } catch {
    return [];
  }
}

export interface CheckInTarget {
  id: string;
  guestId?: string | undefined;
  guest: string;
  guestPhone?: string | undefined;
  unitName: string;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The ID on file for a guest. Null when there is none (or the database is not updated yet). */
export function useIdOnFile(guestId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["guest-identity", guestId],
    queryFn: () => getGuestIdentity(guestId as string),
    enabled: enabled && Boolean(guestId),
    staleTime: 30_000,
    retry: 0,
  });
}

/**
 * Check-in with the guest's ID (the Ghana guest register). A guest with an ID on file needs nothing typed.
 * A manager may check in without an ID, with a reason the owner sees.
 */
export function CheckInDialog({ open, r, onClose }: { open: boolean; r: CheckInTarget; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const once = useSingleFlight();
  const [shakeRef, shake] = useShake<HTMLFormElement>();
  const roles = safeRoles();
  const canOverride = canOverrideNoId(roles);
  const onFile = useIdOnFile(r.guestId, open);

  const [draft, setDraft] = useState<IdDraft>(emptyIdDraft);
  const [changeId, setChangeId] = useState(false);
  const [noId, setNoId] = useState(false);
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!open) return;
    setDraft(emptyIdDraft());
    setChangeId(false);
    setNoId(false);
    setReason("");
    setTouched(false);
    setProblem(undefined);
  }, [open]);

  const askPhone = !r.guestPhone;
  const phoneCheck = draft.phone.trim() ? normalisePhone(draft.phone) : undefined;
  const phoneError = touched && phoneCheck && !phoneCheck.ok ? phoneCheck.message : undefined;
  const useOnFile = Boolean(onFile.data) && !changeId;

  const m = useMutation({
    mutationFn: (id: Parameters<typeof checkInReservation>[1]) => checkInReservation(r.id, id),
    onSuccess: (res) => {
      toast.success(`${r.guest} checked in`, {
        description: res.idNotSaved ? `${r.unitName}. The ID was not saved: the database needs its update.` : r.unitName,
      });
      void qc.invalidateQueries();
      onClose();
    },
    onError: (err: unknown) => {
      setProblem(friendlyError(err));
      shake();
    },
  });

  const submit = () => {
    setTouched(true);
    setProblem(undefined);
    if (phoneCheck && !phoneCheck.ok) return shake();
    const resolved = resolveCheckInId({
      useOnFile,
      draft,
      noId,
      reason,
      canOverride,
      phone: askPhone && phoneCheck?.ok ? phoneCheck.value : undefined,
    });
    if (!resolved.ok) {
      setProblem(resolved.message);
      return shake();
    }
    once((done) => m.mutate(resolved.value, { onSettled: done }));
  };

  const close = () => {
    if (!m.isPending) onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[520px]">
        <DialogHeader className="px-6 pt-6 pb-4">
          <DialogTitle className="font-display text-[22px] font-bold">Check in: guest ID</DialogTitle>
          <DialogDescription>The guest register needs the lead guest's ID.</DialogDescription>
        </DialogHeader>
        <form
          ref={shakeRef}
          className="space-y-4 px-6 pb-6"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="surface-brand flex items-center gap-4 rounded-xl px-5 py-4">
            <RoomOpening state="ready" size={48} />
            <div className="min-w-0">
              <span className="block text-[13.5px] font-semibold text-muted-foreground">Check in now</span>
              <span className="font-display block text-[22px] leading-tight font-extrabold break-words">
                {r.guest}, {r.unitName}
              </span>
            </div>
          </div>

          {onFile.isPending && r.guestId ? (
            <Skeleton className="h-20 w-full rounded-xl" />
          ) : noId ? null : useOnFile && onFile.data ? (
            <IdOnFileCard id={onFile.data} onChange={() => setChangeId(true)} />
          ) : (
            <GuestIdFields draft={draft} onChange={setDraft} touched={touched} askPhone={askPhone} phoneError={phoneError} idPrefix={`ci-${r.id}`} />
          )}

          {canOverride && (
            <NoIdOverride on={noId} onToggle={setNoId} reason={reason} onReason={setReason} touched={touched} />
          )}

          {problem && (
            <p role="alert" className="rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
              {problem}
            </p>
          )}

          <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pt-1">
            <Button type="button" size="lg" variant="outline" onClick={close} disabled={m.isPending}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={m.isPending || !online}>
              <TextSwap>{!online ? OFFLINE_REASON : m.isPending ? "Checking in…" : `Check in ${firstName(r.guest)}`}</TextSwap>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
