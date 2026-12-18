import { FinancialProduct, MovementType } from '../types/finance';

export interface ParsedQuickEntry {
  type: MovementType;
  amountCop: number;
  concept: string;
  category: string;
  accountId: string;
  toAccountId?: string;
  matchedProductName?: string;
  matchedToProductName?: string;
  confidence: 'alta' | 'media' | 'baja';
}

function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes common Google Speech-to-Text (es-CO) mishearings of Colombian
 * financial products and transfer terms into readable text before display & parsing.
 */
export function cleanVoiceTranscript(raw: string, products: FinancialProduct[] = []): string {
  let out = raw.trim();
  if (!out) return out;

  const hasNu =
    products.length === 0 ||
    products.some((p) => /\bnu\b|\bnubank\b/i.test(normalizeText(`${p.name} ${p.institution}`)));
  const hasNequi =
    products.length === 0 ||
    products.some((p) => /nequi/i.test(normalizeText(`${p.name} ${p.institution}`)));
  const hasDaviplata =
    products.length === 0 ||
    products.some((p) => /daviplata/i.test(normalizeText(`${p.name} ${p.institution}`)));
  const hasBancolombia =
    products.length === 0 ||
    products.some((p) => /bancolombia/i.test(normalizeText(`${p.name} ${p.institution}`)));
  const hasLulo =
    products.length === 0 ||
    products.some((p) => /lulo/i.test(normalizeText(`${p.name} ${p.institution}`)));
  const hasUala =
    products.length === 0 ||
    products.some((p) => /uala/i.test(normalizeText(`${p.name} ${p.institution}`)));
  const hasRappi =
    products.length === 0 ||
    products.some((p) => /rappi/i.test(normalizeText(`${p.name} ${p.institution}`)));

  const wb = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu');

  // Common ASR typos for transfer words
  out = out.replace(wb('trasferencia'), 'transferencia');
  out = out.replace(wb('trasferir'), 'transferir');
  out = out.replace(wb('trasfer[ií]'), 'transferí');

  if (hasNu) {
    out = out.replace(wb('(?:casita|bajita)\\s+(?:de\\s+)?(?:nu|nunu|nun[uú]|nuh|new|nubank|nu\\s+bank|no\\s+bank)'), 'cajita de Nu');
    out = out.replace(wb('cajitas?\\s+(?:de\\s+)?(?:nunu|nun[uú]|nuh|new|nubank|nu\\s+bank|no\\s+bank)'), 'cajita de Nu');
    out = out.replace(wb('nunu|nun[uú]|nuh|nubanc|nu\\s+bank|no\\s+bank|nuvan'), 'Nu');
    out = out.replace(wb('(de|a|hacia|para|en|desde)\\s+(?:new|noo)'), '$1 Nu');
  }
  if (hasNequi) {
    out = out.replace(wb('neki|necky|neky|nequ[ií]|neti|nequi'), 'Nequi');
  }
  if (hasDaviplata) {
    out = out.replace(wb('davi\\s+plata|david\\s+plata|daviplata'), 'Daviplata');
  }
  if (hasBancolombia) {
    out = out.replace(wb('ban\\s+colombia|banco\\s+colombia|bancolombia'), 'Bancolombia');
  }
  if (hasLulo) {
    out = out.replace(wb('lulo\\s+bank|lulobank|l[uú]lo'), 'Lulo');
  }
  if (hasUala) {
    out = out.replace(wb('wuala|guada|wala|ual[aá]'), 'Ualá');
  }
  if (hasRappi) {
    out = out.replace(wb('rapi\\s*pay'), 'RappiPay');
  }

  return out.replace(/\s+/g, ' ').trim();
}

const SPANISH_UNITS: Record<string, number> = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiun: 21,
  veintiuno: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  cien: 100,
  ciento: 100,
  doscientos: 200,
  trescientos: 300,
  cuatrocientos: 400,
  quinientos: 500,
  seiscientos: 600,
  setecientos: 700,
  ochocientos: 800,
  novecientos: 900,
};

