import { test, expect } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateTransferCode } from "@/lib/vehicle-transfer";
import {
  createAdminClient,
  createTestUser,
  deleteTestUser,
  seedMaintenance,
  seedVehicle,
  signInAs,
  type TestUser,
} from "./helpers/admin";

/**
 * Regras de banco da transferência de propriedade (supabase/schema.sql §11).
 *
 * Sem browser: a transferência é criada direto pelo service role (as rotas
 * vêm depois) e o aceite é a RPC accept_vehicle_transfer, que só o service
 * role executa. As regras do lado do cliente (forjar herdado, editar herdado,
 * mexer em veículo vendido) são testadas com o JWT do próprio usuário, via
 * signInAs.
 *
 * Usuários próprios, criados e apagados aqui: o aceite vende o veículo e cria
 * outro na conta do comprador, então reaproveitar usuários do setup deixaria
 * estado para os outros specs.
 *
 * Serial: os testes seguem a história de uma venda (aceite → herdados →
 * veículo vendido) e reaproveitam o que o anterior deixou.
 */

test.describe.configure({ mode: "serial", timeout: 120_000 });

const FUTURO = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
const SETE_DIAS = 7 * 24 * 60 * 60 * 1000;

let admin: SupabaseClient;
const criados: TestUser[] = [];

let vendedor: TestUser; // pro: até 4 veículos, sem limite de registros
let comprador: TestUser; // free sem veículo: herda e ainda registra o próprio
let compradorCheio: TestUser; // free que já usa a vaga de veículo
let compradorPro: TestUser; // pro: para o aceite concorrente

// Veículos do vendedor, um por cenário (o aceite vende o veículo).
let veiculoVendido: string; // aceite principal
let veiculoSemVaga: string; // comprador sem vaga + vendedor aceitando o próprio
let veiculoExpirado: string;
let veiculoConcorrente: string;

let transferenciaPrincipal: { id: string; code: string };
let veiculoNovoDoComprador: string;

type Transferencia = { id: string; code: string };

async function criarTransferencia(
  vehicleId: string,
  overrides: Record<string, unknown> = {}
): Promise<Transferencia> {
  const { data, error } = await admin
    .from("vehicle_transfers")
    .insert({
      vehicle_id: vehicleId,
      from_user_id: vendedor.id,
      code: generateTransferCode(),
      include_refuels: true,
      include_maintenances: true,
      include_costs: false,
      include_notes: false,
      include_attachments: false,
      expires_at: new Date(Date.now() + SETE_DIAS).toISOString(),
      ...overrides,
    })
    .select("id, code")
    .single();
  if (error || !data) throw new Error(`Falha ao criar transferência: ${error?.message}`);
  return data as Transferencia;
}

function aceitar(code: string, buyerId: string) {
  return admin.rpc("accept_vehicle_transfer", { p_code: code, p_buyer_id: buyerId });
}

async function semearAbastecimentos(vehicleId: string, quantidade: number) {
  const linhas = Array.from({ length: quantidade }, (_, i) => ({
    user_id: vendedor.id,
    vehicle_id: vehicleId,
    odometer: 10000 + i * 400,
    liters: 40,
    total_cost: 240,
    price_per_liter: 6,
    fuel_type: "gasoline",
    km_per_liter: i === 0 ? null : 10,
    km_driven: i === 0 ? null : 400,
    notes: `posto ${i}`,
    date: `2026-01-0${i + 1}`,
  }));
  const { error } = await admin.from("refuels").insert(linhas);
  if (error) throw new Error(`Falha ao semear abastecimentos: ${error.message}`);
}

