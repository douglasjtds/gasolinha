# Design: registrar e consultar abastecimentos offline


## Context / intenção
Motorista abastecendo em viagem, num posto sem sinal, precisa registrar o abastecimento na hora — senão esquece litros/valor/hodômetro. Hoje o app não deixa: abrir o PWA sem rede cai em `/offline` (`public/sw.js`, navegação network-first), e o formulário `app/(app)/vehicles/[id]/refuel/new/page.tsx` faz 4 consultas ao carregar e recusa o envio com `SUBMIT_OFFLINE_MESSAGE`.

Achado extra: dashboard e tela do veículo já gravam cache em localStorage (`lib/offline-cache.ts`), mas só leem esse cache **depois** de `getCurrentUser()` (`lib/supabase-result.ts`), que chama `auth.getUser()` na rede e lança `LoadError` offline. Pelo código, o cache de leitura nunca chega a aparecer sem internet.

## Objetivos
- Abrir o PWA do zero sem sinal e chegar ao dashboard, à tela do veículo e ao formulário de abastecimento.
- Registrar abastecimento offline numa fila local que sincroniza sozinha quando a rede volta (ou ao abrir o app).
- Consultar histórico e médias offline, já incluindo os abastecimentos pendentes, visivelmente marcados como "pendente".

## Não-objetivos
- Editar/apagar abastecimentos sincronizados offline; manutenção offline; cadastro de veículo offline; conta/assinatura offline.
- Sincronizar com o app fechado no iPhone (Background Sync só existe no Chrome Android — entra como bônus, se barato).

## Anti-objetivos (falha mesmo se "funcionar")
- Perder um abastecimento digitado em silêncio.
- Gravar o mesmo abastecimento duas vezes.
- Mandar usuário logado para o login, ou mostrar upsell para assinante, por estar offline.

## Abordagens consideradas
1. **Feito à mão, sem dependência nova — ESCOLHIDA.** Fila em IndexedDB, UUID gerado no cliente, `sw.js` estendido para guardar as telas, histórico = cache + fila. Combina com o que já existe (`offline-cache.ts`, `sw.js` manual).
2. Serwist + TanStack Query persistido — exigiria migrar todo o data-fetching; Serwist com Next 16/Turbopack incerto.
3. Motor local-first (PowerSync/RxDB) — infra e custo novos, dimensionado para "app inteiro offline", que foi descartado.

## Decisões (do usuário)
- Escopo: registrar + consultar histórico (não app inteiro).
- Abordagem 1.

## Decisões minhas (corrigíveis)
1. **Abrir do zero offline é requisito.** O SW passa a guardar HTML de navegação e payloads RSC das rotas do app (network-first → fallback ao cache), e "aquece" o cache das rotas de cada veículo (`/dashboard`, `/vehicles/[id]`, `/vehicles/[id]/refuel/new`) quando online. `/offline` continua como último recurso. Bump de `CACHE_VERSION`.
2. **Identidade offline via `auth.getSession()`** (lê do storage local, sem rede) quando a rede falha; `getUser()` continua sendo a fonte de verdade online. Telas leem o cache antes de esperar a rede.
3. **Fila (outbox) em IndexedDB** — módulo novo em `lib/` (ex.: `lib/refuel-outbox.ts`), wrapper fino sem dependência. Cada item: `id` (UUID via `crypto.randomUUID()`), `user_id`, `vehicle_id`, campos do formulário, `status` (`pending` | `rejected`), `error`, `createdAt`. Escopo por `user_id`; logout limpa junto com `clearCache`.
4. **Idempotência:** o insert envia o `id` do cliente (`refuels.id` aceita valor explícito). Erro `23505` (duplicado) no reenvio = sucesso. Sem mudança de schema.
5. **km/L:** calculado na hora de gravar na fila (último hodômetro = máximo entre cache e fila, para o preview) e **recalculado na sincronização** contra o último hodômetro do servidor. Itens do mesmo veículo sincronizam em ordem crescente de hodômetro. Reaproveitar `lib/refuel-calculations.ts`.
6. **Limite de plano offline:** checagem local com plano + contagem do cache somando os pendentes (`lib/plans.ts`, `getEffectivePlan`). Se o trigger recusar na sync (`refuel_limit_reached`, p.ex. plano venceu na viagem), o item vira `rejected`, continua visível com ações "Fazer upgrade" / "Descartar". Nada some sozinho.
7. **Gatilhos de sync:** evento `online`, abertura do app (layout `(app)`), e retorno de foco. Um único "sincronizador" com trava para não rodar em paralelo. Toast ao concluir ("2 abastecimentos sincronizados").
8. **UI:** formulário offline salva na fila e volta para o veículo com toast "Salvo offline — será enviado quando houver internet". Lista do veículo mostra pendentes com selo "Pendente" (e "Não sincronizado" para rejeitados); swipe de editar/apagar desabilitado neles, exceto "Descartar". `OfflineIndicator` passa a mostrar "N pendentes". Médias (`getAvgConsumption`) incluem pendentes.
9. **Pendente local pode ser descartado; edição só depois de sincronizar.**
10. **Persistência no iOS/Android:** pedir `navigator.storage.persist()` para reduzir o risco de o sistema apagar a fila sob pressão de espaço.
11. **Sem mudança de banco:** nada de migration no Supabase (dev nem prod).

