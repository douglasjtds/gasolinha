# Gasolinha — PRD

**Autor:** Douglas Tertuliano  
**Data:** 20/03/2026  
**Status:** Approved

---

## Overview

Gasolinha é um app PWA mobile-first para registro e controle de consumo de combustível veicular. O motorista registra cada abastecimento (odômetro, litros, valor) e o sistema calcula automaticamente o consumo em km/L, mantendo histórico completo por veículo. O produto resolve uma dor real: milhões de motoristas controlam combustível manualmente em blocos de notas, com cálculos manuais e sem visão de tendências.

---

## Problem

### O que está acontecendo?
Motoristas que querem controlar o consumo e gasto de combustível dos seus veículos recorrem a métodos manuais — blocos de notas, apps de texto, planilhas. O processo envolve anotar quilometragem, litros e valor a cada abastecimento, fazer cálculos de km/L manualmente e tentar manter alguma organização quando se tem mais de um veículo. O resultado é um controle fragmentado, propenso a erros e sem visão analítica.

### Quem é afetado?
- Motoristas comuns (PF) que possuem carro e/ou moto
- Pessoas que já tentam controlar gastos com combustível mas de forma manual
- Donos de múltiplos veículos que precisam separar os registros
- (Futuro) Gestores de pequenas frotas que precisam controlar gastos por veículo/motorista

### Qual o custo de não resolver?
- Tempo perdido calculando manualmente a cada abastecimento
- Falta de visibilidade sobre tendências de consumo (o veículo está gastando mais?)
- Impossibilidade de comparar períodos ou veículos
- Perda de dados quando troca de celular ou perde o bloco de notas
- Para frotas: impossibilidade de detectar anomalias de consumo por motorista

### Como resolvem hoje?
- **Bloco de notas no celular** — mais comum. Template manual com data, valor, litros, km. Cálculo manual de km/L.
- **Planilhas** — mais organizadas mas inconvenientes no celular durante o abastecimento.
- **Fuelio** — app existente, mas reportado como confuso e pouco intuitivo.
- **Drivvo** — app funcional, sem diferencial claro de experiência.
- **Computador de bordo** — disponível apenas em carros mais novos. Sem histórico persistente.

---

## Goals

- [ ] **Goal 1:** Tornar o registro de abastecimento mais rápido que anotar no bloco de notas → Métrica: Tempo médio de registro < 30 segundos
- [ ] **Goal 2:** Usuários substituem o método manual pelo app → Métrica: 50%+ dos usuários com 2+ registros na primeira semana
- [ ] **Goal 3:** Gerar demanda para plano pago → Métrica: 10%+ dos usuários atingem limite free em 30 dias

---

## Non-Goals

- ❌ OCR / leitura automática de fotos (v3)
- ❌ Plano empresarial com visão de gestor (v2)
- ❌ Relatórios avançados com gráficos e filtros (MVP 2)
- ❌ Integração com pagamentos (MVP 2)
- ❌ Busca automática de consumo padrão por modelo de veículo (v2)
- ❌ Exportação de dados (CSV, PDF)
- ❌ Notificações push
- ❌ App nativo (iOS/Android)
- ❌ Multi-idioma

---

## User Stories

### Persona 1: Lucas — Motorista Casual

> Lucas tem 28 anos, possui uma moto Iron 883 e um carro popular. Anota gastos de combustível no bloco de notas do celular. Quer saber se a moto está consumindo mais que o normal mas não tem paciência para fazer cálculos toda vez.

- Como Lucas, eu quero cadastrar minha moto e meu carro separadamente para que os registros de cada veículo fiquem organizados
- Como Lucas, eu quero registrar um abastecimento informando km, litros e valor para que o sistema calcule o km/L automaticamente
- Como Lucas, eu quero ver o histórico de abastecimentos da minha moto para acompanhar se o consumo está aumentando
- Como Lucas, eu quero que o app seja rápido de usar no posto para que eu registre enquanto espero o abastecimento terminar
- Como Lucas, eu quero instalar o app como PWA para que ele pareça um app nativo sem ocupar memória do celular

### Persona 2: Fernanda — Controladora de Gastos

> Fernanda tem 35 anos, usa o carro diariamente para trabalho. Quer entender quanto gasta por mês com combustível e se o carro flex compensa mais com gasolina ou etanol. Gosta de ter dados organizados.

- Como Fernanda, eu quero ver quanto gastei no total em um período para controlar meu orçamento mensal de combustível
- Como Fernanda, eu quero selecionar o tipo de combustível (gasolina ou etanol) em cada abastecimento para comparar qual compensa mais
- Como Fernanda, eu quero ver o preço médio por litro que paguei para saber se estou pagando caro

