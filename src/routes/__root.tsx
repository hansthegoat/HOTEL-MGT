import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/hooks/use-theme";
import { initMonitoring } from "@/lib/monitoring";
import { OfflineBanner } from "@/components/layout/OfflineBanner";
import { Splash } from "@/components/layout/Splash";
import { ErrorPage, NotFoundPage } from "@/components/system/SystemPages";

import appCss from "../styles.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Megalos Charis Inn — Property Management" },
      { name: "description", content: "Front desk, reservations and operations for Megalos Charis Inn hotel and serviced apartments." },
      { property: "og:title", content: "Megalos Charis Inn — Property Management" },
      { property: "og:description", content: "Front desk, reservations and operations for Megalos Charis Inn." },
      { name: "theme-color", content: "#131a2c" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
          ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon-32.png?v=2", type: "image/png", sizes: "32x32" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=2" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GH" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    initMonitoring();
    // Installable app + offline page. Production only, after load, so it never slows first paint.
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      const register = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
      if (document.readyState === "complete") register();
      else window.addEventListener("load", register, { once: true });
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <ThemeProvider>
        <MotionConfig reducedMotion="user">
          <Splash />
          <OfflineBanner />
          <Outlet />
          {/* Sonner's own rise, stacking and swipe-to-dismiss are kept; styles.css adds a 2px
              cross-blur on arrival (transitions.dev toast). On phones it sits above the bottom tab bar. */}
          <Toaster
            position="bottom-right"
            duration={4000}
            mobileOffset={{ bottom: "calc(env(safe-area-inset-bottom) + 72px)" }}
            toastOptions={{
              classNames: {
                toast:
                  "!items-start !gap-3 !rounded-xl !border !border-border !bg-card !px-4 !py-3.5 !text-foreground !shadow-lg !font-sans",
                title: "!text-[14px] !font-semibold !leading-snug",
                description: "!mt-0.5 !text-[13px] !text-muted-foreground",
                icon: "!mt-0.5",
                success: "[&_[data-icon]]:!text-[var(--brand-green-ink)]",
                error: "[&_[data-icon]]:!text-danger",
                warning: "[&_[data-icon]]:!text-warning",
              },
            }}
          />
        </MotionConfig>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