function parseSpanishNumberWords(phrase: string): number {
  const parts = phrase.split(/\s+/).filter((p) => p && p !== 'y');
  if (parts.length === 0) return 0;
  let sum = 0;
  for (const p of parts) {
    if (SPANISH_UNITS[p] !== undefined) {
      sum += SPANISH_UNITS[p];
    } else if (/^\d+$/.test(p)) {
      sum += Number.parseInt(p, 10);
    } else {
      return 0;
    }
  }
  return sum;
}

function convertSpokenSpanishNumbers(norm: string): string {
  let out = norm
    .replace(/\bmedio millon\b/g, '500000')
    .replace(/\bun millon y medio\b/g, '1500000')
    .replace(/\bun millon\b/g, '1000000')
    .replace(/\bdos millones\b/g, '2000000')
    .replace(/\btres millones\b/g, '3000000');

  // e.g. "cincuenta mil", "veinte y cinco mil", "ciento veinte mil", "cinco mil", "50 mil"
  out = out.replace(
    /\b((?:(?:ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos)\s+)?(?:(?:veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)(?:\s+y\s+(?:un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve))?|[a-z]+|\d+))\s+(mil|lucas|lukas)\b/g,
    (full, phrase: string) => {
      const sum = parseSpanishNumberWords(phrase);
      return sum > 0 ? String(sum * 1000) : full;
    }
  );

  // Combine "1000000 200000" -> "1200000" (e.g., "un millón doscientos mil")
  out = out.replace(/\b([1-9]000000)\s+(\d{1,6})\b/g, (_, m: string, rest: string) => {
    const mv = Number.parseInt(m, 10);
    const rv = Number.parseInt(rest, 10);
    return rv > 0 && rv < 1000000 ? String(mv + rv) : `${m} ${rest}`;
  });

  // Bare "mil" if not preceded by a digit (e.g. "tinto de mil" or "mil quinientos")
  out = out.replace(/(?<!\d\s)\bmil\b/g, (match, offset, fullStr) => {
    const before = fullStr.slice(Math.max(0, offset - 10), offset).trim();
    if (/\d$/.test(before)) return match;
    return '1000';
  });

  // Combine "1000 quinientos" -> "1500", "2000 500" -> "2500", "50000 quinientos" -> "50500"
  out = out.replace(
    /\b(\d+000)\s+(cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos|\d{3})\b/g,
    (full, thousands: string, hundreds: string) => {
      const tVal = Number.parseInt(thousands, 10);
      const hVal = SPANISH_UNITS[hundreds] ?? Number.parseInt(hundreds, 10);
      return Number.isFinite(hVal) && hVal > 0 && hVal < 1000 ? String(tVal + hVal) : full;
    }
  );

  return out;
}

function extractAmountCop(raw: string): { amountCop: number; remaining: string } {
  const normalized = convertSpokenSpanishNumbers(normalizeText(raw));
  // Match numbers like 5000, 50.000, 50,000, 20k, 20mil, 20 mil, 1.5m
  const regex = /(\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?)\s*(k|mil|m)?\b/i;
  const match = normalized.match(regex);
  if (!match) return { amountCop: 0, remaining: raw };

  let numStr = match[1];
  const suffix = (match[2] || '').toLowerCase();

  // Colombian thousands separator: 5.000, 50.000, 1.200.000
  if (/^\d{1,3}(\.\d{3})+$/.test(numStr) || /^\d{1,3}(,\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/[.,]/g, '');
  } else {
    numStr = numStr.replace(',', '.');
  }

  let val = Number.parseFloat(numStr);
  if (!Number.isFinite(val)) val = 0;

  if (suffix === 'k' || suffix === 'mil') {
    val *= 1000;
  } else if (suffix === 'm') {
    val *= 1000000;
  }

  const remaining = normalized.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
  return { amountCop: Math.round(val), remaining };
}

const INCOME_KEYWORDS = [
  'gane',
  'ingreso',
  'cobre',
  'me pagaron',
  'recibi',
  'propina',
  'uber',
  'viaje',
  'carrera',
  'venta',
  'sueldo',
  'bono',
  'devolucion',
];

