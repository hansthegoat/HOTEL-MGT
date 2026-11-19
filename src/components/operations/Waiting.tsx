import { CloudUpload } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQueue } from "@/lib/offline/use-queue";
import { getStaff } from "@/lib/auth";
import { WAITING_WORDS, mine } from "@/lib/offline/queue-logic";

/** "Waiting for signal. It will send by itself": on anything still kept on this phone. */
export function WaitingBadge({ className }: { className?: string }) {
  return (
    <span
      role="status"
      className={cn(
        "inline-flex min-h-7 items-center gap-1.5 rounded-full border-[1.5px] border-[var(--ochre-ink)]/40 bg-[var(--ochre-tint)] px-2.5 py-0.5 text-[13px] leading-tight font-semibold text-[var(--ochre-ink)]",
        className,
      )}
    >
      <CloudUpload className="size-4 shrink-0" aria-hidden />
      {WAITING_WORDS}
    </span>
  );
}

function myId(): string | undefined {
  try {
    return getStaff().id;
  } catch {
    return undefined;
  }
}

/** The signed-in person's waiting work, as a short list. Nothing when the list is empty. */
export function WaitingList({ className }: { className?: string }) {
  const queue = mine(useQueue(), myId());
  if (!queue.length) return null;
  const photos = queue.reduce((n, e) => n + (e.kind === "task" ? 0 : e.photos.filter((p) => !p.uploaded && !p.skipped).length), 0);
  return (
    <section
      aria-label="Kept on this phone"
      className={cn("rounded-2xl bg-[var(--ochre-tint)] p-3 text-[var(--ochre-ink)]", className)}
    >
      <p className="flex items-center gap-2 text-[15px] font-bold">
        <CloudUpload className="size-5 shrink-0" aria-hidden />
        {queue.length === 1 ? "1 change" : `${queue.length} changes`} kept on this phone
        {photos > 0 && ` · ${photos} ${photos === 1 ? "photo" : "photos"}`}
      </p>
      <p className="mt-0.5 text-[13px]">{WAITING_WORDS}.</p>
      <ul className="mt-2 space-y-1 text-[14px] text-foreground">
        {queue.slice(0, 5).map((e) => (
          <li key={e.id} className="truncate">
            {e.label}
          </li>
        ))}
        {queue.length > 5 && <li className="text-muted-foreground">and {queue.length - 5} more</li>}
      </ul>
    </section>
  );
}
