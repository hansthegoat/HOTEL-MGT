import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIdleSignOut } from "@/hooks/use-idle-signout";

export const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Mount once inside the signed-in shell. Warns, then signs out, when nobody has touched the screen. */
export function IdleGuard() {
  const { warning, stay } = useIdleSignOut();
  return <IdleWarningDialog open={warning !== null} secondsLeft={warning?.secondsLeft ?? 0} onStay={stay} />;
}

export function IdleWarningDialog({ open, secondsLeft, onStay }: { open: boolean; secondsLeft: number; onStay: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onStay()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[420px]" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">Still there?</DialogTitle>
          <DialogDescription>
            No one has used the screen for a while. To keep the account safe, you will be signed out.
          </DialogDescription>
        </DialogHeader>
        <div className="surface-brand mx-6 mt-5 flex items-center gap-4 rounded-xl px-5 py-4">
          <Clock aria-hidden className="size-8 shrink-0" strokeWidth={1.5} />
          <div>
            <p className="text-[13px] opacity-80">You'll be signed out in</p>
            {/* Not announced every second: the sentence above is read once when the box opens */}
            <p aria-hidden className="num font-display text-[32px] font-bold leading-none">
              {formatCountdown(secondsLeft)}
            </p>
          </div>
        </div>
        <div className="p-6">
          <Button size="lg" className="w-full" autoFocus onClick={onStay}>
            I'm still here
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
