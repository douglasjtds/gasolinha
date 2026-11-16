# Gasolinha - Landing Page Spec

> Especificação estrutural da landing page. Sem copy — apenas estrutura, layout e diretrizes visuais por seção.

---

## Estrutura de Seções

```
1. Header/Nav
2. Hero
3. Problem
4. Solution
5. Features (4)
6. How it Works (3 steps)
7. Pricing (3 tiers)
8. FAQ
9. CTA Final
10. Footer
```

**Nota:** Sem seção de Logos/Social Proof no lançamento (produto novo, sem clientes ainda). Sem seção de Testimonials (mesma razão). Adicionar ambas quando houver base de usuários.

**Nota (manutenção):** A seção de manutenção (`components/landing/maintenance.tsx`) fica após Solution e não consta no índice acima. Um dos bullets é "Vendeu o carro? O histórico vai junto" (transferência de veículo).

---

## 1. HEADER/NAV

**Objetivo:** Navegação mínima com CTA de cadastro sempre acessível.

**Elementos:**
- Logo (esquerda) — logotipo + ícone
- Links de navegação (centro): Features, Preços, FAQ — máximo 3
- CTA secundário (direita): "Entrar"
- CTA primário (direita): "Começar grátis" — botão com background accent

**Layout:**
- Horizontal, full width, altura ~64px
- Sticky on scroll com background sólido (transparente apenas no hero)
- Mobile: logo + hamburger menu. CTA primário sempre visível.

**Diretrizes:**
- Nav minimalista — não competir com o hero
- Links usam scroll suave para as seções
- No mobile, menu hamburguer abre overlay com links + CTAs

---

## 2. HERO

**Objetivo:** Comunicar a proposta de valor em 5 segundos. Converter visitante em cadastro.

**Elementos:**
- Headline (H1) — benefício principal, não feature
- Subheadline — 1-2 frases explicando como entrega o benefício
- CTA primário: "Começar grátis" — botão grande, cor accent
- CTA secundário: "Ver como funciona" — link/botão ghost que scrolla para "How it Works"
- Visual: mockup do app em uso no celular (screenshot real do produto)

**Layout:**
- Duas colunas em desktop: texto à esquerda, mockup à direita
- Coluna única em mobile: texto centralizado em cima, mockup embaixo
- Background: gradiente sutil com tons da paleta (vermelho-amarelo suave, não agressivo)
- Espaçamento generoso — above the fold, sem scroll necessário para entender

**Diretrizes:**
- Headline em fonte grande e bold (32-48px mobile, 48-64px desktop)
- Subheadline em cor muted, tamanho menor
- Mockup deve mostrar a tela de registro de abastecimento ou o dashboard com dados reais
- Badge opcional acima da headline: "Grátis para começar" ou "PWA — instale como app"

---

## 3. PROBLEM

**Objetivo:** Gerar identificação — "isso sou eu!" O visitante deve reconhecer sua própria dor.

**Elementos:**
- Headline da seção — frase que descreve a dor
- 3 cards de problemas, cada um com:
  - Ícone representativo
  - Título curto (problema)
  - Descrição em 1-2 frases

**Cards sugeridos:**
1. **Controle manual** — ícone de bloco de notas. Sobre anotar manualmente a cada abastecimento.
2. **Cálculos trabalhosos** — ícone de calculadora. Sobre calcular km/L toda vez.
3. **Sem histórico** — ícone de gráfico com X. Sobre não ter visão de tendências ou comparativos.

**Layout:**
- Headline centralizada
- Grid de 3 cards lado a lado (desktop) / empilhados (mobile)
- Background: neutro (branco ou cinza claro) para contraste com hero

**Diretrizes:**
- Tom empático, não dramático
- Linguagem coloquial do dia a dia do motorista
- Cards com borda sutil e ícone em cor accent

---

## 4. SOLUTION

**Objetivo:** Apresentar o Gasolinha como resposta direta aos problemas listados.

**Elementos:**
- Headline — frase que introduz a solução
- Descrição breve — 2-3 frases conectando problemas → solução
- Visual grande: screenshot/GIF do app mostrando o fluxo de registro + resultado com km/L
- CTA opcional: "Experimente grátis"

**Layout:**
- Texto centralizado acima, visual grande abaixo
- Ou: texto à esquerda, visual à direita (alternando com a seção de features)
- Visual com sombra sutil e border radius para parecer um dispositivo real

**Diretrizes:**
- Conexão explícita com os 3 problemas da seção anterior
- Visual deve mostrar o "aha moment": o km/L calculado automaticamente
- Se possível, GIF animado mostrando o preenchimento → cálculo instantâneo

---

## 5. FEATURES

**Objetivo:** Detalhar as 5 funcionalidades principais com foco em benefícios.

