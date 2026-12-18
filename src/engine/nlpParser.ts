import { FinancialProduct, MovementType } from '../types/finance';

export interface ParsedQuickEntry {
  type: MovementType;
  amountCop: number;
  concept: string;
  category: string;
  accountId: string;
  toAccountId?: string;
  matchedProductName?: string;
  confidence: 'alta' | 'media' | 'baja';
}

function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extractAmountCop(raw: string): { amountCop: number; remaining: string } {
  const normalized = raw.toLowerCase();
  // Match numbers like 5000, 5.000, 5,000, 20k, 20mil, 20 mil, 1.5m
  const regex = /(\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?)\s*(k|mil|m)?\b/i;
  const match = normalized.match(regex);
  if (!match) return { amountCop: 0, remaining: raw };

  let numStr = match[1];
  const suffix = (match[2] || '').toLowerCase();

  // If format is 5.000 or 25.000 or 1.200.000 (Colombian thousands separator)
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

  const remaining = raw.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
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

const TRANSFER_KEYWORDS = ['pase', 'transferi', 'movi', 'traslade', 'consigne', 'saque', 'retire'];

const CATEGORY_RULES: Array<{ category: string; keywords: string[] }> = [
  { category: 'Antojos / Café', keywords: ['tinto', 'cafe', 'helado', 'dulce', 'gaseosa', 'mecato', 'empanada', 'antojo', 'cerveza', 'pola', 'snack'] },
  { category: 'Combustible Moto', keywords: ['tanqueo', 'tanquear', 'gasolina', 'corriente', 'extra', 'combustible', 'terpel', 'primax', 'texaco'] },
  { category: 'Mantenimiento Moto', keywords: ['aceite', 'llanta', 'freno', 'pastilla', 'banda', 'arrastre', 'kit', 'mecanico', 'taller', 'repuesto', 'bateria', 'lavado', 'pinchazo'] },
  { category: 'Alimentación', keywords: ['almuerzo', 'desayuno', 'cena', 'comida', 'corrientazo', 'mercado', 'tienda', 'pan', 'carne', 'pollo', 'arroz', 'restaurante'] },
  { category: 'Transporte / Peajes', keywords: ['peaje', 'parqueadero', 'pasaje', 'bus', 'transmilenio', 'metro', 'taxi'] },
  { category: 'Servicios / Recibos', keywords: ['plan', 'datos', 'celular', 'minuto', 'recarga', 'internet', 'luz', 'agua', 'gas', 'arriendo'] },
  { category: 'Salud / Personal', keywords: ['drogueria', 'farmacia', 'pastilla', 'medico', 'peluqueria', 'barberia'] },
  { category: 'Trabajo / Ingresos', keywords: ['propina', 'carrera', 'viaje', 'produccion', 'pago', 'sueldo', 'venta'] },
];

export function parseNaturalEntry(rawText: string, products: FinancialProduct[]): ParsedQuickEntry {
  const { amountCop, remaining } = extractAmountCop(rawText);
  const norm = normalizeText(remaining);
  const tokens = norm.split(/\s+/).filter(Boolean);

  // 1. Detect movement type
  let type: MovementType = 'GASTO';
  if (TRANSFER_KEYWORDS.some((kw) => tokens.includes(kw))) {
    type = 'TRANSFERENCIA';
  } else if (INCOME_KEYWORDS.some((kw) => norm.includes(kw))) {
    type = 'INGRESO';
  }

  // 2. Match products mentioned in text
  const matchedProducts: FinancialProduct[] = [];
  const sortedProducts = [...products].sort((a, b) => b.name.length - a.name.length);
  let cleanedText = remaining;

  for (const prod of sortedProducts) {
    const prodNorm = normalizeText(prod.name);
    const instNorm = normalizeText(prod.institution);
    const prodWords = prodNorm.split(/\s+/).filter((w) => w.length >= 3);

    const exactHit = norm.includes(prodNorm) || (instNorm.length >= 2 && norm.includes(instNorm));
    const tokenHit = prodWords.some((w) => tokens.includes(w));

    if (exactHit || tokenHit) {
      matchedProducts.push(prod);
      // Remove matched product word from concept
      for (const w of [prodNorm, ...prodWords, instNorm]) {
        if (w.length >= 2) {
          cleanedText = cleanedText.replace(new RegExp(`\\b${w}\\b`, 'gi'), ' ');
        }
      }
    }
  }

  // Also check generic cash keyword
  if (matchedProducts.length === 0 && (tokens.includes('efectivo') || tokens.includes('cash') || tokens.includes('caja'))) {
    const cashProd = products.find((p) => p.kind === 'efectivo');
    if (cashProd) matchedProducts.push(cashProd);
    cleanedText = cleanedText.replace(/\b(efectivo|cash|caja)\b/gi, ' ');
  }

  // Clean connector words from concept
  cleanedText = cleanedText
    .replace(/\b(de|en|con|para|a|hacia|por|el|la|los|las|un|una|mi)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 3. Detect category
  let category = type === 'INGRESO' ? 'Ingreso general' : type === 'TRANSFERENCIA' ? 'Entre mis productos' : 'Gasto general';
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => norm.includes(kw))) {
      category = rule.category;
      break;
    }
  }

  const defaultFrom =
    matchedProducts[0] ||
    products.find((p) => p.category === 'LIBRE') ||
    products[0];

  const defaultTo =
    type === 'TRANSFERENCIA'
      ? matchedProducts[1] || products.find((p) => p.id !== defaultFrom?.id)
      : undefined;

  const concept =
    cleanedText.length > 0
      ? cleanedText.charAt(0).toUpperCase() + cleanedText.slice(1)
      : category;

  return {
    type,
    amountCop,
    concept,
    category,
    accountId: defaultFrom?.id || '',
    toAccountId: defaultTo?.id,
    matchedProductName: matchedProducts[0]?.name,
    confidence: amountCop > 0 && matchedProducts.length > 0 ? 'alta' : amountCop > 0 ? 'media' : 'baja',
  };
}
