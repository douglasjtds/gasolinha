# Tutorial de primeiro uso — plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa a tarefa. Os passos usam checkbox (`- [ ]`) para acompanhamento.

**Objetivo:** mostrar um carrossel de vídeos curtos (gravados pelo Playwright com a tela escurecida e o botão da vez aceso) para quem abre o dashboard, e reaproveitar os mesmos vídeos na seção "Como funciona" da landing.

**Arquitetura:**
- Uma regra pura em `lib/tutorial.ts` decide quais clipes aparecem e guarda a marca de "já abriu" no `localStorage`.
- O componente de carrossel (bottom sheet sobre o `Dialog` do base-ui) é montado pelo dashboard (abertura automática) e pelo layout do app (item "Ver tutorial" do menu).
- Os vídeos são gerados localmente por uma config Playwright separada e convertidos com ffmpeg para `public/tutorial/`.

**Stack:** Next.js 16 (App Router, client components) · React 19 · base-ui Dialog (`components/ui/dialog.tsx`) · Supabase · Playwright · ffmpeg (só na máquina de quem grava).

**Spec:** `docs/superpowers/specs/2026-11-04-tutorial-primeiro-uso-design.md`. Leia junto com este plano.

## Contexto

Quem acabou de se cadastrar cai num dashboard vazio e não descobre sozinho como registrar abastecimento ou manutenção. O spec aprovado define um tutorial em vídeo que mostra onde tocar. Este plano é a ordem de construção.

## Restrições globais

- pnpm, nunca npm/yarn. Comandos: `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:e2e`.
- Antes de usar qualquer API específica do Next, leia `node_modules/next/dist/docs/`.
- UI em PT-BR. Identificadores e chaves de código em inglês (convenção do repo), exceto os nomes de arquivo de vídeo, que o spec fixa: `veiculo`, `abastecimento`, `manutencao`, `consumo`.
- Chave de dispensa: `gasolinha:tutorial-dismissed:<userId>`. Nunca usar o prefixo `gasolinha:cache:`, porque o logout limpa esse prefixo.
- Todo acesso a `localStorage` vai em try/catch. Storage indisponível nunca quebra a tela.
- Mobile-first, 375px. Vídeos com `muted loop playsInline`. Com `prefers-reduced-motion: reduce`, sem autoplay: mostrar o poster e o play manual.
- Alvo de ≤ ~500 KB por clipe. Se algum passar muito disso, parar e perguntar ao Douglas.
- Não mexer em `public/sw.js`. Ele não cacheia `.mp4`/`.webm`. Os posters `.jpg` entram no stale-while-revalidate que já existe, e isso é aceitável porque são pequenos.
- **Commits:** nunca commitar sem ordem explícita do Douglas. Cada passo "Commit" abaixo significa sugerir a mensagem (inglês, Conventional Commits) e esperar.

## Decisão de plano (não está no spec, decidida aqui)

**A marca de dispensa é gravada no momento em que o tutorial abre sozinho, não só ao fechar.** O spec diz que qualquer forma de fechar conta como dispensar e que o tutorial abre sozinho no máximo uma vez por navegador. Gravar ao abrir cobre de uma vez os casos que nenhum handler de fechar pega: o gesto de voltar do Android (que navega para fora), matar o app e trocar de rota. Os handlers de fechar continuam gravando, sem custo extra.

## Foco de revisão

1. **`localStorage` lança exceção** (modo privado, bloqueado). O tutorial abre, fechar não quebra e nada é logado como erro. Teste unitário com storage falso que lança (Task 1).
2. **Dashboard exibido do cache e fetch fresco falhando.** O tutorial não abre e a tela segue normal. A abertura automática só roda depois de dados frescos e de a contagem de manutenções dar certo (Task 2).
3. **Gesto de voltar ou navegar para fora com o sheet aberto.** O tutorial não volta no reload. E2E: abrir, recarregar, conferir que não reabre (Task 2).
4. **Duas contas no mesmo navegador.** Dispensar com a conta A não esconde o tutorial da conta B. Teste unitário da chave por usuário (Task 1).
5. **Arquivo de vídeo ausente ou 404** (antes de gravar, ou se o deploy perder o asset). O sheet renderiza com o texto e os botões funcionam. Coberto pelo E2E da Task 2, que roda antes de os vídeos existirem.

