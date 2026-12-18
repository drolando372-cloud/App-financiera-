export type ThemeId = 'verde' | 'azul' | 'rojo' | 'monocromo';

export type InstitutionType =
  | 'banco'
  | 'fintech'
  | 'cooperativa'
  | 'plataforma'
  | 'caja_fisica'
  | 'persona'
  | 'empresa'
  | 'otra';

export type ProductType =
  | 'cuenta_ahorros'
  | 'deposito_bajo_monto'
  | 'efectivo'
  | 'billetera_plataforma'
  | 'cdt'
  | 'otro';

export type AccountUsageType =
  | 'DISPONIBLE'
  | 'AHORRO'
  | 'OPERATIVO'
  | 'RESERVA'
  | 'PLATAFORMA'
  | 'RESTRINGIDO';

export type ComponentType =
  | 'SALDO_PRINCIPAL'
  | 'CAJITA_REAL'
  | 'BOLSILLO_REAL'
  | 'EFECTIVO_BILLETERA'
  | 'EFECTIVO_MONEDAS'
  | 'EFECTIVO_CASA'
  | 'SALDO_PLATAFORMA'
  | 'CAPITAL_CDT'
  | 'OTRO_SALDO';

export interface Institution {
  id: string;
  name: string;
  type: InstitutionType;
}

export interface Product {
  id: string;
  institutionId: string;
  name: string;
  type: ProductType;
}

export interface Account {
  id: string;
  productId: string;
  name: string;
  componentType: ComponentType;
  usageType: AccountUsageType;
  openingBalanceCop: number;
  createdAt: string;
  archived?: boolean;
}

export type FundCategory = 'AHORRO' | 'OPERATIVO' | 'RESERVA';

export interface Fund {
  id: string;
  accountId: string;
  name: string;
  category: FundCategory;
  targetAmountCop?: number;
  createdAt: string;
}

export type FundEntryType = 'ASIGNACION' | 'LIBERACION' | 'CONSUMO' | 'REVERSION';

export interface FundEntry {
  id: string;
  fundId: string;
  accountId: string;
  type: FundEntryType;
  amountCop: number;
  dateIso: string;
  note: string;
  linkedMovementId?: string;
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
  linkedFundId?: string;
  linkedShiftId?: string;
  linkedVehicleRecordId?: string;
  linkedDebtId?: string;
  linkedCommitmentId?: string;
  linkedSettlementId?: string;
  voided: boolean;
  voidedAt?: string;
  voidReason?: string;
  editHistory: MovementEditSnapshot[];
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

export interface UberSettlement {
  id: string;
  idempotencyKey: string;
  periodLabel: string;
  expectedCop: number;
  receivedCop: number;
  feeCop: number;
  fromAccountId: string;
  toAccountId: string;
  dateIso: string;
  status: 'RECIBIDA' | 'ANULADA';
  movementId: string;
  feeMovementId?: string;
  notes: string;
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
  adjustmentMovementId?: string;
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
  institutions: Institution[];
  products: Product[];
  accounts: Account[];
  funds: Fund[];
  fundEntries: FundEntry[];
  movements: Movement[];
  uberPasses: UberPass[];
  workShifts: WorkShift[];
  uberSettlements: UberSettlement[];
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
