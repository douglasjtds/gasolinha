# Gasolinha - MVP Scope

**Data:** 20/03/2026  
**Versão:** 1.0

---

## Visão do MVP

**Em uma frase, o que o MVP faz?**

> Permite que um motorista registre abastecimentos de seus veículos e veja automaticamente o consumo em km/L, com histórico organizado — tudo via PWA no celular.

**Qual hipótese estamos testando?**

> Motoristas que já controlam combustível manualmente (bloco de notas) adotariam um app dedicado se o registro fosse tão rápido e simples quanto anotar no celular, com o benefício de cálculos automáticos e histórico visual.

**Como saberemos que funcionou?**

> 50%+ dos usuários cadastrados fazem pelo menos 2 registros na primeira semana, e 10%+ atingem o limite free de 5 registros em 30 dias.

---

## Escopo: O que ENTRA

### Must Have (P0) - Sem isso não lança

| Feature | Descrição | Critério de Done |
| ------- | --------- | ---------------- |
| Autenticação | Login/cadastro via email+senha e Google OAuth (Supabase Auth) | Usuário consegue criar conta, logar, deslogar. Sessão persiste ao fechar o app. |
| Cadastro de veículo | Criar veículo com nome, tipo (carro/moto/outro), combustíveis aceitos | Veículo aparece na tela principal. Limite de 1 veículo no plano free validado. |
| Registro de abastecimento | Formulário com odômetro (km), litros, valor (R$), combustível (se aplicável), data | Registro salvo no banco. Campos numéricos com teclado numérico no mobile. Validação de odômetro > último registro. |
| Cálculo automático de km/L | Sistema calcula (odômetro atual - anterior) / litros | km/L exibido no registro. Primeiro registro mostra mensagem explicativa (sem cálculo). |
| Cálculos derivados | Preço por litro (valor/litros), km percorridos (diferença de odômetro) | Valores exibidos em cada registro do histórico. |
| Histórico por veículo | Lista cronológica de abastecimentos com todos os dados | Lista ordenada por data (mais recente primeiro). Mostra km/L, valor, litros, preço/litro. |
| Dashboard principal | Tela inicial com veículos, último registro de cada, consumo médio | Ao abrir o app, usuário vê status de cada veículo num relance. |
| PWA | Manifest.json, service worker, ícones, install prompt | App instalável na home screen. Ícone e splash screen funcionam. |
| Limite free + upsell | Máximo 1 veículo e 5 registros. Contador visível. Tela de upgrade. | Ao atingir 5 registros, exibe tela com "Deixar meu interesse" (salva no banco). |
| Seletor inteligente de combustível | Só mostra seletor se veículo aceitar mais de 1 tipo. Se só aceita gasolina, preenche automaticamente. | Moto cadastrada só com gasolina → campo não aparece. Carro flex → aparece toggle. |

### Should Have (P1) - Importante, mas pode esperar v1.1

| Feature | Descrição | Por que não é P0 |
| ------- | --------- | ---------------- |
| Edição de registro | Permitir corrigir um registro com erro de digitação | Usuário pode deletar e refazer no MVP. Edição exige recálculo de km/L nos registros seguintes. |
| Dark mode | Toggle light/dark mode | Light mode é suficiente para lançar. Dark mode é desejável mas não bloqueia uso. |
| Dados resumidos por veículo | Consumo médio geral, gasto total, km total rodados | Informações deriváveis do histórico. Melhora UX mas não bloqueia validação. |
| Exclusão de veículo | Remover veículo e todos os registros associados | Cenário raro no início. Pode ser feito manualmente se necessário. |

### Could Have (P2) - Nice to have

| Feature | Descrição | Quando considerar |
| ------- | --------- | ----------------- |
| Ordenação/filtro no histórico | Filtrar por período, ordenar por km/L, valor | Quando tiver mais de 10 registros por veículo. |
| Animações e micro-interações | Feedback visual ao salvar, transições suaves | Após core estável, para polir a experiência. |
| Compartilhar registro | Copiar dados de um abastecimento como texto | Se usuários pedirem para compartilhar com amigos. |

---

## Escopo: O que NÃO ENTRA

### Explicitamente Fora do MVP

