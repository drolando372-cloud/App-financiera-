import React, { useMemo, useState } from 'react';
import { Play, CheckSquare, ShieldCheck, ArrowRightLeft, Clock } from 'lucide-react';
import { FinanceState } from '../types/finance';
import { computeAccountBalance, formatCOP, toIntCop, uid } from '../engine/accounting';
import { QuickActionKind } from './QuickActionSheet';
import { HorizontalBreakdownChart } from './Charts';

interface WorkUberViewProps {
  state: FinanceState;
  onStartShift: () => string | null;
  onCloseShift: (payload: {
    shiftId: string;
    endedAtIso: string;
    grossProductionCop: number;
    observedBalances: Array<{ accountId: string; observedCop: number; confirmPositiveAsIncome: boolean }>;
    notes?: string;
  }) => string | null;
  onRegisterPass: (payload: {
    idempotencyKey: string;
    modalityHours: 24 | 72;
    amountCop: number;
    uberAccountId: string;
  }) => string | null;
  onRegisterSettlement: (payload: {
    idempotencyKey: string;
    periodLabel: string;
    expectedCop: number;
    receivedCop: number;
    feeCop: number;
    fromAccountId: string;
    toAccountId: string;
    notes?: string;
  }) => string | null;
  onOpenQuickAction: (kind: QuickActionKind) => void;
}

