import type { ReactNode } from "react";
import {
  DndContext,
  useDraggable,
  useDroppable,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { AddButton } from "./Primitives";
function DropColumn({
  id,
  title,
  count,
  children,
  add,
}: {
  id: string;
  title: string;
  count: number;
  children: ReactNode;
  add?: (() => void) | undefined;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section
      ref={setNodeRef}
      className={cn(
        "w-[260px] min-w-[240px] flex-1 rounded-2xl bg-hover/60 p-2 ring-1 ring-border/60 transition-colors duration-150",
        isOver && "bg-[var(--ochre-tint)] ring-[var(--ochre)]/50",
      )}
    >
      <div className="mb-2 flex min-h-11 items-center gap-2 px-2">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        <span className="num rounded-md bg-card px-1.5 py-0.5 text-[12px] font-semibold text-muted-foreground ring-1 ring-border">{count}</span>
        <div className="ml-auto">
          {add && <AddButton onClick={add} label={`Add task to ${title}`} />}
        </div>
      </div>
      <div className="min-h-36 space-y-2">
        {count ? (
          children
        ) : (
          <p className="grid min-h-24 place-items-center rounded-xl border border-dashed border-input text-[13px] text-muted-foreground">
            Nothing here
          </p>
        )}
      </div>
    </section>
  );
}
export function DragCard({ id, children }: { id: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id,
    disabled: Boolean(reduced),
  });
  return (
    <div
      ref={setNodeRef}
      {...(reduced ? {} : attributes)}
      {...(reduced ? {} : listeners)}
      style={
        transform
          ? { transform: `translate3d(${transform.x}px,${transform.y}px,0) scale(1.02)` }
          : undefined
      }
      className={cn(
        "relative",
        !reduced && "cursor-grab touch-pan-y",
        isDragging && "z-40 shadow-md",
      )}
    >
      {children}
    </div>
  );
}
export function OperationalBoard<T extends { id: string; status: string }>({
  statuses,
  items,
  render,
  onMove,
  onAdd,
}: {
  statuses: readonly string[];
  items: T[];
  render: (item: T) => ReactNode;
  onMove: (id: string, status: string) => void;
  onAdd?: (status: string) => void;
}) {
  const reduced = useReducedMotion();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const body = (
    <div className="flex items-start gap-4 overflow-x-auto pb-4">
      {statuses.map((s) => (
        <DropColumn
          key={s}
          id={s}
          title={s}
          count={items.filter((i) => i.status === s).length}
          add={onAdd ? () => onAdd(s) : undefined}
        >
          {items
            .filter((i) => i.status === s)
            .map((i) => (
              <DragCard id={i.id} key={i.id}>
                {render(i)}
              </DragCard>
            ))}
        </DropColumn>
      ))}
    </div>
  );
  return (
    <DndContext
      sensors={reduced ? [] : sensors}
      onDragEnd={({ active, over }) => {
        if (over && statuses.includes(String(over.id))) onMove(String(active.id), String(over.id));
      }}
    >
      {body}
    </DndContext>
  );
}
