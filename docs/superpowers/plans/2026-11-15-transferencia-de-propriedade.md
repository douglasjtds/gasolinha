# Transferência de propriedade de veículo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O vendedor gera um código; o comprador aceita e recebe uma cópia do veículo com o histórico escolhido, marcada como herdada. O vendedor fica com o veículo "vendido", só leitura.

**Architecture:** Tabela `vehicle_transfers` + colunas de origem em `vehicles`/`refuels`/`maintenances`. A cópia das linhas acontece numa função SQL transacional (`accept_vehicle_transfer`) chamada por route handler com service role. Os anexos são copiados no Storage pelo handler depois da função. Triggers garantem só leitura, impedem que o cliente forje `inherited_from_transfer_id` e excluem herdados da contagem de limite.

**Tech Stack:** Next.js 16 App Router (route handlers), Supabase (Postgres, RLS, Storage), `node:test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-15-transferencia-de-propriedade-design.md`

## Global Constraints

- Banco em inglês (colunas/valores); UI em PT-BR.
- pnpm, nunca npm/yarn. `pnpm test` (unitários `lib/*.test.ts`), `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test:e2e` (Supabase de **dev**).
- Antes de escrever route handler/página Next 16, ler o guia correspondente em `node_modules/next/dist/docs/` (params e `searchParams` são `Promise`).
- `lib/supabase/admin.ts` só em código de servidor.
- Código de transferência válido por **7 dias**; no máximo uma transferência `pending` por veículo.
- Padrões do diálogo do vendedor: manutenções ✔, abastecimentos ✔, valores ✘, observações ✘, anexos ✘.
- Registros herdados não contam no limite de plano (nem no trigger, nem em `lib/plans.ts`/telas). O veículo recebido conta no limite de veículos.
- Recurso disponível em todos os planos.
- **Commits:** nunca commitar sem ordem explícita do usuário. No fim de cada task, **sugerir** a mensagem (inglês, Conventional Commits) em vez de rodar `git commit`.
- Migration de prod é manual: lembrar o usuário de rodar o SQL no projeto de prod antes do merge dev→main.

## Review Focus

1. **Cliente forja `inherited_from_transfer_id` num INSERT/UPDATE** para fugir do limite → deve ser rejeitado pelo banco (teste na Task 2).
2. **Comprador = vendedor, código expirado/cancelado/já aceito, ou dois aceites simultâneos** → só um aceite vence; os outros recebem erro claro (Task 2 + Task 3).
3. **Comprador Grátis (limite 0 de manutenção) herda manutenções** → a inserção herdada não pode disparar `maintenance_limit_reached`, e a seção de manutenção precisa aparecer (Task 2 + Task 6).
4. **Lembrete de manutenção herdada**: editar o alvo do lembrete ou marcar como feito numa linha herdada precisa funcionar (UPDATE só de `reminders` é permitido) (Task 2).
5. **Usuário deslogado abre o link** → login (senha ou Google) volta para `/transferir/<code>`, sem open redirect para outro host (Task 4).

---

### Task 1: Funções puras de transferência

**Files:**
- Create: `lib/vehicle-transfer.ts`
- Test: `lib/vehicle-transfer.test.ts`

**Interfaces:**
- Produces:
  - `type TransferOptions = { includeRefuels: boolean; includeMaintenances: boolean; includeCosts: boolean; includeNotes: boolean; includeAttachments: boolean }`
  - `const DEFAULT_TRANSFER_OPTIONS: TransferOptions` (true, true, false, false, false)
  - `const TRANSFER_TTL_DAYS = 7`
  - `const TRANSFER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"` (sem 0/O/1/I), `TRANSFER_CODE_LENGTH = 8`
  - `generateTransferCode(): string`: usa `crypto.getRandomValues`.
  - `normalizeTransferCode(raw: string): string | null`: uppercase, trim, remove espaços/hífens; `null` se o tamanho ou o alfabeto não baterem.
  - `parseTransferOptions(body: unknown): TransferOptions | null`: aceita só booleanos; campo ausente → default; algo não booleano → `null`; `includeRefuels` e `includeMaintenances` ambos false → `null`; `includeAttachments` sem `includeMaintenances` → força false.
  - `type TransferStatus = "pending" | "accepted" | "cancelled" | "expired"`
  - `effectiveTransferStatus(t: { status: TransferStatus; expires_at: string }, now?: Date): TransferStatus`: `pending` com `expires_at <= now` → `expired`.
  - `isInherited(row: { inherited_from_transfer_id?: string | null }): boolean`
  - `ownRecords<T extends { inherited_from_transfer_id?: string | null }>(rows: T[]): T[]`
  - `formatTransferCode(code: string): string`: `"ABCD-EFGH"` para exibição.