## Arquivos críticos
- `public/sw.js` — cache de navegação/RSC e aquecimento de rotas.
- `lib/supabase-result.ts` — caminho offline de identidade (getSession).
- `lib/offline-cache.ts` — reuso; novo `lib/refuel-outbox.ts` + sincronizador (+ testes `node:test` das partes puras: ordenação, recálculo de km/L, decisão de limite, classificação de erro de sync).
- `app/(app)/vehicles/[id]/refuel/new/page.tsx` — carregar do cache, salvar na fila.
- `app/(app)/vehicles/[id]/page.tsx`, `app/(app)/dashboard/page.tsx` — ler cache antes da rede; mesclar pendentes.
- `app/(app)/layout.tsx`, `components/offline-indicator.tsx` — disparo de sync e contador.

## Maior risco → validar primeiro
Servir rotas do App Router do Next 16 a partir do cache do SW (HTML + RSC, rotas dinâmicas `[id]`, hidratação). Primeiro passo do plano: **spike descartável** provando abertura a frio offline em `/vehicles/[id]/refuel/new` (Chrome DevTools offline + iPhone em modo avião com o PWA instalado). Se o Next 16 resistir, plano B: uma rota única de "registro offline" pré-cacheada, sem parâmetro dinâmico, que lê veículos do cache.

## Deixado para o construtor
Nome/forma exata do wrapper IndexedDB, estratégia de chave de cache RSC, textos finais de toast/selo (PT-BR, seguir `instructions/DESIGN-GUIDELINES.md`).

## Verificação
- `pnpm test` com novos unitários das funções puras da fila/sync.
- `pnpm lint` e `tsc --noEmit`.
- E2E Playwright (`context.setOffline(true)`): abrir dashboard a frio offline, registrar abastecimento, ver "Pendente", voltar online, ver sincronizado e km/L correto; reenvio duplicado não duplica; free com 5 registros vira `rejected` na sync.
- Manual: PWA instalado em iPhone e Android, modo avião, abrir a frio, registrar 2 abastecimentos, religar rede.

## Resultado do spike

Build de produção (`pnpm build && pnpm start`), Chromium via Playwright, usuário de teste logado,
`context.setOffline(true)`, SW controlando a página. **iOS não verificado.**

**(a) Abertura a frio offline — funciona.** `/dashboard`, `/vehicles/<id>` e `/vehicles/<id>/refuel/new`,
servidos do HTML guardado pelo SW, abrem e hidratam (handlers React presentes). Hoje mostram o estado de erro
da própria página ("Não foi possível carregar" + banner "Você está offline"), porque o Supabase falha — não é o
`/offline` nem erro do navegador. **Não houve desvio para `/login`**: `getCurrentUser` lança `LoadError` em
falha de rede, então o `router.push("/login")` não é acionado offline.

