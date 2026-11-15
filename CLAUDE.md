# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Gasolinha is a mobile-first PWA for fuel consumption tracking. Brazilian motorists log refueling events; the app automatically calculates km/L efficiency per vehicle. UI language is Brazilian Portuguese.

## Commands

All commands run from the repo root (where `package.json` lives). Package manager is **pnpm** (version pinned in `packageManager`); don't use npm/yarn — it would create a competing lockfile. Builds of native deps are allowed in `pnpm-workspace.yaml` (`allowBuilds`).

```bash
pnpm install     # Instalar dependências (pnpm é o gerenciador padrão)
pnpm dev         # Start dev server (localhost:3000)
pnpm build       # Production build
pnpm lint        # ESLint (flat config, eslint.config.mjs)
pnpm test        # Testes unitários (node:test), sem infraestrutura
pnpm test:e2e    # Playwright E2E (sobe o dev server sozinho)
```

**Testes, duas camadas:**

- **Unitários** — `node:test` nativo, sem dependência nem runner externo. Arquivos `lib/*.test.ts`, ao lado do fonte. Cobrem só função pura: verificação de webhook, alertas de manutenção, cálculo de km/L, expiração de plano, a fila e o sync de abastecimentos offline (`lib/refuel-sync*.test.ts`, com um cliente Supabase falso), o timeout de identidade de `lib/supabase-result.ts` e os helpers do service worker (`lib/sw.test.ts` carrega `public/sw.js` num `node:vm` com `self`/`caches`/`fetch` falsos). Rodam em menos de um segundo, sem banco, servidor ou segredo. É o que roda em CI.
- **E2E** — Playwright (`e2e/`, config em `playwright.config.ts`). Cobrem fluxo de UI e as regras que vivem no Postgres (RLS e triggers de limite).

O `pnpm test` precisa de duas coisas no script, e as duas são obrigatórias (ver `test/setup.mjs`): `--conditions=react-server`, porque `server-only` lança ao ser importado fora desse contexto, e `--import ./test/setup.mjs`, que resolve o alias `@/` e a extensão dos arquivos — o Node não lê `paths` do tsconfig. Requer Node >= 22.18 (type stripping nativo).

Os testes E2E criam e apagam os próprios usuários no Supabase de **dev** a cada execução, via `SUPABASE_SERVICE_ROLE_KEY` — sem ela o setup falha. O `playwright.config.ts` barra qualquer execução cujo `NEXT_PUBLIC_SUPABASE_URL` não seja o host do projeto de dev (allowlist), porque o `.env.local` não sobrescreve variáveis já exportadas no shell. Isso existe porque os limites de plano são contados do banco por trigger: dados residuais de um run fariam o próximo cair na tela de upsell. Ver `e2e/helpers/admin.ts`. Por isso o E2E **não** roda em CI (`.github/workflows/ci.yml` faz lint + `tsc --noEmit` + unitários).

`e2e/plan-limits-sync.spec.ts` é a guarda do aviso abaixo sobre `lib/plans.ts`: ele confere, plano por plano, que os limites declarados lá batem com os hardcoded nos triggers.

## Architecture

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript 5 · Tailwind CSS 4 · shadcn/ui (base-nova style) · Supabase · Vercel

**Critical:** This is Next.js 16 with breaking changes from earlier versions. Before writing any Next.js-specific code, read the relevant guide in `node_modules/next/dist/docs/`. APIs, conventions, and file structure may differ from training data.

**Data flow:**
```
Browser/PWA → Next.js App Router (mostly client components) → Supabase (Auth + PostgreSQL + RLS)
```

- Client components query Supabase directly via `@supabase/ssr` — no API layer. Row Level Security enforces user data isolation.
- Server-side rendering is reserved for the landing page and sensitive operations.
- No external state manager — React state + Supabase is sufficient.

**Supabase client setup** (`lib/supabase/`):
- `client.ts` — browser client (`createBrowserClient`) for client components
- `server.ts` — server client (`createServerClient` with cookies) for Server Components / Route Handlers
- `middleware.ts` — session refresh middleware, wired through `proxy.ts` at the repo root

**Core data model** (full SQL in `supabase/schema.sql`, requirements in `instructions/PRD.md`):
- `profiles` — auto-created on signup via DB trigger, linked to `auth.users`
- `vehicles` — per user; limit per plan (see below)
- `refuels` — odometer/liters/cost/fuel type; `km_per_liter` calculated from 2nd refuel onward
  - GNV is stored as `fuel_type = 'cng'`; for those rows `liters` holds m³ and `km_per_liter`/`price_per_liter` hold km/m³ and R$/m³. Averages never mix the two units — see `getAvgConsumption` in `lib/refuel-calculations.ts` and the helpers in `lib/fuel-rules.ts`.
