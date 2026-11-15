import {
  isAuthApiError,
  isAuthSessionMissingError,
  type AuthError,
  type User,
} from "@supabase/supabase-js";
import { readCache, writeCache } from "@/lib/offline-cache";

/**
 * Classifica resultados do Supabase em "resposta legítima" vs. "falha de rede".
 *
 * Existe porque o supabase-js quase nunca rejeita quando a rede cai — ele
 * resolve com erro:
 *
 * - auth.getUser() captura a falha e devolve { user: null, error }.
 * - O PostgREST devolve { data: null, status: 0, error }.
 *
 * Uma tela que olha só para `user` ou `data` confunde a queda com "deslogado",
 * "não existe" ou "plano free" — e aí manda o usuário para o login, redireciona
 * em silêncio, ou mostra tela de upgrade para quem já paga. Estes helpers
 * transformam falha de rede em LoadError, que a tela trata como erro com
 * "Tentar novamente".
 */
export class LoadError extends Error {
  constructor(message = "Falha ao carregar dados do Supabase", options?: ErrorOptions) {
    super(message, options);
    this.name = "LoadError";
  }
}

type AuthResult = { data: { user: User | null }; error: AuthError | null };
type QueryResult<T> = { data: T | null; error: { code?: string; message?: string } | null };

/**
 * O usuário logado, `null` se estiver deslogado de verdade, ou LoadError se
 * não dá para saber.
 *
 * Só um sinal explícito do servidor desloga: sessão ausente, ou 401/403 (JWT
 * inválido, sessão revogada, usuário apagado). Qualquer outra coisa — falha de
 * rede, 5xx — é LoadError. Mandar alguém logado para o login é pior do que
 * mostrar "Tentar novamente".
 */
export function userOrThrow({ data, error }: AuthResult): User | null {
  if (data.user) return data.user;
  if (!error) return null;
  if (isAuthSessionMissingError(error)) return null;
  if (isAuthApiError(error) && (error.status === 401 || error.status === 403)) {
    return null;
  }
  throw new LoadError(error.message, { cause: error });
}

/**
 * O supabase-js protege o token com a Web Locks API. Se um getUser() segura o
 * lock por mais de 5s (lockAcquireTimeout do auth-js) — rede lenta —, outra
 * chamada concorrente o rouba e a primeira rejeita com
 * NavigatorLockAcquireTimeoutError (ou um AbortError cru do navegador).
 *
 * Numa mesma tela disputam o lock o getUser da página, o do layout e, em dev,
 * a segunda montagem do StrictMode. É transitório: tentar de novo só entra na
 * fila do lock — não é "roubar de volta", que o auth-js avisa corromper a sessão.
 * O auth-js recomenda checar `isAcquireTimeout` em vez de `instanceof`.
 */
function isLockContention(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { isAcquireTimeout?: boolean; name?: string };
  return e.isAcquireTimeout === true || e.name === "AbortError";
}

type AuthClient = {
  auth: { getUser: () => Promise<AuthResult> };
};

/**
 * O usuário atual, com a mesma semântica de userOrThrow, mas resistente à
 * disputa pelo lock de auth. Prefira isto a chamar getUser() direto.
 */
export async function getCurrentUser(supabase: AuthClient): Promise<User | null> {
  const TENTATIVAS = 3;
  for (let i = 0; ; i++) {
    try {
      return userOrThrow(await supabase.auth.getUser());
    } catch (error) {
      if (!isLockContention(error) || i === TENTATIVAS - 1) {
        if (error instanceof LoadError) throw error;
        throw new LoadError(String((error as Error)?.message ?? error), { cause: error });
      }
      await new Promise((r) => setTimeout(r, 150 * (i + 1)));
    }
  }
}

/**
 * Chave do último usuário que o servidor confirmou. Fica sob o prefixo
 * `gasolinha:cache:` de propósito: o logout já limpa esse prefixo.
 */
export const LAST_USER_KEY = "gasolinha:cache:last-user";

