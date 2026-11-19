import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[14px] font-semibold cursor-pointer select-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97] active:duration-100 disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.12),var(--shadow-xs)] hover:bg-[var(--primary-hover)]",
        accent: "bg-accent text-accent-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.1),var(--shadow-xs)] hover:bg-accent/90",
        destructive: "bg-danger text-accent-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.12),var(--shadow-xs)] hover:bg-danger/90",
        outline: "border border-input bg-card shadow-xs hover:bg-hover hover:border-foreground/20",
        secondary: "bg-hover text-foreground hover:bg-foreground/[0.07]",
        ghost: "text-foreground hover:bg-hover",
        link: "text-[var(--guest)] underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-9 px-3 text-[13px]",
        lg: "h-12 px-6 text-[15px]",
        icon: "h-10 w-10",
        "icon-sm": "h-9 w-9",
      },
    },
    // A link-styled button lines up with the text around it but keeps a full-height tap target
    compoundVariants: [{ variant: "link", className: "px-0" }],
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

/** Press feedback is CSS (scale 0.97 on :active), so it stays smooth while a page is loading. */
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
