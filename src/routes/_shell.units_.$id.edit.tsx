import { createFileRoute } from "@tanstack/react-router";
import { RoomFormPage } from "@/features/rooms/RoomFormPage";
export const Route = createFileRoute("/_shell/units_/$id/edit")({
  head: () => ({ meta: [{ title: "Edit room — Megalos Charis Inn" }] }),
  component: Page,
});
function Page() {
  const { id } = Route.useParams();
  return <RoomFormPage id={id} />;
}