### Persona 3 (Futuro — v2): Roberto — Gestor de Frota

> Roberto gerencia 15 veículos de uma empresa de entregas. Precisa controlar consumo por veículo e motorista, identificar anomalias e gerar relatórios para a diretoria.

- Como Roberto, eu quero cadastrar os veículos da empresa e vincular motoristas para que cada um registre seus próprios abastecimentos
- Como Roberto, eu quero ver um dashboard consolidado de todos os veículos para identificar qual está consumindo acima do esperado
- Como Roberto, eu quero comparar o consumo registrado vs o consumo padrão do modelo para detectar possíveis problemas

---

## Solution

### Visão Geral

Gasolinha é um Progressive Web App (PWA) mobile-first que permite ao motorista registrar abastecimentos de veículos em poucos toques. O app é otimizado para uso no posto de gasolina — tela simples, poucos campos, cálculos automáticos.

O fluxo principal é: abrir o app → selecionar o veículo → preencher odômetro, litros e valor → salvar. O sistema calcula km/L automaticamente comparando com o registro anterior. O histórico fica organizado por veículo com dados de consumo, gasto e preço por litro.

No plano gratuito, o usuário pode cadastrar 1 veículo e fazer até 5 registros. Ao atingir o limite, uma tela convida a conhecer os planos pagos (sem bloqueio abrupto, com demonstração do valor dos relatórios avançados).

### Features Principais

| Feature | Descrição | Prioridade | Versão |
|---------|-----------|------------|--------|
| Autenticação | Login via email/senha e Google OAuth (Supabase Auth) | Must have | MVP 1 |
| Cadastro de veículos | Nome, tipo (carro/moto/outro), combustíveis aceitos (gasolina, etanol, diesel, GNV, flex). GNV é medido em m³ e tem consumo em km/m³, com média separada do km/L; não disponível para moto | Must have | MVP 1 |
| Registro de abastecimento | Odômetro (km), litros, valor (R$), tipo de combustível (se veículo aceitar mais de um) | Must have | MVP 1 |
| Cálculo automático de km/L | Baseado na diferença de odômetro entre registros consecutivos do mesmo veículo | Must have | MVP 1 |
| Histórico por veículo | Lista cronológica de todos os abastecimentos com dados calculados | Must have | MVP 1 |
| Dashboard principal | Visão rápida do último registro, consumo médio e gasto do mês por veículo | Must have | MVP 1 |
| PWA com install prompt | Manifest, service worker, sugestão de instalação na home screen | Must have | MVP 1 |
| Limite free + upsell | 1 veículo, 5 registros. Tela de upgrade ao atingir limite | Must have | MVP 1 |
| Relatórios com gráficos | Evolução de km/L, gasto mensal, preço médio/litro, filtros por período | Should have | MVP 2 |
| Sistema de pagamento | Integração com AbacatePay ou Stripe para assinaturas | Should have | MVP 2 |
| Plano empresarial | Roles gestor/motorista, dashboard consolidado, até 30 veículos | Could have | v2 |
| OCR de bomba/odômetro | Leitura automática via foto para preenchimento dos campos | Could have | v3 |

### User Flow — Registro de Abastecimento (Fluxo Principal)

```
1. Usuário abre o app (PWA)
2. Tela principal mostra seus veículos com último registro de cada
3. Usuário toca no veículo que acabou de abastecer
4. Tela de novo registro abre com campos:
   - Odômetro atual (km) [numérico]
   - Litros abastecidos [numérico, 2 decimais]
   - Valor pago (R$) [numérico, 2 decimais]
   - Tipo de combustível [só aparece se veículo aceitar mais de um]
5. Usuário preenche e toca "Salvar"
6. Sistema calcula:
   - km/L = (odômetro atual - odômetro anterior) / litros
   - Preço por litro = valor / litros
   - Km percorridos desde último abastecimento
7. Registro aparece no topo do histórico com todos os dados
8. Dashboard atualiza com novo consumo médio
```

### User Flow — Primeiro Uso

```
1. Usuário acessa a URL do app
2. Tela de login/cadastro (email ou Google)
3. Após autenticação, tela de boas-vindas simples
4. Prompt para cadastrar primeiro veículo:
   - Nome/apelido (ex: "Iron 883", "Civic")
   - Tipo: Carro / Moto / Outro
   - Combustíveis aceitos: checkboxes (Gasolina, Etanol, Diesel)
5. Veículo criado, tela principal com veículo vazio
6. CTA para registrar primeiro abastecimento
7. No primeiro registro, campo de odômetro anterior não existe
   → Sistema salva como registro base (sem cálculo de km/L)
   → Mensagem: "Primeiro registro salvo! A partir do próximo, calcularemos seu consumo."
```

