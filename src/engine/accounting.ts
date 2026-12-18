import {
  Commitment,
  Debt,
  FinanceState,
  FinancialProduct,
  FuelLog,
  MaintenanceConcept,
  Movement,
  MovementOrigin,
  MovementType,
  ProductMoneyCategory,
  ShiftAccountReconciliation,
} from '../types/finance';

export const CURRENT_SCHEMA_VERSION = 2;
const LITERS_PER_GALLON = 3.78541;

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function toIntCop(value: number | string): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : 0;
  }
  const cleaned = value.replace(/[^\d-]/g, '');
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatCOP(amountCop: number, showSign = false): string {
  const rounded = Math.round(amountCop);
  const abs = Math.abs(rounded);
  const formatted = new Intl.NumberFormat('es-CO', {
    maximumFractionDigits: 0,
  }).format(abs);
  if (rounded < 0) return `-$${formatted}`;
  if (showSign && rounded > 0) return `+$${formatted}`;
  return `$${formatted}`;
}

export function computeProductBalance(
  product: FinancialProduct,
  movements: Movement[],
  cutoffIso?: string
): number {
  let balance = Math.round(product.openingBalanceCop);
  const cutoffMs = cutoffIso ? new Date(cutoffIso).getTime() : Infinity;
  const isCreditCard = product.kind === 'tarjeta_credito';

  for (const m of movements) {
    if (m.voided) continue;
    if (cutoffIso && new Date(m.dateIso).getTime() > cutoffMs) continue;

    if (isCreditCard) {
      // Credit card balance represents DEBT USED: expenses increase debt, payments/refunds decrease debt
      if (m.type === 'GASTO' && m.accountId === product.id) balance += m.amountCop;
      else if (m.type === 'INGRESO' && m.accountId === product.id) balance -= m.amountCop;
      else if (m.type === 'TRANSFERENCIA') {
        if (m.toAccountId === product.id) balance -= m.amountCop; // Paying card
        if (m.accountId === product.id) balance += m.amountCop; // Cash advance from card
      } else if (m.type === 'AJUSTE' && m.accountId === product.id) {
        balance += m.amountCop;
      }
    } else {
      if (m.type === 'INGRESO' && m.accountId === product.id) {
        balance += m.amountCop;
      } else if (m.type === 'GASTO' && m.accountId === product.id) {
        balance -= m.amountCop;
      } else if (m.type === 'TRANSFERENCIA') {
        if (m.accountId === product.id) balance -= m.amountCop;
        if (m.toAccountId === product.id) balance += m.amountCop;
      } else if (m.type === 'AJUSTE' && m.accountId === product.id) {
        balance += m.amountCop;
      }
    }
  }
  return balance;
}

export function estimateMonthlyYieldCop(product: FinancialProduct, balanceCop: number): number {
  if (!product.annualYieldPct || product.annualYieldPct <= 0 || balanceCop <= 0 || product.kind === 'tarjeta_credito') {
    return 0;
  }
  const monthlyRate = Math.pow(1 + product.annualYieldPct / 100, 1 / 12) - 1;
  return Math.round(balanceCop * monthlyRate);
}

export interface LiquiditySummary {
  totalAssetsCop: number;
  dineroDisponibleCop: number;
  dineroReservadoCop: number;
  ahorroMetasCop: number;
  uberWalletCop: number;
  enTransitoCop: number;
  totalLiabilitiesCop: number;
  netWorthCop: number;
  cashTotalCop: number;
  monthlyEstimatedYieldCop: number;
}

export function computeLiquiditySummary(state: FinanceState): LiquiditySummary {
  let dineroDisponibleCop = 0;
  let dineroReservadoCop = 0;
  let ahorroMetasCop = 0;
  let uberWalletCop = 0;
  let cashTotalCop = 0;
  let cardDebtCop = 0;
  let monthlyEstimatedYieldCop = 0;

  for (const product of state.products) {
    const balance = computeProductBalance(product, state.movements);

    if (product.kind === 'tarjeta_credito' || product.category === 'PASIVO') {
      cardDebtCop += Math.max(0, balance);
      continue;
    }

    monthlyEstimatedYieldCop += estimateMonthlyYieldCop(product, balance);

    if (product.kind === 'efectivo') {
      cashTotalCop += balance;
    }

    if (product.kind === 'plataforma' || product.category === 'PLATAFORMA') {
      uberWalletCop += balance;
    } else if (product.category === 'LIBRE') {
      dineroDisponibleCop += balance;
    } else if (product.category === 'AHORRO') {
      ahorroMetasCop += balance;
    } else {
      dineroReservadoCop += balance;
    }
  }

  const enTransitoCop = state.uberInTransit
    .filter((t) => t.status === 'EN_TRANSITO')
    .reduce((sum, t) => sum + t.amountCop, 0);

  const totalAssetsCop =
    dineroDisponibleCop + dineroReservadoCop + ahorroMetasCop + uberWalletCop + enTransitoCop;

  const debtsCop = state.debts
    .filter((d) => d.status !== 'CANCELADO')
    .reduce((sum, d) => sum + Math.max(0, d.remainingBalanceCop), 0);

  const totalLiabilitiesCop = debtsCop + cardDebtCop;

  return {
    totalAssetsCop,
    dineroDisponibleCop,
    dineroReservadoCop,
    ahorroMetasCop,
    uberWalletCop,
    enTransitoCop,
    totalLiabilitiesCop,
    netWorthCop: totalAssetsCop - totalLiabilitiesCop,
    cashTotalCop,
    monthlyEstimatedYieldCop,
  };
}

export interface WeeklyProjection {
  weekStartIso: string;
  weekEndIso: string;
  daysElapsed: number;
  daysRemaining: number;
  earnedThisWeekCop: number;
  expensesThisWeekCop: number;
  netThisWeekCop: number;
  upcomingCommitments7dCop: number;
  upcomingDebts7dCop: number;
  estimatedWeeklyMotoCostCop: number;
  weeklyRequiredTotalCop: number;
  weeklyTargetCop: number;
  remainingToRequiredCop: number;
  remainingToTargetCop: number;
  dailyRequiredRemainingCop: number;
  status: 'EN_SUPERAVIT' | 'EN_CAMINO' | 'EN_DEFICIT';
  statusLabel: string;
  progressPct: number;
  dailyBars: Array<{ label: string; dateKey: string; incomeCop: number; expenseCop: number }>;
}

