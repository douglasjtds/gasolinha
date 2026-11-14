export type CacheEntry<T> = {
  data: T;
  cachedAt: number;
};

export function readCache<T>(key: string): CacheEntry<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (typeof parsed?.cachedAt !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CacheEntry<T> = { data, cachedAt: Date.now() };
    window.localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // ignore quota / private mode errors
  }
}

export function clearCache(prefix?: string): void {
  if (typeof window === "undefined") return;
  try {
    if (!prefix) {
      window.localStorage.clear();
      return;
    }
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(prefix)) toRemove.push(key);
    }
    toRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // ignore
  }
}

/**
 * Reescreve uma entrada já existente. Sem entrada, não faz nada: quem abrir a
 * tela depois busca do servidor de qualquer jeito.
 */
export function updateCache<T>(key: string, update: (data: T) => T): void {
  const entry = readCache<T>(key);
  if (!entry) return;
  writeCache(key, update(entry.data));
}