---

### Task 1: Regra pura e armazenamento (`lib/tutorial.ts`)

**Arquivos:**
- Criar: `lib/tutorial.ts`
- Teste: `lib/tutorial.test.ts`

**Interfaces:**
- Produz:
  ```ts
  export type TutorialClipId = "vehicle" | "refuel" | "maintenance";
  export type TutorialMode = "auto" | "review";
  export type VisibleClip = { id: TutorialClipId; teaser: boolean };
  export function getVisibleClips(input: {
    vehicleCount: number; refuelCount: number; maintenanceCount: number;
    plan: Plan; mode: TutorialMode;
  }): VisibleClip[];
  export function tutorialDismissedKey(userId: string): string; // "gasolinha:tutorial-dismissed:<id>"
  export type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;
  export function isTutorialDismissed(userId: string, storage?: KeyValueStorage | null): boolean;
  export function dismissTutorial(userId: string, storage?: KeyValueStorage | null): void;
  export type TutorialMedia = { mp4: string; webm: string; poster: string };
  export const TUTORIAL_MEDIA: Record<TutorialClipId | "consumption", TutorialMedia>;
  export const TUTORIAL_COPY: Record<TutorialClipId, { title: string; body: string }>;
  export const MAINTENANCE_TEASER_COPY: { badge: string; title: string; body: string };
  ```
- Consome: `Plan` de `lib/plans.ts`, e `PLANS[plan].maintenanceLimitPerVehicle` para decidir `teaser` (`=== 0`).

- [ ] **Passo 1: Escrever os testes que falham** em `lib/tutorial.test.ts` (node:test + `assert/strict`, mesmo estilo de `lib/plans.test.ts`):
  - `auto, conta zerada, free` → `[{vehicle,false},{refuel,false},{maintenance,true}]`
  - `auto, conta zerada, pro` → manutenção com `teaser: false`
  - `auto, vehicleCount 1, refuelCount 0` → sem `vehicle`
  - `auto, tudo ≥ 1` → `[]`
  - `auto, free, vehicle 1 e refuel 3` → `[{maintenance,true}]`
  - `review, tudo ≥ 1, free` → os três, com a manutenção `teaser: true`
  - ordem sempre vehicle → refuel → maintenance
  - `tutorialDismissedKey("abc") === "gasolinha:tutorial-dismissed:abc"` e não começa com `"gasolinha:cache:"`
  - storage falso em Map: `dismissTutorial("a")` faz `isTutorialDismissed("a")` virar true e mantém `isTutorialDismissed("b")` false
  - storage cujo `getItem`/`setItem` lança → `isTutorialDismissed` retorna false e `dismissTutorial` não lança
  - `storage` `null` → false / não lança
- [ ] **Passo 2:** rodar `pnpm test`. Esperado: FAIL (módulo inexistente).
- [ ] **Passo 3: Implementar `lib/tutorial.ts`.**
  - O `storage` padrão vem de um helper interno que retorna `window.localStorage`, ou `null` se não houver `window` ou se o acesso lançar.
  - Mídia em `/tutorial/<nome>.mp4`, `.webm` e `-poster.jpg`, com os nomes do spec.
  - Copy exata do spec:
    - vehicle: título "Cadastre seu veículo", corpo "Toque em Cadastrar veículo, informe modelo e combustível. Leva menos de um minuto."
    - refuel: "Registre cada abastecimento" / "Hodômetro, litros e valor. A partir do 2º, o app calcula seu km/L sozinho."
    - maintenance (pago): "Registre as manutenções" / "Troca de óleo, pneus, revisões: anote tudo e receba lembretes."
    - teaser: badge "Planos pagos", título "Manutenções do seu veículo", corpo "Nos planos pagos você ainda pode registrar as manutenções do seu veículo. Gostaria de ver como funciona?"
  - O arquivo não pode importar nada de `server-only` nem do Supabase. Os specs do Playwright importam dele.
