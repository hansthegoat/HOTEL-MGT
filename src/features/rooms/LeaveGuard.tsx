import { useRef } from "react";
import { useBlocker } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";

/**
 * Stops a person walking away from a half-filled form by accident. Call `allowLeaving()` right
 * before navigating away after a successful save. Also warns when the tab is closed.
 */
export function useLeaveGuard(dirty: boolean) {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const allow = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => dirtyRef.current && !allow.current,
    enableBeforeUnload: () => dirtyRef.current && !allow.current,
    withResolver: true,
  });
  const dialog = (
    <AlertDialog open={blocker.status === "blocked"} onOpenChange={(o) => !o && blocker.reset?.()}>
      <AlertDialogContent className="max-w-[calc(100%-32px)] rounded-xl sm:max-w-md">
        <AlertDialogTitle className="font-display text-[20px] font-bold">Leave without saving?</AlertDialogTitle>
        <AlertDialogDescription>What you typed will be lost.</AlertDialogDescription>
        <div className="grid grid-cols-[1.4fr_1fr] gap-2.5 pt-2">
          <Button size="lg" onClick={() => blocker.reset?.()}>
            Keep editing
          </Button>
          <Button size="lg" variant="outline" onClick={() => blocker.proceed?.()}>
            Leave
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
  return {
    dialog,
    allowLeaving: () => {
      allow.current = true;
    },
  };
}