**(b) Navegação client-side offline — cai para navegação de documento.** Tanto `<Link>` quanto
`router.push` falham no fetch RSC (`?_rsc=`), o Next loga "Failed to fetch RSC payload … Falling back to
browser navigation" e faz navegação completa (estado JS da página some), que o SW atende com o HTML guardado.
Rota não guardada (`/account`) cai no `/offline`. **Guardar RSC não é necessário.**

**(c) Redirecionamento — excluir.** Rota protegida sem sessão: o proxy responde 307 → `/login`. Num `fetch`
do SW (redirect `follow`) a resposta chega com `ok: true`, `redirected: true` e HTML do `/login` — guardaria
o login sob a URL protegida. Na navegação anônima para `/dashboard`, com a regra `ok && !redirected`, nada foi
guardado sob `/dashboard` (qual das duas condições barrou não foi isolado — não testado).

**Aquecimento (rota nunca visitada).** Guardar só o HTML **não basta**: offline o HTML abre, mas os chunks
JS da rota (`/_next/static/chunks/*.js`) nunca foram baixados → "This page couldn't load". Guardando também os
`/_next/static/...` referenciados no HTML, a rota aquecida abre e hidrata como em (a) — validado só em
`/vehicles/<id>/edit`.

**Estratégia escolhida: HTML-only.** Regras para o `sw.js` (Task 7). Regras 1–4 têm evidência do spike;
as marcadas **[inferido, não testado]** são recomendação sem execução.
1. Navegação (`request.mode === "navigate"`, GET, mesma origem): network-first. Guardar no cache de páginas só
   se `response.ok && !response.redirected`. No spike a chave foi o próprio `request` (URL completa) e o
   fallback `cache.match(request, { ignoreSearch: true })`, sem acerto → `/offline`. Normalizar a chave
   removendo a query ao gravar: **[inferido, não testado]**.
2. **Não interceptar RSC** (header `RSC: 1` / query `_rsc`, inclusive prefetch): deixar falhar para o Next cair
   em navegação de documento. Testado com `<Link>` e `router.push`.
3. Assets `/_next/static/` continuam em stale-while-revalidate (é isso que faz as rotas visitadas hidratarem).
4. Aquecimento no SW: `fetch(url, { credentials: "same-origin" })`; guardar o HTML no cache de páginas só se
   `ok && !redirected`; extrair do HTML os caminhos com exatamente esta regex do spike
   (`sw-spike.js:108`): `/\/_next\/static\/[^"'\s\\)]+/g` — o `\` excluído serve para não capturar a barra final
   de caminhos escapados no payload `self.__next_f` (motivo inferido; sem a exclusão — não testado). Para cada caminho: `match` no **cache de assets** e `add`
   só se ainda não estiver lá (o HTML é sempre regravado). Escopo validado: **uma** rota aquecida,
   `/vehicles/<id>/edit` (21 assets), abriu e hidratou offline. Chunks carregados depois por `import()` e não
   citados no HTML não são cobertos — **não testado**; outras rotas aquecidas — **não testado**.
5. **[inferido, não testado]** Restringir o cache de páginas a uma allowlist de rotas do app (`/dashboard`,
   `/vehicles/...`). Única evidência: no teste anônimo, `/login` e `/offline` entraram no cache por serem
   navegações ok.
6. **[inferido, não testado]** Versionar os caches de página e assets juntos (mesmo `CACHE_VERSION`), porque HTML
   guardado de um deploy anterior referenciaria chunks que o servidor novo não tem. Troca de deploy não foi
   exercitada.
7. **[inferido, não testado]** Limpar o cache de páginas no logout: o HTML das rotas `ƒ` é renderizado com a
   sessão, então o cache seria por usuário. Nem o logout nem a troca de usuário foram exercitados.