- [ ] **Passo 4:** rodar `pnpm test`. Esperado: PASS.
- [ ] **Passo 5: Commit** (sugerir): `feat(tutorial): add visible-clip rule and dismissal storage`

### Task 2: Carrossel e abertura automática no dashboard

**Arquivos:**
- Criar: `components/tutorial-video.tsx`, `components/onboarding-tutorial.tsx`
- Modificar: `app/(app)/dashboard/page.tsx`, `e2e/helpers/fixtures.ts`
- Teste: `e2e/onboarding-tutorial.spec.ts`

**Interfaces:**
- Consome: tudo da Task 1.
- Produz:
  ```ts
  // components/tutorial-video.tsx ("use client")
  export function TutorialVideo(props: {
    media: TutorialMedia; autoPlay: boolean; loop?: boolean; // loop default true
    playWhenVisible?: boolean; // landing: só toca ao entrar na tela (IntersectionObserver), preload="none"
    onEnded?: () => void; className?: string;
  }): JSX.Element;
  // components/onboarding-tutorial.tsx ("use client")
  export function OnboardingTutorial(props: {
    open: boolean; clips: VisibleClip[]; isReturningUser: boolean;
    onClose: () => void; // chamado em QUALQUER fechamento: botões, backdrop, Esc, "Conhecer os planos"
  }): JSX.Element;
  ```
- Fixture: nova option `showTutorial: boolean` (default `false`).

**Comportamento do `OnboardingTutorial`:**
- Bottom sheet: `Dialog` de `components/ui/dialog.tsx`, com o conteúdo ancorado embaixo (`bottom-0`, cantos superiores arredondados, largura total a 375px).
- `onOpenChange(false)` → `onClose`.
- Cabeçalho "Novidade: veja como usar o Gasolinha" só quando `isReturningUser`.
- Bolinhas de progresso e "Pular tutorial" à esquerda. À direita, "Próximo", que vira "Concluir" no último clipe.
- **Clipe teaser:**
  - Mostra o poster parado + o selo, e os botões "Agora não" (→ `onClose`) e "Ver como funciona".
  - "Ver como funciona" troca para o `TutorialVideo` com `autoPlay`, `loop={false}` e `onEnded`. O rodapé passa a mostrar "Concluir".
  - No `onEnded`, aparece também "Conhecer os planos": `router.push("/account")` + `onClose`.
- Vídeo que não carrega não pode quebrar nada. O `<video>` só falha em silêncio, e texto e botões continuam.

**Integração no dashboard:**
- Guardar o `userId` em estado.
- Depois do fetch fresco com sucesso (nunca a partir do cache), se `!isTutorialDismissed(userId)`:
  - contar manutenções com `supabase.from("maintenances").select("id", { count: "exact", head: true }).eq("user_id", userId)`;
  - `refuelCount` = soma de `vehicle.refuels.length`;
  - `clips = getVisibleClips({ ..., mode: "auto" })`.
- Se `clips.length > 0`: `dismissTutorial(userId)` (veja a decisão de plano), depois abrir. `onClose` chama `dismissTutorial` de novo e fecha.
- Falha na contagem → não abre, sem toast.
- `isReturningUser = vehicles.length > 0`.
- O `<OnboardingTutorial>` precisa ser renderizado também no ramo `vehicles.length === 0` (empty state), não só no retorno principal.