const TRANSFER_KEYWORDS = [
  'transferencia',
  'trasferencia',
  'transferir',
  'trasferir',
  'transferi',
  'transfiere',
  'traslado',
  'trasladar',
  'traslade',
  'traslada',
  'traspaso',
  'traspasar',
  'pase',
  'pasa',
  'pasar',
  'movi',
  'mueve',
  'mover',
  'envie',
  'envia',
  'enviar',
  'mande',
  'manda',
  'mandar',
  'consigne',
  'consigna',
  'consignar',
  'saque',
  'saca',
  'sacar',
  'retire',
  'retira',
  'retirar',
];

const CATEGORY_RULES: Array<{ category: string; keywords: string[] }> = [
  {
    category: 'Antojos / Café',
    keywords: ['tinto', 'cafe', 'helado', 'dulce', 'gaseosa', 'mecato', 'empanada', 'antojo', 'cerveza', 'pola', 'snack'],
  },
  {
    category: 'Combustible Moto',
    keywords: ['tanqueo', 'tanquear', 'gasolina', 'corriente', 'extra', 'combustible', 'terpel', 'primax', 'texaco'],
  },
  {
    category: 'Mantenimiento Moto',
    keywords: ['aceite', 'llanta', 'freno', 'pastilla', 'banda', 'arrastre', 'kit', 'mecanico', 'taller', 'repuesto', 'bateria', 'lavado', 'pinchazo'],
  },
  {
    category: 'Alimentación',
    keywords: ['almuerzo', 'desayuno', 'cena', 'comida', 'corrientazo', 'mercado', 'tienda', 'pan', 'carne', 'pollo', 'arroz', 'restaurante'],
  },
  {
    category: 'Transporte / Peajes',
    keywords: ['peaje', 'parqueadero', 'pasaje', 'bus', 'transmilenio', 'metro', 'taxi'],
  },
  {
    category: 'Servicios / Recibos',
    keywords: ['plan', 'datos', 'celular', 'minuto', 'recarga', 'internet', 'luz', 'agua', 'gas', 'arriendo'],
  },
  {
    category: 'Salud / Personal',
    keywords: ['drogueria', 'farmacia', 'pastilla', 'medico', 'peluqueria', 'barberia'],
  },
  {
    category: 'Trabajo / Ingresos',
    keywords: ['propina', 'carrera', 'viaje', 'produccion', 'sueldo', 'venta'],
  },
];

const GENERIC_WORDS = new Set([
  'cuenta',
  'ahorros',
  'ahorro',
  'tarjeta',
  'credito',
  'billetera',
  'caja',
  'banco',
  'saldo',
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'mi',
  'en',
  'al',
  'tu',
  'un',
  'una',
]);