export function getStartOfWeekMonday(now: Date): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function computeWeeklyProjection(state: FinanceState, now = new Date()): WeeklyProjection {
  const weekStart = getStartOfWeekMonday(now);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  weekEnd.setHours(23, 59, 59, 999);

  const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const dailyMap = new Map<string, { incomeCop: number; expenseCop: number }>();
  const dailyBars: Array<{ label: string; dateKey: string; incomeCop: number; expenseCop: number }> = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { incomeCop: 0, expenseCop: 0 });
    dailyBars.push({ label: dayNames[i], dateKey: key, incomeCop: 0, expenseCop: 0 });
  }

  let earnedThisWeekCop = 0;
  let expensesThisWeekCop = 0;

  for (const m of state.movements) {
    if (m.voided) continue;
    const ms = new Date(m.dateIso).getTime();
    if (ms >= weekStart.getTime() && ms <= weekEnd.getTime()) {
      const key = m.dateIso.slice(0, 10);
      const bucket = dailyMap.get(key);
      if (m.type === 'INGRESO') {
        earnedThisWeekCop += m.amountCop;
        if (bucket) bucket.incomeCop += m.amountCop;
      } else if (m.type === 'GASTO') {
        expensesThisWeekCop += m.amountCop;
        if (bucket) bucket.expenseCop += m.amountCop;
      }
    }
  }

  for (const bar of dailyBars) {
    const b = dailyMap.get(bar.dateKey);
    if (b) {
      bar.incomeCop = b.incomeCop;
      bar.expenseCop = b.expenseCop;
    }
  }

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const next7End = new Date(todayStart);
  next7End.setDate(next7End.getDate() + 7);
  next7End.setHours(23, 59, 59, 999);

  const upcomingCommitments7dCop = state.commitments
    .filter((c) => c.status === 'ACTIVO' && new Date(c.nextDueDateIso).getTime() <= next7End.getTime())
    .reduce((sum, c) => {
      const paidForDue = state.commitmentPayments
        .filter((p) => !p.voided && p.commitmentId === c.id && p.dueDateIso.slice(0, 10) === c.nextDueDateIso.slice(0, 10))
        .reduce((s, p) => s + p.amountCop, 0);
      return sum + Math.max(0, c.expectedAmountCop - paidForDue);
    }, 0);

  const upcomingDebts7dCop = state.debts
    .filter((d) => d.status !== 'CANCELADO' && d.status !== 'PAUSADO' && d.dueDateIso)
    .filter((d) => new Date(d.dueDateIso!).getTime() <= next7End.getTime())
    .reduce((sum, d) => sum + Math.min(d.remainingBalanceCop, d.minimumPaymentCop || d.remainingBalanceCop), 0);

  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const moto30d =
    state.fuelLogs
      .filter((f) => !f.voided && new Date(f.dateIso).getTime() >= thirtyDaysAgo.getTime())
      .reduce((s, f) => s + f.amountCop, 0) +
    state.maintenanceLogs
      .filter((m) => !m.voided && new Date(m.dateIso).getTime() >= thirtyDaysAgo.getTime())
      .reduce((s, m) => s + m.amountCop, 0);
  const estimatedWeeklyMotoCostCop = Math.round(moto30d / 4.28);

  const weeklyRequiredTotalCop =
    upcomingCommitments7dCop +
    upcomingDebts7dCop +
    estimatedWeeklyMotoCostCop +
    state.weeklyConfig.weeklySavingsGoalCop;

  const weeklyTargetCop = Math.max(state.weeklyConfig.weeklyWorkGoalCop, weeklyRequiredTotalCop);

  const jsDay = now.getDay();
  const daysElapsed = jsDay === 0 ? 7 : jsDay;
  const daysRemaining = Math.max(1, 7 - daysElapsed + 1);

  const remainingToRequiredCop = Math.max(0, weeklyRequiredTotalCop - earnedThisWeekCop);
  const remainingToTargetCop = Math.max(0, weeklyTargetCop - earnedThisWeekCop);
  const dailyRequiredRemainingCop = Math.round(remainingToTargetCop / daysRemaining);

  const expectedPaceRatio = daysElapsed / 7;
  const actualRatio = weeklyTargetCop > 0 ? earnedThisWeekCop / weeklyTargetCop : 1;

  let status: WeeklyProjection['status'] = 'EN_CAMINO';
  let statusLabel = 'En ritmo (Ajustado)';

  if (earnedThisWeekCop >= weeklyTargetCop || actualRatio >= expectedPaceRatio + 0.08) {
    status = 'EN_SUPERAVIT';
    statusLabel = 'Vas súper bien (Sobre meta)';
  } else if (actualRatio < expectedPaceRatio - 0.15) {
    status = 'EN_DEFICIT';
    statusLabel = 'Vas atrasado (Necesitas acelerar)';
  }

  return {
    weekStartIso: weekStart.toISOString(),
    weekEndIso: weekEnd.toISOString(),
    daysElapsed,
    daysRemaining,
    earnedThisWeekCop,
    expensesThisWeekCop,
    netThisWeekCop: earnedThisWeekCop - expensesThisWeekCop,
    upcomingCommitments7dCop,
    upcomingDebts7dCop,
    estimatedWeeklyMotoCostCop,
    weeklyRequiredTotalCop,
    weeklyTargetCop,
    remainingToRequiredCop,
    remainingToTargetCop,
    dailyRequiredRemainingCop,
    status,
    statusLabel,
    progressPct: weeklyTargetCop > 0 ? Math.min(100, Math.round((earnedThisWeekCop / weeklyTargetCop) * 100)) : 100,
    dailyBars,
  };
}