- [ ] **Passo 1: Fixture.**
  - Em `e2e/helpers/fixtures.ts`, adicionar a option `showTutorial` (default `false`).
  - Quando `false`, o init script grava `tutorialDismissedKey(id)` para todo `id` de `Object.values(loadUsers())`. Passe a lista de chaves como argumento do `addInitScript`; o `loadUsers` vem de `./admin`.
  - Atualize o comentário de cabeçalho com um item 5, no padrão dos itens do GNV.
- [ ] **Passo 2: Escrever `e2e/onboarding-tutorial.spec.ts`** (`test.use({ showTutorial: true })`, serial).
  - Usuários dedicados criados em `e2e/setup/users.setup.ts`:
    - `tutorialNovo` (free, sem veículo)
    - `tutorialPro` (pro, 1 veículo, 1 abastecimento)
    - `tutorialFechar` (free, sem veículo)
  - Cada teste usa um usuário ainda não dispensado. Como a marca vive no localStorage do contexto, que é novo a cada teste, os usuários podem ser reaproveitados entre testes.
  - Testes:
    - `usuário novo vê os três passos e "Pular tutorial" não volta no reload`: `/dashboard` → diálogo com "Cadastre seu veículo" visível; clicar "Pular tutorial" → diálogo some; `page.reload()` → `expect(dialog).toHaveCount(0)`.
    - `recarregar com o tutorial aberto não reabre`: abre, reload sem fechar, diálogo ausente.
    - `fechar com Esc conta como dispensar`: Escape → reload → ausente.
    - `free vê o anúncio de manutenção`: "Próximo" ×2 → texto "Nos planos pagos você ainda pode registrar as manutenções do seu veículo. Gostaria de ver como funciona?", botões "Agora não" e "Ver como funciona"; clicar "Ver como funciona" → botão "Concluir" visível.
    - `pro com veículo e abastecimento vê só manutenção, sem anúncio, com cabeçalho de novidade`: "Novidade: veja como usar o Gasolinha" visível, "Registre as manutenções" visível, "Agora não" ausente.
- [ ] **Passo 3:** rodar `pnpm test:e2e e2e/onboarding-tutorial.spec.ts`. Esperado: FAIL (diálogo não encontrado).
- [ ] **Passo 4:** implementar `TutorialVideo`, `OnboardingTutorial` e a integração no dashboard, conforme acima.
- [ ] **Passo 5:** rodar `pnpm test:e2e`, a suíte inteira. Esperado: PASS. As specs antigas não podem ver o diálogo.
- [ ] **Passo 6:** rodar `pnpm lint && pnpm exec tsc --noEmit && pnpm test`. Esperado: limpo.
- [ ] **Passo 7: Commit** (sugerir): `feat(tutorial): show first-use tutorial sheet on the dashboard`

### Task 3: "Ver tutorial" no menu da conta

**Arquivos:**
- Modificar: `app/(app)/layout.tsx`
- Teste: `e2e/onboarding-tutorial.spec.ts` (adicionar)

**Interfaces:** consome `OnboardingTutorial` e `getVisibleClips` com `mode: "review"`. O plano vem do estado `plan` que o layout já tem. Se for `null`, usar `"free"`.

- [ ] **Passo 1: Teste** `"Ver tutorial" reabre com todos os passos mesmo depois de dispensado`:
  - com `showTutorial: false` (já dispensado), abrir o menu "Menu da conta" e clicar no menuitem "Ver tutorial";
  - "Cadastre seu veículo" fica visível, mesmo para o usuário `pro` com veículo.
- [ ] **Passo 2:** rodar o teste. Esperado: FAIL.
- [ ] **Passo 3:** adicionar o item "Ver tutorial" (ícone Lucide `PlayCircle`) entre "Minha conta" e "Sair". Ele fecha o menu e abre o `OnboardingTutorial` montado no layout com `isReturningUser={false}`. `onClose` só fecha o sheet, sem gravar nada.
- [ ] **Passo 4:** rodar o teste e depois `pnpm lint && pnpm exec tsc --noEmit`. Esperado: PASS e limpo.
- [ ] **Passo 5: Commit** (sugerir): `feat(tutorial): let users replay the tutorial from the account menu`