test.beforeAll(async () => {
  admin = createAdminClient();

  vendedor = await createTestUser(admin, "transf-vendedor", {
    plan: "pro",
    planExpiresAt: FUTURO,
  });
  criados.push(vendedor);
  comprador = await createTestUser(admin, "transf-comprador");
  criados.push(comprador);
  compradorCheio = await createTestUser(admin, "transf-cheio");
  criados.push(compradorCheio);
  compradorPro = await createTestUser(admin, "transf-pro", {
    plan: "pro",
    planExpiresAt: FUTURO,
  });
  criados.push(compradorPro);

  await seedVehicle(admin, compradorCheio.id);

  veiculoVendido = await seedVehicle(admin, vendedor.id, { model: "Vendido" });
  veiculoSemVaga = await seedVehicle(admin, vendedor.id, { model: "Sem vaga" });
  veiculoExpirado = await seedVehicle(admin, vendedor.id, { model: "Expirado" });
  veiculoConcorrente = await seedVehicle(admin, vendedor.id, { model: "Concorrente" });

  await semearAbastecimentos(veiculoVendido, 5);
  for (const odometer of [11000, 12000]) {
    await seedMaintenance(admin, vendedor.id, veiculoVendido, {
      odometer,
      shop: "Oficina do Zé",
      notes: "nome do dono na nota",
      reminders: { oil_change: { odometer: odometer + 10000, date: null } },
    });
  }

  await semearAbastecimentos(veiculoSemVaga, 1);
  await semearAbastecimentos(veiculoConcorrente, 1);
  await seedMaintenance(admin, vendedor.id, veiculoConcorrente, {
    notes: "nota do concorrente",
    total_cost: 450,
  });
});

test.afterAll(async () => {
  // Tenta todos mesmo se um falhar, para não deixar usuários no projeto de dev.
  const falhas: string[] = [];
  for (const user of criados) {
    try {
      await deleteTestUser(admin, user.id);
    } catch (erro) {
      falhas.push(`${user.email}: ${(erro as Error).message}`);
    }
  }
  if (falhas.length > 0) {
    throw new Error(`Usuários do spec de transferência não apagados:\n${falhas.join("\n")}`);
  }
});

test("comprador sem vaga de veículo: vehicle_limit_reached e nada é copiado", async () => {
  const t = await criarTransferencia(veiculoSemVaga);

  const { data, error } = await aceitar(t.code, compradorCheio.id);
  expect(data).toBeNull();
  expect(error?.message).toContain("vehicle_limit_reached");

  const { data: transf } = await admin
    .from("vehicle_transfers")
    .select("status, to_user_id, new_vehicle_id")
    .eq("id", t.id)
    .single();
  expect(transf).toEqual({ status: "pending", to_user_id: null, new_vehicle_id: null });

  const { data: veiculos } = await admin
    .from("vehicles")
    .select("id")
    .eq("user_id", compradorCheio.id);
  expect(veiculos).toHaveLength(1);

  const { count } = await admin
    .from("refuels")
    .select("id", { count: "exact", head: true })
    .eq("inherited_from_transfer_id", t.id);
  expect(count).toBe(0);

  const { data: origem } = await admin
    .from("vehicles")
    .select("is_active, sold_at")
    .eq("id", veiculoSemVaga)
    .single();
  expect(origem).toEqual({ is_active: true, sold_at: null });
});

test("aceite copia abastecimentos e manutenções e vende o veículo de origem", async () => {
  transferenciaPrincipal = await criarTransferencia(veiculoVendido, {
    include_costs: false,
    include_notes: false,
  });

  const { data, error } = await aceitar(transferenciaPrincipal.code, comprador.id);
  expect(error).toBeNull();
  expect(data.attachments).toEqual([]);
  veiculoNovoDoComprador = data.vehicle_id;

  const { data: novo } = await admin
    .from("vehicles")
    .select("user_id, model, is_active, transferred_from_vehicle_id, sold_at")
    .eq("id", veiculoNovoDoComprador)
    .single();
  expect(novo).toEqual({
    user_id: comprador.id,
    model: "Vendido",
    is_active: true,
    transferred_from_vehicle_id: veiculoVendido,
    sold_at: null,
  });

  const { data: refuels } = await admin
    .from("refuels")
    .select("user_id, inherited_from_transfer_id, odometer, total_cost, price_per_liter, notes, km_per_liter")
    .eq("vehicle_id", veiculoNovoDoComprador)
    .order("odometer");
  expect(refuels).toHaveLength(5);
  for (const r of refuels!) {
    expect(r.user_id).toBe(comprador.id);
    expect(r.inherited_from_transfer_id).toBe(transferenciaPrincipal.id);
    // include_costs=false / include_notes=false
    expect(Number(r.total_cost)).toBe(0);
    expect(r.price_per_liter).toBeNull();
    expect(r.notes).toBeNull();
  }
  expect(refuels!.map((r) => Number(r.odometer))).toEqual([10000, 10400, 10800, 11200, 11600]);
  expect(refuels![1].km_per_liter).not.toBeNull();

  // Comprador free: limite de 0 manutenções, mas herdadas não contam.
  const { data: manutencoes } = await admin
    .from("maintenances")
    .select("user_id, inherited_from_transfer_id, total_cost, notes, shop, reminders")
    .eq("vehicle_id", veiculoNovoDoComprador);
  expect(manutencoes).toHaveLength(2);
  for (const m of manutencoes!) {
    expect(m.user_id).toBe(comprador.id);
    expect(m.inherited_from_transfer_id).toBe(transferenciaPrincipal.id);
    expect(Number(m.total_cost)).toBe(0);
    expect(m.notes).toBeNull();
    expect(m.shop).toBe("Oficina do Zé");
    expect(m.reminders).not.toBeNull();
  }

  const { data: origem } = await admin
    .from("vehicles")
    .select("is_active, sold_at")
    .eq("id", veiculoVendido)
    .single();
  expect(origem!.is_active).toBe(false);
  expect(origem!.sold_at).not.toBeNull();

  const { data: transf } = await admin
    .from("vehicle_transfers")
    .select("status, to_user_id, new_vehicle_id, accepted_at")
    .eq("id", transferenciaPrincipal.id)
    .single();
  expect(transf!.status).toBe("accepted");
  expect(transf!.to_user_id).toBe(comprador.id);
  expect(transf!.new_vehicle_id).toBe(veiculoNovoDoComprador);
  expect(transf!.accepted_at).not.toBeNull();
});