- [ ] **Step 1: Escrever os testes que falham** (`node:test` + `assert/strict`, no estilo de `lib/plans.test.ts`):
  - `generateTransferCode` → 8 caracteres, todos em `TRANSFER_CODE_ALPHABET`; 200 chamadas → todos distintos.
  - `normalizeTransferCode(" abcd-efgh ")` → `"ABCDEFGH"`; `"ABCD"` → `null`; `"ABCDEFG0"` → `null` (0 fora do alfabeto).
  - `parseTransferOptions({})` → igual a `DEFAULT_TRANSFER_OPTIONS`; `{ includeCosts: "yes" }` → `null`; `{ includeRefuels: false, includeMaintenances: false }` → `null`; `{ includeMaintenances: false, includeAttachments: true }` → `includeAttachments === false`; `null`/array → `null`.
  - `effectiveTransferStatus({status:"pending", expires_at:"2026-01-01T00:00:00Z"}, new Date("2026-01-02"))` → `"expired"`; status `accepted` com data passada → `"accepted"`.
  - `ownRecords([{inherited_from_transfer_id:null},{inherited_from_transfer_id:"x"},{}])` → tamanho 2.
  - `formatTransferCode("ABCDEFGH")` → `"ABCD-EFGH"`.
- [ ] **Step 2:** `pnpm test`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `lib/vehicle-transfer.ts` (sem `server-only`, porque é usado no cliente também).
- [ ] **Step 4:** `pnpm test`. Esperado: PASS.
- [ ] **Step 5:** Sugerir commit: `feat(transfer): add pure helpers for vehicle transfer codes and options`

---

### Task 2: Schema — tabela, colunas, triggers e função de aceite

**Files:**
- Create: `supabase/migrations/add_vehicle_transfers.sql`
- Modify: `supabase/schema.sql` (nova seção §10 e ajustes em §2, §3, §5 e §7)
- Modify: `e2e/helpers/admin.ts` (helpers `seedMaintenance`, `signInAs(user): SupabaseClient` com anon key)
- Test: `e2e/vehicle-transfer-db.spec.ts`

