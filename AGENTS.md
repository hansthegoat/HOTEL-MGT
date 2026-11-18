# Megalos Charis Inn staff app: working rules

- Build from `PRODUCT.md` (what to build) and `DESIGN.md` (how it looks and reads). If the two disagree with the code, the documents win unless the owner says otherwise.
- Real data is Supabase, reached through `src/lib/api/*` and `src/lib/supabase.ts`. Screens listed in `NOT_YET_BUILT` (`src/lib/operations.ts`) show the shared "not built yet" placeholder and stay out of the menu until built.
- Database changes are SQL scripts in `docs/database/`. They are applied only after the owner approves, and are tested first in a dry run that is rolled back. Do not run SQL against the live database on your own.
- Money moves only through server functions (database functions or edge functions). The browser never writes payment, folio or balance rows directly.
- No deletes. Records are cancelled, voided or reversed, never removed.
- Never rewrite pushed git history (no force push, no rebase or amend of pushed commits).
- Keep secrets out of the repo. Use `.env.local` (see `.env.example`) and the hosting provider's environment settings.
- The Supabase project ref is `splpjwumqtfwsvdlgauo`. The other Supabase project in the same account must never be touched.
- Before you finish a change: `npx tsc --noEmit`, `npx vitest run` and `npx vite build --mode development` must all pass.
