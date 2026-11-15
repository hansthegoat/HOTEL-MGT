import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ErrorAlert({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-lg border border-danger/20 bg-danger/10 px-4 py-3 text-danger">
      <AlertCircle className="size-[18px] shrink-0" strokeWidth={1.5} />
      <p className="flex-1 text-[13px]">{message}</p>
      <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>
    </div>
  );
}