**Interfaces:**
- Produces (SQL):
  - Tabela `public.vehicle_transfers(id uuid pk, vehicle_id uuid not null references vehicles on delete cascade, from_user_id uuid not null references profiles on delete cascade, to_user_id uuid references profiles on delete set null, code text not null unique, include_refuels/include_maintenances/include_costs/include_notes/include_attachments boolean not null, status text not null default 'pending' check in ('pending','accepted','cancelled','expired'), expires_at timestamptz not null, accepted_at timestamptz, new_vehicle_id uuid, created_at timestamptz default now())`.
    - Índice único parcial: `(vehicle_id) WHERE status = 'pending'`.
    - RLS: só policy de SELECT para `auth.uid() = from_user_id`. Sem policy de escrita (escritas pelo service role).
  - `vehicles.sold_at timestamptz`, `vehicles.transferred_from_vehicle_id uuid` (sem FK).
  - `refuels.inherited_from_transfer_id` e `maintenances.inherited_from_transfer_id uuid references vehicle_transfers(id) on delete set null`.
  - `check_refuel_limit` / `check_maintenance_limit`: `RETURN NEW` logo no início se `NEW.inherited_from_transfer_id IS NOT NULL`, e contagem com `AND inherited_from_transfer_id IS NULL`.
  - Trigger `protect_transferred_records` (BEFORE INSERT OR UPDATE OR DELETE em `refuels` e `maintenances`). Vale **só quando `auth.role() = 'authenticated'`**: service role e o cascade do `auth.admin.deleteUser` passam livres.
    - INSERT com `inherited_from_transfer_id` não nulo → `transfer_field_forbidden`.
    - Linha cujo veículo tem `sold_at` não nulo → `vehicle_sold_read_only` (INSERT/UPDATE/DELETE).
    - UPDATE/DELETE de linha com `OLD.inherited_from_transfer_id` não nulo → `inherited_read_only`. **Exceção:** em `maintenances`, um UPDATE que só muda `reminders` passa (comparar `NEW` e `OLD` com `reminders` igualado).
    - UPDATE que muda `inherited_from_transfer_id` → `transfer_field_forbidden`.
  - Trigger `protect_vehicle_transfer_fields` (BEFORE INSERT OR UPDATE OR DELETE em `vehicles`, só `authenticated`): mudar/definir `sold_at` ou `transferred_from_vehicle_id` → `transfer_field_forbidden`; UPDATE/DELETE de veículo com `OLD.sold_at` não nulo → `vehicle_sold_read_only`.
  - Função `public.accept_vehicle_transfer(p_code text, p_buyer_id uuid) RETURNS jsonb`, `SECURITY DEFINER SET search_path = ''`, `REVOKE EXECUTE ... FROM public, anon, authenticated; GRANT ... TO service_role`. Passos:
    1. `SELECT ... FOR UPDATE` da transferência por `code`. Erros (`RAISE EXCEPTION '<code>' USING ERRCODE='P0001'`): inexistente → `transfer_not_found`; status ≠ pending → `transfer_not_pending`; `expires_at <= now()` → marca `expired` e lança `transfer_expired`; `from_user_id = p_buyer_id` → `transfer_self`.
    2. Veículo de origem precisa existir, estar ativo e ter `sold_at IS NULL`; senão, `transfer_vehicle_unavailable`.
    3. Faz INSERT do veículo do comprador (copia `model, brand, year, nickname, color, type, fuel_types`; `transferred_from_vehicle_id` = origem). `check_vehicle_limit` pode lançar `vehicle_limit_reached`, que é propagado.
    4. Se `include_refuels`: copia os refuels com `user_id` = comprador e `inherited_from_transfer_id` = transfer. Mantém `odometer, liters, fuel_type, km_per_liter, km_driven, date`. `total_cost`/`price_per_liter` = valor original se `include_costs`, senão `0`/`NULL`. `notes` = original se `include_notes`, senão `NULL`.
    5. Se `include_maintenances`: copia com o mesmo critério (`types, date, odometer, shop, reminders` sempre; `total_cost` → 0 sem `include_costs`; `notes` → NULL sem `include_notes`), guardando o mapeamento id antigo → novo numa tabela temporária ou CTE.
    6. Marca o veículo de origem com `is_active=false, sold_at=now()` e a transferência com `status='accepted', to_user_id, accepted_at=now(), new_vehicle_id`.
    7. Retorna `{"vehicle_id": <novo>, "attachments": [{"source_path","new_maintenance_id","file_name","mime_type","size_bytes"}...]}` (lista vazia sem `include_attachments`).

- [ ] **Step 1: Helpers de e2e.** Adicionar a `e2e/helpers/admin.ts`:
  - `seedMaintenance(admin, userId, vehicleId, overrides?) : Promise<string>`, no padrão de `seedRefuel`.
  - `signInAs(user: TestUser): Promise<SupabaseClient>`: cliente anon logado com `TEST_PASSWORD`.
