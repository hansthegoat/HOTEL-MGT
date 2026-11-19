import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";
import { useSlidingPill } from "@/components/motion/useSlidingPill";

const Tabs = TabsPrimitive.Root;

/** Segmented tab list: one white pill slides under the active tab (transitions.dev "tabs sliding"). */
const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, children, ...props }, forwarded) => {
  const { ref, pillRef } = useSlidingPill<HTMLDivElement>(null);
  const setRefs = React.useCallback(
    (el: HTMLDivElement | null) => {
      ref.current = el;
      if (typeof forwarded === "function") forwarded(el);
      else if (forwarded) forwarded.current = el;
    },
    [forwarded, ref],
  );
  return (
    <TabsPrimitive.List
      ref={setRefs}
      className={cn(
        "relative inline-flex h-11 items-center justify-center gap-0.5 rounded-xl bg-hover p-[3px] text-muted-foreground",
        className,
      )}
      {...props}
    >
      <span ref={pillRef} aria-hidden className="t-tabs-pill rounded-[9px] bg-card shadow-sm ring-1 ring-border/70" />
      {children}
    </TabsPrimitive.List>
  );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "relative z-[1] inline-flex h-full items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-3.5 text-[14px] font-semibold cursor-pointer transition-colors duration-150 ease-out hover:text-foreground disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed data-[state=active]:text-foreground [&_svg]:size-4",
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-3",
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
