# Transferência de propriedade de veículo — design

## Context

Quem vende um carro perde o histórico, e quem compra começa do zero sem saber o que já foi feito. Se os dois usam o Gasolinha, o vendedor pode transferir o veículo e o comprador recebe o histórico (manutenções, consumo, notas fiscais). Esse é o valor do recurso: o comprador sabe quando foi a última troca de óleo e qual é o km/L real do carro, e os lembretes continuam de onde o dono anterior parou.

Decisões já tomadas com o usuário:
- O **vendedor mantém uma cópia**: o veículo vira "vendido", só leitura, na conta dele.
- O **vendedor escolhe o que vai** antes de enviar (valores, observações e anexos são opcionais).
- **Abordagem A:** os registros são copiados para a conta do comprador e marcados como herdados, e alimentam lembretes e km/L.

## Goals / non-goals / anti-goals

- **Goals:** transferir o veículo com o histórico entre contas, sem perda do lado do vendedor; histórico herdado útil (alertas de manutenção, continuidade do km/L); o vendedor controla o que expõe.
- **Non-goals:** transferir para quem não tem conta (convite por e-mail/cadastro); identificar o veículo por placa/RENAVAM; desfazer uma transferência já aceita; o comprador editar dados herdados.
- **Anti-goals:** expor nome/CPF do vendedor sem ele perceber (anexos são opt-in); o comprador cair no upsell por causa de registros herdados; o histórico sumir quando o vendedor apagar a conta (por isso cópia, não compartilhamento).

## Approaches considered

| | Abordagem | Trade-off | Status |
|---|---|---|---|
| A | Copiar as linhas para o comprador com `inherited_from_transfer_id` | Integra com alertas e km/L; mexe em triggers de limite, telas e `lib/plans.ts` | **Escolhida** |
| B | Snapshot JSONB numa tabela `vehicle_transfers`, aba só leitura | Isolado e rápido, mas o histórico vira peso morto (sem alertas/médias) | Descartada |
| C | Policy de SELECT do comprador sobre as linhas do vendedor | Some com cascade se o vendedor apagar a conta; conflita com a cópia do vendedor | Descartada |

## Fluxo do usuário

1. **Vendedor**, na página do veículo, toca em "Transferir veículo" e escolhe o que incluir: manutenções (data/km/tipo/oficina) e abastecimentos (km, litros, km/L) vêm marcados; **valores**, **observações** e **anexos** são caixas desmarcadas por padrão. *(minha decisão: opt-in para dados pessoais)*
2. O app gera um **código curto + link** (`/transferir/<token>`), válido por **7 dias**. O vendedor manda pelo WhatsApp. Ele pode cancelar enquanto o código estiver pendente. Só existe uma transferência pendente por veículo.
3. **Comprador** abre o link (já logado) e vê um resumo: veículo, quantos registros vêm, período. Se não tiver vaga de veículo no plano, vê o upsell antes de aceitar. Aceitar é uma ação explícita; recusar ou ignorar não muda nada.
4. Ao aceitar, tudo acontece numa transação:
   - Cria-se um novo `vehicles` para o comprador (mesmos dados descritivos) com `transferred_from_vehicle_id`.
   - Copiam-se `refuels`/`maintenances` selecionados com `user_id` = comprador e `inherited_from_transfer_id` = id da transferência. Campos não autorizados vão nulos ou zerados (`total_cost`, `price_per_liter`, `notes`). `maintenances.reminders` é copiado.
   - Os anexos (se autorizados) são copiados no Storage para `{buyer_id}/{new_maintenance_id}/...` e ganham as respectivas linhas em `maintenance_attachments`.
   - O veículo do vendedor recebe `is_active = false` + `sold_at = now()` e passa a aparecer como "Vendido", só leitura.
5. O comprador vê o histórico herdado com o selo **"Dono anterior"**, só leitura (sem editar nem apagar). Exceção: o lembrete de uma manutenção herdada pode ser editado ou marcado como feito, senão os alertas que continuam do dono anterior não teriam como ser tratados. Os valores omitidos aparecem como "Valor não informado", e as médias de gasto consideram só os registros do próprio comprador. *(minha decisão)*

Os dados copiados são uma foto do momento do **aceite**, não da geração do código.

## Modelo de dados (nova migration + `supabase/schema.sql`)

- **`vehicle_transfers`**: `id`, `vehicle_id` (do vendedor), `from_user_id`, `to_user_id` (nulo até o aceite), `code` (único, 8 caracteres sem ambíguos), `include_costs`, `include_notes`, `include_attachments`, `include_refuels`, `include_maintenances` (bool), `status` (`pending`/`accepted`/`cancelled`/`expired`), `expires_at`, `accepted_at`, `created_at`. RLS: o vendedor faz SELECT das próprias linhas; todas as escritas passam pelo servidor.
- **`vehicles`**: `sold_at TIMESTAMPTZ`, `transferred_from_vehicle_id UUID` (sem FK cascade, porque o vendedor pode apagar a conta).
- **`refuels`, `maintenances`**: `inherited_from_transfer_id UUID REFERENCES vehicle_transfers ON DELETE SET NULL`. Em `maintenance_attachments` não é preciso: herda via manutenção.
- **Triggers de limite** (`check_refuel_limit`, `check_maintenance_limit`): a contagem passa a ter `AND inherited_from_transfer_id IS NULL`.
- **Somente leitura:** um trigger BEFORE UPDATE/DELETE em `refuels`/`maintenances` bloqueia linhas herdadas e linhas de veículos com `sold_at` não nulo, a não ser por service role. Isso também protege o veículo vendido do vendedor.
- O trigger de posse cruzada continua valendo, porque as cópias são inseridas com o `user_id` do comprador.
- Limite de veículos: o veículo novo do comprador passa pelo `check_vehicle_limit` normal. Do lado do vendedor, `is_active = false` libera a vaga.