export interface FuelAnalytics {
  todayCop: number;
  last7DaysCop: number;
  monthCop: number;
  dailyMonthAvgCop: number;
  validSegmentsCount: number;
  kmPerLiter: number | null;
  costPerKmCop: number | null;
}

export function computeFuelAnalytics(logs: FuelLog[], vehicleId: string, now = new Date()): FuelAnalytics {
  const active = logs
    .filter((l) => !l.voided && l.vehicleId === vehicleId)
    .sort((a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime());

  const todayKey = now.toISOString().slice(0, 10);
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  let todayCop = 0;
  let last7DaysCop = 0;
  let monthCop = 0;

  for (const l of active) {
    const t = new Date(l.dateIso).getTime();
    if (l.dateIso.slice(0, 10) === todayKey) todayCop += l.amountCop;
    if (t >= sevenDaysAgo.getTime()) last7DaysCop += l.amountCop;
    if (t >= monthStart.getTime()) monthCop += l.amountCop;
  }

  const daysInMonthSoFar = Math.max(1, now.getDate());
  const dailyMonthAvgCop = Math.round(monthCop / daysInMonthSoFar);

  let totalKm = 0;
  let totalLiters = 0;
  let totalSegmentCop = 0;
  let validSegmentsCount = 0;

  let prevFull: FuelLog | null = null;
  let accLiters = 0;
  let accCop = 0;
  let segmentValid = true;

  for (const log of active) {
    if (!prevFull) {
      if (log.isFullTank && typeof log.odometerKm === 'number' && log.odometerKm > 0) {
        prevFull = log;
        accLiters = 0;
        accCop = 0;
        segmentValid = true;
      }
      continue;
    }

    if (log.litersNormalized <= 0) {
      segmentValid = false;
    } else {
      accLiters += log.litersNormalized;
      accCop += log.amountCop;
    }

    if (log.isFullTank) {
      if (
        segmentValid &&
        typeof log.odometerKm === 'number' &&
        typeof prevFull.odometerKm === 'number' &&
        log.odometerKm > prevFull.odometerKm &&
        accLiters > 0
      ) {
        totalKm += log.odometerKm - prevFull.odometerKm;
        totalLiters += accLiters;
        totalSegmentCop += accCop;
        validSegmentsCount += 1;
      }
      prevFull = typeof log.odometerKm === 'number' ? log : null;
      accLiters = 0;
      accCop = 0;
      segmentValid = true;
    }
  }

  return {
    todayCop,
    last7DaysCop,
    monthCop,
    dailyMonthAvgCop,
    validSegmentsCount,
    kmPerLiter: validSegmentsCount > 0 && totalLiters > 0 ? Number((totalKm / totalLiters).toFixed(2)) : null,
    costPerKmCop: validSegmentsCount > 0 && totalKm > 0 ? Math.round(totalSegmentCop / totalKm) : null,
  };
}

export interface ActionResult {
  state: FinanceState;
  error?: string;
}

function recordKey(state: FinanceState, key: string): string[] {
  return [...state.usedIdempotencyKeys.slice(-250), key];
}

export function registerMovement(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    type: MovementType;
    amountCop: number;
    accountId: string;
    toAccountId?: string;
    dateIso?: string;
    category: string;
    concept: string;
    notes?: string;
    origin?: MovementOrigin;
    linkedShiftId?: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) {
    return { state };
  }

  const amount = Math.round(input.amountCop);
  if (amount <= 0 && input.type !== 'AJUSTE') {
    return { state, error: 'El valor debe ser mayor a $0.' };
  }
  if (input.type === 'AJUSTE' && amount === 0) {
    return { state, error: 'El ajuste no puede ser $0.' };
  }

  const product = state.products.find((p) => p.id === input.accountId);
  if (!product) return { state, error: 'Primero agrega o selecciona un producto financiero válido.' };

  if (input.type === 'TRANSFERENCIA') {
    if (!input.toAccountId || input.toAccountId === input.accountId) {
      return { state, error: 'Selecciona un producto destino diferente.' };
    }
    const dest = state.products.find((p) => p.id === input.toAccountId);
    if (!dest) return { state, error: 'Producto destino no válido.' };
  }

  const activeShift = state.workShifts.find((s) => s.status === 'ABIERTA');
  const movementId = uid('mov');
  const dateIso = input.dateIso || new Date().toISOString();

  const newMovement: Movement = {
    id: movementId,
    idempotencyKey: input.idempotencyKey,
    type: input.type,
    amountCop: amount,
    accountId: input.accountId,
    toAccountId: input.toAccountId,
    dateIso,
    category: input.category,
    concept: input.concept.trim() || input.category,
    notes: (input.notes || '').trim(),
    origin: input.origin || 'MANUAL',
    linkedShiftId:
      input.linkedShiftId || (activeShift && input.origin !== 'LIQUIDACION' ? activeShift.id : undefined),
    voided: false,
    editHistory: [],
  };

  return {
    state: {
      ...state,
      movements: [newMovement, ...state.movements],
      usedIdempotencyKeys: recordKey(state, input.idempotencyKey),
    },
  };
}

