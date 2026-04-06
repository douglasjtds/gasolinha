# Gasolinha — Plano de Migração para React Native

**Autor:** Douglas Tertuliano
**Data:** 05/04/2026
**Status:** Draft
**Pré-requisito:** MVP 2 estável (pagamentos + relatórios funcionando)

---

## Visão Geral

Este documento descreve o plano de migração do Gasolinha para React Native, mantendo o PWA em pleno funcionamento como canal principal. O objetivo é oferecer ao usuário **três formas de usar o Gasolinha**:

1. **PWA (navegador)** — acesso direto via URL, sem instalação
2. **App iOS** — download na App Store
3. **App Android** — download na Google Play

As três versões compartilham o mesmo backend (Supabase) e a mesma conta de usuário. O usuário pode alternar entre elas sem perda de dados.

---

## Estratégia: PWA + React Native em Paralelo

### Por que manter o PWA?

O PWA **não será descontinuado**. Ele permanece como o canal de menor fricção:

- **Zero instalação** — funciona no navegador de qualquer dispositivo
- **SEO e descoberta** — a landing page e o app vivem no mesmo domínio
- **Custo zero de distribuição** — sem review de App Store, sem delays de aprovação
- **Fallback universal** — funciona em qualquer device com navegador moderno
- **Onboarding mais rápido** — CTA "Começar grátis" leva direto ao app, sem passar por loja

### Por que adicionar apps nativos?

- **Presença nas lojas** — credibilidade e descoberta orgânica (ASO)
- **Push notifications confiáveis** — PWA push é limitado no iOS
- **Experiência mais polida** — transições nativas, haptic feedback, deep links
- **Widgets** — widget de atalho para registrar abastecimento (futuro)
- **OCR nativo** — acesso à câmera para leitura de odômetro/bomba (v3)
- **Offline-first robusto** — SQLite local com sync para Supabase

### Princípio fundamental

> O PWA é o produto principal. Os apps nativos são **canais adicionais** de distribuição que oferecem uma experiência aprimorada.

---

## Fase 0: Preparação (antes de escrever código nativo)

**Duração estimada:** 1 semana
**Quando:** Após MVP 2 estar estável em produção

### 0.1 — Extrair lógica compartilhada para pacote isolado

Criar um pacote `@gasolinha/core` (ou pasta `packages/core`) com:

- **Tipos TypeScript** — `Vehicle`, `Refuel`, `Profile`, `Plan`, etc.
- **Constantes** — limites do plano free, tipos de combustível, tipos de veículo
- **Funções de cálculo** — `calculateKmPerLiter()`, `calculatePricePerLiter()`, `calculateKmDriven()`
- **Validações** — odômetro > anterior, campos numéricos positivos, limite de registros
- **Queries Supabase** — funções puras que recebem o client e retornam dados:

  ```typescript
  // packages/core/queries/vehicles.ts
  export async function getVehicles(client: SupabaseClient, userId: string) { ... }
  export async function createVehicle(client: SupabaseClient, data: NewVehicle) { ... }
  ```

**Resultado:** Tanto o PWA (Next.js) quanto o app React Native importam de `@gasolinha/core`.

### 0.2 — Configurar monorepo

Migrar o projeto para monorepo com workspaces:

```
gasolinha/
├── packages/
│   ├── core/              ← lógica compartilhada (tipos, cálculos, queries)
│   ├── web/               ← PWA atual (Next.js) — move tudo pra cá
│   └── mobile/            ← React Native app (novo)
├── supabase/              ← schema, migrations (compartilhado)
├── instructions/          ← docs do projeto (compartilhado)
├── package.json           ← workspace root
└── turbo.json             ← Turborepo config (opcional)
```

**Ferramentas recomendadas:**

- **npm workspaces** ou **pnpm workspaces** — para gerenciar dependências
- **Turborepo** (opcional) — para builds paralelos e cache

### 0.3 — Configurar Supabase para múltiplos clients

O Supabase já funciona com qualquer client HTTP. Ajustes necessários:

- **OAuth redirect URIs** — adicionar deep links do app nativo (`gasolinha://auth/callback`)
- **CORS** — garantir que o Supabase aceita requests do app nativo (por padrão já aceita)
- **Supabase Auth** — instalar `@supabase/supabase-js` no projeto React Native (mesmo SDK, setup diferente para persistência de sessão)

---

## Fase 1: Setup do App React Native

**Duração estimada:** 1 semana
**Dependência:** Fase 0 completa

### 1.1 — Criar projeto com Expo

