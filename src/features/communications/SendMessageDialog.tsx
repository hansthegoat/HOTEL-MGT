import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { api } from "@/lib/mock-data";
import { mergeValues } from "@/lib/hospitality";
import { useHospitalityAction } from "@/features/guests/use-hospitality";
import { MessagePreview } from "./MessagePreview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Field, LoadingState, ConfirmDialog } from "@/components/operations/Primitives";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
export function SendMessageDialog({ reservationId }: { reservationId: string }) {
  const [open, setOpen] = useState(false),
    [template, setTemplate] = useState("booking"),
    [channel, setChannel] = useState<"Email" | "SMS">("Email"),
    [confirm, setConfirm] = useState(false),
    [saved, setSaved] = useState(false);
  const role = getStaff().role;
  const q = useQuery({
    queryKey: ["hospitality", "templates", role],
    queryFn: () => api.hospitality.templates(role),
    enabled: open,
  });
  const a = useHospitalityAction();
  const t = q.data?.find((t) => t.id === template);
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
          setSaved(false);
        }}
      >
        <Send className="size-4" />
        Send manual message
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>Message guest</DialogTitle>
            <DialogDescription>Simulated delivery · no real email or SMS is sent</DialogDescription>
          </DialogHeader>
          {q.isPending ? (
            <LoadingState />
          ) : q.isError ? (
            <ErrorAlert message={q.error.message} onRetry={() => q.refetch()} />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Template">
                  <select
                    className="h-11 rounded-md border bg-card px-3"
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                  >
                    {q.data?.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Channel">
                  <select
                    className="h-11 rounded-md border bg-card px-3"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value === "SMS" ? "SMS" : "Email")}
                  >
                    <option>Email</option>
                    <option>SMS</option>
                  </select>
                </Field>
              </div>
              {t && (
                <MessagePreview
                  template={t}
                  mode={channel === "SMS" ? "SMS" : "Mobile Email"}
                  values={mergeValues(
                    reservationId,
                    typeof window === "undefined" ? "" : window.location.origin,
                  )}
                />
              )}
              <Button disabled={a.isPending || !t} onClick={() => setConfirm(true)}>
                Send simulated message
              </Button>
              {saved && (
                <p role="status" className="text-success">
                  Message simulated · recorded in outbox
                </p>
              )}
              {a.isError && (
                <p role="alert" className="text-danger">
                  {a.error.message}
                </p>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Send this message?"
        description="The rendered message will be added to the simulated outbox for this guest."
        onConfirm={() =>
          a.mutate(
            () =>
              api.hospitality.send(
                { reservationId, templateId: template, channel, origin: window.location.origin },
                role,
              ),
            { onSuccess: () => setSaved(true) },
          )
        }
      />
    </>
  );
}