export function editMovement(
  state: FinanceState,
  movementId: string,
  updates: {
    amountCop: number;
    accountId: string;
    toAccountId?: string;
    dateIso: string;
    category: string;
    concept: string;
    notes: string;
    reason: string;
  }
): ActionResult {
  const existing = state.movements.find((m) => m.id === movementId);
  if (!existing) return { state, error: 'Movimiento no encontrado.' };
  if (existing.voided) return { state, error: 'No se puede editar un movimiento anulado.' };
  if (!updates.reason.trim()) return { state, error: 'Indica el motivo de la corrección.' };
  const amount = Math.round(updates.amountCop);
  if (amount <= 0 && existing.type !== 'AJUSTE') {
    return { state, error: 'El valor debe ser mayor a $0.' };
  }

  const snapshot = {
    editedAt: new Date().toISOString(),
    reason: updates.reason.trim(),
    previous: {
      type: existing.type,
      amountCop: existing.amountCop,
      accountId: existing.accountId,
      toAccountId: existing.toAccountId,
      dateIso: existing.dateIso,
      category: existing.category,
      concept: existing.concept,
      notes: existing.notes,
    },
  };

  const movements = state.movements.map((m) =>
    m.id === movementId
      ? {
          ...m,
          amountCop: amount,
          accountId: updates.accountId,
          toAccountId: updates.toAccountId,
          dateIso: updates.dateIso,
          category: updates.category,
          concept: updates.concept.trim(),
          notes: updates.notes.trim(),
          editHistory: [...m.editHistory, snapshot],
        }
      : m
  );

  const fuelLogs = state.fuelLogs.map((f) =>
    f.movementId === movementId ? { ...f, amountCop: amount, accountId: updates.accountId, dateIso: updates.dateIso } : f
  );
  const maintenanceLogs = state.maintenanceLogs.map((ml) =>
    ml.movementId === movementId
      ? { ...ml, amountCop: amount, accountId: updates.accountId, dateIso: updates.dateIso }
      : ml
  );

  return {
    state: {
      ...state,
      movements,
      fuelLogs,
      maintenanceLogs,
    },
  };
}

export function voidMovement(state: FinanceState, movementId: string, reason: string): ActionResult {
  const existing = state.movements.find((m) => m.id === movementId);
  if (!existing) return { state, error: 'Movimiento no encontrado.' };
  if (existing.voided) return { state, error: 'El movimiento ya está anulado.' };
  if (!reason.trim()) return { state, error: 'Debes indicar el motivo de anulación.' };

  const nowIso = new Date().toISOString();
  const movements = state.movements.map((m) =>
    m.id === movementId ? { ...m, voided: true, voidedAt: nowIso, voidReason: reason.trim() } : m
  );

  let debts = [...state.debts];
  const debtPayments = state.debtPayments.map((dp) => {
    if (dp.movementId === movementId && !dp.voided) {
      debts = debts.map((d) =>
        d.id === dp.debtId
          ? {
              ...d,
              remainingBalanceCop: d.remainingBalanceCop + dp.capitalCop,
              status: d.status === 'CANCELADO' ? 'AL_DIA' : d.status,
            }
          : d
      );
      return { ...dp, voided: true };
    }
    return dp;
  });

  const commitmentPayments = state.commitmentPayments.map((cp) =>
    cp.movementId === movementId ? { ...cp, voided: true } : cp
  );
  const fuelLogs = state.fuelLogs.map((fl) => (fl.movementId === movementId ? { ...fl, voided: true } : fl));
  const maintenanceLogs = state.maintenanceLogs.map((ml) =>
    ml.movementId === movementId ? { ...ml, voided: true } : ml
  );
  const uberPasses = state.uberPasses.map((up) => (up.movementId === movementId ? { ...up, voided: true } : up));

  return {
    state: {
      ...state,
      movements,
      debts,
      debtPayments,
      commitmentPayments,
      fuelLogs,
      maintenanceLogs,
      uberPasses,
    },
  };
}

export function deleteFinancialProduct(state: FinanceState, productId: string): ActionResult {
  const exists = state.products.some((p) => p.id === productId);
  if (!exists) return { state, error: 'Producto no encontrado.' };

  const products = state.products
    .filter((p) => p.id !== productId)
    .map((p) =>
      p.linkedSettlementProductId === productId ? { ...p, linkedSettlementProductId: undefined } : p
    );

  // Clean linked movements and transit transfers for deleted product so totals stay consistent
  const movements = state.movements.filter(
    (m) => m.accountId !== productId && m.toAccountId !== productId
  );
  const uberInTransit = state.uberInTransit.filter(
    (t) => t.fromProductId !== productId && t.toProductId !== productId
  );

  return {
    state: {
      ...state,
      products,
      movements,
      uberInTransit,
    },
  };
}

export function updateProductCategory(
  state: FinanceState,
  productId: string,
  category: ProductMoneyCategory
): FinanceState {
  return {
    ...state,
    products: state.products.map((p) => (p.id === productId ? { ...p, category } : p)),
  };
}

// Step 1 of Uber weekly cycle: Sunday midnight cutoff -> leaves Uber wallet at $0 and creates EN_TRANSITO pending arrival
export function sendUberToTransit(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    fromProductId: string;
    toProductId: string;
    amountCop: number;
    expectedArrivalLabel: string;
    notes?: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) return { state };

  const amount = Math.round(input.amountCop);
  if (amount <= 0) return { state, error: 'El monto a enviar en tránsito debe ser mayor a $0.' };

  const fromProd = state.products.find((p) => p.id === input.fromProductId);
  const toProd = state.products.find((p) => p.id === input.toProductId);
  if (!fromProd) return { state, error: 'Billetera Uber no encontrada.' };
  if (!toProd || toProd.id === fromProd.id) {
    return { state, error: 'Selecciona la cuenta a la que va a llegar el dinero (ej. Nequi).' };
  }

  const uberBal = computeProductBalance(fromProd, state.movements);
  if (amount > uberBal) {
    return {
      state,
      error: `Solo tienes ${formatCOP(uberBal)} disponibles en ${fromProd.name}.`,
    };
  }

  const nowIso = new Date().toISOString();
  const transitId = uid('tr');
  const outMovId = uid('mov');

  const outMovement: Movement = {
    id: outMovId,
    idempotencyKey: input.idempotencyKey,
    type: 'AJUSTE',
    amountCop: -amount,
    accountId: fromProd.id,
    dateIso: nowIso,
    category: 'Corte Uber (En tránsito)',
    concept: `Corte hacia ${toProd.name} (${input.expectedArrivalLabel})`,
    notes: (input.notes || 'Salida de billetera Uber pendiente de llegada').trim(),
    origin: 'LIQUIDACION',
    linkedTransitId: transitId,
    voided: false,
    editHistory: [],
  };

  return {
    state: {
      ...state,
      movements: [outMovement, ...state.movements],
      uberInTransit: [
        {
          id: transitId,
          idempotencyKey: input.idempotencyKey,
          fromProductId: fromProd.id,
          toProductId: toProd.id,
          amountCop: amount,
          cutoffDateIso: nowIso,
          expectedArrivalLabel: input.expectedArrivalLabel.trim() || 'Martes tarde',
          status: 'EN_TRANSITO',
          outgoingMovementId: outMovId,
          notes: (input.notes || '').trim(),
        },
        ...state.uberInTransit,
      ],
      usedIdempotencyKeys: recordKey(state, input.idempotencyKey),
    },
  };
}

