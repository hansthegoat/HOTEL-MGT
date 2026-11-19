import { Link } from "@tanstack/react-router";
import { BedDouble, ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";

/**
 * No rooms set up yet. People who may add rooms get the next step (Rooms → Add several);
 * everyone else is told who can.
 */
export function NoRoomsYet({ title, canAdd }: { title: string; canAdd: boolean }) {
  return canAdd ? (
    <EmptyState
      icon={BedDouble}
      title={title}
      description="Add all your rooms on one screen. It takes a minute."
      action={
        <Button asChild size="lg">
          <Link to="/units/quick-add">
            <ListPlus aria-hidden /> Add several rooms
          </Link>
        </Button>
      }
    />
  ) : (
    <EmptyState icon={BedDouble} title="No rooms are set up yet" description="The owner or a manager adds the rooms." />
  );
}
