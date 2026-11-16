import { test, expect, request as pwRequest } from "@playwright/test";
import type { APIRequestContext } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { ATTACHMENTS_BUCKET } from "@/lib/maintenance-attachments";
import {
  createAdminClient,
  createTestUser,
  deleteTestUser,
  seedMaintenance,
  seedRefuel,
  seedVehicle,
  signInAs,
  TEST_PASSWORD,
  type TestUser,
} from "./helpers/admin";

/**
 * Rotas /api/transfers (criar, pré-visualizar, aceitar, cancelar).
 *
 * Sem browser: cada usuário vira um APIRequestContext com os cookies de sessão
 * que o @supabase/ssr gravaria (inclusive o chunking), para o servidor
 * enxergar o usuário como no app. Usuários próprios, criados e apagados aqui,
 * porque o aceite vende um veículo e cria outro na conta do comprador.
 *
 * Serial: os testes seguem a história de uma venda e reaproveitam o estado.
 */

test.describe.configure({ mode: "serial", timeout: 120_000 });

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const FUTURO = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

let admin: SupabaseClient;
const criados: TestUser[] = [];
const contextos: APIRequestContext[] = [];

let vendedor: TestUser;
let comprador: TestUser; // free, sem veículo: tem exatamente uma vaga
let vendedorApi: APIRequestContext;
let compradorApi: APIRequestContext;
let anonimoApi: APIRequestContext;

let veiculoCancelado: string;
let veiculoVendido: string;
let veiculoProprio: string;

let codigoCancelado: string;
let codigoVendido: string;

async function contextoDe(user: TestUser): Promise<APIRequestContext> {
  const jar = new Map<string, string>();
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
      },
    }
  );
  const { error } = await client.auth.signInWithPassword({
    email: user.email,
    password: TEST_PASSWORD,
  });
  if (error) throw new Error(`Login de ${user.role} falhou: ${error.message}`);

  const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  const ctx = await pwRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { cookie },
  });
  contextos.push(ctx);
  return ctx;
}

test.beforeAll(async () => {
  admin = createAdminClient();

  vendedor = await createTestUser(admin, "api-vendedor", { plan: "pro", planExpiresAt: FUTURO });
  criados.push(vendedor);
  comprador = await createTestUser(admin, "api-comprador");
  criados.push(comprador);

  veiculoCancelado = await seedVehicle(admin, vendedor.id, { model: "Cancelado" });
  veiculoVendido = await seedVehicle(admin, vendedor.id, { model: "Vendido" });
  veiculoProprio = await seedVehicle(admin, vendedor.id, { model: "Proprio" });

  // Cancelado: 2 abastecimentos e 1 manutenção, com datas conhecidas.
  await seedRefuel(admin, vendedor.id, veiculoCancelado, { date: "2026-01-10", odometer: 1000 });
  await seedRefuel(admin, vendedor.id, veiculoCancelado, { date: "2026-03-20", odometer: 1500 });
  await seedMaintenance(admin, vendedor.id, veiculoCancelado, { date: "2026-02-05" });

  // Vendido: 1 abastecimento, 1 manutenção com anexo.
  await seedRefuel(admin, vendedor.id, veiculoVendido, { date: "2026-01-10" });
  const manutencaoId = await seedMaintenance(admin, vendedor.id, veiculoVendido);
  const origem = `${vendedor.id}/${manutencaoId}/semente.pdf`;
  const upload = await admin.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(origem, new Blob(["%PDF-1.4 teste"], { type: "application/pdf" }), {
      contentType: "application/pdf",
    });
  if (upload.error) throw new Error(`Falha ao subir anexo: ${upload.error.message}`);
  const { error: anexoError } = await admin.from("maintenance_attachments").insert({
    maintenance_id: manutencaoId,
    user_id: vendedor.id,
    storage_path: origem,
    file_name: "nota.pdf",
    mime_type: "application/pdf",
    size_bytes: 14,
  });
  if (anexoError) throw new Error(`Falha ao semear anexo: ${anexoError.message}`);

  vendedorApi = await contextoDe(vendedor);
  compradorApi = await contextoDe(comprador);
  anonimoApi = await pwRequest.newContext({ baseURL: BASE_URL });
  contextos.push(anonimoApi);
});

test.afterAll(async () => {
  for (const ctx of contextos) await ctx.dispose();
  for (const user of criados) await deleteTestUser(admin, user.id).catch(() => {});
});

