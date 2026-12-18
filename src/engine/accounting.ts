import {
  Account,
  AccountUsageType,
  Commitment,
  Debt,
  FinanceState,
  FuelLog,
  Fund,
  FundCategory,
  MaintenanceConcept,
  Movement,
  MovementOrigin,
  MovementType,
  ShiftAccountReconciliation,
} from '../types/finance';

export const CURRENT_SCHEMA_VERSION = 1;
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

export function computeAccountBalance(
  account: Account,
  movements: Movement[],
  cutoffIso?: string
): number {
  let balance = Math.round(account.openingBalanceCop);
  const cutoffMs = cutoffIso ? new Date(cutoffIso).getTime() : Infinity;

  for (const m of movements) {
    if (m.voided) continue;
    if (cutoffIso && new Date(m.dateIso).getTime() > cutoffMs) continue;

    if (m.type === 'INGRESO' && m.accountId === account.id) {
      balance += m.amountCop;
    } else if (m.type === 'GASTO' && m.accountId === account.id) {
      balance -= m.amountCop;
    } else if (m.type === 'TRANSFERENCIA') {
      if (m.accountId === account.id) balance -= m.amountCop;
      if (m.toAccountId === account.id) balance += m.amountCop;
    } else if (m.type === 'AJUSTE' && m.accountId === account.id) {
      balance += m.amountCop; // AJUSTE can be positive or negative integer COP
    }
  }
  return balance;
}

export function computeFundBalance(fundId: string, state: FinanceState): number {
  let total = 0;
  for (const entry of state.fundEntries) {
    if (entry.fundId !== fundId) continue;
    if (entry.type === 'ASIGNACION' || entry.type === 'REVERSION') {
      total += entry.amountCop;
    } else if (entry.type === 'LIBERACION' || entry.type === 'CONSUMO') {
      total -= entry.amountCop;
    }
  }
  return Math.max(0, total);
}

export function computeAccountAllocatedCop(accountId: string, state: FinanceState): number {
  return state.funds
    .filter((f) => f.accountId === accountId)
    .reduce((acc, fund) => acc + computeFundBalance(fund.id, state), 0);
}

export function computeAccountUnassignedCop(account: Account, state: FinanceState): number {
  const book = computeAccountBalance(account, state.movements);
  const allocated = computeAccountAllocatedCop(account.id, state);
  return book - allocated;
}

export interface LiquiditySummary {
  totalAssetsCop: number;
  dineroDisponibleCop: number;
  dineroReservadoCop: number;
  ahorroMetasCop: number;
  totalLiabilitiesCop: number;
  netWorthCop: number;
  uberWalletCop: number;
  cashTotalCop: number;
}

