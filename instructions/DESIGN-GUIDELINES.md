# Gasolinha - Design Guidelines

> Diretrizes visuais para manter consistência em todas as telas do produto e landing page.

---

## Identidade Visual

**Estilo:** Clean, moderno, mobile-first. Funcional sem ser frio.  
**Referências:** Linear (organização e clareza), Resend (simplicidade e tipografia), Cal.com (acessibilidade e tons quentes).  
**Personalidade:** Prático, confiável, direto ao ponto — como um bom mecânico.

---

## Paleta de Cores

### Light Mode (Padrão)

| Token | Hex | Uso |
|-------|-----|-----|
| `--background` | `#FFFFFF` | Background principal |
| `--background-subtle` | `#F9FAFB` | Background de cards, seções alternadas |
| `--foreground` | `#111827` | Texto principal |
| `--foreground-muted` | `#6B7280` | Texto secundário, labels, placeholders |
| `--border` | `#E5E7EB` | Bordas de cards, inputs, divisores |
| `--border-strong` | `#D1D5DB` | Bordas com mais contraste (inputs focados) |

### Dark Mode

| Token | Hex | Uso |
|-------|-----|-----|
| `--background` | `#09090B` | Background principal |
| `--background-subtle` | `#18181B` | Background de cards, seções alternadas |
| `--foreground` | `#FAFAFA` | Texto principal |
| `--foreground-muted` | `#A1A1AA` | Texto secundário |
| `--border` | `#27272A` | Bordas |
| `--border-strong` | `#3F3F46` | Bordas com mais contraste |

### Cores de Accent (Inspiração Shell)

| Token | Hex | Uso |
|-------|-----|-----|
| `--accent-primary` | `#DD1D21` | CTA principal, elementos de destaque, botões primários |
| `--accent-primary-hover` | `#B91C1C` | Hover do accent primary |
| `--accent-primary-light` | `#FEE2E2` | Background sutil para badges, alertas suaves |
| `--accent-secondary` | `#FBBC05` | Destaques secundários, badges, ícones, indicadores |
| `--accent-secondary-hover` | `#F59E0B` | Hover do accent secondary |
| `--accent-secondary-light` | `#FEF3C7` | Background sutil para highlights |

### Cores Semânticas

| Token | Hex | Uso |
|-------|-----|-----|
| `--success` | `#16A34A` | Consumo bom, registro salvo, indicadores positivos |
| `--success-light` | `#DCFCE7` | Background de sucesso |
| `--warning` | `#F59E0B` | Consumo médio, alertas leves |
| `--warning-light` | `#FEF3C7` | Background de alerta |
| `--danger` | `#DC2626` | Consumo alto, erros, validação |
| `--danger-light` | `#FEE2E2` | Background de erro |
| `--info` | `#2563EB` | Links, informações auxiliares |

### Uso das Cores de Consumo

Para indicar a qualidade do consumo km/L:
- **Bom** (`--success`): consumo acima da média do veículo
- **Normal** (`--foreground`): consumo dentro da média (±10%)
- **Alto** (`--danger`): consumo abaixo da média em mais de 10%

---

## Tipografia

### Font Family

**Principal:** Inter (Google Fonts)  
**Fallback:** system-ui, -apple-system, sans-serif

```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

font-family: 'Inter', system-ui, -apple-system, sans-serif;
```

**Por que Inter:**
- Excelente legibilidade em telas pequenas (mobile-first)
- Suporte a tabular-nums (essencial para dados numéricos alinhados)
- Amplamente usada em produtos SaaS modernos
- Grátis (Google Fonts)

### Escala Tipográfica

| Token | Size | Weight | Line Height | Uso |
|-------|------|--------|-------------|-----|
| `display` | 48px / 3rem | 700 (Bold) | 1.1 | Hero headline (desktop) |
| `h1` | 36px / 2.25rem | 700 (Bold) | 1.2 | Hero headline (mobile), títulos de página |
| `h2` | 28px / 1.75rem | 600 (Semibold) | 1.3 | Títulos de seção |
| `h3` | 22px / 1.375rem | 600 (Semibold) | 1.4 | Subtítulos, títulos de cards |
| `h4` | 18px / 1.125rem | 600 (Semibold) | 1.4 | Labels de destaque |
| `body` | 16px / 1rem | 400 (Regular) | 1.6 | Texto principal |
| `body-sm` | 14px / 0.875rem | 400 (Regular) | 1.5 | Texto secundário, descrições |
| `caption` | 12px / 0.75rem | 500 (Medium) | 1.4 | Labels, metadata, timestamps |
| `number-lg` | 32px / 2rem | 700 (Bold) | 1.1 | Destaque numérico (km/L grande) |
| `number` | 20px / 1.25rem | 600 (Semibold) | 1.2 | Valores numéricos em listas |

### Números Tabulares

Para dados numéricos (km/L, valores, litros), usar `font-variant-numeric: tabular-nums` para alinhamento vertical consistente em listas.