test("comprador free herdou 5 abastecimentos e ainda registra o próprio", async () => {
  const cliente = await signInAs(comprador);
  const { error } = await cliente.from("refuels").insert({
    user_id: comprador.id,
    vehicle_id: veiculoNovoDoComprador,
    odometer: 12000,
    liters: 40,
    total_cost: 240,
    fuel_type: "gasoline",
    date: "2026-02-01",
  });
  expect(error).toBeNull();
});

test("aceite recusado: já aceito, próprio vendedor, expirado, inexistente", async () => {
  const repetido = await aceitar(transferenciaPrincipal.code, comprador.id);
  expect(repetido.error?.message).toContain("transfer_not_pending");

  const pendente = await admin
    .from("vehicle_transfers")
    .select("code")
    .eq("vehicle_id", veiculoSemVaga)
    .eq("status", "pending")
    .single();
  const proprio = await aceitar(pendente.data!.code, vendedor.id);
  expect(proprio.error?.message).toContain("transfer_self");

  const expirada = await criarTransferencia(veiculoExpirado, {
    expires_at: new Date(Date.now() - 60_000).toISOString(),
  });
  const vencido = await aceitar(expirada.code, compradorPro.id);
  expect(vencido.error?.message).toContain("transfer_expired");

  const inexistente = await aceitar("ZZZZZZZZ", comprador.id);
  expect(inexistente.error?.message).toContain("transfer_not_found");
});

test("comprador não forja herdado nem edita/apaga registro herdado", async () => {
  const cliente = await signInAs(comprador);

  const forjado = await cliente.from("refuels").insert({
    user_id: comprador.id,
    vehicle_id: veiculoNovoDoComprador,
    odometer: 13000,
    liters: 40,
    total_cost: 240,
    fuel_type: "gasoline",
    date: "2026-02-02",
    inherited_from_transfer_id: transferenciaPrincipal.id,
  });
  expect(forjado.error?.message).toContain("transfer_field_forbidden");

  const { data: proprio } = await admin
    .from("refuels")
    .select("id")
    .eq("vehicle_id", veiculoNovoDoComprador)
    .is("inherited_from_transfer_id", null)
    .single();
  const marcar = await cliente
    .from("refuels")
    .update({ inherited_from_transfer_id: transferenciaPrincipal.id })
    .eq("id", proprio!.id);
  expect(marcar.error?.message).toContain("transfer_field_forbidden");

  const { data: herdado } = await admin
    .from("refuels")
    .select("id")
    .eq("inherited_from_transfer_id", transferenciaPrincipal.id)
    .limit(1)
    .single();

  const editar = await cliente.from("refuels").update({ odometer: 99999 }).eq("id", herdado!.id);
  expect(editar.error?.message).toContain("inherited_read_only");

  const apagar = await cliente.from("refuels").delete().eq("id", herdado!.id);
  expect(apagar.error?.message).toContain("inherited_read_only");
});

