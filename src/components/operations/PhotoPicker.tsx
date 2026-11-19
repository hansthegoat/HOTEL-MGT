import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MAX_PHOTOS, compressPhoto } from "@/lib/photos";

/** A photo taken on this phone, already made small. `id` becomes its file name. */
export interface PickedPhoto {
  id: string;
  blob: Blob;
  url: string;
}

/** Frees the preview links when the photos are no longer shown. */
export function releasePhotos(photos: PickedPhoto[]) {
  for (const p of photos) URL.revokeObjectURL(p.url);
}

/**
 * Camera first: one big button opens the back camera (a gallery is still offered by the phone).
 * Up to 3 photos, each shrunk on the phone before it is kept, shown as thumbnails that can be
 * removed before sending.
 */
export function PhotoPicker({
  photos,
  onChange,
  label = "Take a photo",
}: {
  photos: PickedPhoto[];
  onChange: (photos: PickedPhoto[]) => void;
  label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(photos);
  latest.current = photos;
  // previews are freed when the screen closes
  useEffect(() => () => releasePhotos(latest.current), []);

  const add = async (files: File[]) => {
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      toast.error(`${MAX_PHOTOS} photos at most. Remove one first.`);
      return;
    }
    if (files.length > room) toast.error(`Only ${room} more ${room === 1 ? "photo" : "photos"} can be added.`);
    setBusy(true);
    const next: PickedPhoto[] = [];
    try {
      for (const file of files.slice(0, room)) {
        try {
          const blob = await compressPhoto(file);
          next.push({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) });
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "This photo could not be added.");
        }
      }
    } finally {
      setBusy(false);
    }
    if (next.length) onChange([...latest.current, ...next]);
  };

  const full = photos.length >= MAX_PHOTOS;
  return (
    <div>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label={label}
        onChange={(e) => {
          void add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {photos.length > 0 && (
        <ul className="mb-3 grid grid-cols-3 gap-2.5" aria-label="Photos to send">
          {photos.map((p, i) => (
            <li key={p.id} className="relative aspect-square overflow-hidden rounded-xl ring-1 ring-border">
              <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              <button
                type="button"
                aria-label={`Remove photo ${i + 1}`}
                onClick={() => {
                  URL.revokeObjectURL(p.url);
                  onChange(photos.filter((x) => x.id !== p.id));
                }}
                className="absolute top-1 right-1 flex size-11 items-center justify-center rounded-full bg-[#131a2c]/80 text-white touch-manipulation active:scale-95"
              >
                <X className="size-5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={busy || full}
        onClick={() => ref.current?.click()}
        className={cn("h-14 w-full rounded-2xl text-[16px] font-bold touch-manipulation")}
      >
        <Camera className="size-5" aria-hidden />
        {busy ? "Making the photo small…" : full ? `${MAX_PHOTOS} photos added` : photos.length ? "Take another photo" : label}
      </Button>
      <p className="mt-1.5 text-center text-[13px] text-muted-foreground">
        {photos.length} of {MAX_PHOTOS} photos
      </p>
    </div>
  );
}
