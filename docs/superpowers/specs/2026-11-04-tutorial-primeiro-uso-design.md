# Tutorial de primeiro uso — design

Data: 2026-11-04 · Branch: `douglasjtds/feature-tutorial-primeiro-uso`

## Intenção e porquê

Quem acabou de criar conta cai direto no dashboard vazio ("Nenhum veículo cadastrado" + um botão). As funções que dão valor ao app — abastecimento, km/L, manutenção — ainda não aparecem nesse momento, porque dependem de existir um veículo. A pessoa não tem como saber o que o app faz nem onde tocar.

O tutorial mostra, com vídeos curtos do próprio app em uso, **qual botão tocar** para cada função principal. A tela fica escurecida e só o botão da vez fica aceso, para não haver dúvida sobre onde tocar. Os mesmos vídeos também entram na seção "Como funciona" da landing page, que hoje é só texto.

## Objetivos

1. Ao abrir o dashboard, o usuário novo vê um carrossel com até três clipes: **cadastrar veículo**, **registrar abastecimento** e **registrar manutenção**.
2. Cada clipe é uma gravação real do app, com dados de exemplo, a 375px de largura. Durante a gravação, a tela fica escurecida, o botão que vai ser tocado fica aceso (com contorno amarelo `#FBBC05`) e um indicador de toque marca o clique.
3. Os vídeos são gerados por um script Playwright rodado **na máquina do dev**, sob demanda, e ficam versionados no repo como arquivos estáticos. Quando a UI mudar, basta rodar o script de novo.
4. A landing page passa a mostrar os clipes na seção "Como funciona" (`components/landing/how-it-works.tsx`).

## Fora do escopo (não-objetivos)

- Tour interativo sobre a UI real (coach marks do tipo "toque aqui agora"). O tutorial é só para assistir.
- Checar a qualidade da conexão. Os vídeos aparecem sempre, porque são pequenos (ver Restrições).
- Persistir no banco que a pessoa já viu o tutorial. Não terá migração.
- Gravar os vídeos em CI ou no deploy.
- Tutorial de outras telas (conta, assinatura, GNV, anexos de manutenção).

## Anti-objetivos (o que tornaria isto um fracasso mesmo funcionando)

- **Insistir.** Se a pessoa tocou em "Pular tutorial", o tutorial não volta sozinho. Nunca.
- Ensinar a usar uma função que a pessoa não pode usar sem avisar disso: manutenção no plano Grátis tem limite 0.
- Deixar o app pesado. Os vídeos não podem atrasar o primeiro render do dashboard nem da landing.
- Quebrar a suíte E2E existente porque o carrossel passa a cobrir o dashboard.

## Comportamento no app

### Quando aparece

No dashboard (`app/(app)/dashboard/page.tsx`), depois que os dados carregaram (fora do loading e do estado de erro), se:

- a pessoa **não** dispensou o tutorial neste navegador, e
- sobra pelo menos um clipe a mostrar (regra abaixo).

Não há distinção entre usuário novo e antigo, por decisão do Douglas. No dia do lançamento, quem já usa o app também vê o tutorial **uma vez**, como novidade. Isso inclui os usuários Grátis, que vão ver o anúncio de manutenção uma vez, e o Douglas aceitou isso. Para quem já tem veículo, o cabeçalho do painel diz algo como "Novidade: veja como usar o Gasolinha". O texto exato fica a critério de quem constrói; incluir esse cabeçalho foi decisão minha.

### Quais clipes aparecem

Cada clipe some quando a pessoa já usou aquela função. Isso é derivado dos dados, sem nenhum controle extra:

| Clipe | Some quando |
|---|---|
| Cadastrar veículo | existe ≥ 1 veículo ativo |
| Registrar abastecimento | existe ≥ 1 abastecimento em qualquer veículo |
| Registrar manutenção | existe ≥ 1 manutenção em qualquer veículo |

O dashboard já carrega `vehicles` com `refuels`. A contagem de manutenções não é carregada hoje, então precisa de uma consulta leve (`count`, `head: true`) feita só quando o tutorial ainda pode aparecer.