### User Flow — Atingir Limite Free

```
1. Usuário faz o 5º registro no veículo
2. Registro é salvo normalmente
3. Ao tentar fazer o 6º registro, tela de upsell aparece:
   - Mostra o que o plano pago inclui (registros ilimitados, relatórios, mais veículos)
   - Preview visual dos relatórios (gráficos blur/mockup)
   - Botões: "Ver planos" / "Deixar meu interesse"
4. No MVP 1: botão "Deixar interesse" salva email/flag no banco
5. No MVP 2: botão "Assinar" redireciona para checkout
```

---

## Technical Approach

### Stack
- **Frontend:** Next.js 14+ (App Router), shadcn/ui, Tailwind CSS
- **Backend:** Supabase (Auth, PostgreSQL Database, Row Level Security)
- **Infra:** Vercel (deploy automático, edge functions se necessário)
- **PWA:** next-pwa ou configuração manual de manifest + service worker
- **Pagamentos (MVP 2):** AbacatePay (Pix recorrente) ou Stripe

### Arquitetura

```
[Browser/PWA] → [Next.js App Router] → [Supabase]
                                            ↓
                                   [Auth + PostgreSQL + RLS]
```

- Client-side first: queries diretas ao Supabase via client SDK
- Server-side mínimo: apenas para operações sensíveis ou SEO da landing page
- Row Level Security (RLS) no Supabase para isolamento de dados por usuário

### Modelo de Dados (PostgreSQL)

```sql
-- Usuários (gerenciado pelo Supabase Auth)
-- auth.users → id, email, etc.

-- Perfil do usuário
profiles (
  id UUID PRIMARY KEY REFERENCES auth.users,
  name TEXT,
  plan TEXT DEFAULT 'free', -- free | basic | pro | enterprise
  created_at TIMESTAMPTZ DEFAULT NOW()
)

-- Veículos
vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL, -- apelido: "Iron 883"
  type TEXT NOT NULL, -- car | motorcycle | other
  fuel_types TEXT[] NOT NULL, -- ['gasoline'] ou ['gasoline', 'ethanol']
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
)

-- Abastecimentos
refuels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID REFERENCES vehicles(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  odometer NUMERIC NOT NULL, -- km no odômetro
  liters NUMERIC(10,2) NOT NULL, -- litros abastecidos
  total_cost NUMERIC(10,2) NOT NULL, -- valor pago em R$
  fuel_type TEXT NOT NULL, -- gasoline | ethanol | diesel
  km_per_liter NUMERIC(10,2), -- calculado: NULL no primeiro registro
  price_per_liter NUMERIC(10,2), -- calculado: total_cost / liters
  km_driven NUMERIC(10,2), -- calculado: odômetro atual - anterior
  notes TEXT, -- observações opcionais
  date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
)

-- Interesse em plano pago (MVP 1)
upgrade_interests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id),
  plan_interest TEXT, -- basic | pro | enterprise
  created_at TIMESTAMPTZ DEFAULT NOW()
)
```

### Row Level Security (RLS)

```sql
-- Cada usuário só vê/edita seus próprios dados
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own vehicles" ON vehicles
  FOR ALL USING (auth.uid() = user_id);

ALTER TABLE refuels ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own refuels" ON refuels
  FOR ALL USING (auth.uid() = user_id);
```

### Integrações
- [x] Supabase Auth (email/senha + Google OAuth)
- [x] Supabase Database (PostgreSQL com RLS)
- [ ] AbacatePay ou Stripe (MVP 2)
- [ ] API de visão/OCR (v3)

### Constraints
- Client-side first — queries diretas ao Supabase
- Mínimo de server-side — apenas landing page SSR e operações sensíveis
- PWA obrigatório — manifest.json, service worker, icons
- Mobile-first — toda UI pensada para telas 375px+
- Campos numéricos com teclado numérico no mobile (inputmode="decimal")
- Validação de odômetro: deve ser maior que o último registro do veículo

### Regras de Negócio