- [ ] **Step 2: Escrever `e2e/vehicle-transfer-db.spec.ts`** (sem browser; cria vendedor `pro` e comprador `free` no próprio spec e apaga ambos com `deleteTestUser` no `afterAll`). Para criar a transferência, insere a linha via admin. Testes:
  - aceite copia N refuels e M manutenções com `user_id` = comprador e `inherited_from_transfer_id` preenchido; o veículo do vendedor fica com `is_active=false` e `sold_at` não nulo.
  - com `include_costs=false`: `total_cost` herdado = 0 e `price_per_liter` nulo; com `include_notes=false`: `notes` nulo.
  - comprador `free` com 0 manutenções de limite herda 2 manutenções sem erro, e o comprador ainda insere 1 refuel próprio mesmo herdando 5 (o limite conta só os próprios).
  - comprador `free` que já tem 1 veículo ativo → `vehicle_limit_reached`, e nada foi copiado (transação desfeita, transferência continua `pending`).
  - segundo `rpc('accept_vehicle_transfer')` com o mesmo código → `transfer_not_pending`; vendedor aceitando o próprio código → `transfer_self`; `expires_at` no passado → `transfer_expired`.
  - **Review Focus 1:** o comprador (via `signInAs`) faz INSERT de refuel com `inherited_from_transfer_id` → erro `transfer_field_forbidden`; UPDATE/DELETE de refuel herdado → `inherited_read_only`.
  - **Review Focus 4:** o comprador faz UPDATE só de `reminders` numa manutenção herdada → sucesso; UPDATE de `odometer` → `inherited_read_only`.
  - o vendedor faz INSERT de refuel no veículo vendido → `vehicle_sold_read_only`; UPDATE `is_active=true` no veículo vendido → `vehicle_sold_read_only`.
  - um cliente `authenticated` chamando `rpc('accept_vehicle_transfer')` → erro de permissão.
  - **Review Focus 2:** dois `rpc` concorrentes (`Promise.all`) com o mesmo código → exatamente um sucesso.
- [ ] **Step 3:** `pnpm test:e2e e2e/vehicle-transfer-db.spec.ts`. Esperado: FAIL (tabela/função não existem).
- [ ] **Step 4:** Escrever `supabase/migrations/add_vehicle_transfers.sql` (idempotente: `IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP TRIGGER IF EXISTS`) e espelhar em `supabase/schema.sql`. Atualizar o comentário de §7 sobre herdados.
- [ ] **Step 5:** Aplicar a migration no Supabase de **dev** (SQL editor; pedir ao usuário se não houver acesso) e rodar o spec. Esperado: PASS. Rodar também `pnpm test:e2e e2e/plan-limits-sync.spec.ts e2e/free-limit.spec.ts`. Esperado: PASS (sem regressão nos limites).
- [ ] **Step 6:** Sugerir commit: `feat(db): add vehicle_transfers, inherited records and accept function`

---

### Task 3: Route handlers de transferência

