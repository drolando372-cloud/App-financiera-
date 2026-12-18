import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Fuel,
  Play,
} from 'lucide-react';
import { FinanceState } from '../types/finance';
import {
  computeAccountBalance,
  computeLiquiditySummary,
  computeWeeklyProjection,
  formatCOP,
  toIntCop,
} from '../engine/accounting';
import { QuickActionKind } from './QuickActionSheet';
import { DonutDistributionChart, HorizontalBreakdownChart, WeeklyGoalBarChart } from './Charts';

interface DashboardViewProps {
  state: FinanceState;
  onNavigate: (tab: string) => void;
  onOpenQuickAction: (kind: QuickActionKind) => void;
  onUpdateWeeklyConfig: (cfg: FinanceState['weeklyConfig']) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onNavigate,
  onOpenQuickAction,
  onUpdateWeeklyConfig,
}) => {
  const liquidity = computeLiquiditySummary(state);
  const projection = computeWeeklyProjection(state);

  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(String(state.weeklyConfig.weeklyWorkGoalCop));
  const [savingsInput, setSavingsInput] = useState(String(state.weeklyConfig.weeklySavingsGoalCop));

  const activeShift = state.workShifts.find((s) => s.status === 'ABIERTA');

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    const thirtyDaysAgo = Date.now() - 30 * 24 * 3600 * 1000;
    for (const m of state.movements) {
      if (m.voided || m.type !== 'GASTO') continue;
      if (new Date(m.dateIso).getTime() < thirtyDaysAgo) continue;
      const cat = m.category || 'Otros gastos';
      map.set(cat, (map.get(cat) || 0) + m.amountCop);
    }
    const colors = ['#10b981', '#38bdf8', '#f59e0b', '#f43f5e', '#a78bfa'];
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, amountCop], i) => ({
        label,
        amountCop,
        color: colors[i % colors.length],
      }));
  }, [state.movements]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const next7 = new Date(today);
  next7.setDate(next7.getDate() + 7);

  const upcomingCommitments = state.commitments
    .filter((c) => c.status === 'ACTIVO' && new Date(c.nextDueDateIso).getTime() <= next7.getTime())
    .sort((a, b) => new Date(a.nextDueDateIso).getTime() - new Date(b.nextDueDateIso).getTime())
    .slice(0, 3);

  const activeDebts = state.debts
    .filter((d) => d.status !== 'CANCELADO' && d.remainingBalanceCop > 0)
    .sort((a, b) => b.remainingBalanceCop - a.remainingBalanceCop)
    .slice(0, 3);

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateWeeklyConfig({
      ...state.weeklyConfig,
      weeklyWorkGoalCop: Math.max(0, toIntCop(goalInput)),
      weeklySavingsGoalCop: Math.max(0, toIntCop(savingsInput)),
    });
    setEditingGoal(false);
  };

  const dailyGoalTarget = Math.round(
    projection.weeklyTargetCop / Math.max(1, state.weeklyConfig.workDaysPerWeek || 6)
  );

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => onOpenQuickAction('GASTO')}
          className="cf-surface rounded-2xl p-3.5 flex items-center gap-3 hover:border-rose-400/50 transition-colors text-left min-h-[56px]"
        >
          <span className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
            <ArrowUpRight className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">Anotar gasto</p>
            <p className="text-[11px] text-[var(--cf-text-muted)]">Comida, compras</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenQuickAction('INGRESO')}
          className="cf-surface rounded-2xl p-3.5 flex items-center gap-3 hover:border-emerald-400/50 transition-colors text-left min-h-[56px]"
        >
          <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
            <ArrowDownLeft className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">Anotar ingreso</p>
            <p className="text-[11px] text-[var(--cf-text-muted)]">Ganancia o pago</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenQuickAction('TRANSFERENCIA')}
          className="cf-surface rounded-2xl p-3.5 flex items-center gap-3 hover:border-sky-400/50 transition-colors text-left min-h-[56px]"
        >
          <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">Mover plata</p>
            <p className="text-[11px] text-[var(--cf-text-muted)]">Entre mis cuentas</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenQuickAction('TANQUEO')}
          className="cf-surface rounded-2xl p-3.5 flex items-center gap-3 hover:border-amber-400/50 transition-colors text-left min-h-[56px]"
        >
          <span className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <Fuel className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">Tanquear moto</p>
            <p className="text-[11px] text-[var(--cf-text-muted)]">Gasolina y km</p>
          </div>
        </button>
      </div>

      {/* Hero Money Overview + Donut Distribution */}
      <section className="cf-surface rounded-2xl p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[var(--cf-text-muted)]">Total en tus cuentas</p>
              <h2 className="font-mono-num text-3xl sm:text-4xl font-bold tracking-tight mt-1">
                {formatCOP(liquidity.totalAssetsCop)}
              </h2>
              <p className="text-xs text-[var(--cf-text-muted)] mt-1.5 flex flex-wrap items-center gap-2">
                <span>
                  Debes:{' '}
                  <strong className="font-mono-num text-rose-400">
                    {formatCOP(liquidity.totalLiabilitiesCop)}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Lo tuyo libre de deudas:{' '}
                  <strong
                    className={`font-mono-num ${
                      liquidity.netWorthCop >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCOP(liquidity.netWorthCop)}
                  </strong>
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('trabajo')}
              className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {activeShift ? 'Ver turno abierto' : 'Empezar turno'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[var(--cf-border)]">
            <div>
              <p className="text-[11px] text-[var(--cf-text-muted)]">Libre para gastar</p>
              <p className="font-mono-num text-base sm:text-lg font-bold text-emerald-400 mt-0.5">
                {formatCOP(liquidity.dineroDisponibleCop)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--cf-text-muted)]">Apartado / Uber</p>
              <p className="font-mono-num text-base sm:text-lg font-bold text-amber-300 mt-0.5">
                {formatCOP(liquidity.dineroReservadoCop)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--cf-text-muted)]">Ahorro</p>
              <p className="font-mono-num text-base sm:text-lg font-bold text-sky-400 mt-0.5">
                {formatCOP(liquidity.ahorroMetasCop)}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 lg:border-l lg:border-[var(--cf-border)] lg:pl-6">
          <DonutDistributionChart
            centerLabel="Distribución"
            centerValue={formatCOP(liquidity.totalAssetsCop)}
            segments={[
              { label: 'Libre para gastar', value: liquidity.dineroDisponibleCop, color: '#10b981' },
              { label: 'Apartado / Operativo', value: Math.max(0, liquidity.dineroReservadoCop - liquidity.uberWalletCop), color: '#f59e0b' },
              { label: 'Por bajar de Uber', value: Math.max(0, liquidity.uberWalletCop), color: '#a78bfa' },
              { label: 'Ahorro y metas', value: liquidity.ahorroMetasCop, color: '#38bdf8' },
            ]}
          />
        </div>
      </section>

      {/* Weekly Progress & Diagnostic */}
      <section className="cf-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">¿Cómo vas esta semana?</h3>
            <p className="text-xs text-[var(--cf-text-muted)] mt-0.5">
              Día {projection.daysElapsed} de 7 · Quedan {projection.daysRemaining} día(s) para cumplir tu meta y cubrir pagos
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                projection.status === 'EN_SUPERAVIT'
                  ? 'text-emerald-400'
                  : projection.status === 'EN_DEFICIT'
                    ? 'text-rose-400'
                    : 'text-amber-300'
              }`}
            >
              {projection.status === 'EN_SUPERAVIT' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
              {projection.statusLabel}
            </span>
            <button
              type="button"
              onClick={() => setEditingGoal(!editingGoal)}
              className="min-h-[38px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Ajustar meta
            </button>
          </div>
        </div>

        {editingGoal && (
          <form
            onSubmit={handleSaveGoal}
            className="cf-surface-elevated rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                ¿Cuánto quieres hacer a la semana?
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                ¿Cuánto quieres ahorrar por semana?
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={savingsInput}
                onChange={(e) => setSavingsInput(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <button type="submit" className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold">
              Guardar meta
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-[var(--cf-border)]">
            <p className="text-xs text-[var(--cf-text-muted)]">Ya hiciste</p>
            <p className="font-mono-num text-lg font-bold text-emerald-400 mt-1">
              {formatCOP(projection.earnedThisWeekCop)}
            </p>
            <p className="text-[11px] text-[var(--cf-text-muted)] mt-0.5">{projection.progressPct}% de la meta</p>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-[var(--cf-border)]">
            <p className="text-xs text-[var(--cf-text-muted)]">Te falta esta semana</p>
            <p className="font-mono-num text-lg font-bold mt-1">
              {formatCOP(projection.remainingToTargetCop)}
            </p>
            <p className="text-[11px] text-[var(--cf-text-muted)] mt-0.5">
              Meta: {formatCOP(projection.weeklyTargetCop)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-[var(--cf-border)]">
            <p className="text-xs text-[var(--cf-text-muted)]">Necesitas por día</p>
            <p className="font-mono-num text-lg font-bold text-[var(--cf-accent)] mt-1">
              {formatCOP(projection.dailyRequiredRemainingCop)}
            </p>
            <p className="text-[11px] text-[var(--cf-text-muted)] mt-0.5">
              En los {projection.daysRemaining} día(s) restantes
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-[var(--cf-border)]">
            <p className="text-xs text-[var(--cf-text-muted)]">Pagos próximos (7 días)</p>
            <p className="font-mono-num text-lg font-bold text-amber-300 mt-1">
              {formatCOP(projection.upcomingCommitments7dCop + projection.upcomingDebts7dCop)}
            </p>
            <p className="text-[11px] text-[var(--cf-text-muted)] mt-0.5">Fijos y cuotas cercanas</p>
          </div>
        </div>

        <WeeklyGoalBarChart dailyBars={projection.dailyBars} dailyTargetCop={dailyGoalTarget} />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('proyecciones')}
            className="text-xs text-[var(--cf-accent)] hover:underline inline-flex items-center gap-1 font-medium"
          >
            Abrir simulador de metas y deudas <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Bottom Grid: Expense Breakdown Chart + Accounts & Upcoming Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">¿En qué se ha ido la plata? (30 días)</h3>
          <HorizontalBreakdownChart items={expenseBreakdown} emptyText="Aún no tienes gastos este mes." />
        </section>

        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Tus cuentas</h3>
            <button
              type="button"
              onClick={() => onNavigate('cuentas')}
              className="text-xs text-[var(--cf-accent)] hover:underline inline-flex items-center gap-1"
            >
              Ver todas <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-[var(--cf-border)]">
            {state.accounts.map((acc) => {
              const bal = computeAccountBalance(acc, state.movements);
              return (
                <div key={acc.id} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium truncate">{acc.name}</span>
                  <span
                    className={`font-mono-num text-sm font-semibold ${
                      bal < 0 ? 'text-rose-400' : 'text-[var(--cf-text)]'
                    }`}
                  >
                    {formatCOP(bal)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Deudas y próximos pagos</h3>
            <button
              type="button"
              onClick={() => onNavigate('deudas')}
              className="text-xs text-[var(--cf-accent)] hover:underline inline-flex items-center gap-1"
            >
              Ver todo <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {upcomingCommitments.length === 0 && activeDebts.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)] py-4">
              Todo al día: no tienes pagos urgentes esta semana.
            </p>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {upcomingCommitments.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{c.name}</p>
                    <p className="text-xs text-amber-300">
                      Vence {new Date(c.nextDueDateIso).toLocaleDateString('es-CO')}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-amber-300">
                    {formatCOP(c.expectedAmountCop)}
                  </span>
                </div>
              ))}
              {activeDebts.map((d) => (
                <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{d.name}</p>
                    <p className="text-xs text-[var(--cf-text-muted)]">{d.creditor}</p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-rose-400">
                    {formatCOP(d.remainingBalanceCop)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
