import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { FinanceState, MaintenanceConcept, MovementType } from '../types/finance';
import { computeAccountBalance, computeFundBalance, formatCOP, toIntCop, uid } from '../engine/accounting';

export type QuickActionKind = 'GASTO' | 'INGRESO' | 'TRANSFERENCIA' | 'DEUDA' | 'TANQUEO' | 'SERVICIO';

interface QuickActionSheetProps {
  open: boolean;
  initialKind?: QuickActionKind;
  state: FinanceState;
  onClose: () => void;
  onSubmitMovement: (payload: {
    idempotencyKey: string;
    type: MovementType;
    amountCop: number;
    accountId: string;
    toAccountId?: string;
    category: string;
    concept: string;
    notes?: string;
    linkedFundId?: string;
  }) => string | null;
  onSubmitFuel: (payload: {
    idempotencyKey: string;
    vehicleId: string;
    amountCop: number;
    unit: 'litros' | 'galones';
    volumeInput: number;
    odometerKm?: number;
    isFullTank: boolean;
    accountId: string;
    notes?: string;
  }) => string | null;
  onSubmitMaintenance: (payload: {
    idempotencyKey: string;
    vehicleId: string;
    concept: MaintenanceConcept;
    description: string;
    amountCop: number;
    odometerKm?: number;
    accountId: string;
  }) => string | null;
  onSubmitDebtPayment: (payload: {
    idempotencyKey: string;
    debtId: string;
    accountId: string;
    capitalCop: number;
    interestCop: number;
    feesCop: number;
    notes?: string;
  }) => string | null;
}

const ACTION_TABS: Array<{ id: QuickActionKind; label: string }> = [
  { id: 'GASTO', label: 'Gasto' },
  { id: 'INGRESO', label: 'Ingreso' },
  { id: 'TRANSFERENCIA', label: 'Transferir' },
  { id: 'TANQUEO', label: 'Tanqueo' },
  { id: 'SERVICIO', label: 'Servicio Moto' },
  { id: 'DEUDA', label: 'Pagar Deuda' },
];