**Elementos:**
- 5 feature blocks, cada um com:
  - Ícone
  - Título (benefício, não feature técnica)
  - Descrição (2-3 frases)
  - Visual opcional: mini screenshot ou ilustração

**Features a destacar:**
1. **Registro rápido** — poucos campos, teclado numérico, < 30 segundos
2. **Cálculo automático** — km/L, preço por litro, km percorridos
3. **Múltiplos veículos** — cada veículo com seu histórico separado
4. **Instale como app** — PWA, sem ocupar memória, sempre atualizado
5. **Registro sem internet** — abastecimento salvo no aparelho e enviado sozinho quando a conexão voltar (só abastecimentos, em aparelho onde o app já foi aberto com login)

**Layout:**
- Bento grid assimétrico em desktop: 2 colunas, card principal ocupando duas linhas e os outros 4 preenchendo o restante
- Cards empilhados em mobile
- Feature principal (registro rápido) com card maior

**Diretrizes:**
- Cada feature resolve um dos problemas ou destaca um diferencial
- Títulos orientados a benefício: "Registre em 30 segundos" vs "Formulário de abastecimento"
- Ícones na cor accent, visuais em tons neutros

---

## 6. HOW IT WORKS

**Objetivo:** Mostrar que usar o app é simples — 3 passos.

**Elementos:**
- Headline da seção
- 3 steps numerados, cada um com:
  - Número grande (1, 2, 3) em cor accent
  - Título (verbo de ação)
  - Descrição breve (1 frase)
  - Visual: screenshot do step correspondente no app

**Steps:**
1. **Cadastre seu veículo** — nome, tipo, combustível
2. **Registre o abastecimento** — km, litros, valor
3. **Acompanhe o consumo** — km/L automático, histórico completo

**Layout:**
- Steps horizontais com linha/seta conectando em desktop
- Steps verticais (timeline) em mobile
- Visuais (screenshots) abaixo de cada step

**Diretrizes:**
- Máximo 3 steps — simplicidade é o argumento
- Verbos de ação no imperativo: "Cadastre", "Registre", "Acompanhe"
- O step 3 mostra o resultado final (dashboard com dados)

---

## 7. PRICING

**Objetivo:** Mostrar os planos e converter para cadastro gratuito.

**Elementos:**
- Headline da seção
- 3 cards de planos lado a lado:
  - Nome do plano
  - Preço (R$/mês)
  - Lista de features incluídas
  - CTA por card
- Toggle mensal/anual (opcional, pode ser só mensal no início)
- Badge "Mais popular" no plano intermediário

**Planos:**

| | Free | Básico | Pro |
|---|---|---|---|
| Preço | R$ 0 | ~R$ 9,90/mês | ~R$ 19,90/mês |
| Veículos | 1 | 2 | Até 4 |
| Registros | 5 | 100 por veículo | Ilimitados |
| Relatórios | ❌ | Básicos | Completos + filtros |
| CTA | "Começar grátis" | "Registrar interesse" | "Registrar interesse" |

**Banner Enterprise (abaixo dos 3 cards):**

- Card horizontal destacado com borda accent, dentro da mesma section `#precos`
- Ícone de prédio, título "Tem uma frota?", subtítulo "Plano Enterprise sob medida para empresas com múltiplos veículos. Valor a combinar."
- Dois CTAs lado a lado:
  - "Enviar email" — `mailto:` para o email de suporte (definido em `lib/plans.ts` como `SUPPORT_EMAIL`)
  - "WhatsApp" — reutiliza o número já usado em outros pontos da landing, com mensagem pré-preenchida de interesse no Enterprise

**Fonte única:** as informações de todos os planos vivem em `lib/plans.ts` (`PLANS`, `PLAN_ORDER`, `PUBLIC_PLANS`). Tanto a landing quanto a área logada (`/account`) consomem essa mesma constante — qualquer mudança de limites, preço ou features acontece em um único lugar.

**Layout:**
- 3 cards lado a lado (desktop), com o intermediário levemente elevado/destacado
- Cards empilhados em mobile com o recomendado primeiro
- Background neutro, cards com borda. Card recomendado com borda accent.

**Diretrizes:**
- Free tier em destaque como porta de entrada
- "Sem cartão de crédito" no plano free
- Features listadas com ✅ e ❌ para clareza
- CTA do free é o mais proeminente (converter para cadastro primeiro)

---

## 8. FAQ

**Objetivo:** Eliminar objeções e dúvidas que impedem o cadastro.

**Elementos:**
- Headline da seção
- 8-10 perguntas em formato accordion

