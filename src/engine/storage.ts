import { BackupEnvelope, FinanceState } from '../types/finance';
import { CURRENT_SCHEMA_VERSION, createStarterDemoState } from './accounting';

export const STORAGE_KEY = 'control_financiero_v1';
export const STORAGE_PREV_KEY = 'control_financiero_v1_prev';
export const STORAGE_PRE_RESTORE_KEY = 'control_financiero_pre_restore';
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MB

declare global {
  interface Window {
    AndroidBridge?: {
      exportBackup?: (filename: string, content: string) => void;
      requestImportBackup?: () => void;
      isAndroidWebView?: () => boolean;
    };
    __onAndroidBackupLoaded?: (jsonContent: string) => void;
    __onAndroidBackupResult?: (ok: boolean, message: string) => void;
  }
}

export function isRunningInAndroidBridge(): boolean {
  return Boolean(typeof window !== 'undefined' && window.AndroidBridge && window.AndroidBridge.exportBackup);
}

// Pure JS SHA-256 fallback if WebCrypto is unavailable in restricted file:// WebViews
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash.pop();
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return sha256Fallback(binary);
}

export function loadState(): { state: FinanceState; warning?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const starter = createStarterDemoState();
      const saveRes = saveState(starter);
      return {
        state: starter,
        warning: saveRes.ok ? undefined : saveRes.error,
      };
    }
    const parsed = JSON.parse(raw);
    const check = validateFinanceStateSchema(parsed);
    if (!check.valid) {
      const prevRaw = localStorage.getItem(STORAGE_PREV_KEY);
      if (prevRaw) {
        const prevParsed = JSON.parse(prevRaw);
        if (validateFinanceStateSchema(prevParsed).valid) {
          return {
            state: prevParsed as FinanceState,
            warning: 'Se recuperó la copia previa de seguridad porque el estado principal tenía inconsistencias.',
          };
        }
      }
      return {
        state: createStarterDemoState(),
        warning: `Datos locales inválidos (${check.reason}). Se inició un estado limpio.`,
      };
    }
    return { state: parsed as FinanceState };
  } catch (err) {
    return {
      state: createStarterDemoState(),
      warning: `No se pudo leer el almacenamiento local: ${err instanceof Error ? err.message : 'Error desconocido'}`,
    };
  }
}

export function saveState(state: FinanceState): { ok: boolean; error?: string } {
  try {
    const serialized = JSON.stringify(state);
    const previous = localStorage.getItem(STORAGE_KEY);
    if (previous) {
      try {
        localStorage.setItem(STORAGE_PREV_KEY, previous);
      } catch {
        // Non-fatal if prev snapshot fails due to tight quota, try saving main key
      }
    }
    localStorage.setItem(STORAGE_KEY, serialized);
    const readBack = localStorage.getItem(STORAGE_KEY);
    if (readBack !== serialized) {
      return {
        ok: false,
        error: 'Error crítico de persistencia: los datos escritos no coinciden con la verificación en localStorage.',
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: `No se pudo guardar en el dispositivo (${err instanceof Error ? err.message : 'espacio lleno o permiso denegado'}). Exporta un respaldo de inmediato.`,
    };
  }
}

export function validateFinanceStateSchema(obj: unknown): { valid: boolean; reason?: string } {
  if (!obj || typeof obj !== 'object') {
    return { valid: false, reason: 'El objeto raíz no es válido.' };
  }
  const s = obj as Record<string, unknown>;
  if (typeof s.schemaVersion !== 'number') {
    return { valid: false, reason: 'Falta schemaVersion numérico.' };
  }
  const requiredArrays = [
    'institutions',
    'products',
    'accounts',
    'funds',
    'fundEntries',
    'movements',
    'uberPasses',
    'workShifts',
    'uberSettlements',
    'reconciliations',
    'vehicles',
    'fuelLogs',
    'maintenanceLogs',
    'maintenanceRules',
    'debts',
    'debtPayments',
    'commitments',
    'commitmentPayments',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(s[key])) {
      return { valid: false, reason: `La colección "${key}" debe ser un arreglo.` };
    }
  }
  for (const acc of s.accounts as Array<Record<string, unknown>>) {
    if (typeof acc.id !== 'string' || typeof acc.name !== 'string' || typeof acc.openingBalanceCop !== 'number') {
      return { valid: false, reason: 'Estructura de cuenta inválida.' };
    }
  }
  for (const mov of s.movements as Array<Record<string, unknown>>) {
    if (
      typeof mov.id !== 'string' ||
      typeof mov.amountCop !== 'number' ||
      !Number.isFinite(mov.amountCop) ||
      typeof mov.accountId !== 'string' ||
      typeof mov.dateIso !== 'string'
    ) {
      return { valid: false, reason: 'Estructura de movimiento inválida.' };
    }
  }
  return { valid: true };
}

export async function createBackupJson(state: FinanceState): Promise<string> {
  const payloadStr = JSON.stringify(state);
  const checksumSha256 = await computeSha256Hex(payloadStr);
  const envelope: BackupEnvelope = {
    app: 'ControlFinanciero',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    checksumSha256,
    payload: state,
  };
  return JSON.stringify(envelope, null, 2);
}

export async function parseAndVerifyBackup(
  rawText: string
): Promise<{ ok: true; envelope: BackupEnvelope } | { ok: false; error: string }> {
  if (!rawText || typeof rawText !== 'string') {
    return { ok: false, error: 'El archivo está vacío.' };
  }
  const byteLength = new TextEncoder().encode(rawText).length;
  if (byteLength > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'El archivo excede el límite máximo permitido de 10 MB.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'El archivo no contiene JSON válido.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Formato de respaldo inválido.' };
  }

  const env = parsed as Partial<BackupEnvelope>;
  if (env.app !== 'ControlFinanciero') {
    return { ok: false, error: 'El archivo no corresponde a Control Financiero.' };
  }
  if (typeof env.checksumSha256 !== 'string' || env.checksumSha256.length !== 64) {
    return { ok: false, error: 'Checksum SHA-256 ausente o con formato incorrecto.' };
  }
  if (!env.payload) {
    return { ok: false, error: 'El respaldo no contiene datos (payload).' };
  }

  const schemaCheck = validateFinanceStateSchema(env.payload);
  if (!schemaCheck.valid) {
    return { ok: false, error: `Esquema inválido: ${schemaCheck.reason}` };
  }

  const computedHash = await computeSha256Hex(JSON.stringify(env.payload));
  if (computedHash !== env.checksumSha256) {
    return {
      ok: false,
      error: 'Verificación SHA-256 fallida: el archivo fue modificado o está corrupto. Tus datos actuales no se alteraron.',
    };
  }

  return { ok: true, envelope: env as BackupEnvelope };
}