Se nenhum clipe sobrar, o tutorial não aparece.

### Plano Grátis e manutenção

No plano Grátis o limite de manutenções é 0 (`lib/plans.ts`), então o clipe de manutenção vira um **anúncio**, mas sem pergunta antes (mudança pedida pelo Douglas depois de ver funcionando; a versão anterior pedia "Agora não" / "Ver como funciona"):

- O vídeo toca sozinho, como os outros, com o selo "Planos pagos" por cima.
- O texto deixa claro que é só dos planos pagos: "Só nos planos pagos: registre as manutenções do seu veículo e receba lembretes de troca de óleo, pneus e revisões."
- O botão **"Conhecer os planos"** aparece direto nesse passo e leva para `/account`. É lá que os planos aparecem hoje; a tela de assinatura também aponta "Ver planos" para lá.

Nos planos pagos, o clipe de manutenção se comporta como os outros dois. O plano usado é o plano efetivo (`getEffectivePlan`), que o dashboard já calcula.

### Forma do carrossel

O rascunho aprovado está em `.superpowers/brainstorm/…/carrossel.html`.

- Um painel sobe de baixo (bottom sheet) sobre o dashboard escurecido.
- Por clipe: vídeo (autoplay, muted, loop, `playsInline`), título curto, uma frase de explicação, bolinhas de progresso e botões.
- Botões: "Pular tutorial" à esquerda; "Voltar" (a partir do 2º clipe) e "Próximo" à direita. No último clipe, "Próximo" vira "Concluir".
- Textos dos clipes (ponto de partida, podem ser ajustados):
  - **Cadastre seu veículo:** "Toque em Cadastrar veículo, informe modelo e combustível. Leva menos de um minuto."
  - **Registre cada abastecimento:** "Hodômetro, litros e valor. A partir do 2º, o app calcula seu km/L sozinho."
  - **Manutenções do seu veículo:** veja a seção anterior para o Grátis. Nos planos pagos, um texto equivalente aos outros dois.

### Dispensar e rever

- **Qualquer forma de fechar conta como dispensar** e grava no `localStorage` a chave `gasolinha:tutorial-dismissed:<userId>`. Isso inclui "Pular tutorial", "Concluir", "Conhecer os planos", tocar no fundo escurecido, Esc e o gesto de voltar do Android. A partir daí, o tutorial não abre mais sozinho naquele navegador. Na prática ele abre sozinho no máximo uma vez por navegador. Decisão minha, em linha com o anti-objetivo "não insistir".
- "Conhecer os planos" leva para `/account`. Com o billing desligado, essa tela mantém o fluxo atual de "registrar interesse", e o botão não muda. Decisão minha.
- A chave **não** pode começar com `gasolinha:cache:`, porque o logout limpa esse prefixo (`clearCache` em `app/(app)/layout.tsx`).
- `localStorage` indisponível (modo privado, bloqueado): o tutorial abre, e o fato de não conseguir gravar não pode quebrar nada. Siga o padrão try/catch de `components/install-prompt-banner.tsx`.
- **Rever:** um item "Ver tutorial" no menu da conta (`app/(app)/layout.tsx`) abre o carrossel com **todos** os clipes, inclusive os de funções já usadas. A regra Grátis/manutenção continua valendo.

Limitação conhecida e aceita: no iPhone, o app instalado na tela inicial tem um armazenamento separado do Safari. Então quem dispensou no Safari vê o tutorial mais uma vez no app instalado. O mesmo vale para outro navegador ou aparelho.

## Landing page

A landing é marketing para quem não está logado e se comporta igual para todos os visitantes: não tem regra de "já viu" nem nada personalizado. Os clipes entram na seção "Como funciona" (`components/landing/how-it-works.tsx`, âncora `#como-funciona`), um sobre cada passo. O CTA "Ver como funciona" do hero já rola até lá.

Os passos da landing são: 1. Cadastre seu veículo · 2. Registre o abastecimento · 3. **Acompanhe o consumo**. O passo 3 não corresponde a nenhum clipe do app. **Decisão minha:** o script grava um quarto clipe, **"ver consumo"**: com dois abastecimentos já registrados, toca no card do veículo e acende o km/L calculado. Esse clipe só aparece na landing. A manutenção continua com sua seção própria e não ganha vídeo na landing.

