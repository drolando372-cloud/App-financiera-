import React, { useState } from 'react';
import { Plus, Pause, Play, Check } from 'lucide-react';
import { DebtType, FinanceState, RecurrenceFrequency } from '../types/finance';
import { computeProductBalance, formatCOP, toIntCop, uid } from '../engine/accounting';
import { QuickActionKind } from './QuickActionSheet';

interface DebtsCommitmentsViewProps {
  state: FinanceState;
  onAddDebt: (payload: {
    name: string;
    type: DebtType;
    creditor: string;
    originalCapitalCop: number;
    remainingBalanceCop: number;
    minimumPaymentCop?: number;
    dueDateIso?: string;
    notes: string;
  }) => void;
  onAddCommitment: (payload: {
    name: string;
    expectedAmountCop: number;
    frequency: RecurrenceFrequency;
    nextDueDateIso: string;
    category: string;
  }) => void;
  onPayCommitment: (payload: {
    idempotencyKey: string;
    commitmentId: string;
    accountId: string;
    amountCop: number;
    advanceNextDue: boolean;
  }) => string | null;
  onToggleCommitmentStatus: (commitmentId: string) => void;
  onOpenQuickAction: (kind: QuickActionKind) => void;
}

export const DebtsCommitmentsView: React.FC<DebtsCommitmentsViewProps> = ({
  state,
  onAddDebt,
  onAddCommitment,
  onPayCommitment,
  onToggleCommitmentStatus,
  onOpenQuickAction,
}) => {
  const [showDebtForm, setShowDebtForm] = useState(false);
  const [debtName, setDebtName] = useState('');
  const [debtType, setDebtType] = useState<DebtType>('deuda_personal');
  const [creditor, setCreditor] = useState('');
  const [debtRemaining, setDebtRemaining] = useState('');
  const [debtMin, setDebtMin] = useState('');
  const [debtDue, setDebtDue] = useState('');

  const [showCommForm, setShowCommForm] = useState(false);
  const [commName, setCommName] = useState('');
  const [commAmount, setCommAmount] = useState('');
  const [commFreq, setCommFreq] = useState<RecurrenceFrequency>('mensual');
  const [commDue, setCommDue] = useState(() => new Date().toISOString().slice(0, 10));

  const [payingCommId, setPayingCommId] = useState<string | null>(null);
  const [payAccId, setPayAccId] = useState(() => state.products[0]?.id || '');
  const [payAmtRaw, setPayAmtRaw] = useState('');
  const [advanceDue, setAdvanceDue] = useState(true);
  const [payError, setPayError] = useState<string | null>(null);

  const totalDebtCop = state.debts
    .filter((d) => d.status !== 'CANCELADO')
    .reduce((sum, d) => sum + d.remainingBalanceCop, 0);

  const handleDebtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!debtName.trim()) return;
    const rem = toIntCop(debtRemaining);
    onAddDebt({
      name: debtName.trim(),
      type: debtType,
      creditor: creditor.trim() || 'Acreedor',
      originalCapitalCop: rem,
      remainingBalanceCop: rem,
      minimumPaymentCop: debtMin ? toIntCop(debtMin) : undefined,
      dueDateIso: debtDue ? new Date(debtDue).toISOString() : undefined,
      notes: '',
    });
    setDebtName('');
    setCreditor('');
    setDebtRemaining('');
    setDebtMin('');
    setShowDebtForm(false);
  };

  const handleCommSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commName.trim()) return;
    onAddCommitment({
      name: commName.trim(),
      expectedAmountCop: toIntCop(commAmount),
      frequency: commFreq,
      nextDueDateIso: new Date(`${commDue}T12:00:00`).toISOString(),
      category: 'Gasto fijo',
    });
    setCommName('');
    setCommAmount('');
    setShowCommForm(false);
  };

  const handlePayCommSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCommId) return;
    setPayError(null);
    const err = onPayCommitment({
      idempotencyKey: uid('compay'),
      commitmentId: payingCommId,
      accountId: payAccId || state.products[0]?.id || '',
      amountCop: toIntCop(payAmtRaw),
      advanceNextDue: advanceDue,
    });
    if (err) {
      setPayError(err);
      return;
    }
    setPayingCommId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Deudas y Gastos Fijos</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            Debes en total: <strong className="font-mono-num text-rose-400">{formatCOP(totalDebtCop)}</strong> ·
            Anotar un gasto fijo aquí no descuenta plata hasta que presiones "Ya lo pagué"
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenQuickAction('DEUDA')}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5"
          >
            Abonar a deuda
          </button>
          <button
            type="button"
            onClick={() => setShowDebtForm(!showDebtForm)}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Anotar deuda
          </button>
          <button
            type="button"
            onClick={() => setShowCommForm(!showCommForm)}
            className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Nuevo gasto fijo
          </button>
        </div>
      </div>

      {showDebtForm && (
        <form onSubmit={handleDebtSubmit} className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Anotar deuda nueva</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Qué deuda es?</label>
              <input
                required
                value={debtName}
                onChange={(e) => setDebtName(e.target.value)}
                placeholder="Ej: Cuota moto, Tarjeta"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Tipo</label>
              <select
                value={debtType}
                onChange={(e) => setDebtType(e.target.value as DebtType)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                <option value="deuda_personal">Préstamo persona</option>
                <option value="prestamo_personal">Préstamo banco</option>
                <option value="tarjeta_credito">Tarjeta de crédito</option>
                <option value="credito_consumo">Crédito vehículo / consumo</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿A quién le debes?</label>
              <input
                value={creditor}
                onChange={(e) => setCreditor(e.target.value)}
                placeholder="Banco o nombre"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Cuánto debes hoy? (COP)</label>
              <input
                type="number"
                inputMode="numeric"
                required
                value={debtRemaining}
                onChange={(e) => setDebtRemaining(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Cuota mensual / mínima</label>
              <input
                type="number"
                inputMode="numeric"
                value={debtMin}
                onChange={(e) => setDebtMin(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Próxima fecha de pago</label>
              <input
                type="date"
                value={debtDue}
                onChange={(e) => setDebtDue(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowDebtForm(false)}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
            >
              Cancelar
            </button>
            <button type="submit" className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold">
              Guardar deuda
            </button>
          </div>
        </form>
      )}

      {showCommForm && (
        <form onSubmit={handleCommSubmit} className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Nuevo gasto fijo o servicio</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Nombre (ej. Arriendo)</label>
              <input
                required
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                placeholder="Ej: Plan celular"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Valor aproximado (COP)</label>
              <input
                type="number"
                inputMode="numeric"
                required
                value={commAmount}
                onChange={(e) => setCommAmount(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Cada cuánto</label>
              <select
                value={commFreq}
                onChange={(e) => setCommFreq(e.target.value as RecurrenceFrequency)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                <option value="semanal">Cada semana</option>
                <option value="quincenal">Cada 15 días</option>
                <option value="mensual">Cada mes</option>
                <option value="anual">Cada año</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Próximo pago</label>
              <input
                type="date"
                value={commDue}
                onChange={(e) => setCommDue(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCommForm(false)}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
            >
              Cancelar
            </button>
            <button type="submit" className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold">
              Guardar gasto fijo
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Mis deudas</h3>
          {state.debts.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)] py-4">No tienes deudas anotadas.</p>
          ) : (
            <div className="space-y-4">
              {state.debts.map((d) => {
                const paidPct =
                  d.originalCapitalCop > 0
                    ? Math.min(
                        100,
                        Math.round(((d.originalCapitalCop - d.remainingBalanceCop) / d.originalCapitalCop) * 100)
                      )
                    : 0;

                return (
                  <div key={d.id} className="p-3.5 rounded-xl bg-white/[0.02] border border-[var(--cf-border)] space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{d.name}</p>
                        <p className="text-xs text-[var(--cf-text-muted)]">
                          {d.creditor}
                          {d.minimumPaymentCop ? ` · Cuota ${formatCOP(d.minimumPaymentCop)}` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p
                          className={`font-mono-num text-sm font-bold ${
                            d.remainingBalanceCop === 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {d.remainingBalanceCop === 0 ? 'Pagada' : formatCOP(d.remainingBalanceCop)}
                        </p>
                        {d.dueDateIso && d.remainingBalanceCop > 0 && (
                          <p className="text-[11px] text-[var(--cf-text-muted)]">
                            Vence {new Date(d.dueDateIso).toLocaleDateString('es-CO')}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-400" style={{ width: `${paidPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">Gastos fijos y recibos</h3>
          {state.commitments.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)] py-4">Sin gastos fijos programados.</p>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {state.commitments.map((c) => (
                <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{c.name}</p>
                    <p className="text-xs text-[var(--cf-text-muted)]">
                      {c.frequency} · Toca el {new Date(c.nextDueDateIso).toLocaleDateString('es-CO')} ·{' '}
                      {c.status === 'ACTIVO' ? 'Activo' : 'Pausado'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-semibold text-amber-300">
                      {formatCOP(c.expectedAmountCop)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleCommitmentStatus(c.id)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10"
                      title={c.status === 'ACTIVO' ? 'Pausar' : 'Reanudar'}
                    >
                      {c.status === 'ACTIVO' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    {c.status === 'ACTIVO' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayingCommId(c.id);
                          setPayAmtRaw(String(c.expectedAmountCop));
                          setPayError(null);
                        }}
                        className="min-h-[36px] px-3 rounded-xl cf-btn-primary text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Ya lo pagué
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {payingCommId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handlePayCommSubmit} className="cf-surface rounded-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-semibold">Confirmar pago</h3>
            {payError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 p-2.5 rounded-xl border border-rose-500/30">
                {payError}
              </p>
            )}
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Cuánto pagaste? (COP)</label>
              <input
                type="number"
                inputMode="numeric"
                required
                value={payAmtRaw}
                onChange={(e) => setPayAmtRaw(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿De qué producto salió?</label>
                <select
                  value={payAccId || state.products[0]?.id || ''}
                  onChange={(e) => setPayAccId(e.target.value)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                >
                  {state.products.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatCOP(computeProductBalance(a, state.movements))})
                    </option>
                  ))}
                </select>
              </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={advanceDue}
                onChange={(e) => setAdvanceDue(e.target.checked)}
                className="w-4 h-4 accent-[var(--cf-accent)]"
              />
              <span>Programar siguiente fecha automáticamente</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingCommId(null)}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Cancelar
              </button>
              <button type="submit" className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold">
                Confirmar pago
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
