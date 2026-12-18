export type ThemeId = 'verde' | 'azul' | 'rojo' | 'monocromo';

export type RealProductKind =
  | 'billetera_digital'
  | 'cuenta_ahorros'
  | 'cajita_rentable'
  | 'efectivo'
  | 'tarjeta_credito'
  | 'cdt'
  | 'plataforma';

export type ProductMoneyCategory = 'LIBRE' | 'APARTADO' | 'AHORRO' | 'PLATAFORMA' | 'PASIVO';

export interface FinancialProduct {
  id: string;
  name: string;
  institution: string;
  kind: RealProductKind;
  category: ProductMoneyCategory;
  openingBalanceCop: number; // For tarjeta_credito, this is initial debt used (>= 0)
  annualYieldPct?: number; // e.g. 12 for 12% E.A.
  creditLimitCop?: number; // Only for tarjeta_credito
  cutoffDay?: number; // Day of month (1-31) for tarjeta_credito
  dueDay?: number; // Payment due day (1-31) for tarjeta_credito
  linkedSettlementProductId?: string; // For plataforma (Uber -> Nequi)
  notes?: string;
  createdAt: string;
}

export type MovementType = 'INGRESO' | 'GASTO' | 'TRANSFERENCIA' | 'AJUSTE';

export type MovementOrigin =
  | 'MANUAL'
  | 'TRABAJO'
  | 'VEHICULO'
  | 'DEUDA'
  | 'COMPROMISO'
  | 'CONCILIACION'
  | 'LIQUIDACION';

export interface MovementEditSnapshot {
  editedAt: string;
  reason: string;
  previous: {
    type: MovementType;
    amountCop: number;
    accountId: string;
    toAccountId?: string;
    dateIso: string;
    category: string;
    concept: string;
    notes: string;
  };
}

export interface Movement {
  id: string;
  idempotencyKey: string;
  type: MovementType;
  amountCop: number;
  accountId: string;
  toAccountId?: string;
  dateIso: string;
  category: string;
  concept: string;
  notes: string;
  origin: MovementOrigin;
  linkedShiftId?: string;
  linkedVehicleRecordId?: string;
  linkedDebtId?: string;
  linkedCommitmentId?: string;
  linkedTransitId?: string;
  voided: boolean;
  voidedAt?: string;
  voidReason?: string;
  editHistory: MovementEditSnapshot[];
}

export interface UberInTransit {
  id: string;
  idempotencyKey: string;
  fromProductId: string;
  toProductId: string;
  amountCop: number;
  cutoffDateIso: string;
  expectedArrivalLabel: string;
  status: 'EN_TRANSITO' | 'CONFIRMADO' | 'ANULADO';
  confirmedAtIso?: string;
  receivedAmountCop?: number;
  outgoingMovementId: string;
  incomingMovementId?: string;
  notes: string;
}

export interface UberPass {
  id: string;
  idempotencyKey: string;
  modalityHours: 24 | 72;
  amountCop: number;
  purchasedAt: string;
  expiresAt: string;
  accountId: string;
  linkedShiftId?: string;
  movementId: string;
  voided: boolean;
}

export interface ShiftAccountReconciliation {
  accountId: string;
  accountName: string;
  bookBalanceCop: number;
  observedBalanceCop: number;
  differenceCop: number;
  recognizedAsIncomeCop: number;
  recognitionMovementId?: string;
}

export interface WorkShift {
  id: string;
  status: 'ABIERTA' | 'CERRADA';
  startedAt: string;
  endedAt?: string;
  durationMinutes?: number;
  grossProductionCop: number;
  platformCostCop: number;
  netProductionCop: number;
  localizedCop: number;
  pendingCop: number;
  surplusCop: number;
  notes: string;
  accountReconciliations: ShiftAccountReconciliation[];
}

export interface ReconciliationRecord {
  id: string;
  accountId: string;
  cutoffIso: string;
  bookBalanceCop: number;
  observedBalanceCop: number;
  differenceCop: number;
  source: 'EFECTIVO_CONTEO' | 'JORNADA' | 'MANUAL';
  notes: string;
  denominations?: Record<string, number>;
}

