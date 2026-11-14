# Abastecimento offline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir abrir o PWA sem sinal, registrar abastecimentos numa fila local que sincroniza sozinha, e consultar histórico/médias offline incluindo os pendentes.

**Architecture:** Lógica pura (ordenação, km/L, limite, classificação de erro, mescla para exibição) em `lib/refuel-sync.ts`, testada com `node:test`. Fila em IndexedDB (`lib/refuel-outbox.ts`) e um sincronizador (`lib/refuel-sync-runner.ts`) disparado por um componente no layout `(app)`. Telas leem o cache existente antes da rede, com identidade offline. O `public/sw.js` passa a guardar as telas do app, na estratégia que o spike (Task 1) validar.

**Tech Stack:** Next.js 16 App Router · React 19 · supabase-js · IndexedDB nativo · Service Worker manual · node:test · Playwright

**Spec:** `docs/superpowers/specs/2026-11-13-offline-refuel-design.md`

## Global Constraints

- Nenhuma dependência nova (abordagem 1 do spec). pnpm, nunca npm/yarn.
- **Nenhuma mudança de banco/migration** no Supabase (dev nem prod).
- UI em PT-BR; nomes de colunas/valores em inglês (`status: "pending" | "rejected"`).
- Antes de mexer em código específico do Next (SW + rotas, `router`), ler o guia relevante em `node_modules/next/dist/docs/`.
- Números com `tabular-nums`; seguir `instructions/DESIGN-GUIDELINES.md` para selos/toasts.
- Escopo: só abastecimento (criar offline + consultar). Editar/apagar sincronizados, manutenção e veículo seguem exigindo rede.
- Commits: **só com ordem explícita do usuário**. Ao fim de cada task, sugerir mensagem em inglês (Conventional Commits) em vez de commitar.
- Background Sync do Android fica **fora** (não é barato: o SW precisaria do token do Supabase). Sync = evento `online`, abertura do app, retorno de foco.

## Decisão de implementação que refina o spec

Spec §2 dizia "identidade offline via `auth.getSession()`". Com o token vencido, o `getSession()` tenta refresh na rede e pode devolver sessão nula offline. Em vez disso: guardar o id do último usuário confirmado online (`gasolinha:cache:last-user`) e usá-lo só quando `getCurrentUser` lança `LoadError`. Está sob o prefixo `gasolinha:cache:`, então o logout já limpa.

## Review Focus

1. **Item já inserido, mas o app fechou antes de tirá-lo da fila** → reenvio não pode duplicar nem virar "conflito de hodômetro". Coberto na Task 2 (`decideBeforeInsert` ignora o próprio id) e na Task 4 (23505 = sucesso).
2. **Plano vence durante a viagem** → checagem offline usa `plan_expires_at` guardado contra a data atual. Task 2 (`offlineLimitReached`).
3. **Modo "km parcial" offline com outro pendente antes** → hodômetro base = maior entre servidor e pendentes do veículo. Task 2 (`latestKnownOdometer`).
4. **Pendentes digitados fora de ordem / GNV** → sync em ordem crescente de hodômetro; médias de m³ separadas. Task 2 (`orderForSync`, `mergeForDisplay` com `cng`).
5. **Outro usuário loga no mesmo aparelho** → fila filtrada por `user_id`, logout limpa a fila. Task 2 (`orderForSync` filtra) e Task 4 (`clearOutbox` no logout).

---

### Task 1: Spike descartável — abrir rotas do App Router pelo cache do SW

**Objetivo:** responder, com o build de produção, três perguntas que decidem a Task 7:
(a) HTML de `/vehicles/[id]/refuel/new` guardado pelo SW abre a frio offline e hidrata?
(b) Navegação client-side (`<Link>`/`router.push`) offline: quando o fetch RSC falha, o Next 16 cai para navegação de documento (que o SW atende com o HTML guardado)? Ou é preciso guardar respostas RSC (header `RSC: 1` / query `_rsc`)?
(c) Respostas de rota protegida que redirecionam para `/login` (`response.redirected`) precisam ser excluídas do cache?