/**
 * Como getCurrentUser, mas sem rede cai na identidade do último login.
 *
 * Offline o getUser() lança LoadError (não devolve "sem usuário"), e o getUser
 * que não responde em USER_LOOKUP_TIMEOUT_MS também vira LoadError; só LoadError
 * aciona o fallback: um `null` de verdade (deslogado) continua `null`
 * e a tela manda para o login. Sem identidade guardada, relança.
 */
export const USER_LOOKUP_TIMEOUT_MS = 5000;

/**
 * getCurrentUser com teto de tempo. Com sinal fraco o getUser() pode ficar
 * pendurado sem nunca falhar, e toda tela esperaria por ele antes de olhar os
 * dados locais. Estourado o prazo, vale como LoadError (a requisição em si
 * continua; só deixamos de esperar por ela).
 */
function getCurrentUserWithin(supabase: AuthClient, timeoutMs: number): Promise<User | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new LoadError(`getUser sem resposta em ${timeoutMs} ms`)),
      timeoutMs
    );
  });
  return Promise.race([getCurrentUser(supabase), timeout]).finally(() => clearTimeout(timer));
}

export async function getCurrentUserOrOffline(
  supabase: AuthClient,
  { timeoutMs = USER_LOOKUP_TIMEOUT_MS }: { timeoutMs?: number } = {}
): Promise<{ id: string; offline: boolean } | null> {
  try {
    const user = await getCurrentUserWithin(supabase, timeoutMs);
    if (user) writeCache(LAST_USER_KEY, user.id);
    return user ? { id: user.id, offline: false } : null;
  } catch (error) {
    if (error instanceof LoadError) {
      const id = readCache<string>(LAST_USER_KEY)?.data;
      if (typeof id === "string" && id) return { id, offline: true };
    }
    throw error;
  }
}

/**
 * Resultado obrigatório: qualquer erro é LoadError.
 *
 * Sem erro, o PostgREST sempre traz `data` — a exceção são as contagens com
 * `head: true`, que usam countOrThrow. `data` nulo aqui é tratado como falha,
 * em vez de deixar a tela seguir com um valor que não existe.
 */
export function dataOrThrow<T>({ data, error }: QueryResult<T>): NonNullable<T> {
  if (error) throw new LoadError(error.message, { cause: error });
  if (data == null) throw new LoadError("Consulta sem dados");
  return data as NonNullable<T>;
}

/**
 * Resultado de `.single()` onde "não existe" é uma resposta válida.
 *
 * PGRST116 é o PostgREST dizendo que a consulta voltou zero linhas — isso sim é
 * "não encontrado". Qualquer outro erro (inclusive status 0, rede) é LoadError.
 */
export function maybeOrThrow<T>({ data, error }: QueryResult<T>): T | null {
  if (error?.code === "PGRST116") return null;
  if (error) throw new LoadError(error.message, { cause: error });
  return data;
}

/**
 * PostgREST devolve status 0 quando a requisição nem chegou ao servidor.
 * Distingue queda de rede de erro de verdade (constraint, trigger, RLS) num
 * insert/update, onde o erro já é tratado mas com a mensagem errada.
 */
// Inclui o abort de `.abortSignal(AbortSignal.timeout(ms))`: com o builder sem
// throwOnError, o postgrest-js captura o TimeoutError do fetch e resolve com
// { status: 0, error: { message: "TimeoutError: ...", code: "" } } — não lança.
export function isNetworkFailure(res: { status: number }): boolean {
  return res.status === 0;
}

/**
 * Mensagem dos formulários quando o envio falha por rede. Deixa claro que nada
 * foi perdido — o medo de quem acabou de digitar um abastecimento no posto.
 */
export const SUBMIT_OFFLINE_MESSAGE =
  "Sem conexão. Seus dados continuam aqui — tente enviar de novo.";

/** Contagem com `{ count: "exact", head: true }`. */
export function countOrThrow({
  count,
  error,
}: {
  count: number | null;
  error: { message?: string } | null;
}): number {
  if (error) throw new LoadError(error.message, { cause: error });
  return count ?? 0;
}
