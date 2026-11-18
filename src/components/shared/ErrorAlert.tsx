import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ErrorAlert({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-4 rounded-2xl bg-[#fbe6e6] px-5 py-4 text-[var(--danger)] ring-1 ring-[var(--danger)]/15">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card">
        <AlertCircle className="size-5" strokeWidth={2} aria-hidden />
      </span>
      <p className="min-w-0 flex-1 text-[16px] font-medium">{message}</p>
      <Button size="lg" variant="outline" onClick={onRetry} className="bg-card text-foreground">Retry</Button>
    </div>
  );
}