```css
.numeric-data {
  font-variant-numeric: tabular-nums;
}
```

---

## Espaçamento

### Escala Base: 4px

| Token | Valor | Uso |
|-------|-------|-----|
| `space-1` | 4px | Espaçamento mínimo entre ícone e texto inline |
| `space-2` | 8px | Padding interno de badges, gap entre elementos pequenos |
| `space-3` | 12px | Padding de inputs, gap entre itens de lista |
| `space-4` | 16px | Padding de cards, margin entre parágrafos |
| `space-5` | 20px | Gap entre grupos de elementos |
| `space-6` | 24px | Padding de containers, margin entre seções menores |
| `space-8` | 32px | Margin entre blocos de conteúdo |
| `space-10` | 40px | Padding vertical de seções da LP |
| `space-12` | 48px | Separação entre seções |
| `space-16` | 64px | Padding vertical de seções grandes da LP (desktop) |
| `space-20` | 80px | Separação entre seções da LP (desktop) |

### Regras de Espaçamento

- **Dentro de cards:** padding de `space-4` (16px) em mobile, `space-6` (24px) em desktop
- **Entre cards:** gap de `space-4` (16px) em mobile, `space-6` (24px) em desktop
- **Seções da LP:** padding vertical de `space-12` (48px) em mobile, `space-16` a `space-20` em desktop
- **Container:** max-width 1280px, padding horizontal `space-4` (16px) em mobile, `space-8` (32px) em desktop
- **Formulário:** gap de `space-3` (12px) entre campos, `space-4` (16px) entre grupos

---

## Border Radius

| Token | Valor | Uso |
|-------|-------|-----|
| `radius-sm` | 6px | Inputs, badges, tooltips |
| `radius-md` | 8px | Botões, dropdowns |
| `radius-lg` | 12px | Cards, modais |
| `radius-xl` | 16px | Cards grandes, seções destacadas |
| `radius-full` | 9999px | Avatares, pills, toggles |

**Regra geral:** elementos menores → radius menor. Elementos maiores → radius maior.

---

## Sombras

| Token | Valor | Uso |
|-------|-------|-----|
| `shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Inputs, badges |
| `shadow-md` | `0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)` | Cards, dropdowns |
| `shadow-lg` | `0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)` | Modais, cards elevados |
| `shadow-xl` | `0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)` | Mockups na LP |

**Regra:** Usar sombras com moderação. A maioria dos elementos usa borda sutil (`--border`) em vez de sombra. Sombras são reservadas para elementos que "flutuam" (modais, dropdowns, mockups na LP).

**Dark mode:** Sombras não funcionam bem em dark mode. Usar bordas (`--border`) como alternativa.

---

## Componentes shadcn/ui — Diretrizes de Uso

### Mapeamento de Componentes

| Contexto | Componente shadcn/ui | Customização |
|----------|---------------------|--------------|
| Botão primário (CTA) | `Button` variant="default" | Background `--accent-primary`, texto branco |
| Botão secundário | `Button` variant="outline" | Borda `--border`, texto `--foreground` |
| Botão ghost | `Button` variant="ghost" | Sem borda, hover com background sutil |
| Input de texto/número | `Input` | Border `--border`, focus ring `--accent-primary` |
| Seletor de combustível | `ToggleGroup` ou `RadioGroup` | Ícone + label curta para cada opção |
| Cards de veículo | `Card` | Padding `space-4`, borda `--border`, radius `radius-lg` |
| Registro no histórico | `Card` compacto | Layout horizontal, dados alinhados com tabular-nums |
| Modal de upsell | `Dialog` | Overlay, conteúdo centralizado, CTA em destaque |
| Accordion (FAQ) | `Accordion` | Apenas na LP, animação suave |
| Formulário | `Form` + `FormField` | Labels acima dos inputs, mensagens de erro abaixo |
| Toast (feedback) | `Sonner` (toast) | Posição bottom-center (mobile-friendly) |
| Select (tipo veículo) | `Select` | Dropdown simples com opções |
| Switch (dark mode) | `Switch` | Toggle no settings |
| Tabs (se necessário) | `Tabs` | Para alternar entre veículos ou seções |
| Badge (plano, status) | `Badge` | Cores semânticas conforme contexto |

### Customização do Tema shadcn/ui

No `tailwind.config.js` e `globals.css`, sobrescrever as variáveis CSS do shadcn/ui:

```css
@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 222.2 84% 4.9%;
    --primary: 358 78% 49%; /* --accent-primary #DD1D21 */
    --primary-foreground: 0 0% 100%;
    --secondary: 43 96% 50%; /* --accent-secondary #FBBC05 */
    --muted: 220 14.3% 95.9%;
    --muted-foreground: 220 8.9% 46.1%;
    --border: 220 13% 91%;
    --input: 220 13% 91%;
    --ring: 358 78% 49%;
    --radius: 0.5rem;
  }

  .dark {
    --background: 240 10% 3.9%;
    --foreground: 0 0% 98%;
    --primary: 358 78% 49%;
    --primary-foreground: 0 0% 100%;
    --secondary: 43 96% 50%;
    --muted: 240 3.7% 15.9%;
    --muted-foreground: 240 5% 64.9%;
    --border: 240 3.7% 15.9%;
    --input: 240 3.7% 15.9%;
    --ring: 358 78% 49%;
  }
}
```

---

## Ícones

**Biblioteca:** Lucide React (já incluída no shadcn/ui)

**Ícones sugeridos por contexto:**
| Contexto | Ícone Lucide | Nome |
|----------|-------------|------|
| Carro | `Car` | car |
| Moto | `Bike` | bike (ou usar custom SVG de moto) |
| Combustível | `Fuel` | fuel |
| Odômetro | `Gauge` | gauge |
| Valor/dinheiro | `DollarSign` ou `Banknote` | dollar-sign |
| Histórico | `History` | history |
| Relatório/gráfico | `BarChart3` | bar-chart-3 |
| Adicionar | `Plus` | plus |
| Configurações | `Settings` | settings |
| Usuário | `User` | user |
| Menu | `Menu` | menu |
| Fechar | `X` | x |
| Check/sucesso | `Check` | check |
| Alerta | `AlertTriangle` | alert-triangle |
| Info | `Info` | info |
| Seta/navegação | `ChevronRight` | chevron-right |
| Expandir (FAQ) | `ChevronDown` | chevron-down |

**Regras:**
- Tamanho padrão: 20px (5rem com base 4px)
- Cor: herda do texto (`currentColor`) por padrão
- Ícones em cards e features: 24px, cor `--accent-primary` ou `--accent-secondary`
- Stroke width: 2 (padrão do Lucide)

---

## Layout e Grid

### Container

```css
.container {
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 16px; /* mobile */
}

