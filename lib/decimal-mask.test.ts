import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { maskDecimalInput, toMaskedDecimal } from "@/lib/decimal-mask";

describe("maskDecimalInput", () => {
  test("insere a vírgula conforme as casas decimais", () => {
    assert.equal(maskDecimalInput("25000", 2), "250,00");
    assert.equal(maskDecimalInput("42537", 3), "42,537");
  });

  test("completa com zeros à esquerda enquanto há poucos dígitos", () => {
    assert.equal(maskDecimalInput("5", 2), "0,05");
    assert.equal(maskDecimalInput("5", 3), "0,005");
    // zero à esquerda não conta: começar com 0 deixa o campo vazio
    assert.equal(maskDecimalInput("0", 2), "");
  });

  test("backspace recua uma casa", () => {
    // "2,50" com o último caractere apagado
    assert.equal(maskDecimalInput("2,5", 2), "0,25");
  });

  test("dígito novo empurra a vírgula", () => {
    assert.equal(maskDecimalInput("0,251", 2), "2,51");
    assert.equal(maskDecimalInput("0,0051", 3), "0,051");
  });

  test("ignora o que não é dígito e vazio vira vazio", () => {
    assert.equal(maskDecimalInput("R$ 1.234,56", 2), "1234,56");
    assert.equal(maskDecimalInput("", 2), "");
    assert.equal(maskDecimalInput("abc", 2), "");
  });

  test("apagar tudo deixa o campo vazio", () => {
    assert.equal(maskDecimalInput("0,0", 2), "");
  });
});

describe("toMaskedDecimal", () => {
  test("formata valores pré-preenchidos", () => {
    assert.equal(toMaskedDecimal("40", 3), "40,000");
    assert.equal(toMaskedDecimal("240", 2), "240,00");
    assert.equal(toMaskedDecimal("42.5", 3), "42,500");
    assert.equal(toMaskedDecimal("42,5", 2), "42,50");
  });

  test("arredonda ruído de float", () => {
    assert.equal(toMaskedDecimal(String(10400.1 - 10000), 2), "400,10");
  });

  test("é idempotente sobre a saída da máscara", () => {
    for (const v of ["0,05", "250,00", "1234,56"]) {
      assert.equal(toMaskedDecimal(v, 2), v);
    }
    assert.equal(toMaskedDecimal("42,537", 3), "42,537");
  });

  test("vazio ou inválido vira vazio", () => {
    assert.equal(toMaskedDecimal("", 2), "");
    assert.equal(toMaskedDecimal(",", 2), "");
  });
});