export function computeLiquiditySummary(state: FinanceState): LiquiditySummary {
  let totalAssetsCop = 0;
  let dineroDisponibleCop = 0;
  let dineroReservadoCop = 0;
  let ahorroMetasCop = 0;
  let uberWalletCop = 0;
  let cashTotalCop = 0;

  for (const account of state.accounts) {
    if (account.archived) continue;
    const balance = computeAccountBalance(account, state.movements);
    totalAssetsCop += balance;

    if (account.componentType === 'SALDO_PLATAFORMA' || account.usageType === 'PLATAFORMA') {
      uberWalletCop += balance;
    }
    if (
      account.componentType === 'EFECTIVO_BILLETERA' ||
      account.componentType === 'EFECTIVO_MONEDAS' ||
      account.componentType === 'EFECTIVO_CASA'
    ) {
      cashTotalCop += balance;
    }

    const fundsInAccount = state.funds.filter((f) => f.accountId === account.id);
    let allocatedTotal = 0;
    for (const f of fundsInAccount) {
      const fBal = computeFundBalance(f.id, state);
      allocatedTotal += fBal;
      if (f.category === 'AHORRO') {
        ahorroMetasCop += fBal;
      } else {
        dineroReservadoCop += fBal;
      }
    }

    const unassigned = balance - allocatedTotal;
    if (account.usageType === 'DISPONIBLE') {
      dineroDisponibleCop += unassigned;
    } else if (account.usageType === 'AHORRO') {
      ahorroMetasCop += unassigned;
    } else {
      // OPERATIVO, RESERVA, PLATAFORMA, RESTRINGIDO
      dineroReservadoCop += unassigned;
    }
  }

  const totalLiabilitiesCop = state.debts
    .filter((d) => d.status !== 'CANCELADO')
    .reduce((sum, d) => sum + Math.max(0, d.remainingBalanceCop), 0);

  return {
    totalAssetsCop,
    dineroDisponibleCop,
    dineroReservadoCop,
    ahorroMetasCop,
    totalLiabilitiesCop,
    netWorthCop: totalAssetsCop - totalLiabilitiesCop,
    uberWalletCop,
    cashTotalCop,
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
  const day = d.getDay(); // 0=Sun..6=Sat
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

  // Commitments & Debts due within current 7 days
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const next7End = new Date(todayStart);
  next7End.setDate(next7End.getDate() + 7);
  next7End.setHours(23, 59, 59, 999);

  const upcomingCommitments7dCop = state.commitments
    .filter((c) => c.status === 'ACTIVO')
    .filter((c) => {
      const t = new Date(c.nextDueDateIso).getTime();
      return t <= next7End.getTime();
    })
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

  // Average weekly moto cost over last 30 days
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
  const daysElapsed = jsDay === 0 ? 7 : jsDay; // Mon=1..Sun=7
  const daysRemaining = Math.max(1, 7 - daysElapsed + 1); // including today

  const remainingToRequiredCop = Math.max(0, weeklyRequiredTotalCop - earnedThisWeekCop);
  const remainingToTargetCop = Math.max(0, weeklyTargetCop - earnedThisWeekCop);
  const dailyRequiredRemainingCop = Math.round(remainingToTargetCop / daysRemaining);

  const expectedPaceRatio = daysElapsed / 7;
  const actualRatio = weeklyTargetCop > 0 ? earnedThisWeekCop / weeklyTargetCop : 1;

  let status: WeeklyProjection['status'] = 'EN_CAMINO';
  let statusLabel = 'En camino';

  if (earnedThisWeekCop >= weeklyTargetCop || actualRatio >= expectedPaceRatio + 0.08) {
    status = 'EN_SUPERAVIT';
    statusLabel = 'Vas bien (Sobre meta)';
  } else if (actualRatio < expectedPaceRatio - 0.15) {
    status = 'EN_DEFICIT';
    statusLabel = 'Vas atrasado (Déficit semanal)';
  } else {
    status = 'EN_CAMINO';
    statusLabel = 'En ritmo (Ajustado)';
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

  // Strict full-tank to full-tank efficiency calculation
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
    linkedFundId?: string;
    linkedShiftId?: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) {
    return { state };
  }

  const amount = Math.round(input.amountCop);
  if (amount <= 0 && input.type !== 'AJUSTE') {
    return { state, error: 'El importe debe ser mayor a $0.' };
  }
  if (input.type === 'AJUSTE' && amount === 0) {
    return { state, error: 'El ajuste no puede ser $0.' };
  }

  const account = state.accounts.find((a) => a.id === input.accountId);
  if (!account) return { state, error: 'Cuenta origen no válida.' };

  if (input.type === 'TRANSFERENCIA') {
    if (!input.toAccountId || input.toAccountId === input.accountId) {
      return { state, error: 'Selecciona una cuenta destino diferente.' };
    }
    const dest = state.accounts.find((a) => a.id === input.toAccountId);
    if (!dest) return { state, error: 'Cuenta destino no válida.' };
  }

  let fundEntries = [...state.fundEntries];
  if (input.type === 'GASTO') {
    if (input.linkedFundId) {
      const fund = state.funds.find((f) => f.id === input.linkedFundId && f.accountId === account.id);
      if (!fund) return { state, error: 'El fondo seleccionado no pertenece a la cuenta pagadora.' };
      const fundBal = computeFundBalance(fund.id, state);
      if (amount > fundBal) {
        return { state, error: `El fondo "${fund.name}" solo tiene ${formatCOP(fundBal)} disponibles.` };
      }
    } else if (account.usageType !== 'PLATAFORMA') {
      const unassigned = computeAccountUnassignedCop(account, state);
      if (amount > unassigned && computeAccountAllocatedCop(account.id, state) > 0) {
        return {
          state,
          error: `Saldo libre insuficiente (${formatCOP(unassigned)}). Parte del saldo está protegido en fondos/reservas.`,
        };
      }
    }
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
    linkedFundId: input.linkedFundId,
    linkedShiftId:
      input.linkedShiftId || (activeShift && input.origin !== 'LIQUIDACION' ? activeShift.id : undefined),
    voided: false,
    editHistory: [],
  };

  if (input.type === 'GASTO' && input.linkedFundId) {
    fundEntries.push({
      id: uid('fe'),
      fundId: input.linkedFundId,
      accountId: account.id,
      type: 'CONSUMO',
      amountCop: amount,
      dateIso,
      note: `Gasto: ${newMovement.concept}`,
      linkedMovementId: movementId,
    });
  }

  return {
    state: {
      ...state,
      movements: [newMovement, ...state.movements],
      fundEntries,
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
  if (!updates.reason.trim()) return { state, error: 'Indica el motivo de la edición.' };
  const amount = Math.round(updates.amountCop);
  if (amount <= 0 && existing.type !== 'AJUSTE') {
    return { state, error: 'El importe debe ser mayor a $0.' };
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

  // Sync linked vehicle / debt / commitment amount if applicable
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

  // Reverse fund entry if linked
  let fundEntries = [...state.fundEntries];
  const linkedFundConsumption = fundEntries.find(
    (fe) => fe.linkedMovementId === movementId && fe.type === 'CONSUMO'
  );
  if (linkedFundConsumption) {
    fundEntries.push({
      id: uid('fe'),
      fundId: linkedFundConsumption.fundId,
      accountId: linkedFundConsumption.accountId,
      type: 'REVERSION',
      amountCop: linkedFundConsumption.amountCop,
      dateIso: nowIso,
      note: `Anulación: ${reason.trim()}`,
      linkedMovementId: movementId,
    });
  }

  // Reverse debt payment & restore remaining debt balance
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
  const uberSettlements = state.uberSettlements.map((us) =>
    us.movementId === movementId ? { ...us, status: 'ANULADA' as const } : us
  );

  return {
    state: {
      ...state,
      movements,
      fundEntries,
      debts,
      debtPayments,
      commitmentPayments,
      fuelLogs,
      maintenanceLogs,
      uberPasses,
      uberSettlements,
    },
  };
}

export function allocateOrReleaseFund(
  state: FinanceState,
  input: {
    fundId: string;
    type: 'ASIGNACION' | 'LIBERACION';
    amountCop: number;
    note?: string;
  }
): ActionResult {
  const fund = state.funds.find((f) => f.id === input.fundId);
  if (!fund) return { state, error: 'Fondo no encontrado.' };
  const account = state.accounts.find((a) => a.id === fund.accountId);
  if (!account) return { state, error: 'Cuenta asociada no encontrada.' };

  if (account.usageType === 'PLATAFORMA' || account.usageType === 'RESTRINGIDO') {
    return { state, error: 'Las cuentas de plataforma o restringidas no admiten asignaciones.' };
  }

  const amount = Math.round(input.amountCop);
  if (amount <= 0) return { state, error: 'El importe debe ser mayor a $0.' };

  if (input.type === 'ASIGNACION') {
    const unassigned = computeAccountUnassignedCop(account, state);
    if (amount > unassigned) {
      return { state, error: `Solo hay ${formatCOP(unassigned)} sin asignar en ${account.name}.` };
    }
  } else {
    const fundBal = computeFundBalance(fund.id, state);
    if (amount > fundBal) {
      return { state, error: `El fondo solo tiene ${formatCOP(fundBal)} disponibles para liberar.` };
    }
  }

  return {
    state: {
      ...state,
      fundEntries: [
        ...state.fundEntries,
        {
          id: uid('fe'),
          fundId: fund.id,
          accountId: account.id,
          type: input.type,
          amountCop: amount,
          dateIso: new Date().toISOString(),
          note: (input.note || (input.type === 'ASIGNACION' ? 'Asignación manual' : 'Liberación manual')).trim(),
        },
      ],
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

  // Prevent overlapping active Pass
  const overlap = state.uberPasses.find(
    (p) =>
      !p.voided &&
      new Date(p.purchasedAt).getTime() <= expiresAt.getTime() &&
      new Date(p.expiresAt).getTime() > purchasedAt.getTime()
  );
  if (overlap) {
    return {
      state,
      error: `Ya existe un Uber Pass vigente hasta ${new Date(overlap.expiresAt).toLocaleString('es-CO')}.`,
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
    category: 'Plataforma / Uber Pass',
    concept: `Uber Pass ${input.modalityHours}h`,
    notes: 'Débito en billetera Uber (no duplica en cierre)',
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

export function registerUberSettlement(
  state: FinanceState,
  input: {
    idempotencyKey: string;
    periodLabel: string;
    expectedCop: number;
    receivedCop: number;
    feeCop?: number;
    fromAccountId: string;
    toAccountId: string;
    notes?: string;
  }
): ActionResult {
  if (state.usedIdempotencyKeys.includes(input.idempotencyKey)) return { state };

  const received = Math.round(input.receivedCop);
  const expected = Math.round(input.expectedCop);
  const fee = Math.round(input.feeCop || 0);

  if (received <= 0) {
    return { state, error: 'El importe recibido de la liquidación debe ser mayor a $0.' };
  }
  const fromAcc = state.accounts.find((a) => a.id === input.fromAccountId);
  const toAcc = state.accounts.find((a) => a.id === input.toAccountId);
  if (!fromAcc) return { state, error: 'Billetera Uber origen no válida.' };
  if (!toAcc || toAcc.id === fromAcc.id) {
    return { state, error: 'Selecciona una cuenta destino real válida (ej. Nequi).' };
  }

  const uberBalance = computeAccountBalance(fromAcc, state.movements);
  if (received + fee > uberBalance) {
    return {
      state,
      error: `Saldo insuficiente en ${fromAcc.name} (${formatCOP(uberBalance)}) para liquidar ${formatCOP(received + fee)}.`,
    };
  }

  // Prevent duplicate identical settlement on same period
  const dup = state.uberSettlements.find(
    (s) =>
      s.status === 'RECIBIDA' &&
      s.periodLabel.trim().toLowerCase() === input.periodLabel.trim().toLowerCase() &&
      s.receivedCop === received
  );
  if (dup) {
    return { state, error: 'Ya existe una liquidación registrada con el mismo periodo e importe.' };
  }

  const nowIso = new Date().toISOString();
  const movId = uid('mov');
  const settlementId = uid('set');

  const transferMov: Movement = {
    id: movId,
    idempotencyKey: input.idempotencyKey,
    type: 'TRANSFERENCIA',
    amountCop: received,
    accountId: fromAcc.id,
    toAccountId: toAcc.id,
    dateIso: nowIso,
    category: 'Liquidación Uber',
    concept: `Liquidación Uber (${input.periodLabel.trim() || 'Periodo'})`,
    notes: (input.notes || 'Transferencia desde plataforma a cuenta propia (sin duplicar ingreso)').trim(),
    origin: 'LIQUIDACION',
    linkedSettlementId: settlementId,
    voided: false,
    editHistory: [],
  };

  const movementsToAdd: Movement[] = [transferMov];
  let feeMovId: string | undefined;

  if (fee > 0) {
    feeMovId = uid('mov');
    movementsToAdd.push({
      id: feeMovId,
      idempotencyKey: `${input.idempotencyKey}_fee`,
      type: 'GASTO',
      amountCop: fee,
      accountId: fromAcc.id,
      dateIso: nowIso,
      category: 'Comisión retiro',
      concept: `Comisión retiro Uber (${input.periodLabel.trim() || 'Periodo'})`,
      notes: 'Comisión cobrada por plataforma',
      origin: 'LIQUIDACION',
      linkedSettlementId: settlementId,
      voided: false,
      editHistory: [],
    });
  }

  return {
    state: {
      ...state,
      movements: [...movementsToAdd, ...state.movements],
      uberSettlements: [
        {
          id: settlementId,
          idempotencyKey: input.idempotencyKey,
          periodLabel: input.periodLabel.trim() || 'Liquidación',
          expectedCop: expected > 0 ? expected : received,
          receivedCop: received,
          feeCop: fee,
          fromAccountId: fromAcc.id,
          toAccountId: toAcc.id,
          dateIso: nowIso,
          status: 'RECIBIDA',
          movementId: movId,
          feeMovementId: feeMovId,
          notes: (input.notes || '').trim(),
        },
        ...state.uberSettlements,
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
  if (!shift) return { state, error: 'Jornada no encontrada.' };
  if (shift.status === 'CERRADA') return { state, error: 'La jornada ya fue cerrada.' };

  const startMs = new Date(shift.startedAt).getTime();
  const endMs = new Date(input.endedAtIso).getTime();
  const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));

  const gross = Math.max(0, Math.round(input.grossProductionCop));

  // Platform costs linked to this shift (e.g., Pass bought during this shift)
  const platformCostCop = state.uberPasses
    .filter((p) => !p.voided && p.linkedShiftId === shift.id)
    .reduce((sum, p) => sum + p.amountCop, 0);

  const netProductionCop = Math.max(0, gross - platformCostCop);

  const newMovements: Movement[] = [];
  const newReconRecords = [...state.reconciliations];
  const accountReconciliations: ShiftAccountReconciliation[] = [];
  let localizedCop = 0;

  for (const item of input.observedBalances) {
    const account = state.accounts.find((a) => a.id === item.accountId);
    if (!account) continue;
    const bookBalanceCop = computeAccountBalance(account, state.movements, input.endedAtIso);
    const observedBalanceCop = Math.round(item.observedCop);
    const differenceCop = observedBalanceCop - bookBalanceCop;

    let recognizedAsIncomeCop = 0;
    let recognitionMovementId: string | undefined;

    if (differenceCop > 0 && item.confirmPositiveAsIncome) {
      const idemKey = `shift_recon_${shift.id}_${account.id}`;
      if (!state.usedIdempotencyKeys.includes(idemKey)) {
        recognitionMovementId = uid('mov');
        recognizedAsIncomeCop = differenceCop;
        newMovements.push({
          id: recognitionMovementId,
          idempotencyKey: idemKey,
          type: 'INGRESO',
          amountCop: differenceCop,
          accountId: account.id,
          dateIso: input.endedAtIso,
          category: 'Producción Trabajo / Uber',
          concept: `Producción localizada (${account.name})`,
          notes: `Confirmada en cierre de jornada (${new Date(shift.startedAt).toLocaleDateString('es-CO')})`,
          origin: 'TRABAJO',
          linkedShiftId: shift.id,
          voided: false,
          editHistory: [],
        });
      }
    }

    if (differenceCop > 0) {
      localizedCop += differenceCop;
    }

    accountReconciliations.push({
      accountId: account.id,
      accountName: account.name,
      bookBalanceCop,
      observedBalanceCop,
      differenceCop,
      recognizedAsIncomeCop,
      recognitionMovementId,
    });

    newReconRecords.unshift({
      id: uid('rec'),
      accountId: account.id,
      cutoffIso: input.endedAtIso,
      bookBalanceCop,
      observedBalanceCop,
      differenceCop,
      source: 'JORNADA',
      notes: `Cierre de jornada · ${differenceCop >= 0 ? 'Diferencia positiva' : 'Faltante pendiente'}`,
    });
  }

  // Also add any explicit extra income already linked to the shift during the shift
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
  if (!vehicle) return { state, error: 'Vehículo no encontrado.' };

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
  if (!vehicle) return { state, error: 'Vehículo no encontrado.' };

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
  if (!debt) return { state, error: 'Obligación no encontrada.' };

  const capital = Math.max(0, Math.round(input.capitalCop));
  const interest = Math.max(0, Math.round(input.interestCop || 0));
  const fees = Math.max(0, Math.round(input.feesCop || 0));
  const total = capital + interest + fees;

  if (total <= 0) return { state, error: 'El pago total debe ser mayor a $0.' };
  if (capital > debt.remainingBalanceCop) {
    return {
      state,
      error: `El abono a capital (${formatCOP(capital)}) supera el saldo pendiente (${formatCOP(debt.remainingBalanceCop)}).`,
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
    concept: `Pago ${debt.name}`,
    notes: `Capital ${formatCOP(capital)}${interest > 0 ? ` · Interés ${formatCOP(interest)}` : ''}${fees > 0 ? ` · Cargos ${formatCOP(fees)}` : ''}`,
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
  if (!comm) return { state, error: 'Compromiso no encontrado.' };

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
    concept: `Pago compromiso: ${comm.name}`,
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

export function createEmptyState(theme: FinanceState['theme'] = 'verde'): FinanceState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    theme,
    weeklyConfig: {
      weeklyWorkGoalCop: 750000,
      weeklySavingsGoalCop: 100000,
      workDaysPerWeek: 6,
    },
    institutions: [
      { id: 'inst_nequi', name: 'Nequi', type: 'fintech' },
      { id: 'inst_nu', name: 'Nu Colombia', type: 'fintech' },
      { id: 'inst_caja', name: 'Caja Física', type: 'caja_fisica' },
      { id: 'inst_uber', name: 'Uber', type: 'plataforma' },
    ],
    products: [
      { id: 'prod_nequi', institutionId: 'inst_nequi', name: 'Depósito Nequi', type: 'deposito_bajo_monto' },
      { id: 'prod_nu', institutionId: 'inst_nu', name: 'Cuenta Nu', type: 'cuenta_ahorros' },
      { id: 'prod_efec', institutionId: 'inst_caja', name: 'Efectivo', type: 'efectivo' },
      { id: 'prod_uber', institutionId: 'inst_uber', name: 'Billetera Uber', type: 'billetera_plataforma' },
    ],
    accounts: [
      {
        id: 'acc_nequi',
        productId: 'prod_nequi',
        name: 'Nequi Principal',
        componentType: 'SALDO_PRINCIPAL',
        usageType: 'DISPONIBLE',
        openingBalanceCop: 0,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'acc_nu',
        productId: 'prod_nu',
        name: 'Nu Cajita Ahorro',
        componentType: 'CAJITA_REAL',
        usageType: 'AHORRO',
        openingBalanceCop: 0,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'acc_efectivo',
        productId: 'prod_efec',
        name: 'Billetera Efectivo',
        componentType: 'EFECTIVO_BILLETERA',
        usageType: 'OPERATIVO',
        openingBalanceCop: 0,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'acc_uber',
        productId: 'prod_uber',
        name: 'Billetera Uber',
        componentType: 'SALDO_PLATAFORMA',
        usageType: 'PLATAFORMA',
        openingBalanceCop: 0,
        createdAt: new Date().toISOString(),
      },
    ],
    funds: [],
    fundEntries: [],
    movements: [],
    uberPasses: [],
    workShifts: [],
    uberSettlements: [],
    reconciliations: [],
    vehicles: [
      {
        id: 'veh_nkd',
        name: 'AKT NKD 125',
        type: 'moto',
        brandModel: 'AKT NKD 125',
        displacementCc: 125,
        plate: 'POR DEFINIR',
        fuelType: 'Gasolina Corriente',
        tankCapacityLiters: 10,
        odometerKm: 0,
      },
    ],
    fuelLogs: [],
    maintenanceLogs: [],
    maintenanceRules: [
      {
        id: 'mr_aceite',
        vehicleId: 'veh_nkd',
        concept: 'aceite',
        label: 'Cambio de aceite motor',
        intervalKm: 2500,
        intervalDays: 45,
        approxCostCop: 38000,
      },
      {
        id: 'mr_arrastre',
        vehicleId: 'veh_nkd',
        concept: 'kit_arrastre',
        label: 'Kit de arrastre',
        intervalKm: 12000,
        approxCostCop: 145000,
      },
      {
        id: 'mr_frenos',
        vehicleId: 'veh_nkd',
        concept: 'pastillas',
        label: 'Pastillas / bandas de freno',
        intervalKm: 6000,
        approxCostCop: 45000,
      },
    ],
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
  base.accounts = [
    {
      id: 'acc_nequi',
      productId: 'prod_nequi',
      name: 'Nequi Principal',
      componentType: 'SALDO_PRINCIPAL',
      usageType: 'DISPONIBLE',
      openingBalanceCop: 180000,
      createdAt: isoDay(-10),
    },
    {
      id: 'acc_nu',
      productId: 'prod_nu',
      name: 'Nu Cajita Ahorro',
      componentType: 'CAJITA_REAL',
      usageType: 'AHORRO',
      openingBalanceCop: 350000,
      createdAt: isoDay(-10),
    },
    {
      id: 'acc_efectivo',
      productId: 'prod_efec',
      name: 'Billetera Efectivo',
      componentType: 'EFECTIVO_BILLETERA',
      usageType: 'OPERATIVO',
      openingBalanceCop: 45000,
      createdAt: isoDay(-10),
    },
    {
      id: 'acc_uber',
      productId: 'prod_uber',
      name: 'Billetera Uber',
      componentType: 'SALDO_PLATAFORMA',
      usageType: 'PLATAFORMA',
      openingBalanceCop: 62000,
      createdAt: isoDay(-10),
    },
  ];

  base.funds = [
    {
      id: 'fund_moto',
      accountId: 'acc_nequi',
      name: 'Mantenimiento NKD',
      category: 'RESERVA',
      targetAmountCop: 150000,
      createdAt: isoDay(-8),
    },
    {
      id: 'fund_soat',
      accountId: 'acc_nu',
      name: 'SOAT y Tecnomecánica',
      category: 'AHORRO',
      targetAmountCop: 600000,
      createdAt: isoDay(-8),
    },
  ];

  base.fundEntries = [
    {
      id: 'fe_1',
      fundId: 'fund_moto',
      accountId: 'acc_nequi',
      type: 'ASIGNACION',
      amountCop: 80000,
      dateIso: isoDay(-5),
      note: 'Reserva inicial para servicio moto',
    },
    {
      id: 'fe_2',
      fundId: 'fund_soat',
      accountId: 'acc_nu',
      type: 'ASIGNACION',
      amountCop: 220000,
      dateIso: isoDay(-5),
      note: 'Ahorro SOAT anual',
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
      intervalDays: 45,
      lastKm: 16800,
      lastDateIso: isoDay(-22),
      approxCostCop: 38000,
    },
    {
      id: 'mr_arrastre',
      vehicleId: 'veh_nkd',
      concept: 'kit_arrastre',
      label: 'Kit de arrastre',
      intervalKm: 12000,
      lastKm: 12000,
      lastDateIso: isoDay(-90),
      approxCostCop: 145000,
    },
    {
      id: 'mr_frenos',
      vehicleId: 'veh_nkd',
      concept: 'pastillas',
      label: 'Pastillas / bandas de freno',
      intervalKm: 6000,
      lastKm: 15500,
      lastDateIso: isoDay(-40),
      approxCostCop: 45000,
    },
  ];

  base.movements = [
    {
      id: 'mov_demo_1',
      idempotencyKey: 'demo_1',
      type: 'INGRESO',
      amountCop: 138000,
      accountId: 'acc_efectivo',
      dateIso: isoDay(0, 19),
      category: 'Producción Trabajo / Uber',
      concept: 'Jornada Lunes · Efectivo y Nequi',
      notes: 'Cierre de jornada conciliado',
      origin: 'TRABAJO',
      voided: false,
      editHistory: [],
    },
    {
      id: 'mov_demo_2',
      idempotencyKey: 'demo_2',
      type: 'GASTO',
      amountCop: 22000,
      accountId: 'acc_efectivo',
      dateIso: isoDay(0, 14),
      category: 'Combustible Moto',
      concept: 'Tanqueo AKT NKD 125',
      notes: 'Tanque lleno · 18210 km',
      origin: 'VEHICULO',
      linkedVehicleRecordId: 'fuel_demo_1',
      voided: false,
      editHistory: [],
    },
    {
      id: 'mov_demo_3',
      idempotencyKey: 'demo_3',
      type: 'INGRESO',
      amountCop: 145000,
      accountId: 'acc_nequi',
      dateIso: isoDay(1, 20),
      category: 'Producción Trabajo / Uber',
      concept: 'Jornada Martes · Producción localizada',
      notes: 'Conciliado',
      origin: 'TRABAJO',
      voided: false,
      editHistory: [],
    },
    {
      id: 'mov_demo_4',
      idempotencyKey: 'demo_4',
      type: 'GASTO',
      amountCop: 21500,
      accountId: 'acc_nequi',
      dateIso: isoDay(2, 11),
      category: 'Combustible Moto',
      concept: 'Tanqueo AKT NKD 125',
      notes: 'Tanque lleno · 18420 km',
      origin: 'VEHICULO',
      linkedVehicleRecordId: 'fuel_demo_2',
      voided: false,
      editHistory: [],
    },
  ];

  base.fuelLogs = [
    {
      id: 'fuel_demo_2',
      idempotencyKey: 'demo_4',
      vehicleId: 'veh_nkd',
      dateIso: isoDay(2, 11),
      amountCop: 21500,
      unit: 'galones',
      volumeInput: 1.4,
      litersNormalized: 5.3,
      odometerKm: 18420,
      isFullTank: true,
      accountId: 'acc_nequi',
      movementId: 'mov_demo_4',
      voided: false,
      notes: 'Corriente Terpel',
    },
    {
      id: 'fuel_demo_1',
      idempotencyKey: 'demo_2',
      vehicleId: 'veh_nkd',
      dateIso: isoDay(0, 14),
      amountCop: 22000,
      unit: 'galones',
      volumeInput: 1.45,
      litersNormalized: 5.49,
      odometerKm: 18210,
      isFullTank: true,
      accountId: 'acc_efectivo',
      movementId: 'mov_demo_2',
      voided: false,
      notes: 'Tanque lleno inicial',
    },
  ];

  const inThreeDays = new Date(now);
  inThreeDays.setDate(now.getDate() + 3);
  const inFiveDays = new Date(now);
  inFiveDays.setDate(now.getDate() + 5);

  base.debts = [
    {
      id: 'debt_moto',
      name: 'Cuota Moto NKD',
      type: 'credito_consumo',
      creditor: 'Financiera / Banco',
      originalCapitalCop: 3200000,
      remainingBalanceCop: 1450000,
      interestRatePct: 1.8,
      minimumPaymentCop: 210000,
      dueDateIso: inThreeDays.toISOString(),
      status: 'PROXIMO',
      notes: 'Pago mensual los 20 de cada mes',
      createdAt: isoDay(-30),
    },
    {
      id: 'debt_persona',
      name: 'Préstamo familiar',
      type: 'deuda_personal',
      creditor: 'Carlos M.',
      originalCapitalCop: 400000,
      remainingBalanceCop: 200000,
      minimumPaymentCop: 100000,
      dueDateIso: isoDay(12),
      status: 'AL_DIA',
      notes: 'Sin intereses',
      createdAt: isoDay(-20),
    },
  ];

  base.commitments = [
    {
      id: 'comm_datos',
      name: 'Plan móvil / Datos trabajo',
      expectedAmountCop: 45000,
      frequency: 'mensual',
      nextDueDateIso: inFiveDays.toISOString(),
      category: 'Servicios',
      status: 'ACTIVO',
      notes: 'Indispensable para Uber/mapas',
    },
    {
      id: 'comm_arriendo',
      name: 'Habitación / Arriendo',
      expectedAmountCop: 420000,
      frequency: 'mensual',
      nextDueDateIso: isoDay(10),
      category: 'Vivienda',
      status: 'ACTIVO',
      notes: 'Pago mensual',
    },
  ];

  return base;
}