### Task 4: Gravação dos clipes

**Arquivos:**
- Criar: `playwright.tutorial.config.ts`, `e2e/tutorial/spotlight.ts`, `e2e/tutorial/clips.recording.ts`, `scripts/encode-tutorial.mjs`
- Modificar: `package.json` (script), `.gitignore` (pasta de saída bruta)
- Saída versionada: `public/tutorial/{veiculo,abastecimento,manutencao,consumo}.{mp4,webm}` + `-poster.jpg`

**Interfaces:**
```ts
// e2e/tutorial/spotlight.ts
export async function spotlight(page: Page, target: Locator): Promise<void>;      // escurece, recorta e contorna o alvo
export async function spotlightClick(page: Page, target: Locator): Promise<void>; // spotlight + indicador de toque + pausa + click real
export async function clearSpotlight(page: Page): Promise<void>;
export async function slowFill(target: Locator, text: string): Promise<void>;     // pressSequentially com delay
```

**Config e pipeline:**
- `playwright.tutorial.config.ts`: `testDir: "./e2e/tutorial"`, `testMatch: /\.recording\.ts$/`, `workers: 1`, viewport 375×812, mesmo `webServer` e `loadEnvFile` da config principal, sem projects de setup.
- O sufixo `.recording.ts` garante que a config principal (testMatch padrão `*.spec|test`) nunca pegue esse arquivo.
- Script: `"tutorial:record": "playwright test -c playwright.tutorial.config.ts && node scripts/encode-tutorial.mjs"`.

**`clips.recording.ts`, um `test` por clipe:**
- Cria o próprio usuário via `createTestUser`/`seedVehicle`/`seedRefuels` de `e2e/helpers/admin.ts` e apaga com `deleteTestUser` no `afterAll`.
- Login num contexto **sem** gravação → `storageState` → contexto novo com `recordVideo: { dir: "e2e/tutorial/.raw", size: { width: 375, height: 812 } }`.
- Neste contexto, init script com o dublê de SW, banner de instalação e aviso de GNV dispensados e **`tutorialDismissedKey` gravada**, para o carrossel não cobrir a gravação.
- Ao fim de cada clipe: `context.close()` e depois `video.saveAs("e2e/tutorial/.raw/<nome>.webm")`.

**Roteiros dos clipes:**

| Clipe | Usuário | Roteiro |
|---|---|---|
| `veiculo` | free, sem veículo | `spotlightClick` "Cadastrar veículo" → `slowFill` `#vehicle-model` "Onix 1.0" → `spotlightClick` `getByTestId("vehicle-type-car")` → `spotlightClick` submit "Cadastrar veículo" → pausa no dashboard |
| `abastecimento` | free, 1 veículo | `spotlightClick` "Novo abastecimento" → `#odometer` 10000, `#total-cost` 240,00, `#liters` 40, `refuel-fuel-gasoline` → `spotlightClick` "Registrar abastecimento" |
| `manutencao` | pro, 1 veículo | `spotlightClick` card do veículo → `spotlightClick` tab "Manutenções" → `spotlightClick` "Nova manutenção" → `#odometer` 20000, `#total-cost` 300,00 → `spotlightClick` "Registrar manutenção" |
| `consumo` | free, 1 veículo + 2 abastecimentos semeados | `spotlightClick` card do veículo → `spotlight` no card de média km/L da página do veículo (o `Card` com o ícone `Gauge`) → pausa |

**Overlay:**
- `pointer-events: none`, com `z-index` acima de tudo.
- Buraco feito por `box-shadow: 0 0 0 9999px rgba(0,0,0,.6)` num div posicionado pelo `boundingBox()` do alvo.
- Contorno de 2px `#FBBC05`.
- Indicador de toque: círculo branco 16px que pulsa por ~400ms.
- Pausas de ~700ms antes e depois de cada destaque.