export type MaintenanceConcept =
  | 'aceite'
  | 'filtro_aire'
  | 'pastillas'
  | 'bandas'
  | 'kit_arrastre'
  | 'llantas'
  | 'bateria'
  | 'sistema_electrico'
  | 'regulador'
  | 'revision_general'
  | 'reparacion'
  | 'otros';

export interface Vehicle {
  id: string;
  name: string;
  type: 'moto' | 'carro';
  brandModel: string;
  displacementCc: number;
  plate: string;
  fuelType: string;
  tankCapacityLiters: number;
  odometerKm: number;
}

export interface FuelLog {
  id: string;
  idempotencyKey: string;
  vehicleId: string;
  dateIso: string;
  amountCop: number;
  unit: 'litros' | 'galones';
  volumeInput: number;
  litersNormalized: number;
  odometerKm?: number;
  isFullTank: boolean;
  accountId: string;
  movementId: string;
  voided: boolean;
  notes: string;
}

export interface MaintenanceLog {
  id: string;
  idempotencyKey: string;
  vehicleId: string;
  dateIso: string;
  concept: MaintenanceConcept;
  description: string;
  amountCop: number;
  odometerKm?: number;
  accountId: string;
  movementId: string;
  voided: boolean;
}

export interface MaintenanceRule {
  id: string;
  vehicleId: string;
  concept: MaintenanceConcept;
  label: string;
  intervalKm?: number;
  intervalDays?: number;
  lastKm?: number;
  lastDateIso?: string;
  approxCostCop?: number;
}

export type DebtType =
  | 'prestamo_personal'
  | 'tarjeta_credito'
  | 'deuda_personal'
  | 'compra_credito'
  | 'credito_consumo'
  | 'otra';

export interface Debt {
  id: string;
  name: string;
  type: DebtType;
  creditor: string;
  originalCapitalCop: number;
  remainingBalanceCop: number;
  interestRatePct?: number;
  minimumPaymentCop?: number;
  dueDateIso?: string;
  status: 'AL_DIA' | 'PROXIMO' | 'EN_MORA' | 'PAUSADO' | 'CANCELADO';
  notes: string;
  createdAt: string;
}

export interface DebtPayment {
  id: string;
  idempotencyKey: string;
  debtId: string;
  dateIso: string;
  accountId: string;
  capitalCop: number;
  interestCop: number;
  feesCop: number;
  totalCop: number;
  movementId: string;
  voided: boolean;
  notes: string;
}

export type RecurrenceFrequency =
  | 'diaria'
  | 'semanal'
  | 'quincenal'
  | 'mensual'
  | 'anual';

export interface Commitment {
  id: string;
  name: string;
  expectedAmountCop: number;
  frequency: RecurrenceFrequency;
  nextDueDateIso: string;
  category: string;
  status: 'ACTIVO' | 'PAUSADO';
  notes: string;
}

export interface CommitmentPayment {
  id: string;
  idempotencyKey: string;
  commitmentId: string;
  dueDateIso: string;
  paidAtIso: string;
  amountCop: number;
  accountId: string;
  movementId: string;
  voided: boolean;
}

export interface WeeklyProjectionConfig {
  weeklyWorkGoalCop: number;
  weeklySavingsGoalCop: number;
  workDaysPerWeek: number;
}

export interface FinanceState {
  schemaVersion: number;
  theme: ThemeId;
  weeklyConfig: WeeklyProjectionConfig;
  products: FinancialProduct[];
  movements: Movement[];
  uberInTransit: UberInTransit[];
  uberPasses: UberPass[];
  workShifts: WorkShift[];
  reconciliations: ReconciliationRecord[];
  vehicles: Vehicle[];
  fuelLogs: FuelLog[];
  maintenanceLogs: MaintenanceLog[];
  maintenanceRules: MaintenanceRule[];
  debts: Debt[];
  debtPayments: DebtPayment[];
  commitments: Commitment[];
  commitmentPayments: CommitmentPayment[];
  usedIdempotencyKeys: string[];
}

export interface BackupEnvelope {
  app: 'ControlFinanciero';
  schemaVersion: number;
  exportedAt: string;
  checksumSha256: string;
  payload: FinanceState;
}
