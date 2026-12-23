/**
 * Persistência local.
 *
 * IndexedDB é a fonte principal: no iOS ele é bem mais resistente a limpezas
 * automáticas do que o localStorage em PWAs standalone. O localStorage é usado
 * apenas como rede de segurança quando o IndexedDB não está disponível.
 */

import { normalizeStoredState } from './model.js';

const DB_NAME = 'controle-de-gastos';
const DB_VERSION = 1;
const STORE_NAME = 'estado';
const STATE_KEY = 'app-state';
const FALLBACK_KEY = 'controle-de-gastos:fallback';
const MODE_KEY = 'controle-de-gastos:modo';

let dbPromise = null;
let mode = 'indexeddb';

function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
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
    request.onerror = () => reject(request.error ?? new Error('Falha ao abrir o banco local'));
    request.onblocked = () => reject(new Error('Banco local bloqueado por outra aba'));
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

function idbGet(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error ?? new Error('Falha ao ler os dados'));
    tx.onabort = () => reject(tx.error ?? new Error('Leitura interrompida'));
  });
}

function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(STORE_NAME, 'readwrite');
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao salvar os dados'));
    tx.onabort = () => reject(tx.error ?? new Error('Gravação interrompida'));
    try {
      tx.objectStore(STORE_NAME).put(value, key);
    } catch (error) {
      reject(error);
    }
  });
}

function readModeFlag() {
  try {
    return localStorage.getItem(MODE_KEY);
  } catch {
    return null;
  }
}

function writeModeFlag(value) {
  try {
    if (value) localStorage.setItem(MODE_KEY, value);
    else localStorage.removeItem(MODE_KEY);
  } catch {
    /* sem localStorage: segue com o modo atual */
  }
}

function readFallback() {
  try {
    const text = localStorage.getItem(FALLBACK_KEY);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function writeFallback(raw) {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(raw));
}

function switchToFallback() {
  mode = 'localstorage';
  writeModeFlag('localstorage');
}

/** Abre o armazenamento e decide entre IndexedDB e o fallback. */
export async function initStorage() {
  if (readModeFlag() === 'localstorage') {
    mode = 'localstorage';
    return mode;
  }
  try {
    await openDatabase();
    mode = 'indexeddb';
  } catch {
    switchToFallback();
  }
  return mode;
}

export function getStorageMode() {
  return mode;
}

/** Carrega e valida o estado. Retorna null na primeira execução (ou se nada for legível). */
export async function loadState(now = Date.now()) {
  let raw = null;
  if (mode === 'indexeddb') {
    try {
      raw = await idbGet(await openDatabase(), STATE_KEY);
    } catch {
      raw = null;
    }
  }
  if (raw === null && mode !== 'indexeddb') {
    raw = readFallback();
  } else if (raw === null) {
    // Pode existir um fallback de uma execução anterior que não conseguiu abrir o IndexedDB.
    raw = readFallback();
  }
  if (raw === null || raw === undefined) return null;
  return normalizeStoredState(raw, now);
}

/** Salva o estado. Lança erro somente se nem o IndexedDB nem o fallback aceitarem a gravação. */
export async function saveState(state) {
  const raw = JSON.parse(JSON.stringify(state));
  if (mode === 'indexeddb') {
    try {
      await idbPut(await openDatabase(), STATE_KEY, raw);
      return mode;
    } catch (error) {
      try {
        writeFallback(raw);
        switchToFallback();
        return mode;
      } catch {
        throw error;
      }
    }
  }
  writeFallback(raw);
  return mode;
}

/** Pede ao iOS para não descartar os dados do app instalado, quando suportado. */
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* recurso opcional */
  }
  return false;
}
