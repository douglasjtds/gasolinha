# Gasolinha

**Data:** 20/03/2026  
**Autor:** Douglas Tertuliano  
**Status:** Building

---

## 💡 Problema

**Em uma frase:**
> Controlar o consumo de combustível de veículos é manual, tedioso e impreciso — a maioria das pessoas usa bloco de notas ou planilhas para registrar abastecimentos e calcular km/L.

**Contexto:**
Milhões de motoristas no Brasil querem entender quanto seus veículos consomem e quanto gastam com combustível, mas não existe uma solução simples e prática o suficiente para usar no momento do abastecimento. Carros mais novos têm computador de bordo, mas a maioria da frota brasileira não possui essa tecnologia, e mesmo quem tem não consegue manter um histórico acessível. O resultado é controle fragmentado em notas de celular, com cálculos manuais e sem visão de tendências.

---

## ✅ Solução

**Em uma frase:**
> Um app PWA mobile-first onde o motorista registra cada abastecimento em segundos e recebe automaticamente o cálculo de consumo (km/L), histórico completo e relatórios por veículo.

**Como funciona:**
O usuário cadastra seus veículos (carro, moto, etc.) informando tipo de combustível aceito. A cada abastecimento, registra a quilometragem do odômetro, litros abastecidos e valor pago. O sistema calcula automaticamente o consumo em km/L e armazena o histórico. Filtros e relatórios permitem acompanhar tendências de consumo e gasto ao longo do tempo.

---

## 👤 Público-Alvo

**Persona principal:**
> Motorista comum (PF) que possui 1-2 veículos e quer entender quanto gasta com combustível e se o consumo do veículo está dentro do esperado. Não é técnico, quer praticidade acima de tudo.

**Early adopters:**
> Entusiastas de veículos e pessoas que já fazem controle manual (bloco de notas, planilha). São os que mais sentem a dor e têm maior propensão a adotar uma ferramenta dedicada.

---

## 🎯 Proposta de Valor

**Por que escolher o Gasolinha?**
> Registro de abastecimento tão rápido que você faz enquanto espera a bomba encher — sem fricção, sem complicação, com cálculos automáticos e histórico organizado por veículo.

**Alternativas atuais:**
- Bloco de notas / apps de notas (manual, sem cálculos, sem histórico visual)
- Fuelio (interface confusa e pouco intuitiva segundo relatos de usuários)
- Drivvo (funcional mas sem diferencial claro de UX)
- Computador de bordo (não disponível em todos os veículos, sem histórico persistente)

**Seu diferencial:**
- UX extremamente simples e mobile-first (PWA instalável)
- Registro rápido: poucos campos, sem fricção
- Futuro: OCR para preenchimento automático via foto da bomba/odômetro
- Futuro: Plano empresarial com visão de gestor de frota

---

## 💰 Modelo de Negócio

**Monetização:**
> Freemium com limites no plano gratuito (5 registros por veículo, sem relatórios). Assinatura mensal com 3 tiers.

**Pricing inicial:**
| Plano | Preço | Target |
|-------|-------|--------|
| Free | R$ 0 | Qualquer motorista (até 1 veículo, 5 registros, sem relatórios) |
| Básico | ~R$ 9,90/mês | Motorista com 1 veículo, relatórios básicos |
| Pro | ~R$ 19,90/mês | Até 4 veículos, relatórios completos com filtros |
| Empresarial | ~R$ 120/mês | Até 30 veículos, visão gestor + motorista, relatórios consolidados |

---

## 📊 Métricas de Sucesso

**North Star Metric:**
> Número de abastecimentos registrados por semana (indica uso ativo e recorrente)

**Metas iniciais (3 meses):**
- [ ] 100 usuários cadastrados
- [ ] 50% dos usuários com 2+ registros (indica retenção)
- [ ] 10% dos usuários atingindo o limite free (indica interesse no pago)

---

## 🚀 MVP Scope

**O que entra (MVP 1 — 2 semanas):**
- Autenticação (email + Google OAuth via Supabase)
- Cadastro de veículos (nome, tipo, combustíveis aceitos)
- Registro de abastecimento (odômetro, litros, valor, combustível)
- Cálculo automático de km/L
- Histórico de abastecimentos por veículo
- PWA mobile-first com sugestão de instalação

**O que NÃO entra:**
- OCR (v3)
- Plano empresarial / gestor de frota (v2)
- Relatórios com gráficos e filtros avançados (MVP 2)
- Sistema de pagamento real (MVP 2)
- Busca automática de consumo padrão do veículo (v2)
- Exportação de dados

---

## 🛠 Stack

| Camada | Tecnologia |
|--------|------------|
| Frontend | Next.js + shadcn/ui + Tailwind |
| Backend | Supabase (Auth, Database) |
| Deploy | Vercel |
| Pagamentos (MVP 2) | AbacatePay ou Stripe |

---

## ⏱ Timeline

| Marco | Data/Prazo |
|-------|------------|
| MVP 1 pronto | 2 semanas |
| MVP 2 (pagamentos + relatórios) | +2-3 semanas |
| v2 (plano empresarial) | +3-4 semanas |
| v3 (OCR) | Futuro |

---

## ❓ Hipóteses a Validar

1. [ ] Motoristas registram abastecimentos de forma consistente num app dedicado (vs bloco de notas)
2. [ ] A experiência é boa o suficiente para substituir o método manual atual
3. [ ] Usuários atingem o limite free e demonstram interesse em pagar (~R$10/mês)

---

## 🔗 Links

- Repo: [A definir]
- Docs: [A definir]
- Design: [A definir]
- Produção: [A definir]

---

## 📝 Notas

- Nome definitivo: **Gasolinha**
- Concorrentes principais: Fuelio, Drivvo — diferencial será UX e simplicidade
- Paleta de cores inspirada na Shell (vermelho/amarelo) com suporte a dark mode
- Foco total em mobile (PWA) — desktop é secundário mas responsivo