// Step 2 of Uber weekly cycle: Confirm on Tuesday afternoon (or Wednesday if holiday) that money arrived in Nequi
export function confirmUberTransitArrival(
  state: FinanceState,
  input: {
    transitId: string;
    toProductId: string;
    receivedAmountCop: number;
  }
): ActionResult {
  const transit = state.uberInTransit.find((t) => t.id === input.transitId);
  if (!transit) return { state, error: 'Pago en tránsito no encontrado.' };
  if (transit.status !== 'EN_TRANSITO') {
    return { state, error: 'Este pago ya fue confirmado o anulado.' };
  }

  const received = Math.round(input.receivedAmountCop);
  if (received <= 0) return { state, error: 'El valor recibido debe ser mayor a $0.' };

  const dest = state.products.find((p) => p.id === input.toProductId);
  if (!dest) return { state, error: 'Cuenta destino no válida.' };

  const nowIso = new Date().toISOString();
  const inMovId = uid('mov');
  const idemKey = `confirm_${transit.id}`;
  if (state.usedIdempotencyKeys.includes(idemKey)) return { state };

  const inMovement: Movement = {
    id: inMovId,
    idempotencyKey: idemKey,
    type: 'AJUSTE',
    amountCop: received,
    accountId: dest.id,
    dateIso: nowIso,
    category: 'Llegada pago Uber',
    concept: `Confirmado desde Uber → ${dest.name}`,
    notes:
      received !== transit.amountCop
        ? `Esperado ${formatCOP(transit.amountCop)} · Recibido ${formatCOP(received)}`
        : 'Pago semanal confirmado',
    origin: 'LIQUIDACION',
    linkedTransitId: transit.id,
    voided: false,
    editHistory: [],
  };

  return {
    state: {
      ...state,
      movements: [inMovement, ...state.movements],
      uberInTransit: state.uberInTransit.map((t) =>
        t.id === transit.id
          ? {
              ...t,
              toProductId: dest.id,
              status: 'CONFIRMADO',
              confirmedAtIso: nowIso,
              receivedAmountCop: received,
              incomingMovementId: inMovId,
            }
          : t
      ),
      usedIdempotencyKeys: recordKey(state, idemKey),
    },
  };
}

export function registerUberPass(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    modalityHours: 24 | 72;
    amountCop: number;
    purchasedAtIso?: string;
    uberAccountId: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) return { state };
  const amount = Math.round(input.amountCop);
  if (amount <= 0) return { state, error: 'El valor del Uber Pass debe ser mayor a $0.' };

  const purchasedAt = input.purchasedAtIso ? new Date(input.purchasedAtIso) : new Date();
  const expiresAt = new Date(purchasedAt.getTime() + input.modalityHours * 3600 * 1000);

  const overlap = state.uberPasses.find(
    (p) =>
      !p.voided &&
      new Date(p.purchasedAt).getTime() <= expiresAt.getTime() &&
      new Date(p.expiresAt).getTime() > purchasedAt.getTime()
  );
  if (overlap) {
    return {
      state,
      error: `Ya tienes un Uber Pass vigente hasta ${new Date(overlap.expiresAt).toLocaleString('es-CO')}.`,
    };
  }

  const activeShift = state.workShifts.find((s) => s.status === 'ABIERTA');
  const movId = uid('mov');
  const passId = uid('pass');

  const movement: Movement = {
    id: movId,
    idempotencyKey: input.idempotencyKey,
    type: 'GASTO',
    amountCop: amount,
    accountId: input.uberAccountId,
    dateIso: purchasedAt.toISOString(),
    category: 'Uber Pass',
    concept: `Uber Pass ${input.modalityHours}h`,
    notes: 'Descontado de billetera Uber',
    origin: 'TRABAJO',
    linkedShiftId: activeShift?.id,
    voided: false,
    editHistory: [],
  };

  return {
    state: {
      ...state,
      movements: [movement, ...state.movements],
      uberPasses: [
        {
          id: passId,
          idempotencyKey: input.idempotencyKey,
          modalityHours: input.modalityHours,
          amountCop: amount,
          purchasedAt: purchasedAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          accountId: input.uberAccountId,
          linkedShiftId: activeShift?.id,
          movementId: movId,
          voided: false,
        },
        ...state.uberPasses,
      ],
      usedIdempotencyKeys: recordKey(state, input.idempotencyKey),
    },
  };
}

