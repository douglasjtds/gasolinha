import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TRANSFER_OPTIONS,
  TRANSFER_CODE_ALPHABET,
  TRANSFER_CODE_LENGTH,
  effectiveTransferStatus,
  formatTransferCode,
  generateTransferCode,
  isInherited,
  normalizeTransferCode,
  ownRecords,
  parseTransferOptions,
} from "@/lib/vehicle-transfer";

describe("generateTransferCode", () => {
  test("gera código com o tamanho e o alfabeto definidos", () => {
    const code = generateTransferCode();
    assert.equal(code.length, TRANSFER_CODE_LENGTH);
    for (const ch of code) assert.ok(TRANSFER_CODE_ALPHABET.includes(ch), ch);
  });

  test("200 chamadas produzem códigos distintos", () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateTransferCode()));
    assert.equal(codes.size, 200);
  });
});

describe("normalizeTransferCode", () => {
  test("aceita minúsculas, espaços e hífens", () => {
    assert.equal(normalizeTransferCode(" abcd-efgh "), "ABCDEFGH");
  });

  test("tamanho errado vira null", () => {
    assert.equal(normalizeTransferCode("ABCD"), null);
  });

  test("caractere fora do alfabeto vira null", () => {
    assert.equal(normalizeTransferCode("ABCDEFG0"), null);
  });
});

describe("parseTransferOptions", () => {
  test("objeto vazio devolve os padrões", () => {
    assert.deepEqual(parseTransferOptions({}), DEFAULT_TRANSFER_OPTIONS);
  });

  test("valor não booleano vira null", () => {
    assert.equal(parseTransferOptions({ includeCosts: "yes" }), null);
  });

  test("sem abastecimentos nem manutenções vira null", () => {
    assert.equal(
      parseTransferOptions({ includeRefuels: false, includeMaintenances: false }),
      null,
    );
  });

  test("anexos sem manutenções é forçado para false", () => {
    const parsed = parseTransferOptions({
      includeMaintenances: false,
      includeAttachments: true,
    });
    assert.ok(parsed);
    assert.equal(parsed.includeAttachments, false);
  });

  test("null e array não são opções válidas", () => {
    assert.equal(parseTransferOptions(null), null);
    assert.equal(parseTransferOptions([]), null);
  });
});

describe("effectiveTransferStatus", () => {
  test("pendente com expiração no passado vira expired", () => {
    assert.equal(
      effectiveTransferStatus(
        { status: "pending", expires_at: "2026-01-01T00:00:00Z" },
        new Date("2026-01-02"),
      ),
      "expired",
    );
  });

  test("aceita com data passada continua accepted", () => {
    assert.equal(
      effectiveTransferStatus(
        { status: "accepted", expires_at: "2026-01-01T00:00:00Z" },
        new Date("2026-01-02"),
      ),
      "accepted",
    );
  });
});

describe("isInherited / ownRecords", () => {
  test("isInherited reconhece só o id de transferência preenchido", () => {
    assert.equal(isInherited({ inherited_from_transfer_id: "x" }), true);
    assert.equal(isInherited({ inherited_from_transfer_id: null }), false);
    assert.equal(isInherited({}), false);
  });

  test("ownRecords deixa de fora os registros herdados", () => {
    const rows = [
      { inherited_from_transfer_id: null },
      { inherited_from_transfer_id: "x" },
      {},
    ];
    assert.equal(ownRecords(rows).length, 2);
  });
});

describe("formatTransferCode", () => {
  test("separa em dois blocos de quatro com hífen", () => {
    assert.equal(formatTransferCode("ABCDEFGH"), "ABCD-EFGH");
  });
});
