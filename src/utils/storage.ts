import { DataSourceType, FactRecord, OcRecordOverride, UploadHistoryEntry } from '../types/workshop';

const DB_NAME = 'postventa_analytics_db';
const DB_VERSION = 1;
const STORE_NAME = 'workshop_state';
const STATE_KEY = 'current_database';

export interface PersistedWorkshopState {
  version: number;
  factRecords: FactRecord[];
  parametrosText: string;
  budgetText: string;
  ocText: string;
  uploadLog: UploadHistoryEntry[];
  ocEdits?: Record<string, OcRecordOverride>;
  sourceMeta: Record<
    DataSourceType,
    {
      fileName: string;
      updatedAt: string;
      isCustom: boolean;
      note: string;
    }
  >;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error abriendo IndexedDB.'));
  });
}

export async function loadPersistedState(): Promise<PersistedWorkshopState | null> {
  try {
    const db = await openDatabase();
    return await new Promise<PersistedWorkshopState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => {
        resolve((req.result as PersistedWorkshopState | undefined) ?? null);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

export async function savePersistedState(state: PersistedWorkshopState): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Non-fatal fallback if browser blocks IndexedDB in private mode
  }
}

export async function clearPersistedState(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore cleanup errors
  }
}