test("lembrete de manutenção herdada pode ser editado; o resto não", async () => {
  const cliente = await signInAs(comprador);
  const { data: herdada } = await admin
    .from("maintenances")
    .select("id")
    .eq("inherited_from_transfer_id", transferenciaPrincipal.id)
    .limit(1)
    .single();

  const novoLembrete = { oil_change: { odometer: 30000, date: "2026-12-01" } };
  const lembrete = await cliente
    .from("maintenances")
    .update({ reminders: novoLembrete })
    .eq("id", herdada!.id);
  expect(lembrete.error).toBeNull();

  const { data: salva } = await admin
    .from("maintenances")
    .select("reminders")
    .eq("id", herdada!.id)
    .single();
  expect(salva!.reminders).toEqual(novoLembrete);

  const odometro = await cliente
    .from("maintenances")
    .update({ odometer: 1 })
    .eq("id", herdada!.id);
  expect(odometro.error?.message).toContain("inherited_read_only");
});

test("veículo vendido fica só leitura para o vendedor", async () => {
  const cliente = await signInAs(vendedor);

  const novoAbastecimento = await cliente.from("refuels").insert({
    user_id: vendedor.id,
    vehicle_id: veiculoVendido,
    odometer: 20000,
    liters: 40,
    total_cost: 240,
    fuel_type: "gasoline",
    date: "2026-03-01",
  });
  expect(novoAbastecimento.error?.message).toContain("vehicle_sold_read_only");

  const reativar = await cliente
    .from("vehicles")
    .update({ is_active: true })
    .eq("id", veiculoVendido);
  expect(reativar.error?.message).toContain("vehicle_sold_read_only");

  const marcarVendido = await cliente
    .from("vehicles")
    .update({ sold_at: new Date().toISOString() })
    .eq("id", veiculoExpirado);
  expect(marcarVendido.error?.message).toContain("transfer_field_forbidden");
});

test("cliente logado não executa accept_vehicle_transfer", async () => {
  const cliente = await signInAs(compradorPro);
  const pendente = await admin
    .from("vehicle_transfers")
    .select("code")
    .eq("vehicle_id", veiculoSemVaga)
    .eq("status", "pending")
    .single();

  const { error } = await cliente.rpc("accept_vehicle_transfer", {
    p_code: pendente.data!.code,
    p_buyer_id: compradorPro.id,
  });
  expect(error?.code).toBe("42501"); // insufficient_privilege
});

test("dois aceites simultâneos do mesmo código: só um vence", async () => {
  const t = await criarTransferencia(veiculoConcorrente, {
    include_costs: true,
    include_notes: true,
  });

  const resultados = await Promise.all([
    aceitar(t.code, compradorPro.id),
    aceitar(t.code, compradorPro.id),
  ]);
  const sucessos = resultados.filter((r) => r.error === null);
  const falhas = resultados.filter((r) => r.error !== null);
  expect(sucessos).toHaveLength(1);
  expect(falhas).toHaveLength(1);
  expect(falhas[0].error?.message).toContain("transfer_not_pending");

  const { data: veiculos } = await admin
    .from("vehicles")
    .select("id")
    .eq("user_id", compradorPro.id);
  expect(veiculos).toHaveLength(1);

  // include_costs/include_notes=true: valores e observações vão junto.
  const { data: m } = await admin
    .from("maintenances")
    .select("total_cost, notes")
    .eq("vehicle_id", veiculos![0].id)
    .single();
  expect(Number(m!.total_cost)).toBe(450);
  expect(m!.notes).toBe("nota do concorrente");

  const { data: r } = await admin
    .from("refuels")
    .select("total_cost, price_per_liter, notes")
    .eq("vehicle_id", veiculos![0].id)
    .single();
  expect(Number(r!.total_cost)).toBe(240);
  expect(Number(r!.price_per_liter)).toBe(6);
  expect(r!.notes).toBe("posto 0");
});

function linhaDeAnexo(userId: string, maintenanceId: string, nome: string) {
  return {
    maintenance_id: maintenanceId,
    user_id: userId,
    storage_path: `${userId}/${maintenanceId}/${nome}`,
    file_name: nome,
    mime_type: "application/pdf",
    size_bytes: 10,
  };
}