export function closeWorkShiftWithReconciliation(
  state: FinanceState,
  input: {
    shiftId: string;
    endedAtIso: string;
    grossProductionCop: number;
    observedBalances: Array<{ accountId: string; observedCop: number; confirmPositiveAsIncome: boolean }>;
    notes?: string;
  }
): ActionResult {
  const shift = state.workShifts.find((s) => s.id === input.shiftId);
  if (!shift) return { state, error: 'Turno no encontrado.' };
  if (shift.status === 'CERRADA') return { state, error: 'El turno ya fue cerrado.' };

  const startMs = new Date(shift.startedAt).getTime();
  const endMs = new Date(input.endedAtIso).getTime();
  const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));

  const gross = Math.max(0, Math.round(input.grossProductionCop));
  const platformCostCop = state.uberPasses
    .filter((p) => !p.voided && p.linkedShiftId === shift.id)
    .reduce((sum, p) => sum + p.amountCop, 0);
  const netProductionCop = Math.max(0, gross - platformCostCop);

  const newMovements: Movement[] = [];
  const newReconRecords = [...state.reconciliations];
  const accountReconciliations: ShiftAccountReconciliation[] = [];
  let localizedCop = 0;

  for (const item of input.observedBalances) {
    const product = state.products.find((p) => p.id === item.accountId);
    if (!product || product.kind === 'tarjeta_credito') continue;
    const bookBalanceCop = computeProductBalance(product, state.movements, input.endedAtIso);
    const observedBalanceCop = Math.round(item.observedCop);
    const differenceCop = observedBalanceCop - bookBalanceCop;

    let recognizedAsIncomeCop = 0;
    let recognitionMovementId: string | undefined;

    if (differenceCop > 0 && item.confirmPositiveAsIncome) {
      const idemKey = `shift_recon_${shift.id}_${product.id}`;
      if (!state.usedIdempotencyKeys.includes(idemKey)) {
        recognitionMovementId = uid('mov');
        recognizedAsIncomeCop = differenceCop;
        newMovements.push({
          id: recognitionMovementId,
          idempotencyKey: idemKey,
          type: 'INGRESO',
          amountCop: differenceCop,
          accountId: product.id,
          dateIso: input.endedAtIso,
          category: 'Trabajo / Ingresos',
          concept: `Ganancia turno (${product.name})`,
          notes: `Cierre de turno (${new Date(shift.startedAt).toLocaleDateString('es-CO')})`,
          origin: 'TRABAJO',
          linkedShiftId: shift.id,
          voided: false,
          editHistory: [],
        });
      }
    }

    if (differenceCop > 0) localizedCop += differenceCop;

    accountReconciliations.push({
      accountId: product.id,
      accountName: product.name,
      bookBalanceCop,
      observedBalanceCop,
      differenceCop,
      recognizedAsIncomeCop,
      recognitionMovementId,
    });

    newReconRecords.unshift({
      id: uid('rec'),
      accountId: product.id,
      cutoffIso: input.endedAtIso,
      bookBalanceCop,
      observedBalanceCop,
      differenceCop,
      source: 'JORNADA',
      notes: `Cierre de turno`,
    });
  }

  const alreadyRecordedShiftIncome = state.movements
    .filter((m) => !m.voided && m.type === 'INGRESO' && m.linkedShiftId === shift.id)
    .reduce((sum, m) => sum + m.amountCop, 0);

  const totalLocalized = localizedCop + alreadyRecordedShiftIncome;
  const pendingCop = Math.max(0, gross - totalLocalized);
  const surplusCop = Math.max(0, totalLocalized - gross);

  return {
    state: {
      ...state,
      movements: [...newMovements, ...state.movements],
      reconciliations: newReconRecords,
      workShifts: state.workShifts.map((s) =>
        s.id === shift.id
          ? {
              ...s,
              status: 'CERRADA',
              endedAt: input.endedAtIso,
              durationMinutes,
              grossProductionCop: gross,
              platformCostCop,
              netProductionCop,
              localizedCop: totalLocalized,
              pendingCop,
              surplusCop,
              notes: (input.notes || '').trim(),
              accountReconciliations,
            }
          : s
      ),
      usedIdempotencyKeys: [
        ...state.usedIdempotencyKeys,
        ...newMovements.map((m) => m.idempotencyKey),
      ].slice(-250),
    },
  };
}

export function registerFuelLog(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    vehicleId: string;
    dateIso?: string;
    amountCop: number;
    unit: 'litros' | 'galones';
    volumeInput: number;
    odometerKm?: number;
    isFullTank: boolean;
    accountId: string;
    notes?: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) return { state };
  const amount = Math.round(input.amountCop);
  if (amount <= 0) return { state, error: 'El valor del tanqueo debe ser mayor a $0.' };

  const vehicle = state.vehicles.find((v) => v.id === input.vehicleId);
  if (!vehicle) return { state, error: 'Primero registra tu moto en la sección Moto.' };

  const litersNormalized =
    input.volumeInput > 0
      ? input.unit === 'galones'
        ? Number((input.volumeInput * LITERS_PER_GALLON).toFixed(2))
        : Number(input.volumeInput.toFixed(2))
      : 0;

  const dateIso = input.dateIso || new Date().toISOString();
  const fuelId = uid('fuel');

  const movRes = registerMovement(state, {
    idempotencyKey: input.idempotencyKey,
    type: 'GASTO',
    amountCop: amount,
    accountId: input.accountId,
    dateIso,
    category: 'Combustible Moto',
    concept: `Tanqueo ${vehicle.name}`,
    notes:
      (input.notes || '').trim() ||
      (litersNormalized > 0 ? `${litersNormalized} L${input.odometerKm ? ` · ${input.odometerKm} km` : ''}` : ''),
    origin: 'VEHICULO',
  });
  if (movRes.error) return movRes;

  const createdMov = movRes.state.movements[0];
  const updatedMovements = movRes.state.movements.map((m, idx) =>
    idx === 0 ? { ...m, linkedVehicleRecordId: fuelId } : m
  );

  const updatedVehicles = movRes.state.vehicles.map((v) =>
    v.id === vehicle.id && typeof input.odometerKm === 'number' && input.odometerKm > v.odometerKm
      ? { ...v, odometerKm: input.odometerKm }
      : v
  );

  return {
    state: {
      ...movRes.state,
      movements: updatedMovements,
      vehicles: updatedVehicles,
      fuelLogs: [
        {
          id: fuelId,
          idempotencyKey: input.idempotencyKey,
          vehicleId: vehicle.id,
          dateIso,
          amountCop: amount,
          unit: input.unit,
          volumeInput: input.volumeInput,
          litersNormalized,
          odometerKm: input.odometerKm,
          isFullTank: input.isFullTank,
          accountId: input.accountId,
          movementId: createdMov.id,
          voided: false,
          notes: (input.notes || '').trim(),
        },
        ...movRes.state.fuelLogs,
      ],
    },
  };
}

