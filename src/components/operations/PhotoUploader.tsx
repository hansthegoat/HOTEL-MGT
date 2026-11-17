import { useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Photo } from "@/lib/operations";
import { cn } from "@/lib/utils";
async function compress(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Photo processing unavailable");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}
export function PhotoUploader({
  photos,
  onChange,
  compact = false,
  comingSoon = false,
}: {
  photos: Photo[];
  onChange: (photos: Photo[]) => void;
  compact?: boolean;
  /** Photos cannot be stored yet (no storage bucket). Shows a disabled control instead of one that loses the photo. */
  comingSoon?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const add = async (files: File[]) => {
    if (photos.length + files.length > 6) {
      toast.error("Maximum 6 photos");
      return;
    }
    setBusy(true);
    try {
      const next: Photo[] = [];
      for (const file of files) {
        if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024) {
          toast.error("Choose JPG or PNG, up to 5MB");
          continue;
        }
        next.push({
          id: crypto.randomUUID(),
          url: await compress(file),
          caption: file.name,
          created: new Date().toISOString(),
        });
      }
      onChange([...photos, ...next]);
      if (next.length) toast.success("Photo added");
    } catch {
      toast.error("Photo could not be added. Retry with another image.");
    } finally {
      setBusy(false);
    }
  };
  if (comingSoon) {
    return (
      <Button
        type="button"
        variant="ghost"
        disabled
        title="Photo storage is not set up yet"
        className={cn("w-full min-h-11 justify-center", !compact && "h-24 border border-dashed border-border")}
      >
        <Camera />
        Photos · coming soon
      </Button>
    );
  }
  return (
    <div>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png"
        capture="environment"
        multiple
        className="hidden"
        aria-label="Upload photo"
        onChange={(e) => {
          void add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void add(Array.from(e.dataTransfer.files));
        }}
      >
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => ref.current?.click()}
          className={cn(
            "w-full min-h-11 justify-center",
            !compact && "h-24 border border-dashed border-border",
            drag && "bg-accent/10",
          )}
        >
          <Camera />
          {busy ? "Processing photo…" : compact ? "Add photo" : "Add photo · JPG / PNG, up to 5MB"}
        </Button>
      </div>
      {photos.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <div
              key={p.id}
              className="relative aspect-square overflow-hidden rounded-md border border-border"
            >
              <img src={p.url} alt={p.caption} className="h-full w-full object-cover" />
              <Button
                variant="secondary"
                size="icon"
                type="button"
                className="absolute right-1 top-1 min-h-9 min-w-9"
                aria-label={`Remove ${p.caption}`}
                onClick={() => {
                  onChange(photos.filter((x) => x.id !== p.id));
                  toast.success("Photo removed");
                }}
              >
                <X />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