export const QuickActionSheet: React.FC<QuickActionSheetProps> = ({
  open,
  initialKind = 'GASTO',
  state,
  onClose,
  onSubmitMovement,
  onSubmitFuel,
  onSubmitMaintenance,
  onSubmitDebtPayment,
}) => {
  const [kind, setKind] = useState<QuickActionKind>(initialKind);
  const [amountRaw, setAmountRaw] = useState('');
  const [accountId, setAccountId] = useState(() => state.accounts[0]?.id || '');
  const [toAccountId, setToAccountId] = useState(() => state.accounts[1]?.id || state.accounts[0]?.id || '');
  const [linkedFundId, setLinkedFundId] = useState('');
  const [category, setCategory] = useState('Alimentación / Diario');
  const [concept, setConcept] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Moto fields
  const [vehicleId, setVehicleId] = useState(() => state.vehicles[0]?.id || '');
  const [fuelUnit, setFuelUnit] = useState<'galones' | 'litros'>('galones');
  const [fuelVolume, setFuelVolume] = useState('');
  const [odometerRaw, setOdometerRaw] = useState('');
  const [isFullTank, setIsFullTank] = useState(true);
  const [maintConcept, setMaintConcept] = useState<MaintenanceConcept>('aceite');

  // Debt fields
  const activeDebts = useMemo(
    () => state.debts.filter((d) => d.status !== 'CANCELADO' && d.remainingBalanceCop > 0),
    [state.debts]
  );
  const [debtId, setDebtId] = useState(() => activeDebts[0]?.id || '');
  const [interestRaw, setInterestRaw] = useState('');
  const [feesRaw, setFeesRaw] = useState('');

  React.useEffect(() => {
    if (open) {
      setKind(initialKind);
      setError(null);
      if (!accountId && state.accounts[0]) setAccountId(state.accounts[0].id);
      if (!vehicleId && state.vehicles[0]) setVehicleId(state.vehicles[0].id);
      if (!debtId && activeDebts[0]) setDebtId(activeDebts[0].id);
    }
  }, [open, initialKind, state.accounts, state.vehicles, activeDebts, accountId, vehicleId, debtId]);

  const activeShift = state.workShifts.find((s) => s.status === 'ABIERTA');
  const fundsForAccount = state.funds.filter((f) => f.accountId === accountId);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const idempotencyKey = uid('qa');
    const amountCop = toIntCop(amountRaw);

    let err: string | null = null;
    if (kind === 'GASTO' || kind === 'INGRESO' || kind === 'TRANSFERENCIA') {
      err = onSubmitMovement({
        idempotencyKey,
        type: kind,
        amountCop,
        accountId,
        toAccountId: kind === 'TRANSFERENCIA' ? toAccountId : undefined,
        category:
          kind === 'TRANSFERENCIA'
            ? 'Transferencia entre cuentas'
            : kind === 'INGRESO'
              ? category || 'Ingreso general'
              : category || 'Gasto general',
        concept:
          concept.trim() ||
          (kind === 'TRANSFERENCIA' ? 'Movimiento entre cuentas propias' : category || kind.toLowerCase()),
        notes,
        linkedFundId: kind === 'GASTO' && linkedFundId ? linkedFundId : undefined,
      });
    } else if (kind === 'TANQUEO') {
      err = onSubmitFuel({
        idempotencyKey,
        vehicleId,
        amountCop,
        unit: fuelUnit,
        volumeInput: Number.parseFloat(fuelVolume) || 0,
        odometerKm: odometerRaw ? toIntCop(odometerRaw) : undefined,
        isFullTank,
        accountId,
        notes,
      });
    } else if (kind === 'SERVICIO') {
      err = onSubmitMaintenance({
        idempotencyKey,
        vehicleId,
        concept: maintConcept,
        description: concept.trim() || maintConcept.replace('_', ' '),
        amountCop,
        odometerKm: odometerRaw ? toIntCop(odometerRaw) : undefined,
        accountId,
      });
    } else if (kind === 'DEUDA') {
      err = onSubmitDebtPayment({
        idempotencyKey,
        debtId,
        accountId,
        capitalCop: amountCop,
        interestCop: toIntCop(interestRaw),
        feesCop: toIntCop(feesRaw),
        notes,
      });
    }

    if (err) {
      setError(err);
      return;
    }

    setAmountRaw('');
    setConcept('');
    setNotes('');
    setFuelVolume('');
    setOdometerRaw('');
    setInterestRaw('');
    setFeesRaw('');
    setLinkedFundId('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Registrar operación"
    >
      <div className="cf-surface w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--cf-border)]">
          <div>
            <h2 className="text-base font-semibold">Registrar operación</h2>
            {activeShift && (
              <p className="text-xs text-[var(--cf-accent)] mt-0.5">
                Jornada activa abierta · se vinculará automáticamente si aplica
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/5 text-[var(--cf-text-muted)]"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 border-b border-[var(--cf-border)] overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {ACTION_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setKind(tab.id);
                  setError(null);
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  kind === tab.id
                    ? 'cf-btn-primary'
                    : 'bg-white/5 text-[var(--cf-text-muted)] hover:text-[var(--cf-text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-medium">
              {error}
            </div>
          )}

          {kind === 'DEUDA' && activeDebts.length === 0 ? (
            <div className="p-4 rounded-lg bg-white/5 text-sm text-[var(--cf-text-muted)]">
              No tienes deudas pendientes registradas. Crea una obligación en la pestaña Deudas y Fijos.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                  {kind === 'DEUDA' ? 'Abono a capital (COP)' : 'Valor en COP'}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={kind === 'DEUDA' ? 0 : 1}
                  required
                  value={amountRaw}
                  onChange={(e) => setAmountRaw(e.target.value)}
                  placeholder="Ej: 25000"
                  className="cf-input w-full min-h-[44px] px-3.5 rounded-lg font-mono-num text-lg font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                    {kind === 'INGRESO'
                      ? 'Cuenta que recibe'
                      : kind === 'TRANSFERENCIA'
                        ? 'Desde la cuenta'
                        : 'Cuenta que paga'}
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => {
                      setAccountId(e.target.value);
                      setLinkedFundId('');
                    }}
                    className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                  >
                    {state.accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({formatCOP(computeAccountBalance(acc, state.movements))})
                      </option>
                    ))}
                  </select>
                </div>

                {kind === 'TRANSFERENCIA' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                      Hacia la cuenta
                    </label>
                    <select
                      value={toAccountId}
                      onChange={(e) => setToAccountId(e.target.value)}
                      className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                    >
                      {state.accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({formatCOP(computeAccountBalance(acc, state.movements))})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {kind === 'GASTO' && fundsForAccount.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                      Usar fondo / bolsillo (opcional)
                    </label>
                    <select
                      value={linkedFundId}
                      onChange={(e) => setLinkedFundId(e.target.value)}
                      className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                    >
                      <option value="">Saldo libre sin fondo</option>
                      {fundsForAccount.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({formatCOP(computeFundBalance(f.id, state))})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(kind === 'GASTO' || kind === 'INGRESO') && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                      Categoría
                    </label>
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder={kind === 'INGRESO' ? 'Ej: Trabajo, Propina' : 'Ej: Comida, Peaje'}
                      className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                    />
                  </div>
                )}
              </div>

              {(kind === 'TANQUEO' || kind === 'SERVICIO') && (
                <div className="space-y-3 pt-1 border-t border-[var(--cf-border)]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                        Vehículo
                      </label>
                      <select
                        value={vehicleId}
                        onChange={(e) => setVehicleId(e.target.value)}
                        className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                      >
                        {state.vehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({v.odometerKm.toLocaleString('es-CO')} km)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                        Kilometraje actual (km)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={odometerRaw}
                        onChange={(e) => setOdometerRaw(e.target.value)}
                        placeholder="Ej: 18590"
                        className="cf-input w-full min-h-[44px] px-3 rounded-lg font-mono-num text-sm"
                      />
                    </div>
                  </div>

                  {kind === 'TANQUEO' && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                          Cantidad
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={fuelVolume}
                          onChange={(e) => setFuelVolume(e.target.value)}
                          placeholder="Ej: 1.5"
                          className="cf-input w-full min-h-[44px] px-3 rounded-lg font-mono-num text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                          Unidad
                        </label>
                        <select
                          value={fuelUnit}
                          onChange={(e) => setFuelUnit(e.target.value as 'galones' | 'litros')}
                          className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                        >
                          <option value="galones">Galones</option>
                          <option value="litros">Litros</option>
                        </select>
                      </div>
                      <label className="col-span-2 sm:col-span-1 flex items-center gap-2 min-h-[44px] text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isFullTank}
                          onChange={(e) => setIsFullTank(e.target.checked)}
                          className="w-4 h-4 accent-[var(--cf-accent)]"
                        />
                        <span>Tanque lleno</span>
                      </label>
                    </div>
                  )}

                  {kind === 'SERVICIO' && (
                    <div>
                      <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                        Tipo de servicio
                      </label>
                      <select
                        value={maintConcept}
                        onChange={(e) => setMaintConcept(e.target.value as MaintenanceConcept)}
                        className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                      >
                        <option value="aceite">Cambio de aceite</option>
                        <option value="filtro_aire">Filtro de aire</option>
                        <option value="pastillas">Pastillas de freno</option>
                        <option value="bandas">Bandas</option>
                        <option value="kit_arrastre">Kit de arrastre</option>
                        <option value="llantas">Llantas</option>
                        <option value="bateria">Batería</option>
                        <option value="sistema_electrico">Sistema eléctrico</option>
                        <option value="regulador">Regulador</option>
                        <option value="revision_general">Revisión general</option>
                        <option value="reparacion">Reparación</option>
                        <option value="otros">Otros</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {kind === 'DEUDA' && (
                <div className="space-y-3 pt-1 border-t border-[var(--cf-border)]">
                  <div>
                    <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                      Deuda / Obligación
                    </label>
                    <select
                      value={debtId}
                      onChange={(e) => setDebtId(e.target.value)}
                      className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                    >
                      {activeDebts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} · Debe {formatCOP(d.remainingBalanceCop)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                        Intereses (COP)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={interestRaw}
                        onChange={(e) => setInterestRaw(e.target.value)}
                        placeholder="0"
                        className="cf-input w-full min-h-[44px] px-3 rounded-lg font-mono-num text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                        Cargos / Seguro (COP)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={feesRaw}
                        onChange={(e) => setFeesRaw(e.target.value)}
                        placeholder="0"
                        className="cf-input w-full min-h-[44px] px-3 rounded-lg font-mono-num text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                  Concepto / Nota breve
                </label>
                <input
                  type="text"
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="Descripción rápida de la operación"
                  className="cf-input w-full min-h-[44px] px-3 rounded-lg text-sm"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 rounded-lg border border-[var(--cf-border-strong)] text-sm font-medium hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="cf-btn-primary min-h-[44px] px-5 rounded-lg text-sm font-semibold"
                >
                  Guardar en libro
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