**Files:** `public/sw.js` (só no spike — descartar ao final)

- [ ] **Step 1:** `pnpm install`; ler em `node_modules/next/dist/docs/` o que houver sobre navegação, prefetch e RSC.
- [ ] **Step 2:** Criar WIP commit/branch local `spike/offline-nav` (não usar `git stash` sem tag — ver regras do worktree). No `navigationHandler` do `sw.js`: em resposta ok e não redirecionada, `cache.put` num `gasolinha-pages-spike`; no catch, `cache.match(request, { ignoreSearch: true })` antes do `/offline`.
- [ ] **Step 3:** `pnpm build && pnpm start`. Logar no Chrome, visitar `/dashboard`, `/vehicles/<id>`, `/vehicles/<id>/refuel/new`. DevTools → Network offline. Recarregar a frio cada rota; clicar nos links entre elas; testar `router.push` (voltar do formulário).
- [ ] **Step 4:** Repetir (a) no iPhone com o PWA instalado, apontando para o deploy de preview da branch do spike, em modo avião.
- [ ] **Step 5:** Escrever "## Resultado do spike" no spec com respostas (a)(b)(c) e a estratégia escolhida: **HTML-only** (se (b) cair para documento) ou **HTML + RSC**. Se (a) falhar: **parar e voltar ao usuário** com os achados (plano B do spec: rota única de registro offline).
- [ ] **Step 6:** Descartar o código do spike (`git checkout` do `sw.js`, apagar a branch). Só o texto no spec fica.

---

### Task 2: Lógica pura da fila (`lib/refuel-sync.ts`)

**Files:**
- Create: `lib/refuel-sync.ts`
- Test: `lib/refuel-sync.test.ts` (estilo de `lib/refuel-calculations.test.ts`: `describe`/`test`, nomes em PT-BR)

**Interfaces:**
- Consumes: `calculateDerivedFields` (`lib/refuel-calculations.ts`), `getEffectivePlan`, `PLANS`, `isUnlimited`, `Plan` (`lib/plans.ts`).
- Produces:
  ```ts
  export type PendingRefuel = {
    id: string; user_id: string; vehicle_id: string;
    odometer: number; liters: number; total_cost: number;
    fuel_type: string; notes: string | null; date: string; // YYYY-MM-DD
    created_at: string; // ISO
    status: "pending" | "rejected";
    error: "refuel_limit_reached" | "odometer_conflict" | "unknown" | null;
  };
  export type CachedPlan = { plan: string | null; plan_expires_at: string | null };
  export function orderForSync(items: PendingRefuel[], userId: string): PendingRefuel[];
  export function latestKnownOdometer(serverOdometers: number[], pending: PendingRefuel[], vehicleId: string): number | null;
  export function offlineLimitReached(cached: CachedPlan, serverCount: number, pendingCount: number): boolean; // vencimento via getEffectivePlan (usa Date.now())
  export function decideBeforeInsert(item: PendingRefuel, prevOdometerExcludingSelf: number | null): "insert" | "odometer_conflict";
  export function buildInsertRow(item: PendingRefuel, prevOdometer: number | null): Record<string, unknown>; // colunas de refuels, inclui id
  export type SyncOutcome = "ok" | "duplicate" | "limit" | "network" | "other";
  export function classifyInsertResult(res: { status: number; error: { code?: string; message?: string } | null }): SyncOutcome;
  export type DisplayRefuel<R> = (R | (PendingRefuel & { km_driven: number | null; km_per_liter: number | null; price_per_liter: number })) & { pendingStatus?: "pending" | "rejected" };
  export function mergeForDisplay<R extends { odometer: number | string; date: string; created_at: string }>(server: R[], pending: PendingRefuel[], vehicleId: string): DisplayRefuel<R>[];
  ```