**Files:**
- Create: `app/api/transfers/route.ts` (`POST` cria), `app/api/transfers/[code]/route.ts` (`GET` preview), `app/api/transfers/[code]/accept/route.ts` (`POST`), `app/api/transfers/[code]/cancel/route.ts` (`POST`)
- Create: `lib/vehicle-transfer-server.ts` (`import "server-only"`), para lógica compartilhada pelos handlers
- Test: `e2e/vehicle-transfer-api.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`parseTransferOptions`, `generateTransferCode`, `normalizeTransferCode`, `effectiveTransferStatus`, `TRANSFER_TTL_DAYS`), Task 2 (`accept_vehicle_transfer`, tabela).
- Produces (JSON; todos exigem sessão → `401 {error:"unauthorized"}`):
  - `POST /api/transfers` body `{ vehicleId: string, options: Partial<TransferOptions> }` → `201 { code, expiresAt }`. Erros: `400 invalid_options`, `404 vehicle_not_found` (não é do usuário, inativo ou vendido), `409 transfer_already_pending` (antes, marca como `expired` as pendentes vencidas daquele veículo). Insere via admin, `expires_at = now + 7d`. Em caso de colisão de código (unique), tenta de novo até 3 vezes.
  - `GET /api/transfers/:code` → `200 { vehicle: {model, brand, year, nickname, color, type}, counts: {refuels, maintenances, attachments}, period: {from, to} | null, options: TransferOptions, expiresAt }`. As contagens respeitam as flags. Erros: `400 invalid_code`, `404 transfer_not_found`, `410 transfer_expired`/`transfer_not_pending`, `409 transfer_self`. Nunca devolve id nem dados do vendedor.
  - `POST /api/transfers/:code/accept` → `200 { vehicleId, attachmentWarnings: number }`. Mapeia as exceções do RPC: `transfer_not_found`→404, `transfer_expired`/`transfer_not_pending`→410, `transfer_self`→409, `vehicle_limit_reached`→`403 {error:"vehicle_limit_reached"}`, `transfer_vehicle_unavailable`→410. Depois do RPC, para cada anexo: `admin.storage.from(ATTACHMENTS_BUCKET).copy(source, dest)` com `dest = buildAttachmentPath(buyerId, newMaintenanceId, ...)` (reusar de `lib/maintenance-attachments.ts`; ler a assinatura dele), seguido do INSERT em `maintenance_attachments` via admin. Se falhar, conta em `attachmentWarnings` e segue. Erros inesperados vão para `Sentry.captureException` e `500`, como em `app/api/billing/checkout/route.ts`.
  - `POST /api/transfers/:code/cancel` → `200 {}` se o usuário é o `from_user_id` e o status é pending; senão `404`.

- [ ] **Step 1: Escrever `e2e/vehicle-transfer-api.spec.ts`** (`request` do Playwright com o `storageState` de usuários criados no spec): criar → 201 e código de 8 caracteres; criar de novo → 409; preview pelo comprador → contagens corretas e sem campo `user_id`/`from_user_id` no corpo; cancelar → preview 410; criar outro, aceitar → 200, `vehicleId` novo; aceitar de novo → 410; vendedor aceitando o próprio → 409; código malformado `"abc"` → 400; anexo semeado com `include_attachments=true` → o comprador lista `maintenance_attachments` do novo veículo com `storage_path` começando por `<buyerId>/`.
- [ ] **Step 2:** Rodar o spec. Esperado: FAIL (404 nas rotas).
- [ ] **Step 3:** Implementar os handlers (ler antes `node_modules/next/dist/docs/` sobre route handlers e params dinâmicos assíncronos).
- [ ] **Step 4:** Rodar o spec. Esperado: PASS. `pnpm lint && pnpm exec tsc --noEmit`. Esperado: sem erros.
- [ ] **Step 5:** Sugerir commit: `feat(transfer): add API routes to create, preview, accept and cancel transfers`

---

### Task 4: Login que volta para onde estava

**Files:**
- Create: `lib/auth-redirect.ts`, `lib/auth-redirect.test.ts`
- Modify: `lib/supabase/middleware.ts` (adicionar `/transferir` aos prefixos protegidos; no redirect para `/login`, anexar `?next=<pathname+search>`)
- Modify: `app/(public)/login/page.tsx`, `components/auth/login-form.tsx`, `components/auth/oauth-button.tsx`, `app/(public)/signup/page.tsx`, `components/auth/signup-form.tsx`, `app/auth/callback/route.ts`

**Interfaces:**
- Produces: `safeNextPath(raw: string | null | undefined, fallback = "/dashboard"): string`. Aceita só caminho que começa com `/` e não com `//` nem `/\`, sem `://`; senão, devolve o fallback.

