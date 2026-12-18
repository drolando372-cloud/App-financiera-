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
  veintiuno: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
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

function convertSpokenSpanishNumbers(norm: string): string {
  let out = norm
    .replace(/\bmedio millon\b/g, '500000')
    .replace(/\bun millon\b/g, '1000000')
    .replace(/\bdos millones\b/g, '2000000')
    .replace(/\btres millones\b/g, '3000000');

  // e.g. "cincuenta mil", "ciento veinte mil", "cinco mil"
  out = out.replace(
    /\b((?:(?:ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos)\s+)?(?:(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)(?:\s+y\s+(?:un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve))?|[a-z]+))\s+mil\b/g,
    (full, phrase: string) => {
      const parts = phrase.split(/\s+/).filter((p) => p !== 'y');
      let sum = 0;
      let valid = true;
      for (const p of parts) {
        if (SPANISH_UNITS[p] !== undefined) {
          sum += SPANISH_UNITS[p];
        } else {
          valid = false;
          break;
        }
      }
      return valid && sum > 0 ? String(sum * 1000) : full;
    }
  );

  // Bare "mil" if not preceded by a digit (e.g. "tinto de mil")
  out = out.replace(/(?<!\d\s)\bmil\b/g, (match, offset, fullStr) => {
    const before = fullStr.slice(Math.max(0, offset - 10), offset).trim();
    if (/\d$/.test(before)) return match;
    return '1000';
  });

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
  'transferir',
  'transferi',
  'transfiere',
  'traslado',
  'trasladar',
  'traslade',
  'traslada',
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

function buildProductAliases(prod: FinancialProduct): string[] {
  const aliases = new Set<string>();
  const baseName = normalizeText(prod.name);
  if (baseName) {
    aliases.add(baseName);
    // Support filler words omitted/inserted in voice (e.g. "cajita de nu" vs "cajita nu")
    const noFiller = baseName.replace(/\b(de|del|la|el|los|las|mi)\b/g, '').replace(/\s+/g, ' ').trim();
    if (noFiller) aliases.add(noFiller);
    // E.g. "cajita nu" -> also generate "cajita de nu"
    const words = noFiller.split(' ').filter(Boolean);
    if (words.length === 2) {
      aliases.add(`${words[0]} de ${words[1]}`);
    }
  }

  const inst = normalizeText(prod.institution);
  if (inst && inst.length >= 2 && inst !== 'banco' && inst !== 'caja fisica') {
    aliases.add(inst);
  }

  // Common Colombian phonetic voice-to-text variants
  if (baseName.includes('nequi')) {
    aliases.add('neki');
    aliases.add('necky');
    aliases.add('nequi');
  }
  if (baseName.includes('daviplata')) {
    aliases.add('davi plata');
    aliases.add('daviplata');
  }
  if (prod.kind === 'efectivo') {
    aliases.add('efectivo');
    aliases.add('cash');
    aliases.add('caja');
  }
  if (baseName.includes('uber') || prod.kind === 'plataforma') {
    aliases.add('uber');
    aliases.add('uver');
  }

  // Also add individual distinctive words (>= 3 chars) except generic words
  const genericWords = new Set(['cuenta', 'ahorros', 'ahorro', 'tarjeta', 'credito', 'billetera', 'caja', 'banco', 'saldo']);
  for (const w of baseName.split(/\s+/)) {
    if (w.length >= 3 && !genericWords.has(w)) {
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
  const { amountCop, remaining } = extractAmountCop(rawText);
  const norm = normalizeText(remaining);
  const tokens = norm.split(/\s+/).filter(Boolean);

  // 1. Match products in order of appearance in the spoken/typed text
  const hits: ProductMatchHit[] = [];
  const usedRanges: Array<{ start: number; end: number }> = [];

  // Gather candidate matches for every product, preferring longest alias first per position, then sort by position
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

  // Sort candidates by longest match first so "cajita de nu" claims the span before bare "nu",
  // while deduplicating overlapping ranges and keeping one hit per product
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

  // Sort hits strictly by their order of appearance in the sentence
  hits.sort((a, b) => a.position - b.position);

  // 2. Detect movement type
  const hasExplicitTransferWord = TRANSFER_KEYWORDS.some((kw) => tokens.includes(kw));
  const hasFromToPattern =
    hits.length >= 2 &&
    (/\b(de|desde)\b.*\b(a|hacia|para)\b/i.test(norm) || /\b(a|hacia|para)\b.*\b(de|desde)\b/i.test(norm));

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
    .replace(/\b(transferencia|transferir|transferi|traslado|pase|movi|de|desde|en|con|para|a|hacia|por|el|la|los|las|un|una|mi|pesos)\b/gi, ' ')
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
