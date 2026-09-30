import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_ATTACHMENT_BYTES,
  buildAttachmentPath,
  formatFileSize,
  normalizeAttachment,
  replaceExtension,
  validateAttachment,
} from "@/lib/maintenance-attachments";

describe("validateAttachment", () => {
  test("aceita imagem e PDF dentro do limite", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) {
      assert.equal(validateAttachment({ type, size: 1000 }), null, type);
    }
  });

  test("aceita exatamente 10 MB e recusa um byte a mais", () => {
    const pdf = "application/pdf";
    assert.equal(validateAttachment({ type: pdf, size: MAX_ATTACHMENT_BYTES }), null);
    assert.match(
      validateAttachment({ type: pdf, size: MAX_ATTACHMENT_BYTES + 1 }) ?? "",
      /10 MB/
    );
  });

  test("recusa formato fora da lista, inclusive HEIC não convertido", () => {
    for (const type of ["image/heic", "text/html", "image/svg+xml", ""]) {
      assert.match(validateAttachment({ type, size: 1000 }) ?? "", /Formato/, type);
    }
  });

  test("recusa arquivo vazio", () => {
    assert.match(validateAttachment({ type: "image/png", size: 0 }) ?? "", /vazio/);
  });
});

describe("buildAttachmentPath", () => {
  test("começa pela pasta do usuário, que é o que as policies do Storage checam", () => {
    assert.equal(
      buildAttachmentPath("u1", "m1", "a1", "application/pdf"),
      "u1/m1/a1.pdf"
    );
    assert.equal(buildAttachmentPath("u1", "m1", "a1", "image/jpeg"), "u1/m1/a1.jpg");
  });
});

describe("replaceExtension", () => {
  test("troca a extensão existente", () => {
    assert.equal(replaceExtension("IMG_1234.HEIC", "jpg"), "IMG_1234.jpg");
    assert.equal(replaceExtension("nota.fiscal.png", "jpg"), "nota.fiscal.jpg");
  });

  test("acrescenta quando não há extensão, inclusive em nome que começa com ponto", () => {
    assert.equal(replaceExtension("foto", "jpg"), "foto.jpg");
    assert.equal(replaceExtension(".foto", "jpg"), ".foto.jpg");
  });
});

describe("formatFileSize", () => {
  test("usa B, KB e MB com vírgula decimal", () => {
    assert.equal(formatFileSize(512), "512 B");
    assert.equal(formatFileSize(420 * 1024), "420 KB");
    assert.equal(formatFileSize(1.25 * 1024 * 1024), "1,3 MB");
    assert.equal(formatFileSize(10 * 1024 * 1024), "10 MB");
  });
});

describe("normalizeAttachment", () => {
  const valido = {
    id: "a1",
    maintenance_id: "m1",
    storage_path: "u1/m1/a1.pdf",
    file_name: "nota.pdf",
    mime_type: "application/pdf",
    size_bytes: "2048",
    created_at: "2026-01-15T12:00:00Z",
  };

  test("converte size_bytes para número", () => {
    assert.equal(normalizeAttachment(valido)?.size_bytes, 2048);
  });

  test("rejeita tipo desconhecido e campo obrigatório ausente", (t) => {
    t.mock.method(console, "warn", () => {});
    assert.equal(normalizeAttachment({ ...valido, mime_type: "text/html" }), null);
    assert.equal(normalizeAttachment({ ...valido, storage_path: undefined }), null);
    assert.equal(normalizeAttachment(null), null);
  });
});