- `upgrade_interests` — legacy waitlist, still used while billing is disabled
- `subscriptions` / `payments` / `webhook_events` — billing (§8); client has SELECT only

**Plans & limits:** Four tiers (`free` / `basic` / `pro` / `enterprise`). Limits are per-vehicle for refuels and maintenances:

| Plan | Vehicles | Refuels/vehicle | Maintenances/vehicle |
|---|---|---|---|
| free | 1 | 5 | 0 |
| basic | 2 | 100 | 3 |
| pro | 4 | ilimitado | ilimitado |
| enterprise | ilimitado | ilimitado | ilimitado |

Enforced by **Postgres triggers**, not RLS — see `supabase/schema.sql` §7. The triggers read `public.effective_plan(user_id)`, which downgrades to `free` once `profiles.plan_expires_at` passes. `lib/plans.ts` is the client-side source of truth and **mirrors the SQL limits by hand — keep both in sync.**

**Billing:** Pix via AbacatePay, one charge per cycle (no auto-renewal; Pix Automático is a future feature). Writes go through `lib/supabase/admin.ts` (service role) because the `protect_profile_plan` trigger blocks plan changes from the client. Gated by `NEXT_PUBLIC_BILLING_ENABLED` — see `lib/billing-enabled.ts`.

**PWA:** Service worker registered via `components/service-worker-register.tsx` (client component), served from `public/sw.js`. Web app manifest generated by `app/manifest.ts`.
- **Offline refuels:** a refuel entered without network is saved to an IndexedDB outbox (`lib/refuel-outbox.ts`, indexed by `user_id`), shown as "Pendente" in the history, and synced by `lib/refuel-sync-runner.ts` (via `components/outbox-sync.tsx`) on app open, the `online` event, when the tab becomes visible, and every 45 s while items are pending. The sync loop itself lives in `lib/refuel-sync-loop.ts` (testable in plain Node). Offline, the dashboard and the vehicle page read their localStorage cache through `lib/offline-cache.ts`; `lib/offline-snapshot.ts` serves the refuel form, the cached plan and the dashboard-cache fallback.
- **Page cache:** `public/sw.js` serves navigations network-first and stores only allowlisted pages (`/dashboard`, `/vehicles/**`, no query string) in `PAGES_CACHE`, never redirected responses. It also warms each vehicle's routes plus their `/_next/static` assets on a `WARM_ROUTES` message (`lib/offline-routes.ts`) so the app opens cold with no signal.
- **Logout** clears the screen cache and the SW page cache (`CLEAR_PAGES`) but intentionally keeps the outbox, so offline-typed refuels are not lost; it is scoped by `user_id` and synced when the same account signs in again.
- The E2E suite cannot cover the service worker: the specs cut only Supabase routes with `page.route` and never take navigation offline, and they run against `pnpm dev` (`playwright.config.ts` webServer), whose chunks differ from the production build. The SW does register under `pnpm dev`, but the `public/sw.js` page cache and warming must be checked by hand on `pnpm build && pnpm start`.

## Key Conventions

- **Path alias:** `@/*` maps to the repo root (tsconfig paths)
- **shadcn/ui:** Components in `components/ui/`, added via `pnpm dlx shadcn add <component>`
- **CSS theming:** Custom color tokens in `app/globals.css` (:root and .dark) — primary = Shell red `#DD1D21`, secondary = yellow `#FBBC05`
- **Font:** Inter via `next/font/google`; use `tabular-nums` for all numeric data
- **Icons:** Lucide React
- **Mobile-first:** Design at 375px, enhance for desktop
- **Env vars:** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` required (`.env.local`, gitignored)

## Project Documentation

Specs and design docs live in `instructions/` — do not move them:

- `BRIEF.md` — Executive summary
- `PRD.md` — Full product requirements and DB schema
- `MVP-SCOPE.md` — Feature priority matrix (P0/P1/P2)
- `DESIGN-GUIDELINES.md` — Color palette, typography, component patterns
- `LANDING-PAGE-SPEC.md` — Landing page section-by-section spec

## Regras do Projeto

- Documentação do projeto fica em /instructions — não mover
- Sempre perguntar antes de reorganizar estrutura de pastas
- Seguir as specs em /instructions para decisões de design e features