export const WorkUberView: React.FC<WorkUberViewProps> = ({
  state,
  onStartShift,
  onCloseShift,
  onRegisterPass,
  onRegisterSettlement,
  onOpenQuickAction,
}) => {
  const activeShift = state.workShifts.find((s) => s.status === 'ABIERTA');
  const uberAccount =
    state.accounts.find((a) => a.componentType === 'SALDO_PLATAFORMA' || a.usageType === 'PLATAFORMA') ||
    state.accounts[0];
  const realAccounts = useMemo(
    () => state.accounts.filter((a) => a.id !== uberAccount?.id),
    [state.accounts, uberAccount]
  );

  const [error, setError] = useState<string | null>(null);
  const [showPassForm, setShowPassForm] = useState(false);
  const [passHours, setPassHours] = useState<24 | 72>(24);
  const [passAmount, setPassAmount] = useState('22000');

  const [showCloseForm, setShowCloseForm] = useState(false);
  const [grossRaw, setGrossRaw] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [observedInputs, setObservedInputs] = useState<Record<string, string>>({});
  const [confirmIncomeFlags, setConfirmIncomeFlags] = useState<Record<string, boolean>>({});

  const [showSettlementForm, setShowSettlementForm] = useState(false);
  const [periodLabel, setPeriodLabel] = useState('Pago semanal Uber');
  const [receivedRaw, setReceivedRaw] = useState('');
  const [feeRaw, setFeeRaw] = useState('0');
  const [destAccountId, setDestAccountId] = useState(() => realAccounts[0]?.id || '');

  const activePass = useMemo(() => {
    const nowMs = Date.now();
    return state.uberPasses.find(
      (p) => !p.voided && new Date(p.purchasedAt).getTime() <= nowMs && new Date(p.expiresAt).getTime() > nowMs
    );
  }, [state.uberPasses]);

  const activeShiftExpenses = useMemo(() => {
    if (!activeShift) return [];
    return state.movements.filter(
      (m) => !m.voided && m.type === 'GASTO' && m.linkedShiftId === activeShift.id
    );
  }, [state.movements, activeShift]);

  const activeShiftExtraIncome = useMemo(() => {
    if (!activeShift) return [];
    return state.movements.filter(
      (m) => !m.voided && m.type === 'INGRESO' && m.linkedShiftId === activeShift.id
    );
  }, [state.movements, activeShift]);

  const uberBalance = uberAccount ? computeAccountBalance(uberAccount, state.movements) : 0;

  const closedShifts = useMemo(
    () => state.workShifts.filter((s) => s.status === 'CERRADA'),
    [state.workShifts]
  );

  const shiftChartItems = useMemo(
    () =>
      closedShifts.slice(0, 6).map((s) => ({
        label: new Date(s.startedAt).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric' }),
        amountCop: s.grossProductionCop,
        color: '#10b981',
      })),
    [closedShifts]
  );

  const openCloseModal = () => {
    const initObs: Record<string, string> = {};
    const initFlags: Record<string, boolean> = {};
    state.accounts.forEach((acc) => {
      const bal = computeAccountBalance(acc, state.movements);
      initObs[acc.id] = String(bal);
      initFlags[acc.id] = true;
    });
    setObservedInputs(initObs);
    setConfirmIncomeFlags(initFlags);
    setShowCloseForm(true);
    setError(null);
  };

  const closePreview = useMemo(() => {
    const gross = Math.max(0, toIntCop(grossRaw));
    const rows = state.accounts.map((acc) => {
      const book = computeAccountBalance(acc, state.movements);
      const obs = observedInputs[acc.id] !== undefined ? toIntCop(observedInputs[acc.id]) : book;
      const diff = obs - book;
      return { acc, book, obs, diff };
    });
    const localizedFromDiffs = rows.reduce((s, r) => s + (r.diff > 0 ? r.diff : 0), 0);
    const alreadyExtra = activeShiftExtraIncome.reduce((s, m) => s + m.amountCop, 0);
    const localized = localizedFromDiffs + alreadyExtra;
    const pending = Math.max(0, gross - localized);
    const surplus = Math.max(0, localized - gross);
    return { gross, rows, localized, pending, surplus };
  }, [grossRaw, observedInputs, state.accounts, state.movements, activeShiftExtraIncome]);

  const handleCloseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    setError(null);
    const err = onCloseShift({
      shiftId: activeShift.id,
      endedAtIso: new Date().toISOString(),
      grossProductionCop: toIntCop(grossRaw),
      observedBalances: state.accounts.map((acc) => ({
        accountId: acc.id,
        observedCop:
          observedInputs[acc.id] !== undefined
            ? toIntCop(observedInputs[acc.id])
            : computeAccountBalance(acc, state.movements),
        confirmPositiveAsIncome: confirmIncomeFlags[acc.id] ?? true,
      })),
      notes: closeNotes,
    });
    if (err) {
      setError(err);
      return;
    }
    setShowCloseForm(false);
    setGrossRaw('');
    setCloseNotes('');
  };

  const handlePassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uberAccount) return;
    setError(null);
    const err = onRegisterPass({
      idempotencyKey: uid('pass'),
      modalityHours: passHours,
      amountCop: toIntCop(passAmount),
      uberAccountId: uberAccount.id,
    });
    if (err) {
      setError(err);
      return;
    }
    setShowPassForm(false);
  };

  const handleSettlementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uberAccount) return;
    setError(null);
    const rec = toIntCop(receivedRaw);
    const err = onRegisterSettlement({
      idempotencyKey: uid('settle'),
      periodLabel,
      expectedCop: rec,
      receivedCop: rec,
      feeCop: toIntCop(feeRaw),
      fromAccountId: uberAccount.id,
      toAccountId: destAccountId,
    });
    if (err) {
      setError(err);
      return;
    }
    setShowSettlementForm(false);
    setReceivedRaw('');
    setFeeRaw('0');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Trabajo y Turnos</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            No necesitas anotar viaje por viaje: inicia tu turno y al final cuadramos lo que te entró en cada cuenta
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowPassForm(!showPassForm);
              setError(null);
            }}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4 text-[var(--cf-accent)]" />
            Compré Uber Pass
          </button>
          <button
            type="button"
            onClick={() => {
              setShowSettlementForm(!showSettlementForm);
              setError(null);
            }}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
          >
            <ArrowRightLeft className="w-4 h-4 text-[var(--cf-accent)]" />
            Bajar plata de Uber ({formatCOP(uberBalance)})
          </button>
          {!activeShift && (
            <button
              type="button"
              onClick={() => {
                const err = onStartShift();
                if (err) setError(err);
              }}
              className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Play className="w-4 h-4" />
              Empezar turno
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
          {error}
        </div>
      )}

      {activePass && (
        <div className="cf-surface rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Clock className="w-4 h-4 text-[var(--cf-accent)]" />
            <span>
              <strong>Uber Pass {activePass.modalityHours}h activo</strong> · Valor{' '}
              <span className="font-mono-num">{formatCOP(activePass.amountCop)}</span> · Vence{' '}
              {new Date(activePass.expiresAt).toLocaleString('es-CO')}
            </span>
          </div>
          <span className="text-[11px] text-[var(--cf-text-muted)]">Ya descontado de tu billetera Uber</span>
        </div>
      )}

      {showPassForm && (
        <form onSubmit={handlePassSubmit} className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Anotar compra de Uber Pass</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Duración</label>
              <select
                value={passHours}
                onChange={(e) => setPassHours(Number(e.target.value) as 24 | 72)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                <option value={24}>24 horas</option>
                <option value={72}>72 horas</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Cuánto te cobraron?</label>
              <input
                type="number"
                inputMode="numeric"
                required
                value={passAmount}
                onChange={(e) => setPassAmount(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button type="submit" className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold">
                Guardar
              </button>
              <button
                type="button"
                onClick={() => setShowPassForm(false)}
                className="min-h-[42px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        </form>
      )}

      {showSettlementForm && (
        <form onSubmit={handleSettlementSubmit} className="cf-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Pasar plata de Uber a tu cuenta (Nequi / Banco)</h3>
            <span className="font-mono-num text-xs text-[var(--cf-accent)]">
              Disponible en Uber: {formatCOP(uberBalance)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Concepto</label>
              <input
                required
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Cuánto te llegó? (COP)</label>
              <input
                type="number"
                inputMode="numeric"
                required
                value={receivedRaw}
                onChange={(e) => setReceivedRaw(e.target.value)}
                placeholder="Ej: 62000"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿A qué cuenta llegó?</label>
              <select
                value={destAccountId}
                onChange={(e) => setDestAccountId(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                {realAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <button type="submit" className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold">
                Confirmar paso
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Active Shift Card */}
      {activeShift ? (
        <section className="cf-surface-elevated rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--cf-accent)]">TURNO ACTIVO EN CURSO</p>
              <h3 className="text-base font-semibold mt-0.5">
                Empezaste a las {new Date(activeShift.startedAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenQuickAction('GASTO')}
                className="min-h-[42px] px-3.5 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5"
              >
                + Gasté en el turno
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickAction('INGRESO')}
                className="min-h-[42px] px-3.5 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5"
              >
                + Propina / Extra
              </button>
              <button
                type="button"
                onClick={openCloseModal}
                className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckSquare className="w-4 h-4" />
                Cerrar turno y cuadrar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--cf-border)] text-xs">
            <div>
              <p className="text-[var(--cf-text-muted)] mb-1.5">Gastos durante este turno ({activeShiftExpenses.length})</p>
              {activeShiftExpenses.length === 0 ? (
                <p className="text-[var(--cf-text-muted)]">No has anotado gastos todavía.</p>
              ) : (
                <ul className="space-y-1">
                  {activeShiftExpenses.map((m) => (
                    <li key={m.id} className="flex justify-between">
                      <span>{m.concept}</span>
                      <span className="font-mono-num text-rose-400">-{formatCOP(m.amountCop)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-[var(--cf-text-muted)] mb-1.5">Propinas / extras ({activeShiftExtraIncome.length})</p>
              {activeShiftExtraIncome.length === 0 ? (
                <p className="text-[var(--cf-text-muted)]">Sin ingresos extras en este turno.</p>
              ) : (
                <ul className="space-y-1">
                  {activeShiftExtraIncome.map((m) => (
                    <li key={m.id} className="flex justify-between">
                      <span>{m.concept}</span>
                      <span className="font-mono-num text-emerald-400">+{formatCOP(m.amountCop)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="cf-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold">¿Listo para salir a trabajar?</h3>
            <p className="text-xs text-[var(--cf-text-muted)] mt-0.5">
              Inicia un turno para que todo lo que gastes en comida o gasolina quede agrupado en tu jornada.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onStartShift()}
            className="cf-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Play className="w-4 h-4" />
            Empezar turno ahora
          </button>
        </section>
      )}

      {/* Close Shift Modal */}
      {showCloseForm && activeShift && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
          <form
            onSubmit={handleCloseSubmit}
            className="cf-surface w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--cf-border)]">
              <h3 className="text-base font-semibold">Cerrar turno y cuadrar cuentas</h3>
              <p className="text-xs text-[var(--cf-text-muted)] mt-0.5">
                Escribe cuánto hiciste según la app y cuánto tienes ahora en cada cuenta. La app calcula la ganancia sola.
              </p>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div>
                <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                  1. ¿Cuánto hiciste en total según Uber? (COP)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={0}
                  value={grossRaw}
                  onChange={(e) => setGrossRaw(e.target.value)}
                  placeholder="Ej: 130000"
                  className="cf-input w-full min-h-[44px] px-3.5 rounded-xl font-mono-num text-lg font-semibold"
                />
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-[var(--cf-text-muted)]">
                  2. ¿Cuánto tienes ahorita en cada cuenta?
                </h4>
                {closePreview.rows.map(({ acc, book, diff }) => (
                  <div
                    key={acc.id}
                    className="p-3.5 rounded-xl bg-white/[0.02] border border-[var(--cf-border)] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">{acc.name}</p>
                        <p className="text-xs text-[var(--cf-text-muted)]">
                          Antes tenías: <span className="font-mono-num">{formatCOP(book)}</span>
                        </p>
                      </div>
                      <div className="w-40">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={observedInputs[acc.id] ?? String(book)}
                          onChange={(e) =>
                            setObservedInputs((prev) => ({ ...prev, [acc.id]: e.target.value }))
                          }
                          className="cf-input w-full min-h-[40px] px-3 rounded-xl font-mono-num text-sm text-right"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-[var(--cf-border)]">
                      <span>
                        Te entró:{' '}
                        <strong
                          className={`font-mono-num ${
                            diff > 0 ? 'text-emerald-400' : diff < 0 ? 'text-rose-400' : 'text-[var(--cf-text-muted)]'
                          }`}
                        >
                          {formatCOP(diff, true)}
                        </strong>
                      </span>

                      {diff > 0 && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={confirmIncomeFlags[acc.id] ?? true}
                            onChange={(e) =>
                              setConfirmIncomeFlags((prev) => ({ ...prev, [acc.id]: e.target.checked }))
                            }
                            className="w-4 h-4 accent-[var(--cf-accent)]"
                          />
                          <span>Sumar como ganancia de este turno</span>
                        </label>
                      )}
                      {diff < 0 && (
                        <span className="text-rose-400">Faltante: queda anotado para que lo revises</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-white/[0.03] border border-[var(--cf-border-strong)] grid grid-cols-3 gap-3 text-xs">
                <div>
                  <p className="text-[var(--cf-text-muted)]">Reportado</p>
                  <p className="font-mono-num text-sm font-bold mt-0.5">{formatCOP(closePreview.gross)}</p>
                </div>
                <div>
                  <p className="text-[var(--cf-text-muted)]">Plata ubicada</p>
                  <p className="font-mono-num text-sm font-bold text-emerald-400 mt-0.5">
                    {formatCOP(closePreview.localized)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--cf-text-muted)]">
                    {closePreview.surplus > 0 ? 'Sobrante' : 'Falta por ubicar'}
                  </p>
                  <p
                    className={`font-mono-num text-sm font-bold mt-0.5 ${
                      closePreview.surplus > 0
                        ? 'text-sky-400'
                        : closePreview.pending > 0
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                  >
                    {formatCOP(closePreview.surplus > 0 ? closePreview.surplus : closePreview.pending)}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Nota rápida (opcional)</label>
                <input
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Ej: Día movido, falta que caiga un viaje"
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-[var(--cf-border)] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCloseForm(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium"
              >
                Cancelar
              </button>
              <button type="submit" className="cf-btn-primary min-h-[44px] px-5 rounded-xl text-xs font-semibold">
                Cerrar y guardar turno
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Closed Shifts Chart + History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Producción de últimos turnos</h3>
          <HorizontalBreakdownChart
            items={shiftChartItems}
            emptyText="Cuando cierres tus turnos verás aquí la gráfica comparativa."
          />
        </section>

        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">Historial de turnos</h3>
          {closedShifts.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)] py-3">Aún no has cerrado turnos.</p>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {closedShifts.map((shift) => (
                <div key={shift.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{new Date(shift.startedAt).toLocaleDateString('es-CO')}</p>
                    <p className="text-xs text-[var(--cf-text-muted)]">
                      {shift.durationMinutes ? `${Math.floor(shift.durationMinutes / 60)}h ${shift.durationMinutes % 60}m` : ''}
                      {shift.notes ? ` · ${shift.notes}` : ''}
                    </p>
                  </div>
                  <div className="font-mono-num text-xs text-right">
                    <p className="font-semibold">Hiciste: {formatCOP(shift.grossProductionCop)}</p>
                    <p className="text-emerald-400">Ubicado: {formatCOP(shift.localizedCop)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