test("anexo de manutenção herdada: comprador não adiciona nem remove", async () => {
  const cliente = await signInAs(comprador);
  const { data: herdada } = await admin
    .from("maintenances")
    .select("id")
    .eq("inherited_from_transfer_id", transferenciaPrincipal.id)
    .limit(1)
    .single();

  const inserir = await cliente
    .from("maintenance_attachments")
    .insert(linhaDeAnexo(comprador.id, herdada!.id, "novo.pdf"));
  expect(inserir.error?.message).toContain("inherited_read_only");

  // Service role passa: é como a rota de aceite grava os anexos copiados.
  const { data: copiado, error } = await admin
    .from("maintenance_attachments")
    .insert(linhaDeAnexo(comprador.id, herdada!.id, "copiado.pdf"))
    .select("id")
    .single();
  expect(error).toBeNull();

  const apagar = await cliente.from("maintenance_attachments").delete().eq("id", copiado!.id);
  expect(apagar.error?.message).toContain("inherited_read_only");
});

test("anexo de manutenção de veículo vendido: vendedor não adiciona nem remove", async () => {
  const cliente = await signInAs(vendedor);
  const { data: manutencao } = await admin
    .from("maintenances")
    .select("id")
    .eq("vehicle_id", veiculoVendido)
    .limit(1)
    .single();

  const inserir = await cliente
    .from("maintenance_attachments")
    .insert(linhaDeAnexo(vendedor.id, manutencao!.id, "novo.pdf"));
  expect(inserir.error?.message).toContain("vehicle_sold_read_only");

  const { data: antigo, error } = await admin
    .from("maintenance_attachments")
    .insert(linhaDeAnexo(vendedor.id, manutencao!.id, "antigo.pdf"))
    .select("id")
    .single();
  expect(error).toBeNull();

  const apagar = await cliente.from("maintenance_attachments").delete().eq("id", antigo!.id);
  expect(apagar.error?.message).toContain("vehicle_sold_read_only");
});

// Por último: apaga o vendedor de verdade.
test("vendedor apaga a conta: as cópias do comprador continuam herdadas", async () => {
  await deleteTestUser(admin, vendedor.id);
  criados.splice(criados.indexOf(vendedor), 1);

  const { data: transf } = await admin
    .from("vehicle_transfers")
    .select("status, from_user_id, vehicle_id")
    .eq("id", transferenciaPrincipal.id)
    .single();
  expect(transf).toEqual({ status: "accepted", from_user_id: null, vehicle_id: null });

  const { count: refuelsHerdados } = await admin
    .from("refuels")
    .select("id", { count: "exact", head: true })
    .eq("vehicle_id", veiculoNovoDoComprador)
    .eq("inherited_from_transfer_id", transferenciaPrincipal.id);
  expect(refuelsHerdados).toBe(5);

  const { count: manutencoesHerdadas } = await admin
    .from("maintenances")
    .select("id", { count: "exact", head: true })
    .eq("vehicle_id", veiculoNovoDoComprador)
    .eq("inherited_from_transfer_id", transferenciaPrincipal.id);
  expect(manutencoesHerdadas).toBe(2);

  // Os herdados seguem fora do limite: o comprador free tem 1 próprio (de 5).
  const cliente = await signInAs(comprador);
  const { error } = await cliente.from("refuels").insert({
    user_id: comprador.id,
    vehicle_id: veiculoNovoDoComprador,
    odometer: 14000,
    liters: 40,
    total_cost: 240,
    fuel_type: "gasoline",
    date: "2026-04-01",
  });
  expect(error).toBeNull();
});

// Depois de todos os que usam o veículo recebido.
test("comprador apaga o veículo recebido: herdados saem junto no cascade", async () => {
  const cliente = await signInAs(comprador);
  const { error } = await cliente.from("vehicles").delete().eq("id", veiculoNovoDoComprador);
  expect(error).toBeNull();

  const { count: veiculo } = await admin
    .from("vehicles")
    .select("id", { count: "exact", head: true })
    .eq("id", veiculoNovoDoComprador);
  expect(veiculo).toBe(0);

  for (const tabela of ["refuels", "maintenances"] as const) {
    const { count } = await admin
      .from(tabela)
      .select("id", { count: "exact", head: true })
      .eq("inherited_from_transfer_id", transferenciaPrincipal.id);
    expect(count, tabela).toBe(0);
  }

  // O anexo semeado na manutenção herdada também sai.
  const { count: anexos } = await admin
    .from("maintenance_attachments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", comprador.id);
  expect(anexos).toBe(0);
});
