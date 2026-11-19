import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudUpload, EyeOff, ImageOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getIssuePhotos, hidePhoto, type IssuePhoto, type PhotoKind } from "@/lib/api/photos";
import { friendlyError } from "@/lib/errors";
import { formatDate, cn } from "@/lib/utils";

const WORDS: Record<PhotoKind, string> = { report: "When it was reported", fixed: "After the repair" };

export const issuePhotosKey = (issueId: string) => ["issue-photos", issueId] as const;

export function useIssuePhotos(issueId: string | undefined) {
  return useQuery({
    queryKey: issuePhotosKey(issueId ?? ""),
    queryFn: () => getIssuePhotos(issueId!),
    enabled: Boolean(issueId),
    staleTime: 5 * 60_000, // signed links last 10 minutes
    refetchInterval: 8 * 60_000,
  });
}

/**
 * Photos of one issue: as reported, and after the repair. Managers and the owner can hide a
 * mistaken photo with a reason (it is never deleted) and still see hidden ones, marked.
 */
export function IssuePhotos({
  issueId,
  kinds = ["report", "fixed"],
  canHide = false,
  emptyText,
}: {
  issueId: string;
  kinds?: PhotoKind[];
  canHide?: boolean;
  emptyText?: string;
}) {
  const q = useIssuePhotos(issueId);
  const [open, setOpen] = useState<IssuePhoto>();
  const [hiding, setHiding] = useState<IssuePhoto>();
  const photos = (q.data ?? []).filter((p) => kinds.includes(p.kind));

  if (q.isPending) return <p className="text-[13px] text-muted-foreground">Loading photos…</p>;
  if (q.isError)
    return (
      <p className="text-[13px] text-muted-foreground">
        Photos could not be loaded.{" "}
        <button type="button" className="font-semibold text-accent underline" onClick={() => q.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!photos.length) return emptyText ? <p className="text-[13px] text-muted-foreground">{emptyText}</p> : null;

  return (
    <div className="space-y-4">
      {kinds.map((kind) => {
        const list = photos.filter((p) => p.kind === kind);
        if (!list.length) return null;
        return (
          <div key={kind}>
            {kinds.length > 1 && <h4 className="mb-2 text-[13px] font-bold text-muted-foreground">{WORDS[kind]}</h4>}
            <ul className="grid grid-cols-3 gap-2.5">
              {list.map((p, i) => (
                <li key={p.id} className="relative">
                  {p.url ? (
                    <button
                      type="button"
                      onClick={() => setOpen(p)}
                      aria-label={`Open photo ${i + 1}, ${WORDS[kind].toLowerCase()}`}
                      className={cn("block aspect-square w-full overflow-hidden rounded-xl ring-1 ring-border", p.hidden && "opacity-50")}
                    >
                      <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </button>
                  ) : (
                    <span className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl bg-hover p-2 text-center text-[12px] text-muted-foreground">
                      <CloudUpload className="size-5" aria-hidden />
                      Still coming from the phone
                    </span>
                  )}
                  {p.hidden && (
                    <span className="mt-1 flex items-start gap-1 text-[12px] font-semibold text-danger">
                      <EyeOff className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      Hidden: {p.hiddenReason}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpen(undefined)}>
        <DialogContent className="max-w-[calc(100%-16px)] sm:max-w-[800px]">
          <DialogHeader>
            <DialogTitle>{open ? WORDS[open.kind] : "Photo"}</DialogTitle>
            <DialogDescription>{open ? formatDate(new Date(open.created)) : ""}</DialogDescription>
          </DialogHeader>
          {open?.url ? (
            <img className="max-h-[65dvh] w-full object-contain" src={open.url} alt={WORDS[open.kind]} />
          ) : (
            <ImageOff className="mx-auto size-10 text-muted-foreground" aria-hidden />
          )}
          {canHide && open && !open.hidden && (
            <Button
              variant="ghost"
              className="h-11 justify-start text-danger"
              onClick={() => {
                setHiding(open);
                setOpen(undefined);
              }}
            >
              <EyeOff aria-hidden /> Hide this photo
            </Button>
          )}
        </DialogContent>
      </Dialog>
      {hiding && <HideDialog photo={hiding} onClose={() => setHiding(undefined)} />}
    </div>
  );
}

function HideDialog({ photo, onClose }: { photo: IssuePhoto; onClose: () => void }) {
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const m = useMutation({
    mutationFn: () => hidePhoto(photo.id, reason.trim()),
    onSuccess: () => {
      toast.success("Photo hidden");
      void client.invalidateQueries({ queryKey: issuePhotosKey(photo.issueId) });
      onClose();
    },
    onError: (e) => toast.error("The photo was not hidden.", { description: friendlyError(e) }),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[calc(100%-32px)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Hide this photo?</DialogTitle>
          <DialogDescription>
            It is not deleted. Managers can still see it, marked hidden, with your reason.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Why hide it"
          placeholder="For example: photo of the wrong room"
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={reason.trim().length < 5 || m.isPending} onClick={() => m.mutate()}>
            {m.isPending ? "Hiding…" : "Hide photo"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
