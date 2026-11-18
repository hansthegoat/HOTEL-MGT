import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, Hammer } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";

/** One shared placeholder for screens that are planned but not built on real data yet. */
export function NotBuiltYet({ title, what }: { title: string; what: string }) {
  const router = useRouter();
  return (
    <div>
      <PageHeader title={title} />
      <div className="mx-auto mt-10 flex max-w-md flex-col items-center text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-accent/10 text-accent">
          <Hammer className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-semibold tracking-tight">This part is not built yet</h2>
        <p className="mt-2 text-sm text-muted-foreground">{what}</p>
        <Button variant="outline" className="mt-6" onClick={() => router.history.back()}>
          <ArrowLeft /> Back
        </Button>
      </div>
    </div>
  );
}