- [ ] **Step 1: Testes que falham**, em `lib/refuel-sync.test.ts`:
  - `orderForSync`: descarta itens de outro `user_id` e com `status: "rejected"`; ordena por `vehicle_id` e depois `odometer` crescente (entrada `[12000, 11500]` → `[11500, 12000]`).
  - `latestKnownOdometer([10000, 10400], [pendente 10900 do veículo A, pendente 20000 do veículo B], "A")` → `10900`; sem nada → `null`.
  - `offlineLimitReached({ plan: "free", plan_expires_at: null }, 4, 1)` → `true`; `(…, 4, 0)` → `false`; `({ plan: "basic", plan_expires_at: "2000-01-01T00:00:00Z" }, 6, 0)` → `true` (venceu → free, limite 5); `{ plan: "pro" }` com 500 → `false`.
  - `decideBeforeInsert(item 10500, 10400)` → `"insert"`; `(item 10500, 10500)` → `"odometer_conflict"`; `(item, null)` → `"insert"`.
  - `buildInsertRow(item 10400, 40 L, R$ 240, prev 10000)` → inclui `id: item.id`, `km_driven: 400`, `km_per_liter: 10`, `price_per_liter: 6`; não inclui `status`/`error`/`created_at`.
  - `classifyInsertResult`: `{status:201,error:null}` → `"ok"`; `code "23505"` → `"duplicate"`; `message` contendo `refuel_limit_reached` → `"limit"`; `status 0` → `"network"`; outro → `"other"`.
  - `mergeForDisplay`: servidor `[10000 (2026-11-01)]` + pendentes `[10800, 10400]` (40 L cada) → pendentes com `km_per_liter` 10 e 10, `pendingStatus: "pending"`; resultado em `date` desc, `created_at` desc; pendente `cng` mantém `fuel_type: "cng"` e `getAvgConsumption(resultado)` separa `perCubicMeter`.
- [ ] **Step 2:** `pnpm test` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `lib/refuel-sync.ts`. `mergeForDisplay` calcula o km dos pendentes em cadeia crescente, com base no maior hodômetro anterior (servidor ou pendente anterior), via `calculateDerivedFields`. `offlineLimitReached` usa `getEffectivePlan(cached.plan, cached.plan_expires_at)` (`lib/plans.ts:160`).
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Sugerir commit: `feat(offline): add pure refuel outbox sync logic`.

---

### Task 3: Identidade e caches legíveis offline

**Files:**
- Modify: `lib/supabase-result.ts` (nova função), `app/(app)/layout.tsx` (grava `last-user` e plano), `app/(app)/dashboard/page.tsx`, `app/(app)/vehicles/[id]/page.tsx`
- Create: `lib/offline-snapshot.ts`, `lib/offline-snapshot.test.ts`
- Test E2E: `e2e/offline-refuel.spec.ts` (novo); usuário dedicado `offline` (free, 1 veículo, 0 refuels) em `e2e/setup/users.setup.ts`, seguindo `createTestUser`/`seedVehicle` de `e2e/helpers/admin.ts`, com `deleteRefuels` no `afterEach`

**Interfaces:**
- Produces:
  ```ts
  // lib/supabase-result.ts
  export const LAST_USER_KEY = "gasolinha:cache:last-user";
  export async function getCurrentUserOrOffline(supabase): Promise<{ id: string; offline: boolean } | null>;
  // online: getCurrentUser + grava LAST_USER_KEY; LoadError + LAST_USER_KEY presente → { id, offline: true }; sem ele → relança.
  // lib/offline-snapshot.ts
  export const planCacheKey = (userId: string) => `gasolinha:cache:plan:${userId}`;
  export type VehicleSnapshot = { vehicle: { id: string; model: string; nickname: string | null; type: string; fuel_types: string[] }; serverOdometers: number[]; serverCount: number };
  export function snapshotFromCaches(vehicleCache: unknown, dashboardCache: unknown, vehicleId: string): VehicleSnapshot | null; // pura
  export function readVehicleSnapshot(userId: string, vehicleId: string): VehicleSnapshot | null; // usa readCache nas chaves existentes
  export function readCachedPlan(userId: string): CachedPlan | null;
  ```

