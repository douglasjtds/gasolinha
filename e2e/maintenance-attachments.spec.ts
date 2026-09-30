import { test, expect } from "./helpers/fixtures";
import {
  createAdminClient,
  loadUsers,
  storageStatePath,
} from "./helpers/admin";

// Serial: os testes compartilham o usuário "anexos" e a manutenção criada no
// primeiro é a que o segundo edita.
test.describe.configure({ mode: "serial" });

// PNG 1x1 válido: o campo decodifica a imagem (createImageBitmap) para
// comprimir, então precisa ser uma imagem de verdade.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

const imagem = (name = "nota.png") => ({ name, mimeType: "image/png", buffer: PNG });
const pdf = (name = "nota.pdf") => ({ name, mimeType: "application/pdf", buffer: PDF });

async function anexosDoUsuario(userId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("maintenance_attachments")
    .select("id, maintenance_id, storage_path, file_name")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return data;
}

test.describe("anexos de manutenção", () => {
  test.use({ storageState: storageStatePath("anexos") });

  test.afterAll(async () => {
    const admin = createAdminClient();
    const { anexos } = loadUsers();
    // Os arquivos ficam para o teardown (deleteTestUser limpa o bucket).
    await admin.from("maintenances").delete().eq("user_id", anexos.id);
  });

  test("anexa imagem e PDF ao registrar e mostra os dois no detalhe", async ({
    page,
  }) => {
    const { anexos } = loadUsers();
    await page.goto(`/vehicles/${anexos.vehicleId}/maintenance/new`);

    await page.locator("#odometer").fill("20000");
    await page.locator("#total-cost").fill("300,00");
    await page.locator('input[type="file"]').setInputFiles([imagem(), pdf()]);

    const lista = page.getByRole("list", { name: "Anexos" });
    await expect(lista.getByRole("listitem")).toHaveCount(2);
    await expect(lista).toContainText("nota.pdf");

    await page.getByRole("button", { name: "Registrar manutenção" }).click();
    await expect(page.getByText("Manutenção registrada!")).toBeVisible();
    await expect(page).toHaveURL(/tab=maintenance/);

    const salvos = await anexosDoUsuario(anexos.id);
    expect(salvos).toHaveLength(2);
    for (const a of salvos) {
      expect(a.storage_path.startsWith(`${anexos.id}/${a.maintenance_id}/`)).toBe(true);
    }

    await page.getByText("Troca de óleo").first().click();
    const pdfLink = page.getByRole("link", { name: "Abrir nota.pdf" });
    await expect(pdfLink).toHaveAttribute("href", /\/storage\/v1\/object\/sign\//);
    await expect(pdfLink).toHaveAttribute("target", "_blank");

    await page.getByRole("button", { name: /^Ampliar nota/ }).click();
    await expect(page.getByRole("img", { name: /^nota/ })).toBeVisible();
  });

  test("remover um anexo na edição apaga a linha e o arquivo", async ({ page }) => {
    const { anexos } = loadUsers();
    const [primeiro] = await anexosDoUsuario(anexos.id);
    const maintenanceId = primeiro.maintenance_id;

    await page.goto(
      `/vehicles/${anexos.vehicleId}/maintenance/${maintenanceId}/edit`
    );
    const lista = page.getByRole("list", { name: "Anexos" });
    await expect(lista.getByRole("listitem")).toHaveCount(2);

    await page.getByRole("button", { name: "Remover nota.pdf" }).click();
    await expect(lista.getByRole("listitem")).toHaveCount(1);
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Manutenção atualizada!")).toBeVisible();

    const restantes = await anexosDoUsuario(anexos.id);
    expect(restantes.map((a) => a.file_name)).not.toContain("nota.pdf");
    expect(restantes).toHaveLength(1);

    const admin = createAdminClient();
    const { data: arquivos } = await admin.storage
      .from("maintenance-attachments")
      .list(`${anexos.id}/${maintenanceId}`);
    expect(arquivos?.map((f) => `${anexos.id}/${maintenanceId}/${f.name}`)).toEqual([
      restantes[0].storage_path,
    ]);
  });

  test("o campo aceita no máximo 3 arquivos", async ({ page }) => {
    const { anexos } = loadUsers();
    await page.goto(`/vehicles/${anexos.vehicleId}/maintenance/new`);

    await page
      .locator('input[type="file"]')
      .setInputFiles([pdf("a.pdf"), pdf("b.pdf"), pdf("c.pdf"), pdf("d.pdf")]);

    await expect(page.getByRole("list", { name: "Anexos" }).getByRole("listitem")).toHaveCount(3);
    await expect(page.getByText("Máximo de 3 anexos por manutenção.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Anexar nota de serviço" })).toHaveCount(0);
  });

  test("recusa formato que não é imagem nem PDF", async ({ page }) => {
    const { anexos } = loadUsers();
    await page.goto(`/vehicles/${anexos.vehicleId}/maintenance/new`);

    await page.locator('input[type="file"]').setInputFiles({
      name: "planilha.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("a,b\n1,2\n"),
    });

    await expect(page.getByText(/planilha\.csv: Formato não suportado/)).toBeVisible();
    await expect(page.getByRole("list", { name: "Anexos" })).toHaveCount(0);
  });

  test("o banco barra o 4º anexo e caminho fora da pasta da manutenção", async () => {
    const admin = createAdminClient();
    const { anexos } = loadUsers();

    const { data: m, error } = await admin
      .from("maintenances")
      .insert({
        user_id: anexos.id,
        vehicle_id: anexos.vehicleId,
        types: ["tire_change"],
        odometer: 21000,
        total_cost: 800,
      })
      .select("id")
      .single();
    if (error || !m) throw new Error(error?.message);

    const linha = (n: number, path = `${anexos.id}/${m.id}/${n}.pdf`) => ({
      maintenance_id: m.id,
      user_id: anexos.id,
      storage_path: path,
      file_name: `${n}.pdf`,
      mime_type: "application/pdf",
      size_bytes: 100,
    });

    const foraDaPasta = await admin
      .from("maintenance_attachments")
      .insert(linha(0, `${anexos.id}/outra-pasta/0.pdf`));
    expect(foraDaPasta.error?.message).toContain("outside maintenance folder");

    for (const n of [1, 2, 3]) {
      const ok = await admin.from("maintenance_attachments").insert(linha(n));
      expect(ok.error).toBeNull();
    }
    const quarto = await admin.from("maintenance_attachments").insert(linha(4));
    expect(quarto.error?.message).toContain("attachment_limit_reached");
  });
});
