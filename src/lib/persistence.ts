import type {
  Client,
  DeliveryNote,
  Expense,
  Invoice,
  Product,
  PurchaseOrder,
  Quotation,
  Settings,
} from "@/lib/store";

const DB_NAME = "iron-peak-accounting-db";
const DB_VERSION = 1;
const STATE_STORE = "appState";
const MEDIA_STORE = "media";
const SNAPSHOT_KEY = "snapshot";

export const MEDIA_KEY_LOGO = "logo";
export const MEDIA_KEY_LETTERHEAD = "letterhead";

/** Settings persisted in IndexedDB state store (media & separate localStorage keys excluded). */
export type PersistedSettings = Omit<
  Settings,
  "logo" | "letterhead" | "documentLayout" | "lockedPageMargins"
>;

export interface PersistedSnapshot {
  version: 1;
  updatedAt: string;
  clients: Client[];
  products: Product[];
  invoices: Invoice[];
  quotations: Quotation[];
  expenses: Expense[];
  purchaseOrders: PurchaseOrder[];
  deliveryNotes: DeliveryNote[];
  settings: Partial<PersistedSettings>;
}

export interface LoadedState {
  snapshot: PersistedSnapshot | null;
  logo: string | null;
  letterhead: string | null;
}

export interface PersistResult {
  ok: boolean;
  error?: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error("Browser storage (IndexedDB) is not available."));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STATE_STORE)) {
        db.createObjectStore(STATE_STORE);
      }
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error("Failed to open local database."));
    };
  });

  return dbPromise;
}

function readFromStore<T>(db: IDBDatabase, storeName: string, key: string): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error(`Failed to read "${key}" from ${storeName}.`));
  });
}

function writeToStore<T>(db: IDBDatabase, storeName: string, key: string, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed to save "${key}" to ${storeName}.`));
    tx.onabort = () => reject(tx.error ?? new Error(`Saving "${key}" to ${storeName} was aborted.`));
  });
}

function deleteFromStore(db: IDBDatabase, storeName: string, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed to remove "${key}" from ${storeName}.`));
    tx.onabort = () => reject(tx.error ?? new Error(`Removing "${key}" from ${storeName} was aborted.`));
  });
}

function toMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return "Local browser storage error.";
}

export async function loadPersistedState(): Promise<LoadedState> {
  if (!isIndexedDbAvailable()) {
    return { snapshot: null, logo: null, letterhead: null };
  }
  const db = await openDatabase();
  const [snapshot, logo, letterhead] = await Promise.all([
    readFromStore<PersistedSnapshot>(db, STATE_STORE, SNAPSHOT_KEY),
    readFromStore<string>(db, MEDIA_STORE, MEDIA_KEY_LOGO),
    readFromStore<string>(db, MEDIA_STORE, MEDIA_KEY_LETTERHEAD),
  ]);
  return { snapshot, logo, letterhead };
}

export async function savePersistedSnapshot(snapshot: PersistedSnapshot): Promise<PersistResult> {
  try {
    const db = await openDatabase();
    await writeToStore(db, STATE_STORE, SNAPSHOT_KEY, snapshot);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toMessage(err) };
  }
}

export async function saveMediaAsset(
  key: typeof MEDIA_KEY_LOGO | typeof MEDIA_KEY_LETTERHEAD,
  dataUrl: string,
): Promise<PersistResult> {
  try {
    const db = await openDatabase();
    if (dataUrl) {
      await writeToStore(db, MEDIA_STORE, key, dataUrl);
    } else {
      await deleteFromStore(db, MEDIA_STORE, key);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toMessage(err) };
  }
}