- [ ] **Step 1: Testes que falham:** `safeNextPath("/transferir/ABCDEFGH")` → igual; `null` → `"/dashboard"`; `"//evil.com"` → `"/dashboard"`; `"https://evil.com"` → `"/dashboard"`; `"/\\evil.com"` → `"/dashboard"`; `"transferir"` → `"/dashboard"`.
- [ ] **Step 2:** `pnpm test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar e ligar nos pontos de entrada:
  - Login/signup recebem `next` do `searchParams` e passam ao form, que faz `router.push(safeNextPath(next))`. O link "criar conta"/"entrar" entre as duas páginas preserva `next`.
  - `OAuthButton` recebe `next` e usa `redirectTo: .../auth/callback?next=<encodeURIComponent(next)>`.
  - O callback aplica `safeNextPath` ao `next` que já lê (hoje ele confia no valor cru, que é o mesmo problema).
  - No middleware, o redirect de usuário logado em `/login` vai para `safeNextPath(next)`.
- [ ] **Step 4:** `pnpm test`. Esperado: PASS. `pnpm test:e2e e2e/auth.spec.ts`. Esperado: PASS (sem regressão).
- [ ] **Step 5:** Sugerir commit: `feat(auth): preserve destination through login, signup and OAuth`

---

### Task 5: Página do comprador `/transferir/[code]`

**Files:**
- Create: `app/(app)/transferir/[code]/page.tsx` (client component, no padrão das páginas de `app/(app)/`)

**Interfaces:**
- Consumes: `GET /api/transfers/:code`, `POST /api/transfers/:code/accept` (Task 3); `formatTransferCode` (Task 1); `components/upsell-screen.tsx` para o caso `vehicle_limit_reached` (ler as props dele).

Comportamento (texto em PT-BR):
- Carregando → skeleton. Sucesso → card com "Transferência de veículo", modelo/marca/ano/apelido, "X abastecimentos · Y manutenções · Z notas" (só o que está incluído), período "de mm/aaaa a mm/aaaa", aviso "Os registros do dono anterior ficam só para consulta" e o botão primário **"Aceitar veículo"**.
- Erros do preview: 410 → "Este código expirou ou já foi usado. Peça um novo ao vendedor."; 404/400 → "Código não encontrado."; 409 `transfer_self` → "Este veículo já é seu."
- Aceitar → `POST`. `200` vai para `/vehicles/<vehicleId>` (com toast se `attachmentWarnings > 0`: "Algumas notas não puderam ser copiadas."). `403 vehicle_limit_reached` mostra o upsell de veículos.

- [ ] **Step 1:** Implementar a página.
- [ ] **Step 2:** `pnpm lint && pnpm exec tsc --noEmit`. Esperado: sem erros. (O fluxo é coberto pelo e2e da Task 8.)
- [ ] **Step 3:** Sugerir commit: `feat(transfer): add buyer acceptance page`

---

### Task 6: Página do veículo — transferir, vendido e herdados

**Files:**
- Create: `components/vehicle-transfer-dialog.tsx`
- Modify: `app/(app)/vehicles/[id]/page.tsx`
- Modify: contagens de limite com `.is("inherited_from_transfer_id", null)`: `app/(app)/vehicles/[id]/refuel/new/page.tsx` (~148, ~286), `app/(app)/vehicles/[id]/maintenance/new/page.tsx` (~82, ~164) e qualquer outra contagem de refuels/maintenances usada contra limite (`grep -rn 'count: "exact"' app` e `app/(app)/account/page.tsx` ~190)

**Interfaces:**
- Consumes: `POST /api/transfers`, `POST /api/transfers/:code/cancel` (Task 3); `DEFAULT_TRANSFER_OPTIONS`, `formatTransferCode`, `isInherited`, `ownRecords`, `effectiveTransferStatus` (Task 1).
- Produces: `<VehicleTransferDialog vehicleId: string, open: boolean, onOpenChange(open: boolean): void />`.

Comportamento:
- **Dialog do vendedor:** ao abrir, busca (cliente, RLS de SELECT) a transferência `pending` não expirada do veículo.
  - Se houver: mostra o código formatado, a validade ("Válido até dd/mm"), os botões "Copiar link" (`${origin}/transferir/<code>`) e "Enviar pelo WhatsApp" (`https://wa.me/?text=` com o link) e "Cancelar transferência".
  - Se não: checkboxes com os defaults (Abastecimentos, Manutenções, Valores, Observações, Notas fiscais) e o texto de apoio "Notas fiscais podem conter seu nome e CPF". O botão "Gerar código" fica desabilitado se Abastecimentos e Manutenções estiverem ambos desmarcados; Notas fiscais é desabilitada sem Manutenções.
- **Página do veículo:**
  - A query do veículo troca `.eq("is_active", true)` por `.or("is_active.eq.true,sold_at.not.is.null")`.
  - Botão/menu "Transferir veículo" junto das ações existentes (Pencil/Trash2 do topo, ~565), só para veículo ativo.
  - **Vendido** (`sold_at` não nulo): banner "Vendido em dd/mm/aaaa — somente leitura". Somem os botões de adicionar, editar, excluir, transferir e as ações do swipe (`SwipeableRow` sem ações); o lembrete de manutenção não é editável.
  - **Herdado** (`isInherited`): badge "Dono anterior" no item da lista e no detalhe. Sem editar/excluir (no swipe, na linha e nos botões do diálogo de detalhe, ~1318/~1475). Para manutenção herdada, a edição de lembrete continua permitida. Com `total_cost === 0`, o valor aparece como "Valor não informado" em vez de R$ 0,00.
  - Medidores "x de N" usam `ownRecords(...)`. A seção de manutenção aparece se `maintenanceLimit > 0 || maintenances.some(isInherited)` (**Review Focus 3**), e nesse caso o botão de adicionar segue a regra do plano.
  - Médias de gasto (`getAvgMonthlySpending` e totais de R$) usam `ownRecords`; o consumo médio (`getAvgConsumption`) usa todos.
  - A chave do cache offline continua igual. Os campos novos vêm no `select("*")`.

