import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { friendlyError } from "@/lib/errors";
import { operationsKey } from "@/features/operations/use-operations";
import {
  createRoom, getRooms, roomErrorMessage, roomsKey, setRoomActive, updateRoom, type Room, type RoomInput,
} from "@/lib/api/units";

export function useRooms() {
  return useQuery({ queryKey: roomsKey, queryFn: getRooms, refetchInterval: 15000 });
}

/** After any room change every screen that lists rooms reloads (rooms, board, booking pickers). */
export function useRefreshRooms() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: roomsKey }),
      client.invalidateQueries({ queryKey: operationsKey }),
      client.invalidateQueries({ queryKey: ["units"] }),
    ]);
}

export const roomMessage = (e: unknown) => roomErrorMessage(e, friendlyError);

export function useCreateRoom() {
  const refresh = useRefreshRooms();
  return useMutation({
    mutationFn: (input: RoomInput) => createRoom(input),
    onSuccess: () => void refresh(),
  });
}

export function useUpdateRoom(id: string) {
  const refresh = useRefreshRooms();
  return useMutation({
    mutationFn: (input: RoomInput) => updateRoom(id, input),
    onSuccess: () => void refresh(),
  });
}

export function useSetRoomActive(room: Pick<Room, "id" | "name">) {
  const refresh = useRefreshRooms();
  return useMutation({
    mutationFn: ({ active, reason }: { active: boolean; reason?: string }) => setRoomActive(room.id, active, reason),
    onSuccess: (_d, v) => {
      toast.success(v.active ? `${room.name} is back in use` : `${room.name} is now out of use`);
      void refresh();
    },
  });
}
