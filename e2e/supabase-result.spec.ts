import { test, expect } from "@playwright/test";
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  type User,
} from "@supabase/supabase-js";
import {
  LoadError,
  dataOrThrow,
  getCurrentUser,
  maybeOrThrow,
  userOrThrow,
} from "@/lib/supabase-result";

/**
 * A classificação "falha de rede vs. resposta legítima" é o coração da
 * resiliência das telas logadas: um erro aqui volta a mandar gente logada para
 * o login ou mostrar tela de upgrade para assinante.
 *
 * Sem browser, com as classes de erro reais do supabase-js. A disputa pelo lock
 * de auth não é reproduzível de forma confiável pelo browser (qual chamada vira
 * vítima depende de timing e do StrictMode), então o retry é testado aqui.
 */

const USER = { id: "u1", email: "a@b.c" } as User;

function authResult(user: User | null, error: unknown = null) {
  return { data: { user }, error } as Parameters<typeof userOrThrow>[0];
}

test.describe("userOrThrow — quem é deslogado de verdade", () => {
  test("usuário presente", () => {
    expect(userOrThrow(authResult(USER))).toBe(USER);
  });

  test("sessão ausente é deslogado", () => {
    expect(userOrThrow(authResult(null, new AuthSessionMissingError()))).toBeNull();
  });

  test("401 e 403 da API de auth são deslogado", () => {
    expect(userOrThrow(authResult(null, new AuthApiError("bad_jwt", 401, "bad_jwt")))).toBeNull();
    expect(
      userOrThrow(authResult(null, new AuthApiError("user_not_found", 403, "user_not_found")))
    ).toBeNull();
  });

  test("falha de rede NÃO é deslogado", () => {
    expect(() =>
      userOrThrow(authResult(null, new AuthRetryableFetchError("Failed to fetch", 0)))
    ).toThrow(LoadError);
  });

  test("5xx da API de auth NÃO é deslogado", () => {
    expect(() =>
      userOrThrow(authResult(null, new AuthApiError("upstream", 503, undefined)))
    ).toThrow(LoadError);
  });
});

test.describe("getCurrentUser — disputa pelo lock de auth", () => {
  function lockError() {
    // O formato que o auth-js usa: `isAcquireTimeout` em vez de instanceof.
    return Object.assign(new Error('Lock "lock:x" was released because another request stole it'), {
      isAcquireTimeout: true,
    });
  }

  function clienteQue(...respostas: Array<() => Promise<unknown>>) {
    let i = 0;
    const chamadas = { total: 0 };
    return {
      chamadas,
      cliente: {
        auth: {
          getUser: () => {
            chamadas.total++;
            return respostas[Math.min(i++, respostas.length - 1)]() as ReturnType<
              Parameters<typeof getCurrentUser>[0]["auth"]["getUser"]
            >;
          },
        },
      },
    };
  }

  test("lock roubado é repetido até funcionar", async () => {
    const { cliente, chamadas } = clienteQue(
      () => Promise.reject(lockError()),
      () => Promise.reject(Object.assign(new Error("Lock broken"), { name: "AbortError" })),
      () => Promise.resolve(authResult(USER))
    );

    await expect(getCurrentUser(cliente)).resolves.toBe(USER);
    expect(chamadas.total).toBe(3);
  });

  test("lock roubado persistente vira LoadError, não trava", async () => {
    const { cliente, chamadas } = clienteQue(() => Promise.reject(lockError()));

    await expect(getCurrentUser(cliente)).rejects.toBeInstanceOf(LoadError);
    expect(chamadas.total).toBe(3);
  });

  test("falha de rede não é repetida: vai direto para a tela de erro", async () => {
    const { cliente, chamadas } = clienteQue(() =>
      Promise.resolve(authResult(null, new AuthRetryableFetchError("Failed to fetch", 0)))
    );

    await expect(getCurrentUser(cliente)).rejects.toBeInstanceOf(LoadError);
    expect(chamadas.total).toBe(1);
  });

  test("rejeição que não é de lock vira LoadError", async () => {
    const { cliente } = clienteQue(() => Promise.reject(new TypeError("boom")));
    await expect(getCurrentUser(cliente)).rejects.toBeInstanceOf(LoadError);
  });
});

test.describe("resultados do PostgREST", () => {
  // O formato que o postgrest-js devolve quando a requisição nem chega ao
  // servidor (dist/index.cjs:174-213).
  const quedaDeRede = {
    data: null,
    error: { message: "TypeError: Failed to fetch", code: "" },
  };

  test("maybeOrThrow: PGRST116 é 'não existe'", () => {
    expect(
      maybeOrThrow({ data: null, error: { code: "PGRST116", message: "0 rows" } })
    ).toBeNull();
  });

  test("maybeOrThrow: queda de rede NÃO é 'não existe'", () => {
    expect(() => maybeOrThrow(quedaDeRede)).toThrow(LoadError);
  });

  test("maybeOrThrow: maybeSingle sem linha é resultado válido", () => {
    expect(maybeOrThrow({ data: null, error: null })).toBeNull();
  });

  test("dataOrThrow: queda de rede NÃO vira lista vazia nem plano free", () => {
    expect(() => dataOrThrow(quedaDeRede)).toThrow(LoadError);
  });

  test("dataOrThrow: lista vazia legítima passa", () => {
    expect(dataOrThrow({ data: [], error: null })).toEqual([]);
  });
});
