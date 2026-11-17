import { useNavigate, Link } from "@tanstack/react-router";
import { LogOut, Moon, Sun, ChevronsUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getStaff, signOut } from "@/lib/auth";
import { useTheme } from "@/hooks/use-theme";
import { cn, initials } from "@/lib/utils";
import { actorId } from "@/lib/configuration";

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-hover text-[11px] font-medium tracking-wide text-foreground",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function UserMenu({
  variant,
  collapsed,
}: {
  variant: "card" | "avatar";
  collapsed?: boolean;
}) {
  const currentUser = getStaff();
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex items-center gap-2.5 rounded-md text-left transition-colors hover:bg-hover",
          variant === "card" ? "w-full p-2" : "p-1",
        )}
        aria-label="Account menu"
      >
        <Avatar name={currentUser.name} />
        {variant === "card" && !collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{currentUser.name}</span>
              <span className="mt-0.5 inline-flex h-[18px] items-center rounded-full border border-accent/20 bg-accent/10 px-1.5 text-[11px] font-medium text-accent">
                {currentUser.role}
              </span>
            </span>
            <ChevronsUpDown className="size-4 text-muted-foreground" strokeWidth={1.5} />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={variant === "card" ? "start" : "end"}
        side={variant === "card" ? "top" : "bottom"}
        className="w-56"
      >
        <DropdownMenuLabel className="font-normal">
          <div className="text-[13px] font-medium">{currentUser.name}</div>
          <div className="text-[12px] text-muted-foreground">{currentUser.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/staff/$id" params={{ id: actorId(currentUser.role) }}>My profile</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={toggle}>
          {theme === "dark" ? <Sun strokeWidth={1.5} /> : <Moon strokeWidth={1.5} />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={async () => {
            await signOut();
            navigate({ to: "/login", replace: true });
          }}
        >
          <LogOut strokeWidth={1.5} /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