function buildProductAliases(prod: FinancialProduct): string[] {
  const aliases = new Set<string>();
  const baseName = normalizeText(prod.name);
  const inst = normalizeText(prod.institution);
  const combined = `${baseName} ${inst}`;

  if (baseName) {
    aliases.add(baseName);
    const noFiller = baseName.replace(/\b(de|del|la|el|los|las|mi)\b/g, '').replace(/\s+/g, ' ').trim();
    if (noFiller) aliases.add(noFiller);
    const words = noFiller.split(' ').filter(Boolean);
    if (words.length === 2) {
      aliases.add(`${words[0]} de ${words[1]}`);
    }
    // Support cajita/casita voice confusions
    if (baseName.includes('cajita')) {
      aliases.add(baseName.replace(/cajita/g, 'casita'));
      aliases.add(baseName.replace(/cajita/g, 'bajita'));
      if (noFiller) {
        aliases.add(noFiller.replace(/cajita/g, 'casita'));
        const w = noFiller.split(' ').filter(Boolean);
        if (w.length === 2) aliases.add(`casita de ${w[1]}`);
      }
    }
  }

  if (inst && inst.length >= 2 && inst !== 'banco' && inst !== 'caja fisica') {
    aliases.add(inst);
  }

  // Common Colombian phonetic voice-to-text variants
  if (/\bnu\b|\bnubank\b/.test(combined)) {
    aliases.add('nu');
    aliases.add('nunu');
    aliases.add('nuh');
    aliases.add('nubank');
    aliases.add('nu bank');
    aliases.add('no bank');
    aliases.add('nubanc');
    aliases.add('nuvan');
    if (baseName.includes('cajita')) {
      aliases.add('cajita nu');
      aliases.add('cajita de nu');
      aliases.add('casita nu');
      aliases.add('casita de nu');
      aliases.add('cajita nunu');
      aliases.add('cajita de nunu');
    }
  }
  if (combined.includes('nequi')) {
    aliases.add('neki');
    aliases.add('necky');
    aliases.add('neky');
    aliases.add('neti');
    aliases.add('nequi');
  }
  if (combined.includes('daviplata')) {
    aliases.add('davi plata');
    aliases.add('david plata');
    aliases.add('daviplata');
  }
  if (combined.includes('bancolombia')) {
    aliases.add('bancolombia');
    aliases.add('ban colombia');
    aliases.add('banco colombia');
  }
  if (combined.includes('lulo')) {
    aliases.add('lulo');
    aliases.add('lulo bank');
    aliases.add('lulobank');
  }
  if (combined.includes('uala')) {
    aliases.add('uala');
    aliases.add('wala');
    aliases.add('wuala');
    aliases.add('guada');
  }
  if (combined.includes('rappi')) {
    aliases.add('rappipay');
    aliases.add('rapi pay');
    aliases.add('rapi');
  }
  if (prod.kind === 'efectivo') {
    aliases.add('efectivo');
    aliases.add('cash');
    aliases.add('caja');
    aliases.add('billete');
  }
  if (combined.includes('uber') || prod.kind === 'plataforma') {
    aliases.add('uber');
    aliases.add('uver');
  }

  // Individual distinctive words (>= 2 chars so "nu" works too!) except stopwords/generics
  for (const w of baseName.split(/\s+/)) {
    if (w.length >= 2 && !GENERIC_WORDS.has(w)) {
      aliases.add(w);
    }
  }

  return Array.from(aliases).sort((a, b) => b.length - a.length);
}

interface ProductMatchHit {
  product: FinancialProduct;
  position: number;
  matchedAlias: string;
}