- [ ] **Step 1:** Testes unitários de `snapshotFromCaches`: usa o cache do veículo (`{vehicle, refuels}`) quando existe; senão, acha o veículo no cache do dashboard (`Vehicle[]` com `refuels`); id ausente nos dois → `null`; `serverCount` = nº de refuels.
- [ ] **Step 2:** `pnpm test` → FAIL; implementar; → PASS.
- [ ] **Step 3:** `getCurrentUserOrOffline`. No layout, depois do perfil carregado online: `writeCache(planCacheKey(user.id), { plan, plan_expires_at })` (valores crus, não o efetivo — o vencimento é reavaliado offline).
- [ ] **Step 4:** Dashboard e tela do veículo trocam `getCurrentUser` por `getCurrentUserOrOffline` e mantêm o fluxo atual (cache na tela, rede por cima). Com `offline: true`, não buscar a rede e não mostrar `LoadErrorState` se houver cache. Formulário de abastecimento fica para a Task 5.
- [ ] **Step 5: E2E** em `e2e/offline-refuel.spec.ts`: abrir o dashboard online; bloquear `**/rest/v1/**` e `**/auth/v1/**` com `route.abort("failed")` (padrão de `e2e/network-failure.spec.ts`); recarregar; o veículo continua visível e não aparece "Não foi possível carregar".
- [ ] **Step 6:** `pnpm test`, `pnpm lint`, `pnpm test:e2e e2e/offline-refuel.spec.ts` → PASS. Sugerir commit: `feat(offline): read cached data when Supabase is unreachable`.

---

### Task 4: Fila IndexedDB + sincronizador + gatilhos

**Files:**
- Create: `lib/refuel-outbox.ts`, `lib/refuel-sync-runner.ts`, `components/outbox-sync.tsx`
- Modify: `app/(app)/layout.tsx` (monta `<OutboxSync />`; o logout chama `clearOutbox()`), `components/offline-indicator.tsx`

**Interfaces:**
- Consumes: Task 2 inteira; `getCurrentUserOrOffline` (Task 3).
- Produces:
  ```ts
  // lib/refuel-outbox.ts — DB "gasolinha", store "refuel_outbox", keyPath "id", índice "user_id"
  export const OUTBOX_CHANGED_EVENT = "gasolinha:outbox-changed"; // disparado em window a cada escrita
  export async function addPending(item: PendingRefuel): Promise<void>;
  export async function listPending(userId: string): Promise<PendingRefuel[]>;
  export async function markRejected(id: string, error: PendingRefuel["error"]): Promise<void>;
  export async function removePending(id: string): Promise<void>;
  export async function clearOutbox(): Promise<void>;
  export function usePendingRefuels(userId: string | null, vehicleId?: string): PendingRefuel[]; // relê no OUTBOX_CHANGED_EVENT
  // lib/refuel-sync-runner.ts
  export async function syncOutbox(supabase, userId: string): Promise<{ synced: number; rejected: number; stoppedByNetwork: boolean }>;
  ```

- [ ] **Step 1:** `refuel-outbox.ts`: wrapper fino sobre `indexedDB.open` com promises, sem dependência. Toda função tolera `indexedDB` ausente (SSR) devolvendo vazio/no-op.
- [ ] **Step 2:** `syncOutbox`, para cada item de `orderForSync(await listPending(userId), userId)`:
  1. busca o maior `odometer` do veículo com `.neq("id", item.id)` (status 0 → para tudo, `stoppedByNetwork: true`);
  2. `decideBeforeInsert` → conflito: `markRejected(id, "odometer_conflict")`;
  3. `insert(buildInsertRow(item, prev))` → `classifyInsertResult`: `ok`/`duplicate` → `removePending`; `limit` → `markRejected(id, "refuel_limit_reached")`; `network` → para; `other` → `markRejected(id, "unknown")`.

  Trava de módulo: uma chamada em andamento devolve a mesma promise.