test("sem sessão, as rotas respondem 401", async () => {
  const create = await anonimoApi.post("/api/transfers", {
    data: { vehicleId: veiculoCancelado, options: {} },
  });
  expect(create.status()).toBe(401);
  expect((await create.json()).error).toBe("unauthorized");
  expect((await anonimoApi.get("/api/transfers/ABCDEFGH")).status()).toBe(401);
  expect((await anonimoApi.post("/api/transfers/ABCDEFGH/accept")).status()).toBe(401);
  expect((await anonimoApi.post("/api/transfers/ABCDEFGH/cancel")).status()).toBe(401);
});

test("cria a transferência: 201 com código de 8 caracteres", async () => {
  const res = await vendedorApi.post("/api/transfers", {
    data: { vehicleId: veiculoCancelado, options: {} },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.code).toMatch(/^[A-Z2-9]{8}$/);
  const expiresMs = new Date(body.expiresAt).getTime() - Date.now();
  expect(expiresMs).toBeGreaterThan(6.9 * 24 * 60 * 60 * 1000);
  expect(expiresMs).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000);
  codigoCancelado = body.code;
});

test("rejeita opções inválidas e veículo que não é do usuário", async () => {
  const invalid = await vendedorApi.post("/api/transfers", {
    data: {
      vehicleId: veiculoProprio,
      options: { includeRefuels: false, includeMaintenances: false },
    },
  });
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).error).toBe("invalid_options");

  const alheio = await compradorApi.post("/api/transfers", {
    data: { vehicleId: veiculoProprio, options: {} },
  });
  expect(alheio.status()).toBe(404);
  expect((await alheio.json()).error).toBe("vehicle_not_found");
});

test("criar de novo para o mesmo veículo: 409", async () => {
  const res = await vendedorApi.post("/api/transfers", {
    data: { vehicleId: veiculoCancelado, options: {} },
  });
  expect(res.status()).toBe(409);
  expect((await res.json()).error).toBe("transfer_already_pending");
});

