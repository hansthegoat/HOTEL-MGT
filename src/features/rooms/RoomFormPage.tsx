import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { BedDouble, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { PageTransition } from "@/components/motion/PageTransition";
import { getStaff } from "@/lib/auth";
import { RoomFormView } from "./RoomForm";
import { useLeaveGuard } from "./LeaveGuard";
import { roomMessage, useCreateRoom, useRooms, useSetRoomActive, useUpdateRoom } from "./use-rooms";
import { canEditRooms, draftFromRoom, emptyDraft, inputFromDraft, type RoomDraft } from "./room-form";

export function OwnerOnlyNotice() {
  return (
    <PageTransition>
      <EmptyState
        icon={Lock}
        title="Only the owner or a manager can change rooms"
        description="Ask the owner or a manager to add or edit this room."
        action={
          <Button asChild variant="outline">
            <Link to="/units">Back to rooms</Link>
          </Button>
        }
      />
    </PageTransition>
  );
}

/** Add a room (no id) or edit one (id). */
export function RoomFormPage({ id }: { id?: string }) {
  const staff = getStaff();
  const navigate = useNavigate();
  const rooms = useRooms();
  const create = useCreateRoom();
  const update = useUpdateRoom(id ?? "");
  const [dirty, setDirty] = useState(false);
  const [serverError, setServerError] = useState<string>();
  const guard = useLeaveGuard(dirty);

  const room = id ? rooms.data?.find((r) => r.id === id) : undefined;
  const retire = useSetRoomActive({ id: id ?? "", name: room?.name ?? "" });
  // Taken once per room, so the 15-second refresh never makes a half-typed form look "changed".
  const initialRef = useRef<{ key: string; draft: RoomDraft } | undefined>(undefined);
  const key = room?.id ?? "new";
  if (rooms.data && initialRef.current?.key !== key) {
    // New rooms start with the most recent room type, which saves typing when entering several.
    const last = rooms.data[rooms.data.length - 1];
    initialRef.current = { key, draft: room ? draftFromRoom(room) : emptyDraft(last?.type ?? "") };
  }
  const initial = initialRef.current?.draft ?? emptyDraft();
  const types = useMemo(() => [...new Set((rooms.data ?? []).map((r) => r.type).filter(Boolean))], [rooms.data]);

  if (!canEditRooms(staff.roles)) return <OwnerOnlyNotice />;

  const back = () => navigate({ to: id ? "/units/$id" : "/units", params: id ? { id } : {} } as never);
  const done = (message: string) => {
    guard.allowLeaving();
    toast.success(message);
    back();
  };

  const save = (d: RoomDraft) => {
    setServerError(undefined);
    const input = inputFromDraft(d);
    const opts = { onError: (e: unknown) => setServerError(roomMessage(e)) };
    if (id) update.mutate(input, { ...opts, onSuccess: () => done(`${input.name} saved`) });
    else create.mutate(input, { ...opts, onSuccess: () => done(`${input.name} added`) });
  };

  return (
    <PageTransition>
      <PageHeader
        title={id ? (room ? `Edit ${room.name}` : "Edit room") : "Add a room"}
        subtitle={id ? "Change what guests and staff see for this room." : "Fill this in once. You can change it any time."}
      />
      {rooms.isError ? (
        <ErrorAlert message="Couldn't load the rooms." onRetry={() => rooms.refetch()} />
      ) : rooms.isPending ? (
        <div aria-hidden className="mx-auto grid max-w-3xl gap-5">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      ) : id && !room ? (
        <EmptyState
          icon={BedDouble}
          title="Room not found"
          action={
            <Button asChild variant="outline">
              <Link to="/units">Back to rooms</Link>
            </Button>
          }
        />
      ) : (
        <RoomFormView
          // A fresh form when switching between rooms
          key={room?.id ?? "new"}
          mode={id ? "edit" : "add"}
          initial={initial}
          originalRate={room?.rate ?? null}
          others={(rooms.data ?? []).map((r) => ({ id: r.id, name: r.name }))}
          editingId={id}
          types={types}
          saving={create.isPending || update.isPending}
          serverError={serverError}
          onSave={save}
          onCancel={back}
          onDirtyChange={setDirty}
          retire={
            room
              ? {
                  active: room.active,
                  reason: room.retiredReason,
                  busy: retire.isPending,
                  onRetire: (reason) =>
                    retire.mutate(
                      { active: false, reason },
                      { onError: (e) => setServerError(roomMessage(e)), onSuccess: () => { guard.allowLeaving(); navigate({ to: "/units" }); } },
                    ),
                  onRestore: () => retire.mutate({ active: true }, { onError: (e) => setServerError(roomMessage(e)) }),
                }
              : undefined
          }
        />
      )}
      {guard.dialog}
    </PageTransition>
  );
}
