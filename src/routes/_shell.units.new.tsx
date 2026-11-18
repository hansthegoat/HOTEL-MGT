import { createFileRoute } from "@tanstack/react-router";
import { RoomFormPage } from "@/features/rooms/RoomFormPage";
export const Route = createFileRoute("/_shell/units/new")({
  head: () => ({ meta: [{ title: "Add a room — Megalos Charis Inn" }] }),
  component: Page,
});
function Page() {
  return <RoomFormPage />;
}