**Perguntas sugeridas:**
1. O app é realmente gratuito?
2. Funciona com qualquer veículo?
3. Precisa baixar na App Store / Google Play?
4. Funciona sem internet?
5. Meus dados ficam salvos se eu trocar de celular?
6. Como funciona o cálculo de km/L?
7. Posso usar para mais de um veículo?
8. O que acontece quando atinjo o limite do plano grátis?
9. Meus dados estão seguros?
10. Se eu vender meu carro, o histórico se perde?

**Layout:**
- Accordion centralizado, largura máxima ~720px
- Pergunta em bold, resposta em texto regular
- Ícone de + / - para expandir/recolher

**Diretrizes:**
- Respostas curtas e diretas (2-3 frases máximo)
- Focar em objeções de conversão: preço, segurança, praticidade
- Link para contato no final se a dúvida não foi respondida

---

## 9. CTA FINAL

**Objetivo:** Última chance de converter. Reforçar a proposta de valor.

**Elementos:**
- Headline de fechamento — reforça o benefício principal
- Subheadline — remove fricção ("Grátis, sem cartão, pronto em 30 segundos")
- CTA primário: "Começar grátis agora" — botão grande
- CTA secundário: "Voltar ao topo" ou nenhum

**Layout:**
- Full width com background diferenciado (gradiente accent suave ou cor sólida escura)
- Texto centralizado
- Espaçamento generoso (padding vertical grande)

**Diretrizes:**
- Não introduzir informação nova — apenas reforçar
- Tom de urgência leve: "Comece a economizar hoje"
- Sem campos de formulário aqui — CTA leva à tela de cadastro

---

## 10. FOOTER

**Objetivo:** Links úteis e informações legais.

**Elementos:**
- Logo (versão reduzida)
- Colunas de links:
  - Produto: Features, Preços, FAQ
  - Legal: Termos de Uso, Política de Privacidade
  - Contato: Email, redes sociais (se houver)
- Copyright

**Layout:**
- 3-4 colunas em desktop, empilhadas em mobile
- Background escuro (funciona bem em light e dark mode)
- Altura compacta

**Diretrizes:**
- Minimalista — não precisa ser elaborado
- Links legais obrigatórios (Termos + Privacidade)
- Sem newsletter signup no MVP (não há conteúdo recorrente ainda)

---

## Hierarquia de CTAs

| Posição | CTA | Tipo | Destino |
|---------|-----|------|---------|
| Header | "Começar grátis" | Primário (botão accent) | Tela de cadastro |
| Header | "Entrar" | Secundário (link) | Tela de login |
| Hero | "Começar grátis" | Primário (botão grande) | Tela de cadastro |
| Hero | "Ver como funciona" | Terciário (ghost/link) | Scroll para "How it Works" |
| Solution | "Experimente grátis" | Secundário | Tela de cadastro |
| Pricing | "Começar grátis" (free) | Primário | Tela de cadastro |
| Pricing | "Assinar" (pago) | Secundário | Checkout (MVP 2) / Interesse (MVP 1) |
| CTA Final | "Começar grátis agora" | Primário (botão grande) | Tela de cadastro |

**Regra:** Todo CTA principal leva ao cadastro. No MVP 1, botões de plano pago levam à tela de "Deixar interesse".

---

## Especificações Técnicas

**Responsividade:**
- Breakpoints: 375px (mobile), 768px (tablet), 1024px (desktop), 1280px (wide)
- Mobile-first: toda seção funciona em 375px primeiro

**Performance:**
- Target: Lighthouse score > 90
- Imagens: WebP, lazy loading, srcset para responsividade
- Fontes: preload da Inter, font-display: swap

**SEO:**
- Meta title e description otimizados
- Open Graph image (preview para compartilhamento)
- Semântica: H1 no hero, H2 em cada seção, hierarquia correta
- Schema markup para SoftwareApplication (opcional)

**Acessibilidade:**
- Contraste mínimo AA (4.5:1) em todos os textos
- Labels em todos os campos interativos
- Navegação por teclado funcional
- alt text em todas as imagens

---

## Checklist Pré-Launch

### Conteúdo
- [ ] Headline comunica benefício em 5 segundos?
- [ ] CTAs claros e óbvios em cada seção?
- [ ] FAQ responde as principais objeções?
- [ ] Preços claros e sem surpresas?

### Design
- [ ] Mobile responsivo em todas as seções?
- [ ] Hierarquia visual clara (headline > subheadline > body)?
- [ ] Espaçamento consistente entre seções?
- [ ] Mockups do app são screenshots reais?

### Técnico
- [ ] Meta tags (title, description)?
- [ ] Open Graph image configurada?
- [ ] Favicon?
- [ ] Load time < 3 segundos?
- [ ] PWA manifest referenciado?
- [ ] Analytics configurado?

### Conversão
- [ ] CTA above the fold visível?
- [ ] Formulário de cadastro funcionando?
- [ ] Fluxo: LP → Cadastro → App funciona end-to-end?