- [ ] **Step 3:** `components/outbox-sync.tsx` (client):
  - Roda `syncOutbox` ao montar, no evento `online` e em `visibilitychange` → visible.
  - Chama `navigator.storage?.persist?.()` uma vez.
  - Mostra toast `sonner`: "N abastecimento(s) sincronizado(s)" quando `synced > 0`, e "N abastecimento(s) não puderam ser enviados" quando `rejected > 0`.
  - Depois de sincronizar, limpa as chaves `gasolinha:cache:vehicle:*` afetadas, ou só deixa a próxima leitura online sobrescrever. Escolher a segunda: menos código, e o cache é reescrito no próximo load online.
- [ ] **Step 4:** `OfflineIndicator` usa `usePendingRefuels`. Offline com pendentes: "Você está offline. N abastecimento(s) aguardando envio." Online com pendentes: "Enviando N abastecimento(s)…". Precisa do userId: ler `LAST_USER_KEY` via `readCache`.
- [ ] **Step 5:** `pnpm lint` e `pnpm exec tsc --noEmit` → limpos. (Fluxo coberto por E2E na Task 5.) Sugerir commit: `feat(offline): add IndexedDB refuel outbox and sync runner`.

---

### Task 5: Formulário de abastecimento offline

**Files:**
- Modify: `app/(app)/vehicles/[id]/refuel/new/page.tsx`
- Test: `e2e/offline-refuel.spec.ts`

**Interfaces:**
- Consumes: `getCurrentUserOrOffline`, `readVehicleSnapshot`, `readCachedPlan` (Task 3); `addPending`, `listPending` (Task 4); `latestKnownOdometer`, `offlineLimitReached` (Task 2).

- [ ] **Step 1: E2E que falham.**
  - (a) Online, abrir o formulário. Bloquear Supabase. Preencher e enviar. Espera:
    - toast "Salvo offline — será enviado quando houver internet";
    - URL `/vehicles/<id>`;
    - linha com selo "Pendente".
  - (b) Desbloquear Supabase e disparar `window.dispatchEvent(new Event("online"))`. Espera: o selo some e, via admin client, existe 1 refuel com o mesmo `id`.
  - (c) Dois envios offline seguidos (o 2º em "km parcial"). Após o sync, o 2º tem `km_driven` igual ao parcial digitado.
  - (d) Abrir o formulário a frio com Supabase bloqueado, depois de uma visita online ao veículo. Espera: formulário renderiza, sem `LoadErrorState`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** No `fetchData`, quando `getCurrentUserOrOffline` voltar `offline: true` ou as consultas lançarem `LoadError`, montar o estado a partir dos dados locais:
  - `readVehicleSnapshot` mais `listPending` do veículo;
  - `previousRefuel` = `latestKnownOdometer`;
  - limite = `offlineLimitReached`.
  - Sem snapshot, manter o `LoadErrorState` atual.

  Online, `previousRefuel` também passa a considerar os pendentes. No `handleSubmit`:
  - offline, ou `getCurrentUser`/count/insert com `isNetworkFailure`: `addPending` com `id: crypto.randomUUID()`, toast e `router.push` para o veículo;
  - insert online gera `id` no cliente também, para o caminho ser um só.
- [ ] **Step 4:** Rodar E2E → PASS. Rodar também `e2e/refuel.spec.ts`, `e2e/network-failure.spec.ts` e `e2e/free-limit.spec.ts` (sem regressão). Atenção: o teste de `network-failure` que espera `SUBMIT_OFFLINE_MESSAGE` no envio muda de comportamento. Atualizá-lo para o novo fluxo (salvo offline), já que essa é a mudança pedida.
- [ ] **Step 5:** Sugerir commit: `feat(offline): queue refuels when offline from the refuel form`.

---

### Task 6: Histórico e dashboard com pendentes

**Files:**
- Modify: `app/(app)/vehicles/[id]/page.tsx`, `app/(app)/dashboard/page.tsx`
- Test: `e2e/offline-refuel.spec.ts`

**Interfaces:**
- Consumes: `mergeForDisplay`, `usePendingRefuels`, `removePending`.