**`encode-tutorial.mjs`:**
- Falha com mensagem clara se `ffmpeg` não estiver no PATH (`brew install ffmpeg`).
- Corta os primeiros quadros em branco (`-ss` curto).
- Gera MP4 H.264 (`-c:v libx264 -crf 30 -preset slow -pix_fmt yuv420p -movflags +faststart -an`) e WebM VP9 (`-c:v libvpx-vp9 -crf 40 -b:v 0 -an`).
- Gera o poster `.jpg` a partir de um quadro do meio.
- Imprime o tamanho de cada arquivo e avisa acima de 500 KB.

**Passos:**
- [ ] **Passo 1:** confirmar ffmpeg (`ffmpeg -version`). Se faltar, pedir ao Douglas para rodar `! brew install ffmpeg`.
- [ ] **Passo 2:** implementar config, spotlight, gravação e encoder.
- [ ] **Passo 3:** rodar `pnpm tutorial:record`. Esperado:
  - 4 × (mp4, webm, jpg) em `public/tutorial/`;
  - tamanhos impressos ≤ ~500 KB;
  - nenhum usuário de teste sobrando.
- [ ] **Passo 4:** abrir cada mp4 e conferir:
  - o botão certo aceso antes de cada toque;
  - sem carrossel nem banner na frente;
  - ritmo legível.
- [ ] **Passo 5:** rodar `pnpm test:e2e`. Esperado: PASS. A config principal não executa a gravação.
- [ ] **Passo 6: Commit** (sugerir): `feat(tutorial): record tutorial clips with Playwright and ffmpeg`

### Task 5: Vídeos na landing ("Como funciona")

**Arquivos:**
- Modificar: `components/landing/how-it-works.tsx`

**Interfaces:**
- Consome `TutorialVideo` com `playWhenVisible`, `autoPlay` e `loop`, mais `TUTORIAL_MEDIA`.
- Mapeamento: passo 1 → `vehicle`, passo 2 → `refuel`, passo 3 → `consumption`.

**Passos:**
- [ ] **Passo 1:** adicionar `media` a cada item de `steps` e renderizar um `TutorialVideo` acima do número de cada passo.
  - Moldura de celular arredondada, largura ~220px no mobile.
  - No desktop, as três colunas que já existem.
  - A seção continua server component; só o `TutorialVideo` é client.
- [ ] **Passo 2: Verificar com `pnpm dev` + navegador a 375px e no desktop.**
  - O vídeo da seção não é baixado antes de rolar até ela (aba Network: requisição de `.mp4`/`.webm` só ao chegar na seção).
  - Toca mudo e em loop.
  - Com reduced-motion emulado, mostra o poster e não dá autoplay.
- [ ] **Passo 3:** rodar `pnpm lint && pnpm exec tsc --noEmit && pnpm build`. Esperado: limpo.
- [ ] **Passo 4: Commit** (sugerir): `feat(landing): show tutorial clips in the how-it-works section`

---

## Verificação ponta a ponta

1. `pnpm test`: regra de clipes e storage.
2. `pnpm test:e2e`: suíte completa, incluindo `onboarding-tutorial.spec.ts`. As specs antigas não podem ver o diálogo.
3. `pnpm tutorial:record`: assets gerados e dentro do tamanho.
4. Manual, com `pnpm dev`, numa conta nova no Supabase de dev:
   - o tutorial abre com os três passos;
   - o anúncio de manutenção aparece no Grátis;
   - "Pular" encerra;
   - o reload não reabre;
   - "Ver tutorial" no menu reabre.
5. Manual, na landing: os três vídeos tocam ao rolar até "Como funciona".
6. `pnpm lint && pnpm exec tsc --noEmit && pnpm build`.

**Execução:** Douglas escolheu um subagente por tarefa, usando superpowers:subagent-driven-development.

Ao sair do modo de planejamento: copiar este plano para `docs/superpowers/plans/2026-11-09-tutorial-primeiro-uso.md`, junto com o spec (os dois ainda não commitados).
