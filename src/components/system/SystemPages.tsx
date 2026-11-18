import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";
import { reportError } from "@/lib/monitoring";
import type { landingFor } from "@/lib/operations";
import { SystemPage, systemPrimary, systemQuiet } from "./SystemPage";

/** Short, stable code a manager can read out: same error, same code. Never shows the stack. */
export function errorCode(error: unknown): string {
  const text = error instanceof Error ? `${error.name}:${error.message}` : String(error);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return `MCI-${(h >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(0, 6)}`;
}

export function NotFoundPage() {
  return (
    <SystemPage
      title="We can't find that page"
      actions={
        <Link to="/" className={systemPrimary}>
          Go to my home page
        </Link>
      }
    >
      The link may be old, or the address may have a typing mistake.
    </SystemPage>
  );
}

export function ErrorPage({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => {
    reportError(error);
  }, [error]);
  return (
    <SystemPage
      title="Something went wrong"
      code={errorCode(error)}
      actions={
        <>
          <button
            type="button"
            className={systemPrimary}
            onClick={() => {
              router.invalidate();
              reset();
            }}
          >
            Try again
          </button>
          <a href="/" className={systemQuiet}>
            Go home
          </a>
        </>
      }
    >
      Try again. If it keeps happening, tell your manager.
    </SystemPage>
  );
}

export function AccessDeniedPage({ roles, homeTo }: { roles: string; homeTo: ReturnType<typeof landingFor> }) {
  return (
    <SystemPage
      inline
      title={roles ? `This page is for ${roles} only` : "This page is not for your role"}
      actions={
        <Link to={homeTo} className={systemPrimary}>
          Go to my home page
        </Link>
      }
    >
      If you need it, ask your manager.
    </SystemPage>
  );
}
