# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Gasolinha is a mobile-first PWA for fuel consumption tracking. Brazilian motorists log refueling events; the app automatically calculates km/L efficiency per vehicle.

## Repository Layout

The Next.js application lives in `gasolinha/` (a subdirectory). All `npm` commands must be run from there.

```
gasolinha/          ← Next.js app (run all commands from here)
BRIEF.md            ← Executive summary
PRD.md              ← Full product requirements and DB schema
MVP-SCOPE.md        ← Feature priority matrix (P0/P1/P2)
DESIGN-GUIDELINES.md ← Color palette, typography, component patterns
LANDING-PAGE-SPEC.md ← Landing page section-by-section spec
```

## Commands

```bash
cd gasolinha
npm run dev      # Start dev server
npm run build    # Production build
npm run start    # Start production server
npm run lint     # Run ESLint
```

No test runner is configured yet.

## Architecture

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript 5 · Tailwind CSS 4 · shadcn/ui · Supabase · Vercel

**Critical:** This is Next.js 16 with breaking changes from earlier versions. Before writing any Next.js-specific code, read the relevant guide in `node_modules/next/dist/docs/`. APIs, conventions, and file structure may differ from training data.

**Data flow:**
```
Browser/PWA → Next.js App Router (mostly client components) → Supabase (Auth + PostgreSQL + RLS)
```

- Client components query Supabase directly (no API layer). Row Level Security enforces user data isolation.
- Server-side rendering is reserved for the landing page and sensitive operations.
- No external state manager — React state + Supabase is sufficient.

**Core data model** (defined in `PRD.md`):
- `profiles` — linked to `auth.users`
- `vehicles` — per user; free tier limited to 1
- `refuels` — odometer/liters/value/fuel type; km/L is calculated from the 2nd refuel onward
- `upgrade_interests` — captures users who hit the free tier limit

**Freemium limits:** 1 vehicle, 5 refuels (enforced via RLS + application logic).

## Design System

- **Colors:** Shell-inspired — red `#DD1D21`, yellow `#FBBC05`; neutral scale for backgrounds/text
- **Font:** Inter; `tabular-nums` for all numeric data
- **Components:** shadcn/ui mapped to project tokens (see `DESIGN-GUIDELINES.md`)
- **Icons:** Lucide React
- **Mobile-first:** Design at 375px, enhance for desktop
- **Animations:** Subtle, 150–300 ms


# Regras do Projeto

- Documentação do projeto fica em /instructions — não mover
- Sempre perguntar antes de reorganizar estrutura de pastas
- Seguir as specs em /instructions para decisões de design e features