```bash
npx create-expo-app packages/mobile --template expo-template-blank-typescript
```

**Por que Expo:**

- Build de iOS e Android sem Xcode/Android Studio local (EAS Build)
- OTA updates (atualizar o app sem passar pela loja)
- SDK rico (câmera, notificações, haptics, etc.)
- Compatível com módulos nativos via Expo Modules ou dev clients

### 1.2 — Dependências iniciais

| Pacote | Função |
|--------|--------|
| `@supabase/supabase-js` | Client Supabase (mesmo do PWA) |
| `@react-navigation/native` | Navegação entre telas |
| `@react-navigation/native-stack` | Stack navigator (principal) |
| `react-native-mmkv` ou `expo-secure-store` | Persistência de sessão (substitui cookies) |
| `nativewind` | Tailwind CSS para React Native (opcional, facilita migração) |
| `react-native-svg` | Ícones Lucide (via `lucide-react-native`) |
| `expo-haptics` | Feedback tátil |
| `expo-notifications` | Push notifications |

### 1.3 — Configurar autenticação

A sessão no React Native não usa cookies — usa storage nativo:

```typescript
// packages/mobile/lib/supabase.ts
import { createClient } from '@supabase/supabase-js'
import * as SecureStore from 'expo-secure-store'

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: {
      getItem: (key) => SecureStore.getItemAsync(key),
      setItem: (key, value) => SecureStore.setItemAsync(key, value),
      removeItem: (key) => SecureStore.deleteItemAsync(key),
    },
    autoRefreshToken: true,
    persistSession: true,
  },
})
```

Para Google OAuth no app nativo, usar `expo-auth-session` ou `expo-web-browser` com deep link de callback.

---

## Fase 2: Reconstruir Telas

**Duração estimada:** 2-3 semanas
**Dependência:** Fase 1 completa

### Mapeamento de telas PWA → React Native

| Tela PWA | Rota Next.js | Tela React Native | Complexidade |
|----------|-------------|-------------------|-------------|
| Login | `/login` | `LoginScreen` | Média (OAuth nativo) |
| Cadastro | `/signup` | `SignupScreen` | Baixa |
| Dashboard | `/dashboard` | `DashboardScreen` | Baixa |
| Detalhe do veículo | `/vehicle/[id]` | `VehicleDetailScreen` | Baixa |
| Novo veículo | `/vehicle/new` | `NewVehicleScreen` | Baixa |
| Novo abastecimento | `/vehicle/[id]/refuel` | `NewRefuelScreen` | Baixa |
| Upsell | `/upgrade` | `UpgradeScreen` | Baixa |

### Navegação

```
AuthStack (não logado)
├── LoginScreen
└── SignupScreen

AppStack (logado)
├── DashboardScreen
├── VehicleDetailScreen
├── NewVehicleScreen
├── NewRefuelScreen
└── UpgradeScreen
```

### Estilização

**Opção recomendada: NativeWind** (Tailwind para React Native)

Permite reaproveitar a mentalidade Tailwind do PWA. As classes não são 100% iguais, mas a lógica é a mesma:

```tsx
// PWA (Next.js)
<div className="bg-white rounded-lg p-4 border border-gray-200">

// React Native (NativeWind)
<View className="bg-white rounded-lg p-4 border border-gray-200">
```

**Cores e tokens:** importar do `@gasolinha/core` para garantir consistência com o PWA.

### Componentes a reconstruir

| Componente PWA (shadcn/ui) | Equivalente React Native |
|----------------------------|------------------------|
| `Button` | Componente customizado ou React Native Paper `Button` |
| `Input` | `TextInput` nativo com estilização |
| `Card` | `View` com estilização (borda, radius, padding) |
| `RadioGroup` | Componente customizado ou React Native Paper `RadioButton.Group` |
| `Dialog` | React Navigation modal ou `react-native-modal` |
| `Toast` (Sonner) | `react-native-toast-message` ou `expo-notifications` local |
| `Accordion` | Não necessário (FAQ só existe na LP/PWA) |

### O que NÃO precisa ser recriado no app nativo

- **Landing page inteira** — a LP continua exclusiva do PWA/web
- **SEO/meta tags** — não se aplica a apps nativos
- **Service worker** — não existe no contexto nativo
- **FAQ accordion** — conteúdo só da LP
- **Header/Nav** — substituído pela navegação nativa do sistema

---

## Fase 3: Features Nativas Exclusivas

**Duração estimada:** 1-2 semanas
**Dependência:** Fase 2 completa (telas core funcionando)

### 3.1 — Push Notifications

