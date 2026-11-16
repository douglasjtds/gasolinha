import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNextPath } from "@/lib/auth-redirect";

test("aceita caminho interno", () => {
  assert.equal(safeNextPath("/transferir/ABCDEFGH"), "/transferir/ABCDEFGH");
  assert.equal(safeNextPath("/a?b=1"), "/a?b=1");
});

test("usa o fallback quando vazio", () => {
  assert.equal(safeNextPath(null), "/dashboard");
  assert.equal(safeNextPath(undefined), "/dashboard");
  assert.equal(safeNextPath(""), "/dashboard");
  assert.equal(safeNextPath(null, "/x"), "/x");
});

test("rejeita destinos externos ou malformados", () => {
  assert.equal(safeNextPath("//evil.com"), "/dashboard");
  assert.equal(safeNextPath("https://evil.com"), "/dashboard");
  assert.equal(safeNextPath("/\\evil.com"), "/dashboard");
  assert.equal(safeNextPath("transferir"), "/dashboard");
  assert.equal(safeNextPath("/\t/evil.com"), "/dashboard");
  assert.equal(safeNextPath("/\n/evil.com"), "/dashboard");
  assert.equal(safeNextPath("/\r/evil.com"), "/dashboard");
});

test("mantém caminho interno legítimo", () => {
  assert.equal(safeNextPath("/%2F%2Fevil.com"), "/%2F%2Fevil.com");
  assert.equal(safeNextPath("/transferir/ABCDEFGH?x=1"), "/transferir/ABCDEFGH?x=1");
});

test("valida o caminho já normalizado", () => {
  assert.equal(safeNextPath("/.//evil.com"), "/dashboard");
  assert.equal(safeNextPath("/..//evil.com"), "/dashboard");
  assert.equal(safeNextPath("/a/../b"), "/b");
});
