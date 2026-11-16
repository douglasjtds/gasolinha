"use client";

import { useEffect, useState } from "react";
import type { PendingRefuel } from "@/lib/refuel-sync";

const DB_NAME = "gasolinha";
const STORE = "refuel_outbox";
const DB_VERSION = 1;

export const OUTBOX_CHANGED_EVENT = "gasolinha:outbox-changed";

let dbPromise: Promise<IDBDatabase> | null = null;

function hasIndexedDB(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("user_id", "user_id", { unique: false });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Outra aba pedindo upgrade ou o navegador fechando a conexão: reabre na próxima.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error("indexedDB.open falhou"));
    req.onblocked = () => reject(new Error("indexedDB.open bloqueado"));
  });
  dbPromise = p;
  p.catch(() => {
    if (dbPromise === p) dbPromise = null;
  });
  return p;
}

// Roda `fn` numa transação e resolve com o resultado do request só depois do
// commit; qualquer erro ou aborto da transação rejeita.
async function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | null
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE, mode);
    } catch (e) {
      dbPromise = null;
      reject(e);
      return;
    }
    let req: IDBRequest<T> | null = null;
    try {
      req = fn(tx.objectStore(STORE));
    } catch (e) {
      reject(e);
      try {
        tx.abort();
      } catch {
        // já abortada
      }
      return;
    }
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error ?? req?.error ?? new Error("transação falhou"));
    tx.onabort = () => reject(tx.error ?? new Error("transação abortada"));
  });
}

function notifyChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OUTBOX_CHANGED_EVENT));
  }
}

// Sem IndexedDB, lança: o formulário trata como falha ao salvar e deixa o
// usuário na tela com o que digitou, em vez de anunciar "Salvo offline" sem
// nada guardado. As leituras seguem devolvendo vazio.
export async function addPending(item: PendingRefuel): Promise<void> {
  if (!hasIndexedDB()) throw new Error("IndexedDB indisponível");
  await run("readwrite", (s) => s.put(item));
  notifyChanged();
}

export async function listPending(userId: string): Promise<PendingRefuel[]> {
  if (!hasIndexedDB()) return [];
  const rows = await run<PendingRefuel[]>("readonly", (s) =>
    s.index("user_id").getAll(userId)
  );
  return rows ?? [];
}

export async function markRejected(
  id: string,
  error: PendingRefuel["error"]
): Promise<void> {
  if (!hasIndexedDB()) return;
  // get + put na mesma transação, para não sobrescrever um item já removido.
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result as PendingRefuel | undefined;
      if (item) store.put({ ...item, status: "rejected", error });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("transação falhou"));
    tx.onabort = () => reject(tx.error ?? new Error("transação abortada"));
  });
  notifyChanged();
}

// Devolve um rejeitado à fila para o próximo envio (ex.: erro transitório, ou
// o usuário fez upgrade depois do limite).
export async function retryPending(id: string): Promise<void> {
  if (!hasIndexedDB()) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result as PendingRefuel | undefined;
      if (item) store.put({ ...item, status: "pending", error: null, attempts: 0 });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("transação falhou"));
    tx.onabort = () => reject(tx.error ?? new Error("transação abortada"));
  });
  notifyChanged();
}

// Soma uma resposta transitória do servidor ao item e devolve o total. Sem
// notifyChanged: nada na tela depende desse contador.
export async function noteTransientFailure(id: string): Promise<number> {
  if (!hasIndexedDB()) return 0;
  const db = await openDb();
  let attempts = 0;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result as PendingRefuel | undefined;
      if (!item) return;
      attempts = (item.attempts ?? 0) + 1;
      store.put({ ...item, attempts });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("transação falhou"));
    tx.onabort = () => reject(tx.error ?? new Error("transação abortada"));
  });
  return attempts;
}

export async function removePending(id: string): Promise<void> {
  if (!hasIndexedDB()) return;
  await run("readwrite", (s) => s.delete(id));
  notifyChanged();
}

export async function clearOutbox(): Promise<void> {
  if (!hasIndexedDB()) return;
  await run("readwrite", (s) => s.clear());
  notifyChanged();
}

export function usePendingRefuels(
  userId: string | null,
  vehicleId?: string
): PendingRefuel[] {
  const [items, setItems] = useState<PendingRefuel[]>([]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const load = () => {
      listPending(userId)
        .then((rows) => {
          if (!cancelled) {
            setItems(vehicleId ? rows.filter((r) => r.vehicle_id === vehicleId) : rows);
          }
        })
        .catch(() => {
          // Sem leitura da fila, mantém o que já estava na tela.
        });
    };
    load();
    window.addEventListener(OUTBOX_CHANGED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(OUTBOX_CHANGED_EVENT, load);
    };
  }, [userId, vehicleId]);

  return userId ? items : [];
}