export function parseNaturalEntry(rawText: string, products: FinancialProduct[]): ParsedQuickEntry {
  const cleanedRaw = cleanVoiceTranscript(rawText, products);
  const { amountCop, remaining } = extractAmountCop(cleanedRaw);
  const norm = normalizeText(remaining);
  const tokens = norm.split(/\s+/).filter(Boolean);

  // 1. Match products in order of appearance in the spoken/typed text
  const hits: ProductMatchHit[] = [];
  const usedRanges: Array<{ start: number; end: number }> = [];

  const allCandidates: Array<{ product: FinancialProduct; alias: string; start: number; end: number }> = [];
  for (const prod of products) {
    const aliases = buildProductAliases(prod);
    for (const alias of aliases) {
      const regex = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i');
      const m = regex.exec(norm);
      if (m && typeof m.index === 'number') {
        allCandidates.push({
          product: prod,
          alias,
          start: m.index,
          end: m.index + m[0].length,
        });
      }
    }
  }

  allCandidates.sort((a, b) => b.alias.length - a.alias.length || a.start - b.start);
  const seenProdIds = new Set<string>();

  for (const cand of allCandidates) {
    if (seenProdIds.has(cand.product.id)) continue;
    const overlaps = usedRanges.some((r) => cand.start < r.end && cand.end > r.start);
    if (overlaps) continue;
    usedRanges.push({ start: cand.start, end: cand.end });
    seenProdIds.add(cand.product.id);
    hits.push({ product: cand.product, position: cand.start, matchedAlias: cand.alias });
  }

  hits.sort((a, b) => a.position - b.position);

  // 2. Detect movement type
  const hasExplicitTransferWord = TRANSFER_KEYWORDS.some((kw) => tokens.includes(kw));
  const hasFromToPattern =
    hits.length >= 2 &&
    (/\b(de|desde)\b.*\b(a|hacia|para)\b/i.test(norm) ||
      /\b(a|hacia|para)\b.*\b(de|desde)\b/i.test(norm) ||
      /\b(a|hacia|para)\b/i.test(norm.slice(hits[0].position, hits[1].position + 2)));

  let type: MovementType = 'GASTO';
  if (hasExplicitTransferWord || hasFromToPattern) {
    type = 'TRANSFERENCIA';
  } else if (INCOME_KEYWORDS.some((kw) => norm.includes(kw))) {
    type = 'INGRESO';
  }

  // If sentence is phrased "a <destino> de/desde <origen>", swap origin/dest accordingly
  if (type === 'TRANSFERENCIA' && hits.length >= 2) {
    const first = hits[0];
    const second = hits[1];
    const beforeFirst = norm.slice(Math.max(0, first.position - 10), first.position);
    const beforeSecond = norm.slice(Math.max(0, second.position - 10), second.position);
    if (/\b(a|hacia|para)\s*$/i.test(beforeFirst) && /\b(de|desde)\s*$/i.test(beforeSecond)) {
      hits[0] = second;
      hits[1] = first;
    }
  }

  // 3. Clean concept
  let cleanedText = remaining;
  for (const hit of hits) {
    cleanedText = cleanedText.replace(new RegExp(`\\b${escapeRegExp(hit.matchedAlias)}\\b`, 'gi'), ' ');
  }
  cleanedText = cleanedText
    .replace(
      /\b(transferencia|trasferencia|transferir|trasferir|transferi|traslado|traspaso|pase|pasa|pasar|movi|mueve|de|desde|en|con|para|a|hacia|por|el|la|los|las|un|una|mi|pesos)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  // 4. Detect category
  let category =
    type === 'INGRESO'
      ? 'Ingreso general'
      : type === 'TRANSFERENCIA'
        ? 'Entre mis productos'
        : 'Gasto general';

  if (type !== 'TRANSFERENCIA') {
    for (const rule of CATEGORY_RULES) {
      if (rule.keywords.some((kw) => norm.includes(kw))) {
        category = rule.category;
        break;
      }
    }
  }

  const defaultFrom =
    hits[0]?.product ||
    products.find((p) => p.category === 'LIBRE') ||
    products[0];

  const defaultTo =
    type === 'TRANSFERENCIA'
      ? hits[1]?.product || products.find((p) => p.id !== defaultFrom?.id)
      : undefined;

  const concept =
    type === 'TRANSFERENCIA' && defaultFrom && defaultTo
      ? `Transferencia ${defaultFrom.name} → ${defaultTo.name}`
      : cleanedText.length > 0
        ? cleanedText.charAt(0).toUpperCase() + cleanedText.slice(1)
        : category;

  return {
    type,
    amountCop,
    concept,
    category,
    accountId: defaultFrom?.id || '',
    toAccountId: defaultTo?.id,
    matchedProductName: hits[0]?.product.name,
    matchedToProductName: hits[1]?.product.name,
    confidence:
      amountCop > 0 && (hits.length >= 2 || (type !== 'TRANSFERENCIA' && hits.length >= 1))
        ? 'alta'
        : amountCop > 0
          ? 'media'
          : 'baja',
  };
}

/**
 * Given multiple speech-recognition candidate transcripts, picks the one that
 * best matches the user's actual financial products, amount, and movement intent.
 */
export function pickBestTranscript(alternatives: string[], products: FinancialProduct[]): string {
  const valid = alternatives.map((a) => a.trim()).filter(Boolean);
  if (valid.length === 0) return '';

  let bestText = cleanVoiceTranscript(valid[0], products);
  let bestScore = -Infinity;

  valid.forEach((candidate, idx) => {
    const cleaned = cleanVoiceTranscript(candidate, products);
    const parsed = parseNaturalEntry(cleaned, products);
    let score = -idx * 0.25;
    if (parsed.matchedProductName) score += 10;
    if (parsed.matchedToProductName) score += 10;
    if (parsed.amountCop > 0) score += 8;
    if (parsed.type === 'TRANSFERENCIA' || parsed.type === 'INGRESO') score += 3;
    // Slight bonus if the raw candidate itself contained exact product name without needing fuzzy correction
    const rawNorm = normalizeText(candidate);
    for (const p of products) {
      const pNorm = normalizeText(p.name);
      if (pNorm && new RegExp(`\\b${escapeRegExp(pNorm)}\\b`, 'i').test(rawNorm)) {
        score += 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestText = cleaned;
    }
  });

  return bestText;
}