test("uma pendente vencida não bloqueia nova criação", async () => {
  await admin
    .from("vehicle_transfers")
    .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
    .eq("code", codigoCancelado);

  const res = await vendedorApi.post("/api/transfers", {
    data: { vehicleId: veiculoCancelado, options: {} },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.code).not.toBe(codigoCancelado);

  const { data: velha } = await admin
    .from("vehicle_transfers")
    .select("status")
    .eq("code", codigoCancelado)
    .single();
  expect(velha?.status).toBe("expired");

  const preview = await compradorApi.get(`/api/transfers/${codigoCancelado}`);
  expect(preview.status()).toBe(410);
  expect((await preview.json()).error).toBe("transfer_expired");

  codigoCancelado = body.code;
});

test("preview do comprador: contagens, período e nada sobre o vendedor", async () => {
  // Aceita o código em formato de exibição e minúsculo.
  const exibicao = `${codigoCancelado.slice(0, 4)}-${codigoCancelado.slice(4)}`.toLowerCase();
  const res = await compradorApi.get(`/api/transfers/${exibicao}`);
  expect(res.status()).toBe(200);
  const body = await res.json();

  expect(body.vehicle).toMatchObject({ model: "Cancelado", brand: "Fiat", year: 2022 });
  expect(body.counts).toEqual({ refuels: 2, maintenances: 1, attachments: 0 });
  expect(body.period).toEqual({ from: "2026-01-10", to: "2026-03-20" });
  expect(body.options).toMatchObject({ includeRefuels: true, includeMaintenances: true });
  expect(body.expiresAt).toBeTruthy();

  const texto = JSON.stringify(body);
  expect(texto).not.toContain(vendedor.id);
  expect(texto).not.toContain(veiculoCancelado);
  expect(texto).not.toContain("user_id");
  expect(texto).not.toContain("from_user_id");
});

test("código malformado ou inexistente", async () => {
  const malformado = await compradorApi.get("/api/transfers/abc");
  expect(malformado.status()).toBe(400);
  expect((await malformado.json()).error).toBe("invalid_code");

  // "%25" chega decodificado como "%": 400, nunca 500.
  const percent = await compradorApi.get("/api/transfers/%25");
  expect(percent.status()).toBe(400);
  expect((await percent.json()).error).toBe("invalid_code");

  const inexistente = await compradorApi.get("/api/transfers/ZZZZZZZZ");
  expect(inexistente.status()).toBe(404);
  expect((await inexistente.json()).error).toBe("transfer_not_found");
});

test("o comprador não cancela; o vendedor cancela e o preview vira 410", async () => {
  const intruso = await compradorApi.post(`/api/transfers/${codigoCancelado}/cancel`);
  expect(intruso.status()).toBe(404);

  const ok = await vendedorApi.post(`/api/transfers/${codigoCancelado}/cancel`);
  expect(ok.status()).toBe(200);

  const preview = await compradorApi.get(`/api/transfers/${codigoCancelado}`);
  expect(preview.status()).toBe(410);
  expect((await preview.json()).error).toBe("transfer_not_pending");

  const denovo = await vendedorApi.post(`/api/transfers/${codigoCancelado}/cancel`);
  expect(denovo.status()).toBe(404);
});

test("o vendedor não aceita o próprio veículo: 409", async () => {
  const criar = await vendedorApi.post("/api/transfers", {
    data: { vehicleId: veiculoProprio, options: {} },
  });
  expect(criar.status()).toBe(201);
  const { code } = await criar.json();

  const preview = await vendedorApi.get(`/api/transfers/${code}`);
  expect(preview.status()).toBe(409);
  expect((await preview.json()).error).toBe("transfer_self");

  const aceite = await vendedorApi.post(`/api/transfers/${code}/accept`);
  expect(aceite.status()).toBe(409);
  expect((await aceite.json()).error).toBe("transfer_self");

  expect((await vendedorApi.post(`/api/transfers/${code}/cancel`)).status()).toBe(200);
});

test("aceite: veículo novo, e aceitar de novo dá 410", async () => {
  const criar = await vendedorApi.post("/api/transfers", {
    data: { vehicleId: veiculoVendido, options: { includeAttachments: true } },
  });
  expect(criar.status()).toBe(201);
  codigoVendido = (await criar.json()).code;

  const preview = await compradorApi.get(`/api/transfers/${codigoVendido}`);
  expect(preview.status()).toBe(200);
  expect((await preview.json()).counts).toEqual({ refuels: 1, maintenances: 1, attachments: 1 });

  const aceite = await compradorApi.post(`/api/transfers/${codigoVendido}/accept`);
  expect(aceite.status()).toBe(200);
  const body = await aceite.json();
  expect(body.vehicleId).toBeTruthy();
  expect(body.vehicleId).not.toBe(veiculoVendido);
  expect(body.attachmentWarnings).toBe(0);

  const { data: veiculo } = await admin
    .from("vehicles")
    .select("user_id, transferred_from_vehicle_id")
    .eq("id", body.vehicleId)
    .single();
  expect(veiculo).toEqual({ user_id: comprador.id, transferred_from_vehicle_id: veiculoVendido });

  const denovo = await compradorApi.post(`/api/transfers/${codigoVendido}/accept`);
  expect(denovo.status()).toBe(410);

  const previewDepois = await compradorApi.get(`/api/transfers/${codigoVendido}`);
  expect(previewDepois.status()).toBe(410);

  // O veículo vendido não pode ser transferido de novo.
  const revenda = await vendedorApi.post("/api/transfers", {
    data: { vehicleId: veiculoVendido, options: {} },
  });
  expect(revenda.status()).toBe(404);
  expect((await revenda.json()).error).toBe("vehicle_not_found");
});

test("comprador lê os anexos copiados, em pasta própria", async () => {
  const sessao = await signInAs(comprador);
  const { data: veiculos } = await sessao
    .from("vehicles")
    .select("id")
    .eq("transferred_from_vehicle_id", veiculoVendido);
  expect(veiculos).toHaveLength(1);

  const { data: manutencoes } = await sessao
    .from("maintenances")
    .select("id")
    .eq("vehicle_id", veiculos![0].id);
  expect(manutencoes).toHaveLength(1);

  const { data: anexos } = await sessao
    .from("maintenance_attachments")
    .select("storage_path, file_name, mime_type, size_bytes, maintenance_id")
    .eq("maintenance_id", manutencoes![0].id);
  expect(anexos).toHaveLength(1);
  expect(anexos![0].storage_path.startsWith(`${comprador.id}/`)).toBe(true);
  expect(anexos![0].file_name).toBe("nota.pdf");

  const baixado = await admin.storage.from(ATTACHMENTS_BUCKET).download(anexos![0].storage_path);
  expect(baixado.error).toBeNull();
});