- [ ] **Step 1: E2E que falham.**
  - (a) Com pendente: a média do veículo no dashboard e na tela do veículo já considera o km/L do pendente.
  - (b) Botão "Descartar" num pendente remove a linha.
  - (c) Rejeição por limite: semear 4 refuels (`seedRefuels`), enfileirar 1 offline, semear +1 via admin (servidor chega a 5), desbloquear e sincronizar. Espera: selo "Não sincronizado", link "Fazer upgrade" (`/assinatura`) e "Descartar".
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Tela do veículo:
  - `refuels` exibidos = `mergeForDisplay(refuels, pendentes, vehicleId)`, alimentando lista, `getAvgConsumption` e o resumo de seleção.
  - Linhas com `pendingStatus` são renderizadas **sem** `SwipeableRow`, com selo "Pendente"/"Não sincronizado" e botão "Descartar". Rejeitado por limite: link "Fazer upgrade". Rejeitado por `odometer_conflict`: texto "Hodômetro menor que um registro já salvo".
  - O índice usado por `getRecalculationAfterDelete` precisa ignorar pendentes: passar só os do servidor.
- [ ] **Step 4:** Dashboard: mesclar os pendentes de cada veículo antes de calcular as médias do card.
- [ ] **Step 5:** Rodar E2E → PASS. Sugerir commit: `feat(offline): show pending refuels in history and averages`.

---

### Task 7: Service worker — abrir o app a frio offline

**Files:**
- Modify: `public/sw.js`, `app/(app)/dashboard/page.tsx` (dispara aquecimento), `app/(app)/layout.tsx` (logout limpa páginas)
- Create: `lib/offline-routes.ts`

**Interfaces:**
- Produces: `export function warmOfflineRoutes(vehicleIds: string[]): void` (posta `{ type: "WARM_ROUTES", urls }` para `navigator.serviceWorker.controller`) e `export function clearOfflinePages(): void` (`{ type: "CLEAR_PAGES" }`).

- [ ] **Step 1:** Aplicar a estratégia registrada no "Resultado do spike" (Task 1):
  - `CACHE_VERSION = "v2"` e novo `PAGES_CACHE`.
  - Navegação: network-first; guarda respostas `ok && !redirected` de mesma origem. No catch, `match(request, { ignoreSearch: true })`, depois `/offline`.
  - Se o spike pediu RSC: mesma lógica para requests com header `RSC: 1`, com a chave normalizada sem `_rsc`.
  - Handler `message`:
    - `WARM_ROUTES`: `fetch(url, { credentials: "same-origin" })` e guarda se `ok && !redirected`.
    - `CLEAR_PAGES`: apaga `PAGES_CACHE`.
  - Supabase continua sem cache.
- [ ] **Step 2:** Dashboard, após carregar online: `warmOfflineRoutes(vehicles.map(v => v.id))`, que aquece `/dashboard`, `/vehicles/<id>` e `/vehicles/<id>/refuel/new`. Logout: `clearOfflinePages()` junto com `clearCache` e `clearOutbox`.
- [ ] **Step 3: Verificação manual** (o E2E roda em `pnpm dev`, onde o SW não é confiável):
  - `pnpm build && pnpm start`. Logar e abrir só o dashboard. DevTools offline. Abrir a frio `/vehicles/<id>/refuel/new` (nunca visitado diretamente, só aquecido).
  - Registrar 2 abastecimentos e navegar até o veículo. Voltar online e conferir o toast de sincronizados.
  - Logout: o cache `gasolinha-pages-v2` fica vazio (DevTools → Application).
- [ ] **Step 4:** Mesmo roteiro no iPhone (modo avião, PWA instalado a partir do preview) e no Android.
- [ ] **Step 5:** Sugerir commit: `feat(pwa): cache app routes for cold offline start`.

---

### Task 8: Verificação final

- [ ] `pnpm test` → todos PASS.
- [ ] `pnpm lint` e `pnpm exec tsc --noEmit` → limpos.
- [ ] `pnpm test:e2e` (suíte inteira) → PASS.
- [ ] Atualizar `CLAUDE.md`, seção PWA: uma linha sobre a fila offline (`lib/refuel-outbox.ts`) e o cache de páginas do SW.
- [ ] Confirmar que nada em `supabase/` mudou (`git diff --stat supabase/` vazio).