| Feature | Por que não entra | Quando reconsiderar |
| ------- | ----------------- | ------------------- |
| Relatórios com gráficos | Complexidade de UI e lógica de filtros. Histórico simples valida a hipótese. | MVP 2 (semana 3-5) |
| Sistema de pagamento real | Integração com gateway adiciona 1+ semana. Validar interesse antes de cobrar. | MVP 2 (semana 3-5) |
| Plano empresarial (gestor/motorista) | Exige roles, convites, dashboard consolidado — praticamente outro produto. | v2 (semana 6-9) |
| OCR de bomba/odômetro | Requer API de visão, tratamento de imagens, UX de câmera. Alta complexidade. | v3 (futuro) |
| Busca de consumo padrão por modelo | Requer base de dados externa ou scraping. Complexidade técnica alta. | v2 (junto com empresarial) |
| Exportação de dados (CSV/PDF) | Útil mas não essencial para validar a hipótese core. | MVP 2 ou v2 |
| Notificações push | PWA push tem limitações no iOS. Não essencial para o core. | v2 |
| Multi-idioma (i18n) | Produto focado no Brasil. Português apenas. | Se houver demanda internacional |
| App nativo | PWA é suficiente para validação. Nativo só se PWA mostrar limitações reais. | v3 ou posterior |

### Tentações Comuns a Evitar

- [x] Dashboard de admin elaborado — não precisa no MVP
- [x] Analytics avançados — histórico simples é suficiente
- [x] Múltiplas integrações — só Supabase
- [x] Multi-tenancy complexo — RLS simples por user_id
- [x] Billing complexo — sem pagamento real no MVP 1
- [x] Real-time updates — dados mudam só quando usuário registra

---

## Decisões de Simplificação

### Autenticação
- [x] Email + senha + Google OAuth (Supabase Auth)
- Sem magic link (adiciona complexidade de email)
- Sem Apple Sign-In (pode adicionar depois)

### Billing
- [x] Free only no MVP 1
- Limite de 1 veículo + 5 registros
- Tela de "Deixar interesse" ao atingir limite
- Pagamento real no MVP 2

### UI/UX
- [x] Light mode padrão (dark mode é P1)
- [x] Mobile-first (desktop responsivo mas secundário)
- [x] shadcn/ui com customizações mínimas de cor
- [x] Sem onboarding elaborado — só prompt para cadastrar primeiro veículo
- [x] Sem tutorial — UI deve ser auto-explicativa

### Features
- [x] CRUD básico: criar veículo, criar registro, listar registros
- [x] Sem edição de registros (P1)
- [x] Sem bulk actions
- [x] Sem export/import
- [x] Sem histórico/versioning de registros

---

## Personas no MVP

### Persona Principal (foco total)

**Nome:** Lucas — Motorista Casual  
**Quem é:** Pessoa com 1-2 veículos que já controla combustível de forma manual  
**Job to be Done:** Registrar abastecimento rapidamente no posto e saber quanto seu veículo consome (km/L) sem fazer cálculos manuais

### Personas FORA do MVP

| Persona | Por que não agora |
| ------- | ----------------- |
| Roberto (Gestor de Frota) | Exige roles, multi-tenancy, dashboard consolidado — v2 |
| Motorista de App (Uber/99) | Necessidades específicas (dedução fiscal, custo por corrida) — futuro |

---

## Fluxos Críticos

### Fluxo 1: Primeiro Uso (Onboarding)

```
1. Usuário acessa URL do app no celular
2. Tela de login: opções "Entrar com Google" ou "Email + Senha"
3. Usuário se autentica
4. Tela principal vazia com CTA: "Cadastre seu primeiro veículo"
5. Formulário: nome, tipo (carro/moto/outro), combustíveis aceitos
6. Veículo criado → tela principal com veículo e CTA: "Registrar abastecimento"
7. Sugestão de instalar PWA na home screen (banner ou prompt nativo)
```

### Fluxo 2: Registro de Abastecimento (Core Loop)

```
1. Usuário abre o app no posto de gasolina
2. Tela principal mostra seu(s) veículo(s)
3. Toca no veículo que está abastecendo
4. Tela de novo registro:
   - Campo: Odômetro atual (km) [teclado numérico]
   - Campo: Litros [teclado numérico, 2 decimais]
   - Campo: Valor (R$) [teclado numérico, 2 decimais]
   - Campo: Combustível [só se veículo flex — toggle simples]
   - Campo: Data [preenchido com hoje, editável]
5. Toca "Salvar"
6. Sistema calcula km/L, preço/litro, km percorridos
7. Feedback: registro salvo com km/L em destaque
8. Volta ao histórico do veículo com novo registro no topo
```

### Fluxo 3: Atingir Limite Free

```
1. Usuário faz o 5º registro (contador mostra "5 de 5")
2. Registro salvo normalmente
3. Ao tentar criar o 6º registro:
   - Modal/tela de upsell aparece
   - Mostra benefícios do plano pago
   - Preview blur dos relatórios futuros
   - Botão: "Tenho interesse" (salva no banco)
   - Botão: "Voltar" (pode continuar vendo histórico mas não registrar)
4. Interesse registrado na tabela upgrade_interests
```

