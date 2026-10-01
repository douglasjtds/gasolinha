import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  MIN_PASSWORD_LENGTH,
  hasPasswordLogin,
  translatePasswordError,
  validateNewPassword,
} from "@/lib/password";

describe("hasPasswordLogin", () => {
  test("conta de e-mail tem senha", () => {
    assert.equal(hasPasswordLogin({ app_metadata: { providers: ["email"] } }), true);
  });

  test("conta só Google não tem", () => {
    assert.equal(hasPasswordLogin({ app_metadata: { providers: ["google"] } }), false);
  });

  test("conta com os dois tem", () => {
    assert.equal(
      hasPasswordLogin({ app_metadata: { providers: ["google", "email"] } }),
      true
    );
  });

  test("sem providers, cai para provider", () => {
    assert.equal(hasPasswordLogin({ app_metadata: { provider: "email" } }), true);
    assert.equal(hasPasswordLogin({ app_metadata: { provider: "google" } }), false);
    assert.equal(hasPasswordLogin({ app_metadata: {} }), false);
  });
});

describe("validateNewPassword", () => {
  test("aceita exatamente o mínimo e recusa um a menos", () => {
    const ok = "a".repeat(MIN_PASSWORD_LENGTH);
    const curta = "a".repeat(MIN_PASSWORD_LENGTH - 1);
    assert.equal(validateNewPassword(ok, ok), null);
    assert.match(validateNewPassword(curta, curta) ?? "", /mínimo/);
  });

  test("recusa confirmação diferente", () => {
    assert.match(validateNewPassword("senha-boa", "senha-boA") ?? "", /não conferem/);
  });

  test("tamanho é checado antes da confirmação", () => {
    assert.match(validateNewPassword("abc", "xyz") ?? "", /mínimo/);
  });
});

describe("translatePasswordError", () => {
  test("pelo code do Supabase", () => {
    assert.match(translatePasswordError({ code: "same_password", message: "x" }), /diferente/);
    assert.match(translatePasswordError({ code: "weak_password", message: "x" }), /fraca/);
    assert.match(
      translatePasswordError({ code: "over_request_rate_limit", message: "x" }),
      /Muitas tentativas/
    );
    assert.match(translatePasswordError({ code: "session_not_found", message: "x" }), /sessão/);
  });

  test("pela mensagem, quando não vem code", () => {
    assert.match(
      translatePasswordError({
        message: "New password should be different from the old password.",
      }),
      /diferente/
    );
    assert.match(
      translatePasswordError({ message: "Password should be at least 6 characters." }),
      /fraca/
    );
  });

  test("desconhecido vira mensagem genérica", () => {
    assert.match(translatePasswordError({ message: "boom" }), /Não foi possível/);
  });
});