Na landing, os vídeos não podem pesar no carregamento inicial: `preload="none"` (ou `metadata`) com poster, e play quando a seção entra na tela (IntersectionObserver), sempre muted, loop e `playsInline`.

## Geração dos vídeos

- É um spec Playwright dedicado, que **não** roda no `pnpm test:e2e` normal. Pode ser um projeto separado no `playwright.config.ts` ou uma config própria, acionado por um script como `pnpm tutorial:record`.
- Ele reaproveita a infraestrutura E2E: o service-role cria um usuário de teste próprio e o apaga no fim (`e2e/helpers/admin.ts`), e a fixture `preparedPage` (`e2e/helpers/fixtures.ts`) neutraliza o SW, o banner de instalação e o aviso de GNV. Para gravar o clipe de manutenção, o usuário precisa estar num plano pago, setado via admin.
- Viewport 375×812 e gravação de vídeo nativa do Playwright (`recordVideo`), **um vídeo por clipe** (contexto novo por clipe).
- O destaque vem de um overlay injetado na página pelo script, nunca de código do app. Ele faz quatro coisas: escurece a tela, recorta um buraco sobre o elemento-alvo (`box-shadow` gigante ou SVG mask), põe contorno amarelo e anima um indicador de toque antes do clique. Esse overlay não pode bloquear o clique real: use `pointer-events: none`.
- O ritmo é desacelerado para ser legível: pausa antes e depois de cada destaque, e digitação com delay.
- Saída: arquivos em `public/tutorial/` (`veiculo`, `abastecimento`, `manutencao`, `consumo`), cada um com o vídeo e um poster (quadro representativo).

## Restrições

- **Formato:** o Playwright grava em WebM. Para o Safari/iOS tocar com segurança, converta para **MP4 (H.264)** e, se quiser, sirva WebM como primeira `<source>`. A conversão usa `ffmpeg`, que **não está instalado** nesta máquina hoje. Ele é dependência só de quem grava, não do app (`brew install ffmpeg`). Decisão minha.
- **Tamanho:** o alvo é ≤ ~500 KB por clipe. O "exibir sempre" depende disso. Se algum clipe passar muito disso, a decisão volta para o Douglas.
- **Service worker:** confira se `public/sw.js` faz cache de `/tutorial/*`. Cachear vídeo grande no SW não é desejado sem decisão.
- **Suíte E2E:** o carrossel cobre o dashboard de qualquer usuário de teste novo. A fixture `preparedPage` precisa marcar o tutorial como dispensado por padrão, como já faz com o aviso de GNV, com um opt-out (`test.use(...)`) para o spec do próprio tutorial.
- Next.js 16: antes de mexer em código específico do Next, leia `node_modules/next/dist/docs/`.
- Mobile-first em 375px. Respeite `prefers-reduced-motion`: sem autoplay e com poster + play manual.
- Commits só com ordem explícita do Douglas.

## Testes

- **Unitário** (`lib/*.test.ts`, node:test): a função pura que decide os clipes visíveis a partir de `{ vehicleCount, refuelCount, maintenanceCount, plan, modo: "auto" | "rever" }`, cobrindo os casos de todos usados, Grátis com manutenção e modo rever.
- **E2E:** um usuário novo vê o carrossel. "Pular", e também fechar pelo fundo, faz o tutorial não voltar no reload. "Ver tutorial" no menu reabre. Grátis vê a manutenção com o selo "Planos pagos" e "Conhecer os planos". "Voltar" retorna ao passo anterior.

## Deixado para quem for construir

- O nome e o caminho dos componentes (sugestão: `components/onboarding-tutorial.tsx` + `lib/tutorial.ts` para a regra pura).
- O componente de sheet (há `Dialog` em `components/ui/`, ou um sheet do shadcn).
- A técnica exata do overlay de destaque e os tempos de pausa.
- O layout dos vídeos dentro da seção "Como funciona" no desktop e no mobile.