1. **Cálculo de km/L:** `(odômetro_atual - odômetro_anterior) / litros_atuais`. Só calcula a partir do 2º registro do veículo.
2. **Primeiro registro:** Salva odômetro como baseline. km/L = NULL. Mensagem explicativa ao usuário.
3. **Validação de odômetro:** Valor deve ser maior que o último registro. Se menor, mostrar alerta (possível erro de digitação).
4. **Tipo de combustível:** Só exibe seletor se o veículo tiver mais de um combustível cadastrado. Se só aceita gasolina, preenche automaticamente.
5. **Limite free:** 1 veículo + 5 registros por veículo. Contagem visível ao usuário ("3 de 5 registros usados").
6. **Preço por litro:** Calculado automaticamente = valor_total / litros. Exibido no registro mas não editável.

---

## Design Guidelines

### Estilo Visual
- Clean, moderno, mobile-first
- Inspiração: Linear (organização), Resend (simplicidade)
- Base: shadcn/ui com customizações de cor
- Suporte a Light mode (padrão) + Dark mode (toggle)

### Cores
- Ver documento DESIGN-GUIDELINES.md para paleta completa
- Accent primário: tons de vermelho/amarelo (referência Shell)
- Backgrounds neutros para contraste com dados numéricos
- Cores semânticas: verde para consumo bom, vermelho para consumo alto

### Tipografia
- Font: Inter (Google Fonts) — legibilidade em telas pequenas
- Números: tabular-nums para alinhamento em listas de dados

---

## Success Metrics

| Métrica | Baseline | Target (3 meses) | Como medir |
|---------|----------|-------------------|------------|
| Cadastros | 0 | 100 | Supabase auth.users count |
| Registros/semana | 0 | 200 | COUNT refuels WHERE created_at > 7 days ago |
| Retenção 7 dias | 0% | 50% | Usuários com 2+ registros em 7 dias / total |
| Limite atingido | 0% | 10% | Usuários com 5 registros / total |
| Interesse em pago | 0 | 15 | COUNT upgrade_interests |

---

## Timeline

| Fase | Descrição | Duração | Entregáveis |
|------|-----------|---------|-------------|
| MVP 1 | Core features + PWA | 2 semanas | Auth, veículos, abastecimentos, km/L, histórico, PWA |
| MVP 2 | Monetização + relatórios | 2-3 semanas | Pagamentos, gráficos, filtros, planos efetivos |
| v2 | Plano empresarial | 3-4 semanas | Roles gestor/motorista, dashboard consolidado |
| v3 | OCR + inteligência | Futuro | Leitura de foto, consumo padrão por modelo |

---

## Risks & Assumptions

### Assumptions
- Motoristas estão dispostos a registrar abastecimentos num app dedicado (vs bloco de notas)
- O registro precisa ser possível em < 30 segundos para ser adotado
- O limite de 5 registros grátis é suficiente para o usuário perceber valor
- R$9,90/mês é um preço aceitável para o público-alvo
- PWA é suficiente — não precisa de app nativo para adoção inicial

### Risks
| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| Usuários não registram de forma consistente | Média | Alto | UX ultra-simples, notificações futuras, feedback imediato (km/L) |
| Concorrentes gratuitos são "bons o suficiente" | Média | Alto | Diferencial em UX, roadmap com OCR e empresarial |
| Scope creep no MVP | Alta | Alto | Seguir MVP-SCOPE.md rigorosamente |
| PWA tem limitações no iOS | Média | Médio | Testar em Safari, garantir funcionalidades core |
| Monetização não converte | Média | Médio | Validar interesse antes de implementar pagamento (MVP 1 strategy) |

---

## Open Questions

- [x] ~~Nome definitivo do produto~~ → **Gasolinha**
- [ ] Qual gateway de pagamento usar? AbacatePay (mais simples, Pix) vs Stripe (mais robusto, cartão)?
- [ ] Permitir edição/exclusão de registros? Se sim, recalcular km/L dos registros subsequentes?
- [ ] Abastecimento parcial (não encheu o tanque) afeta o cálculo — como tratar?
- [ ] Service worker: cache only static ou também dados do Supabase para uso offline?

---

## Appendix

### Concorrentes

| App | Pontos Fortes | Pontos Fracos | Oportunidade |
|-----|---------------|---------------|--------------|
| Fuelio | Funcional, gratuito | UX confusa, não intuitivo | Ganhar em simplicidade |
| Drivvo | Features completas | Sem diferencial claro | Ganhar em experiência mobile |
| Bloco de notas | Zero fricção para começar | Sem cálculos, sem histórico visual | Manter a simplicidade mas adicionar inteligência |
| Computador de bordo | Automático | Não disponível em todos os veículos, sem histórico | Ser o "computador de bordo" universal |
