<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- App frame lives in the pathless `_shell` layout route; client-side mock auth (`hms_auth` in localStorage) guards it — replace with Lovable Cloud auth later.
- Mock fetchers live in `src/lib/mock-data.ts` (`api.*`); pages read them via TanStack Query so swapping to real APIs touches only that file.
- Brass is `--accent`; shadcn hover backgrounds use `bg-hover`, never `bg-accent`.
- Operational inventory, cleaning tasks and faults share the mock API snapshot and TanStack Query key; this makes optimistic cross-module updates and calendar inventory impact atomic.
- Role guards and filtered mock reads are client-side scaffolding only; server-side authorization must replace them before production access is enabled.
- Operational boards use dnd-kit with pointer and keyboard sensors; reduced-motion users use status selects instead.
- One page-level visibility-aware clock supplies all task timers; cards never own intervals.
- Finance uses a dedicated mock service behind `api.finance`; commands accept identifiers rather than mutable snapshots so posted amounts and beneficiaries cannot be overwritten by UI saves.
- Finance routes nest beneath the existing shell and a finance Outlet layout; shared finance navigation and role filtering cover every leaf.
- Gateway simulation is isolated in the mock service and posts only validated reference/amount events; replace it with verified server webhooks and authorization in Phase 7 before production.
- Configuration uses a dedicated in-memory versioned mock adapter; permission commands and append-only audit copies are scaffolding, not production security, until server-side authentication and durable storage replace them.
- Financial refund routing reads the effective-dated configuration adapter; posted invoice tax breakdowns remain on their original fixed mock basis until posting-time configuration snapshots are added.
- Guest communications, CRM, demo portal and reports use the dedicated hospitality mock adapter exposed as `api.hospitality`; this keeps all new fetchers replaceable at the existing API boundary.
- A browser-safe event bus links reservation and verified mock payment transitions to notification automation; this avoids UI-granted payment confirmation and duplicate event dispatch.
- Guest portals use explicit predictable demo capabilities only and never represent production access control; replace them with authenticated server-side token validation before enabling real guest data.
- Email previews render Markdown without raw HTML execution; this prevents edited message templates from executing scripts in staff views.