@media (min-width: 768px) {
  .container {
    padding: 0 32px;
  }
}
```

### Breakpoints (Tailwind padrão)

| Nome | Valor | Uso |
|------|-------|-----|
| `sm` | 640px | Ajustes menores em mobile grande |
| `md` | 768px | Tablet, layout 2 colunas |
| `lg` | 1024px | Desktop, layout completo |
| `xl` | 1280px | Wide desktop, max container |

### Grid do App (telas internas)

- **Mobile (< 768px):** coluna única, full width
- **Tablet/Desktop (≥ 768px):** sidebar opcional com lista de veículos + área principal
- **Formulário de registro:** single column sempre (mesmo em desktop), max-width 480px, centralizado

### Grid da LP

- **Hero:** 2 colunas em desktop (texto | mockup), 1 coluna em mobile
- **Problem cards:** 3 colunas em desktop, 1 em mobile (empilhados)
- **Features:** bento grid 2x2 em desktop, stack em mobile
- **How it Works:** 3 colunas horizontais em desktop, timeline vertical em mobile
- **Pricing:** 3 cards lado a lado em desktop, stack em mobile
- **FAQ:** coluna única centralizada, max-width 720px

---

## Animações e Transições

### Padrão

```css
transition: all 150ms ease;
```

| Tipo | Duração | Easing | Uso |
|------|---------|--------|-----|
| Hover/focus | 150ms | ease | Botões, links, inputs |
| Expand/collapse | 200ms | ease-in-out | Accordion, dropdowns |
| Modal entrada | 200ms | ease-out | Modais, dialogs |
| Modal saída | 150ms | ease-in | Fechamento de modais |
| Page transition | 300ms | ease-in-out | Navegação entre telas |

### Regras

- Animações sutis — nada que atrapalhe o uso rápido
- Sem animações de entrada em telas do app (o registro precisa ser instantâneo)
- Animações de scroll na LP são opcionais (fade-in ao scrollar)
- Respeitar `prefers-reduced-motion`: desabilitar animações quando solicitado

---

## Referências Visuais

| Referência | URL | O que observar |
|------------|-----|----------------|
| Linear | linear.app | Layout clean, tipografia bold, espaçamento generoso |
| Resend | resend.com | Simplicidade extrema, poucos elementos, contraste |
| Cal.com | cal.com | Tons quentes, acessibilidade, open source vibe |
| Dub.co | dub.co | LP simples e eficaz, bento grid |
| Shell brand | shell.com | Vermelho #DD1D21, amarelo #FBBC05, uso das cores |

---

## Regras Gerais

1. **Mobile-first sempre** — toda tela é desenhada para 375px primeiro
2. **Dados numéricos em destaque** — km/L é o dado mais importante, deve ter o maior destaque visual
3. **Feedback imediato** — toda ação do usuário tem resposta visual (toast, animação, mudança de estado)
4. **Consistência** — mesmos componentes, mesmos espaçamentos, mesmas cores em todo o produto
5. **Acessibilidade** — contraste AA mínimo, labels em tudo, navegação por teclado
6. **Performance** — imagens WebP, fonts preloaded, componentes lazy-loaded quando possível
7. **Sem decoração desnecessária** — cada elemento visual tem um propósito funcional
