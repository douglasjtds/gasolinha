import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildAvatarPath, initials, oauthAvatarUrl } from "@/lib/avatar";

describe("buildAvatarPath", () => {
  test("fica na pasta do usuário, que é o que as policies do Storage liberam", () => {
    assert.equal(buildAvatarPath("user-1", "abc"), "user-1/abc.jpg");
  });
});

describe("oauthAvatarUrl", () => {
  test("usa avatar_url do Google", () => {
    assert.equal(
      oauthAvatarUrl({ avatar_url: "https://lh3.googleusercontent.com/a/x" }),
      "https://lh3.googleusercontent.com/a/x"
    );
  });

  test("cai para picture", () => {
    assert.equal(
      oauthAvatarUrl({ picture: "https://lh3.googleusercontent.com/a/y" }),
      "https://lh3.googleusercontent.com/a/y"
    );
  });

  test("ignora vazio, não-string e URL sem https", () => {
    assert.equal(oauthAvatarUrl(undefined), null);
    assert.equal(oauthAvatarUrl({}), null);
    assert.equal(oauthAvatarUrl({ avatar_url: "" }), null);
    assert.equal(oauthAvatarUrl({ avatar_url: 42 }), null);
    assert.equal(oauthAvatarUrl({ avatar_url: "javascript:alert(1)" }), null);
  });
});

describe("initials", () => {
  test("primeiro e último nome", () => {
    assert.equal(initials("Douglas Tertuliano"), "DT");
    assert.equal(initials("ana maria de souza"), "AS");
  });

  test("um nome só", () => {
    assert.equal(initials("Douglas"), "D");
  });

  test("e-mail usa a parte antes do @", () => {
    assert.equal(initials("joao.silva@example.com"), "JS");
  });

  test("acento e espaço sobrando", () => {
    assert.equal(initials("  Érica   Ávila "), "ÉÁ");
  });

  test("vazio ou sem letras", () => {
    assert.equal(initials(""), "");
    assert.equal(initials("123"), "");
  });
});