---

## Stack do MVP

### Escolhas Definitivas

| Camada | Tecnologia | Justificativa |
| ---------- | -------------------- | ------------------- |
| Frontend | Next.js 14+ (App Router) | Performance, SSR para LP, boa DX |
| Styling | Tailwind CSS + shadcn/ui | Speed de desenvolvimento, consistência |
| Backend | Supabase | Auth + PostgreSQL + RLS em um serviço só |
| Deploy | Vercel | Zero config com Next.js, preview deploys |
| PWA | next-pwa ou manual | Manifest + Service Worker |

### O que NÃO usar (complexidade desnecessária)

- [x] GraphQL — queries diretas ao Supabase são suficientes
- [x] State management complexo — React state + Supabase realtime se necessário
- [x] Micro-frontends — app é simples, monolito ok
- [x] Kubernetes — Vercel resolve
- [x] Multiple databases — Supabase PostgreSQL é suficiente
- [x] Message queues — sem processamento assíncrono no MVP
- [x] Microservices — monolito Next.js é suficiente

---

## Timeline Estimado

| Fase | Duração | Entregáveis |
| ------------- | ---------- | -------------------------- |
| Setup | 2 dias | Projeto Next.js, Supabase config, Auth, deploy Vercel, PWA manifest |
| Core Features | 6 dias | Cadastro veículos, registro abastecimento, cálculos, histórico |
| Dashboard + UX | 3 dias | Tela principal, seletor de combustível, limite free, upsell |
| Polish | 2 dias | Responsividade, validações, edge cases, testes manuais |
| Soft Launch | 1 dia | Deploy produção, testar com 2-3 pessoas reais |
| **Total** | **14 dias** | |

---

## Definition of Done (MVP)

O MVP está pronto quando:

- [ ] Usuário consegue criar conta (email ou Google)
- [ ] Usuário consegue cadastrar um veículo com combustíveis aceitos
- [ ] Usuário consegue registrar abastecimento com odômetro, litros e valor
- [ ] Sistema calcula km/L automaticamente a partir do 2º registro
- [ ] Histórico exibe todos os registros do veículo com dados calculados
- [ ] Dashboard mostra visão geral dos veículos
- [ ] PWA instalável na home screen (iOS e Android)
- [ ] Limite free funciona (1 veículo, 5 registros)
- [ ] Tela de upsell aparece ao atingir limite
- [ ] Deploy em produção (Vercel)
- [ ] Pelo menos 3 pessoas reais testaram e conseguiram registrar abastecimentos

---

## Riscos e Mitigações

| Risco | Probabilidade | Impacto | Mitigação |
| ----------- | ------------- | ------- | ----------------------------- |
| Scope creep | Alta | Alto | Revisar este doc antes de cada feature. Se não está aqui, não entra. |
| PWA limitações no iOS | Média | Médio | Testar em Safari desde o dia 1. Garantir que install prompt funciona. |
| UX do formulário não ser rápida o suficiente | Média | Alto | Testar no posto real. Medir tempo de registro. Target: < 30 segundos. |
| Cálculo de km/L incorreto em edge cases | Baixa | Alto | Validar odômetro crescente. Tratar primeiro registro como baseline. |
| Tech debt acumulado | Média | Médio | Aceitar para MVP, documentar. Refatorar no MVP 2. |

---

## Hipóteses a Validar

| Hipótese | Como validar | Sucesso = |
| ------------------------- | ------------ | ----------- |
| Pessoas registram abastecimentos de forma consistente | Contar registros por usuário | > 50% dos usuários com 2+ registros em 7 dias |
| A experiência é melhor que bloco de notas | Feedback qualitativo dos primeiros usuários | Nenhum usuário volta ao bloco de notas |
| Existe interesse em pagar | Cliques em "Tenho interesse" na tela de upsell | > 10% dos que atingem o limite demonstram interesse |

---

## Próximos Passos Pós-MVP

Depois de validar o MVP 1, considerar:

1. [ ] **MVP 2:** Sistema de pagamento (AbacatePay/Stripe) + planos efetivos
2. [ ] **MVP 2:** Relatórios com gráficos (evolução km/L, gasto mensal)
3. [ ] **MVP 2:** Dark mode
4. [ ] **v2:** Plano empresarial (gestor + motoristas + dashboard consolidado)
5. [ ] **v2:** Busca de consumo padrão por modelo de veículo
6. [ ] **v3:** OCR para preenchimento automático via foto

---

## Regra de Ouro

Quando em dúvida se algo entra no MVP, pergunte:

> "Posso validar se motoristas usariam um app dedicado para registrar abastecimentos SEM essa feature?"

Se sim → Não entra no MVP.