export function registerMaintenanceLog(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    vehicleId: string;
    dateIso?: string;
    concept: MaintenanceConcept;
    description: string;
    amountCop: number;
    odometerKm?: number;
    accountId: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) return { state };
  const amount = Math.round(input.amountCop);
  if (amount <= 0) return { state, error: 'El costo del servicio debe ser mayor a $0.' };

  const vehicle = state.vehicles.find((v) => v.id === input.vehicleId);
  if (!vehicle) return { state, error: 'Primero registra tu moto en la sección Moto.' };

  const dateIso = input.dateIso || new Date().toISOString();
  const maintId = uid('mnt');

  const movRes = registerMovement(state, {
    idempotencyKey: input.idempotencyKey,
    type: 'GASTO',
    amountCop: amount,
    accountId: input.accountId,
    dateIso,
    category: 'Mantenimiento Moto',
    concept: `${input.description.trim() || input.concept} (${vehicle.name})`,
    notes: input.odometerKm ? `Odómetro: ${input.odometerKm} km` : '',
    origin: 'VEHICULO',
  });
  if (movRes.error) return movRes;

  const createdMov = movRes.state.movements[0];
  const updatedMovements = movRes.state.movements.map((m, idx) =>
    idx === 0 ? { ...m, linkedVehicleRecordId: maintId } : m
  );

  const updatedVehicles = movRes.state.vehicles.map((v) =>
    v.id === vehicle.id && typeof input.odometerKm === 'number' && input.odometerKm > v.odometerKm
      ? { ...v, odometerKm: input.odometerKm }
      : v
  );

  const updatedRules = movRes.state.maintenanceRules.map((r) =>
    r.vehicleId === vehicle.id && r.concept === input.concept
      ? {
          ...r,
          lastDateIso: dateIso,
          lastKm: typeof input.odometerKm === 'number' ? input.odometerKm : vehicle.odometerKm,
        }
      : r
  );

  return {
    state: {
      ...movRes.state,
      movements: updatedMovements,
      vehicles: updatedVehicles,
      maintenanceRules: updatedRules,
      maintenanceLogs: [
        {
          id: maintId,
          idempotencyKey: input.idempotencyKey,
          vehicleId: vehicle.id,
          dateIso,
          concept: input.concept,
          description: input.description.trim() || input.concept,
          amountCop: amount,
          odometerKm: input.odometerKm,
          accountId: input.accountId,
          movementId: createdMov.id,
          voided: false,
        },
        ...movRes.state.maintenanceLogs,
      ],
    },
  };
}

export function registerDebtPayment(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    debtId: string;
    accountId: string;
    capitalCop: number;
    interestCop?: number;
    feesCop?: number;
    dateIso?: string;
    notes?: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) return { state };

  const debt = state.debts.find((d) => d.id === input.debtId);
  if (!debt) return { state, error: 'Deuda no encontrada.' };

  const capital = Math.max(0, Math.round(input.capitalCop));
  const interest = Math.max(0, Math.round(input.interestCop || 0));
  const fees = Math.max(0, Math.round(input.feesCop || 0));
  const total = capital + interest + fees;

  if (total <= 0) return { state, error: 'El pago debe ser mayor a $0.' };
  if (capital > debt.remainingBalanceCop) {
    return {
      state,
      error: `El abono a capital (${formatCOP(capital)}) supera lo que debes (${formatCOP(debt.remainingBalanceCop)}).`,
    };
  }

  const dateIso = input.dateIso || new Date().toISOString();

  const movRes = registerMovement(state, {
    idempotencyKey: input.idempotencyKey,
    type: 'GASTO',
    amountCop: total,
    accountId: input.accountId,
    dateIso,
    category: 'Pago de deuda',
    concept: `Abono ${debt.name}`,
    notes: `Capital ${formatCOP(capital)}${interest > 0 ? ` · Interés ${formatCOP(interest)}` : ''}`,
    origin: 'DEUDA',
  });
  if (movRes.error) return movRes;

  const createdMov = movRes.state.movements[0];
  const updatedMovements = movRes.state.movements.map((m, idx) =>
    idx === 0 ? { ...m, linkedDebtId: debt.id } : m
  );

  const newBalance = Math.max(0, debt.remainingBalanceCop - capital);
  const updatedDebts: Debt[] = movRes.state.debts.map((d) =>
    d.id === debt.id
      ? {
          ...d,
          remainingBalanceCop: newBalance,
          status: newBalance === 0 ? 'CANCELADO' : d.status,
        }
      : d
  );

  return {
    state: {
      ...movRes.state,
      movements: updatedMovements,
      debts: updatedDebts,
      debtPayments: [
        {
          id: uid('dp'),
          idempotencyKey: input.idempotencyKey,
          debtId: debt.id,
          dateIso,
          accountId: input.accountId,
          capitalCop: capital,
          interestCop: interest,
          feesCop: fees,
          totalCop: total,
          movementId: createdMov.id,
          voided: false,
          notes: (input.notes || '').trim(),
        },
        ...movRes.state.debtPayments,
      ],
    },
  };
}

export function advanceDueDate(dateIso: string, freq: Commitment['frequency']): string {
  const d = new Date(dateIso);
  if (freq === 'diaria') d.setDate(d.getDate() + 1);
  else if (freq === 'semanal') d.setDate(d.getDate() + 7);
  else if (freq === 'quincenal') d.setDate(d.getDate() + 15);
  else if (freq === 'mensual') d.setMonth(d.getMonth() + 1);
  else if (freq === 'anual') d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}