## Onde roda o aceite

Route handlers em `app/api/transfers/` (`create`, `cancel`, `accept`, `GET preview por token`) usam `lib/supabase/admin.ts` (service role), seguindo o padrão do billing. O comprador nunca lê as linhas do vendedor diretamente. A cópia das linhas fica numa função SQL `accept_vehicle_transfer(token, buyer_id)` (`SECURITY DEFINER`, transacional), e a cópia dos arquivos do Storage fica no handler, depois da função (`storage.copy`). Se a cópia de um anexo falhar, a linha do anexo é removida e o aceite segue, com aviso. *(minha decisão: não abortar a transferência por causa de arquivo)*

## Código do cliente

- `lib/plans.ts`: a contagem de uso por veículo exclui os herdados, espelhando o trigger. O e2e `plan-limits-sync` cobre isso.
- `lib/maintenance.ts` (alertas) e `lib/refuel-calculations.ts`: verificar se tratam as linhas herdadas como qualquer outra, que é o objetivo. As médias de km/L incluem o histórico do dono anterior. *(minha decisão; trocar para "só meu" é simples se incomodar)*
- `app/(app)/vehicles/[id]/page.tsx`: botão "Transferir", estado "Vendido" (só leitura e sem ações) e selo "Dono anterior" nos itens herdados, com edição/exclusão escondidas.
- Nova página `app/(app)/transferir/[token]/page.tsx`: resumo + aceitar. Se o usuário não estiver logado, vai para login com o redirect preservado.
- Listas de veículos (dashboard/account) que filtram `is_active = true` já escondem o vendido. Uma seção "Vendidos" na conta do vendedor fica para depois. *(minha decisão: MVP mostra o vendido só por link direto/histórico; avaliar)*

## Landing page

O recurso entra na landing nos dois lados da venda. Para o vendedor: "carro com histórico comprovado vende melhor". Para o comprador: "você sabe o que já foi feito no carro".

- **`components/landing/maintenance.tsx`**: um bullet novo na lista de benefícios dessa seção, que já fala de histórico de manutenção e é o lugar natural. Proposta: **"Vendeu o carro? O histórico vai junto"**, com o texto "Transfira o veículo para o comprador com todas as manutenções e notas fiscais. Quem compra sabe o que já foi feito; quem vende mostra que cuidou." *(minha decisão: não entra no grid de `features.tsx`, que tem 4 cards equilibrados)*
- **`components/landing/faq.tsx`**: pergunta nova, **"Se eu vender meu carro, o histórico se perde?"**. Resposta: se o comprador também usa o Gasolinha, você transfere o veículo com o histórico e escolhe o que vai junto (valores, observações e notas são opcionais), e continua com sua cópia como "vendido".
- **`instructions/LANDING-PAGE-SPEC.md`**: registrar o bullet e a pergunta nas seções correspondentes, porque a spec é a fonte das decisões da landing.
- **Plano/gating:** o recurso vale para todos os planos (vender não deve depender de pagar), então a landing não precisa de ressalva de plano. *(minha decisão)*
- O texto da landing só vai ao ar junto com o recurso (mesmo PR/merge), para não prometer algo que ainda não existe.

## Plano grátis do comprador

O plano Grátis tem 0 manutenções. As herdadas aparecem mesmo assim, porque são histórico, e só criar novas continua bloqueado. *(minha decisão)*

## Arquivos críticos

- `supabase/schema.sql` + `supabase/migrations/add_vehicle_transfers.sql`
- `lib/plans.ts`, `lib/maintenance.ts`, `lib/refuel-calculations.ts` (+ testes `node:test` para a função pura de filtro/elegibilidade)
- `app/api/transfers/*`, `app/(app)/transferir/[token]/page.tsx`, `app/(app)/vehicles/[id]/page.tsx`
- `lib/supabase/admin.ts` (reuso)
- `components/landing/maintenance.tsx`, `components/landing/faq.tsx`, `instructions/LANDING-PAGE-SPEC.md`

## Riscos / lembretes

- **A migration de prod é manual:** rodar o SQL no projeto de prod antes do merge dev→main (incidente de 29/09).
- Antes de escrever código Next 16 (route handlers, params assíncronos), ler `node_modules/next/dist/docs/`.

## Verificação

- `pnpm test`: unitários para a função pura que decide quais campos copiar segundo as flags e para a contagem de limite que exclui herdados.
- E2E Playwright (dev Supabase) em `e2e/vehicle-transfer.spec.ts`: o vendedor gera o código → o comprador grátis com vaga aceita → o comprador vê os herdados com selo, sem botão de editar, e consegue registrar um abastecimento (o limite não estoura) → o veículo do vendedor aparece como Vendido e só leitura → anexos copiados e acessíveis pelo comprador → um código expirado ou cancelado é recusado → comprador sem vaga vê o upsell.
- `pnpm lint` + `tsc --noEmit`.
- Landing: abrir `/` em 375px e no desktop e conferir o bullet novo na seção de manutenção e a pergunta nova no FAQ.
- Teste manual com o usuário demo de dev como comprador.

## Depois da aprovação

Salvar este documento em `docs/superpowers/specs/2026-11-15-transferencia-de-propriedade-design.md` (o commit só quando o usuário pedir) e seguir para o plano de implementação (writing-plans).