Notificações que o PWA não consegue entregar de forma confiável no iOS:

- **Lembrete de registro** — "Faz X dias que você não registra um abastecimento"
- **Resumo semanal** — "Seu consumo médio essa semana foi X km/L"
- **Limite próximo** — "Você usou 4 de 5 registros gratuitos"

Implementar com `expo-notifications` + Supabase Edge Functions para envio.

### 3.2 — Haptic Feedback

Feedback tátil sutil em ações importantes:

- Ao salvar abastecimento com sucesso
- Ao atingir limite free
- Em toggles e seletores

### 3.3 — Deep Links

```
gasolinha://dashboard
gasolinha://vehicle/{id}
gasolinha://vehicle/{id}/refuel
```

Permite abrir telas específicas do app a partir de links externos (emails, notificações, QR codes).

### 3.4 — Preparação para OCR (v3)

O app nativo já pode incluir a infraestrutura de câmera para o futuro:

- Permissão de câmera configurada
- `expo-camera` instalado
- Tela placeholder: "Em breve: tire foto do odômetro"

---

## Fase 4: Publicação nas Lojas

**Duração estimada:** 1-2 semanas
**Dependência:** Fase 3 completa + testes

### 4.1 — Preparação

| Item | iOS | Android |
|------|-----|---------|
| Conta de desenvolvedor | Apple Developer ($99/ano) | Google Play Console ($25 único) |
| Ícone do app | 1024×1024 PNG | 512×512 PNG |
| Screenshots | 6.7" e 5.5" (iPhone) | Phone e Tablet |
| Descrição na loja | PT-BR, com keywords | PT-BR, com keywords |
| Política de privacidade | URL pública (já existe no PWA) | URL pública |
| Classificação | Finanças/Utilitários | Finanças/Utilitários |

### 4.2 — Build e submissão com EAS

```bash
# Build para iOS
eas build --platform ios --profile production

# Build para Android
eas build --platform android --profile production

# Submeter para as lojas
eas submit --platform ios
eas submit --platform android
```

### 4.3 — Checklist pré-submissão

- [ ] Todas as 7 telas funcionando em iOS e Android
- [ ] Login com email + Google OAuth funcionando
- [ ] Cálculo de km/L correto (testar edge cases)
- [ ] Limites free aplicados corretamente
- [ ] Upsell screen aparece ao atingir limite
- [ ] Push notifications funcionando (se implementadas)
- [ ] Sem crashes em testes manuais (10+ cenários)
- [ ] Performance aceitável em devices low-end
- [ ] Ícone, splash screen e screenshots prontos
- [ ] Política de privacidade atualizada mencionando app nativo
- [ ] Deep links configurados e testados

---

## Fase 5: Atualizar a Landing Page — Três Opções de Uso

**Duração estimada:** 2-3 dias
**Dependência:** Apps publicados e aprovados nas lojas

### 5.1 — Nova seção: "Use como preferir"

Adicionar uma seção na landing page (entre "How it Works" e "Pricing") apresentando as três opções:

```
Seção: "Use do seu jeito"

Headline: "Disponível onde você estiver"
Subheadline: "Escolha como quer usar o Gasolinha — seus dados ficam sincronizados em qualquer plataforma."

[Card 1: Navegador]          [Card 2: iPhone]           [Card 3: Android]
Ícone: Globe/Monitor          Ícone: Apple logo          Ícone: Android logo / Play Store
Título: "Use no navegador"    Título: "Baixe para iPhone" Título: "Baixe para Android"
Desc: "Acesse direto pelo     Desc: "App nativo com       Desc: "App nativo com
celular ou computador,        notificações e              notificações e
sem instalar nada.            experiência otimizada."     experiência otimizada."
Zero espaço ocupado."
CTA: "Abrir no navegador"    CTA: "App Store"            CTA: "Google Play"
→ leva ao /login              → link App Store             → link Google Play
Badge: "Sem instalação"       Badge: "Novo"               Badge: "Novo"
```

### 5.2 — Atualizar seção de Features

A feature "Instale como app" (atual feature 4 do bento grid) deve ser **substituída ou expandida**:

**Antes:**
> "Instale como app — PWA, sem ocupar memória, sempre atualizado"

**Depois:**
> "Use em qualquer lugar — No navegador, iPhone ou Android. Seus dados ficam sincronizados. Escolha o que funciona melhor pra você."

### 5.3 — Atualizar FAQ

Adicionar/modificar perguntas:

**Pergunta existente (modificar):**
> "Precisa baixar na App Store / Google Play?"