export function registerCommitmentPayment(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    commitmentId: string;
    accountId: string;
    amountCop: number;
    advanceNextDue: boolean;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) return { state };

  const comm = state.commitments.find((c) => c.id === input.commitmentId);
  if (!comm) return { state, error: 'Gasto fijo no encontrado.' };

  const amount = Math.round(input.amountCop);
  if (amount <= 0) return { state, error: 'El pago debe ser mayor a $0.' };

  const nowIso = new Date().toISOString();
  const movRes = registerMovement(state, {
    idempotencyKey: input.idempotencyKey,
    type: 'GASTO',
    amountCop: amount,
    accountId: input.accountId,
    dateIso: nowIso,
    category: comm.category || 'Gasto fijo',
    concept: `Pago: ${comm.name}`,
    notes: `Vencimiento ${new Date(comm.nextDueDateIso).toLocaleDateString('es-CO')}`,
    origin: 'COMPROMISO',
  });
  if (movRes.error) return movRes;

  const createdMov = movRes.state.movements[0];
  const updatedMovements = movRes.state.movements.map((m, idx) =>
    idx === 0 ? { ...m, linkedCommitmentId: comm.id } : m
  );

  const updatedCommitments = movRes.state.commitments.map((c) =>
    c.id === comm.id && input.advanceNextDue
      ? { ...c, nextDueDateIso: advanceDueDate(c.nextDueDateIso, c.frequency) }
      : c
  );

  return {
    state: {
      ...movRes.state,
      movements: updatedMovements,
      commitments: updatedCommitments,
      commitmentPayments: [
        {
          id: uid('cp'),
          idempotencyKey: input.idempotencyKey,
          commitmentId: comm.id,
          dueDateIso: comm.nextDueDateIso,
          paidAtIso: nowIso,
          amountCop: amount,
          accountId: input.accountId,
          movementId: createdMov.id,
          voided: false,
        },
        ...movRes.state.commitmentPayments,
      ],
    },
  };
}

// Completely clean empty initial state — zero pre-created fake accounts!
export function createEmptyState(theme: FinanceState['theme'] = 'verde'): FinanceState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    theme,
    weeklyConfig: {
      weeklyWorkGoalCop: 600000,
      weeklySavingsGoalCop: 80000,
      workDaysPerWeek: 6,
    },
    products: [],
    movements: [],
    uberInTransit: [],
    uberPasses: [],
    workShifts: [],
    reconciliations: [],
    vehicles: [],
    fuelLogs: [],
    maintenanceLogs: [],
    maintenanceRules: [],
    debts: [],
    debtPayments: [],
    commitments: [],
    commitmentPayments: [],
    usedIdempotencyKeys: [],
  };
}

export function createStarterDemoState(): FinanceState {
  const now = new Date();
  const monday = getStartOfWeekMonday(now);
  const isoDay = (offsetDays: number, hour = 10) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + offsetDays);
    d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };

  const base = createEmptyState('verde');
  base.products = [
    {
      id: 'prod_nequi',
      name: 'Nequi',
      institution: 'Nequi',
      kind: 'billetera_digital',
      category: 'LIBRE',
      openingBalanceCop: 165000,
      createdAt: isoDay(-10),
    },
    {
      id: 'prod_nu_cajita',
      name: 'Cajita Nu',
      institution: 'Nu Colombia',
      kind: 'cajita_rentable',
      category: 'AHORRO',
      openingBalanceCop: 420000,
      annualYieldPct: 12,
      createdAt: isoDay(-10),
    },
    {
      id: 'prod_efectivo',
      name: 'Efectivo',
      institution: 'Caja física',
      kind: 'efectivo',
      category: 'LIBRE',
      openingBalanceCop: 45000,
      createdAt: isoDay(-10),
    },
    {
      id: 'prod_uber',
      name: 'Billetera Uber',
      institution: 'Uber',
      kind: 'plataforma',
      category: 'PLATAFORMA',
      openingBalanceCop: 85000,
      linkedSettlementProductId: 'prod_nequi',
      createdAt: isoDay(-10),
    },
    {
      id: 'prod_tc',
      name: 'Tarjeta Nu',
      institution: 'Nu Colombia',
      kind: 'tarjeta_credito',
      category: 'PASIVO',
      openingBalanceCop: 280000,
      creditLimitCop: 1500000,
      cutoffDay: 15,
      dueDay: 2,
      createdAt: isoDay(-10),
    },
  ];

  base.uberInTransit = [
    {
      id: 'tr_demo_1',
      idempotencyKey: 'demo_tr_1',
      fromProductId: 'prod_uber',
      toProductId: 'prod_nequi',
      amountCop: 195000,
      cutoffDateIso: isoDay(0, 0),
      expectedArrivalLabel: 'Martes en la tarde',
      status: 'EN_TRANSITO',
      outgoingMovementId: 'mov_demo_tr',
      notes: 'Corte de domingo medianoche',
    },
  ];

  base.vehicles = [
    {
      id: 'veh_nkd',
      name: 'AKT NKD 125',
      type: 'moto',
      brandModel: 'AKT NKD 125',
      displacementCc: 125,
      plate: 'KTR-42G',
      fuelType: 'Gasolina Corriente',
      tankCapacityLiters: 10,
      odometerKm: 18420,
    },
  ];

  base.maintenanceRules = [
    {
      id: 'mr_aceite',
      vehicleId: 'veh_nkd',
      concept: 'aceite',
      label: 'Cambio de aceite motor',
      intervalKm: 2500,
      lastKm: 16800,
      approxCostCop: 38000,
    },
  ];

  base.movements = [
    {
      id: 'mov_demo_1',
      idempotencyKey: 'demo_1',
      type: 'INGRESO',
      amountCop: 138000,
      accountId: 'prod_efectivo',
      dateIso: isoDay(0, 19),
      category: 'Trabajo / Ingresos',
      concept: 'Ganancia turno lunes',
      notes: '',
      origin: 'TRABAJO',
      voided: false,
      editHistory: [],
    },
    {
      id: 'mov_demo_2',
      idempotencyKey: 'demo_2',
      type: 'GASTO',
      amountCop: 22000,
      accountId: 'prod_efectivo',
      dateIso: isoDay(0, 14),
      category: 'Combustible Moto',
      concept: 'Tanqueo AKT NKD 125',
      notes: '',
      origin: 'VEHICULO',
      linkedVehicleRecordId: 'fuel_demo_1',
      voided: false,
      editHistory: [],
    },
  ];

  base.fuelLogs = [
    {
      id: 'fuel_demo_1',
      idempotencyKey: 'demo_2',
      vehicleId: 'veh_nkd',
      dateIso: isoDay(0, 14),
      amountCop: 22000,
      unit: 'galones',
      volumeInput: 1.45,
      litersNormalized: 5.49,
      odometerKm: 18420,
      isFullTank: true,
      accountId: 'prod_efectivo',
      movementId: 'mov_demo_2',
      voided: false,
      notes: '',
    },
  ];

  return base;
}
