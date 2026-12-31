<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Gridly

Personal finance tracker for income, expenses, savings, and balances across months and years, built around Spanish employment conventions. Stack: Next.js 16 (App Router), React 19, TypeScript, Drizzle ORM on Neon Postgres, Auth.js (Google), next-intl, Tailwind CSS v4 + shadcn/ui, Recharts, ExcelJS.

## Commands

- `npm run dev` / `npm run build` / `npm run lint`
- `npm test`: unit and source tests (`node --test`, covering `src/**/*.test.ts` and `tests/*.test.mjs`).
- `npm run test:integration`: Neon integration tests in `integration/`; needs a real `DATABASE_URL`.
- `npx drizzle-kit push`: sync `src/db/schema.ts` to the database. Migrations live in `drizzle/`.
- Environment variables are listed in `.env.example`; copy it to `.env`.

## Before you change things

- **Read the feature doc first.** `docs/features/` describes each feature's logic and domain rules (index below). Start there instead of rediscovering behavior from source, and update the doc in the same change when behavior changes.
- **Ask before refactoring.** If a change touches several files structurally, renames a core abstraction, reshapes a data flow, or changes a module's public contract, explain what, why, scope, and risk, then wait for approval. A feature request is not approval for a refactor.
- **Leave tests green.** Run `npm test` after every feature or fix. If anything fails, including tests that look unrelated, fix it in the same change.

## Domain rules

- Each month: savings = totalIncome − totalExpenses; `startingBalance` = previous month's `endingBalance`. Balances also carry over between consecutive years.
- June and December get an `additionalPayslip` (Spanish extra pay) defaulting to `estimatedSalary`; users can override it manually.
- `POST /api/years/[year]/prefill` overwrites all 12 months from the year's config.
- Money is `number` in TypeScript and `numeric` (string) in Postgres. Convert right after reading and right before writing. Default locale formatting is `es-ES` / EUR.
- Financial writes go through the transaction helpers in `src/db/financial-transaction.ts` (see the Atomic Financial Writes doc).

## Code conventions

- **i18n:** Every UI string goes in both `messages/es.json` (write Spanish first; it's the primary language) and `messages/en.json`. No hardcoded copy. Import `Link`/`useRouter` from `@/i18n/routing`, not from Next.
- **In-year routing:** Moving between months, summary, and settings within a year uses `window.history.pushState()` so `YearData` isn't refetched. Build and parse these routes with `src/lib/year-routes.ts`, not ad-hoc regexes.
- **Data access:** Server components query Drizzle directly. Client components call the internal `/api` routes (a few flows use server actions in `src/lib/server/actions/`). Ownership checks live in `src/lib/server/ownership.ts`.

## UI and design

`DESIGN.md` is the authority for layout, typography, color, spacing, elevation, motion, copy, and components: a calm, dense, Stripe-like product UI. Read the relevant sections before UI work and run its Anti-Slop Checklist (section 10) before calling it done. It overrides generic design skills or "be bold/creative" advice.

- Extend primitives in `src/components/ui/` before creating new components.
- Use tokens from `src/app/globals.css` (`bg-card`, `text-muted-foreground`, `bg-primary`…), never hex literals or raw Tailwind palette colors. If a value is missing, add a token.
- Every amount uses the `.finance-number` utility.
- Don't introduce new visual patterns (gradients, glows, eyebrow labels, animations, shadows) unless they make data easier to read; match what the screen already does.
- Check UI changes in the browser preview at desktop width and at 375px.

## Repo housekeeping

- `docs/plans/`, `docs/specs/`, and `docs/superpowers/` are gitignored local notes. Never force-add them.
- Project skills live in `.agents/skills/<name>/SKILL.md`. For Claude Code discovery, add a stub at `.claude/skills/<name>/SKILL.md` with the same `name`/`description` frontmatter whose body just points to the canonical file. Don't duplicate content.
- `CLAUDE.md` and `GEMINI.md` only import this file; edit here.

## Feature docs (`docs/features/`)

- [Year Settings & Setup](docs/features/year-settings.md): year creation, config fields, prefill.
- [Monthly Management](docs/features/monthly-management.md): income, fixed expenses, interest.
- [Month Reconciliation](docs/features/month-reconciliation.md): in-memory end-of-month check of real accounts against Gridly, optional apply.
- [Year Movements](docs/features/year-movements.md): per-month additional expense/income breakdowns.
- [Annual Summary](docs/features/annual-summary.md): KPIs, expected entries, charts, multi-year comparison.
- [Year Wrapped](docs/features/year-wrapped.md): automatic new-year interactive story recap, PNG summary card export, new-year setup CTA, and manual replay.
- [Recurring Expenses](docs/features/recurring-expenses.md): annual templates and monthly copies.
- [Additional Entries](docs/features/additional-entries.md): variable expenses and income.
- [Expense Groups](docs/features/expense-groups.md): named groups of additional expenses.
- [Card Statement Import](docs/features/statement-import.md): AI-assisted upload of PDF/Excel/CSV/Markdown card statements into an editable expense group.
- [Tags](docs/features/tags.md): color-coded tags on ungrouped expenses.
- [Balance & Interest Logic](docs/features/calculations-engine.md): the month-over-month calculation chain.
- [Yearly Carry-over](docs/features/balance-carry-over.md): balance sync across consecutive years.
- [Atomic Financial Writes](docs/features/financial-transactions.md): transactions, per-user serialization, integration tests.
- [Evolution Dashboard](docs/features/evolution-dashboard.md): multi-year analytics.
- [Historical Year Imports](docs/features/historical-year-imports.md): summary-only pre-Gridly years.
- [Data Export](docs/features/data-export.md): Excel workbook generation.
- [Account Deletion](docs/features/account-deletion.md): guarded deletion of a user and their data.
- [Application Security](docs/features/application-security.md): at-rest encryption of auth data, security headers.
- [Passkey App Lock](docs/features/passkey-app-lock.md): optional WebAuthn session lock, inactivity timeout, and step-up verification for critical actions.
- [Internationalization](docs/features/internationalization.md): next-intl setup and routing.
- [Public Routing & SEO](docs/features/public-routing-seo.md): localized 404s, robots, sitemap.
- [App Icons & Metadata](docs/features/app-icons.md): favicon, manifest, iOS icons.
- [Keyboard Shortcuts](docs/features/keyboard-shortcuts.md): shortcut reference and implementation.
- [Help Page](docs/features/help.md): in-app feature reference.
- [MCP Server](docs/features/mcp-server.md): `/api/mcp` endpoint, read/write-scoped personal access tokens, read and write tools.
- [AI Assistant](docs/features/ai-assistant.md): in-app chat over Vercel AI Gateway, in-memory MCP bridge, write preview/confirmation, monthly EUR spend cap.
- [Telegram Assistant](docs/features/telegram-assistant.md): assistant over a Telegram bot with read queries and inline-confirmed writes, account linking from Settings, webhook, encrypted short history.
