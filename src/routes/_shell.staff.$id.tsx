import { createFileRoute } from "@tanstack/react-router";
import { StaffMemberPage } from "@/features/staff/StaffMemberPage";

export const Route = createFileRoute("/_shell/staff/$id")({
  head: () => ({ meta: [{ title: "Staff member — Megalos Charis Inn" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return <StaffMemberPage id={id} />;
}