**Nova resposta:**
> "Você escolhe! O Gasolinha funciona direto no navegador, sem instalar nada. Mas se preferir, temos apps nativos na App Store e Google Play com notificações e experiência otimizada. Seus dados são os mesmos em qualquer plataforma."

**Nova pergunta:**
> "Se eu usar o app e o navegador, meus dados ficam sincronizados?"

**Resposta:**
> "Sim! Sua conta é a mesma em todas as plataformas. Registrou pelo app? Aparece no navegador. E vice-versa. Tudo sincronizado em tempo real."

### 5.4 — Badges no Hero

Atualizar o badge opcional do hero:

**Antes:** "PWA — instale como app"

**Depois:** "Disponível no navegador, App Store e Google Play"

### 5.5 — Footer

Adicionar links para as lojas no footer:

```
Produto: Features, Preços, FAQ
Apps: App Store, Google Play         ← novo
Legal: Termos de Uso, Privacidade
Contato: Email
```

---

## Estrutura atualizada da Landing Page

```
1. Header/Nav              (sem mudanças)
2. Hero                    (badge atualizado)
3. Problem                 (sem mudanças)
4. Solution                (sem mudanças)
5. Features                (feature 4 atualizada)
6. How it Works            (sem mudanças)
7. ★ Plataformas           (NOVA SEÇÃO — 3 cards)
8. Pricing                 (sem mudanças)
9. FAQ                     (perguntas atualizadas)
10. CTA Final              (sem mudanças)
11. Footer                 (links das lojas)
```

---

## Cronograma Resumido

| Fase | Duração | Pré-requisito |
|------|---------|---------------|
| **Fase 0:** Preparação (core, monorepo) | 1 semana | MVP 2 estável |
| **Fase 1:** Setup React Native + Expo | 1 semana | Fase 0 |
| **Fase 2:** Reconstruir telas | 2-3 semanas | Fase 1 |
| **Fase 3:** Features nativas | 1-2 semanas | Fase 2 |
| **Fase 4:** Publicação nas lojas | 1-2 semanas | Fase 3 |
| **Fase 5:** Atualizar landing page | 2-3 dias | Fase 4 (apps aprovados) |
| **Total estimado** | **6-9 semanas** | |

---

## Custos Adicionais

| Item | Custo | Frequência |
|------|-------|-----------|
| Apple Developer Account | $99 (~R$500) | Anual |
| Google Play Console | $25 (~R$125) | Único |
| EAS Build (Expo) | Gratuito (free tier: 30 builds/mês) | — |
| EAS Submit | Gratuito | — |
| **Total primeiro ano** | **~R$625** | |

---

## Riscos e Mitigações

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| Rejeição na App Store (Apple review) | Média | Alto | Seguir Human Interface Guidelines, testar com TestFlight antes |
| Divergência de features entre PWA e app | Alta | Médio | Core compartilhado em `@gasolinha/core`, changelog unificado |
| Manutenção duplicada de UI | Média | Médio | NativeWind para manter padrão Tailwind, design system documentado |
| OAuth flow quebrar no nativo | Baixa | Alto | Testar com Expo AuthSession em dev, ter fallback para email/senha |
| Scope creep nativo (widgets, watch, etc.) | Alta | Médio | Seguir este doc rigorosamente. Features nativas só nas fases definidas |
| Overhead de manter 3 plataformas | Média | Médio | PWA é o produto principal, apps nativos seguem o PWA (nunca o contrário) |

---

## Regra de Ouro

Quando em dúvida sobre uma feature nativa, pergunte:

> "Essa feature **precisa** ser nativa ou pode ser entregue via PWA?"

Se pode ser PWA → implementar lá primeiro.
Se precisa ser nativa (câmera, push, widgets) → implementar no app.
Se é melhoria de UX (haptics, transições) → implementar no app quando houver tempo.

---

## Decisões em Aberto

- [ ] **NativeWind vs StyleSheet puro** — NativeWind facilita a migração mas adiciona dependência. Decidir na Fase 1 após prototipagem.
- [ ] **Expo managed vs bare workflow** — Managed é mais simples, bare dá mais controle. Começar managed, migrar se necessário.
- [ ] **Offline-first** — Implementar SQLite local com sync para Supabase? Ou depender de conexão? Decidir baseado no feedback de usuários do PWA.
- [ ] **Monorepo tool** — npm workspaces puro ou Turborepo? Avaliar complexidade na Fase 0.
- [ ] **Estratégia de updates** — OTA updates (Expo Updates) para bugfixes, builds completos para features novas? Definir política.