- [ ] **Step 1:** Implementar o dialog e as mudanças da página e das contagens.
- [ ] **Step 2:** `pnpm lint && pnpm exec tsc --noEmit && pnpm test`. Esperado: sem erros. `pnpm test:e2e e2e/refuel.spec.ts e2e/free-limit.spec.ts e2e/maintenance-reminder-done.spec.ts`. Esperado: PASS.
- [ ] **Step 3:** Sugerir commit: `feat(transfer): transfer dialog, sold state and inherited records on vehicle page`

---

### Task 7: Landing page e spec da landing

**Files:**
- Modify: `components/landing/maintenance.tsx` (array `bullets`), `components/landing/faq.tsx` (array de perguntas, depois de "O que eu consigo registrar além de abastecimentos?"), `instructions/LANDING-PAGE-SPEC.md` (seções da manutenção/FAQ)

Texto fixo:
- Bullet (ícone `ArrowRightLeft` do lucide). Título: **"Vendeu o carro? O histórico vai junto"**. Descrição: **"Transfira o veículo para o comprador com todas as manutenções e notas fiscais. Quem compra sabe o que já foi feito; quem vende mostra que cuidou."**
- FAQ. Pergunta: **"Se eu vender meu carro, o histórico se perde?"**. Resposta: **"Não. Se o comprador também usa o Gasolinha, você transfere o veículo com o histórico — e escolhe o que vai junto: valores, observações e notas fiscais são opcionais. Você continua com a sua cópia, marcada como vendido."**
- Conferir se o grid do bullet acomoda 4 itens em 375px e no desktop. Se o layout for de 3 colunas fixas, ajustar para 2×2 no desktop.

- [ ] **Step 1:** Aplicar o texto e atualizar a spec.
- [ ] **Step 2:** `pnpm dev`, abrir `/` em 375px e no desktop: o bullet e a pergunta aparecem e não há quebra de layout. `pnpm lint`.
- [ ] **Step 3:** Sugerir commit: `feat(landing): announce vehicle ownership transfer`

---

### Task 8: E2E do fluxo completo na UI

**Files:**
- Create: `e2e/vehicle-transfer.spec.ts`

- [ ] **Step 1: Escrever o spec** (usuários criados e apagados no próprio spec, no padrão de `e2e/maintenance-attachments.spec.ts`; vendedor `pro` com 3 refuels, 2 manutenções com lembrete e 1 anexo; comprador `free` sem veículo; um terceiro `free` com 1 veículo):
  1. O vendedor abre o veículo → "Transferir veículo" → marca "Notas fiscais" → "Gerar código" → lê o código na tela.
  2. **Review Focus 5:** um contexto deslogado abre `/transferir/<code>` → cai em `/login?next=...` → faz login como comprador → volta para `/transferir/<code>` com o resumo "3 abastecimentos · 2 manutenções · 1 nota".
  3. "Aceitar veículo" → URL `/vehicles/<novo>`. Itens com badge "Dono anterior", sem botão de editar. A seção de manutenção aparece mesmo no plano Grátis, e o valor aparece como "Valor não informado".
  4. O comprador registra um abastecimento próprio → sucesso (o limite não estoura) e o km/L é calculado a partir do último herdado.
  5. O vendedor recarrega o veículo antigo → banner "Vendido em", sem botões de adicionar/editar. O dashboard do vendedor não lista mais o veículo.
  6. O terceiro (sem vaga) abre um novo código de outro veículo → "Aceitar" → vê o upsell.
  7. O código cancelado pelo vendedor → o comprador vê "Este código expirou ou já foi usado".
- [ ] **Step 2:** `pnpm test:e2e e2e/vehicle-transfer.spec.ts`. Esperado: PASS. Depois, a suíte inteira `pnpm test:e2e`. Esperado: PASS.
- [ ] **Step 3:** Verificação final: `pnpm lint && pnpm exec tsc --noEmit && pnpm test`. Teste manual com o usuário demo de dev como comprador.
- [ ] **Step 4:** Sugerir commit: `test(e2e): cover vehicle ownership transfer flow`. Lembrar o usuário de rodar `supabase/migrations/add_vehicle_transfers.sql` no projeto de **prod** antes do merge dev→main.
