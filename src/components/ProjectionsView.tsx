import React, { useMemo, useState } from 'react';
import { TrendingUp, CheckCircle2, AlertTriangle, Calendar, Calculator } from 'lucide-react';
import { FinanceState } from '../types/finance';
import {
  computeLiquiditySummary,
  computeWeeklyProjection,
  formatCOP,
  toIntCop,
} from '../engine/accounting';
import { HorizontalBreakdownChart, WeeklyGoalBarChart } from './Charts';

interface ProjectionsViewProps {
  state: FinanceState;
  onUpdateWeeklyConfig: (cfg: FinanceState['weeklyConfig']) => void;
}

export const ProjectionsView: React.FC<ProjectionsViewProps> = ({ state, onUpdateWeeklyConfig }) => {
  const liquidity = computeLiquiditySummary(state);
  const projection = computeWeeklyProjection(state);

  const [workGoalInput, setWorkGoalInput] = useState(String(state.weeklyConfig.weeklyWorkGoalCop));
  const [savingsGoalInput, setSavingsGoalInput] = useState(String(state.weeklyConfig.weeklySavingsGoalCop));
  const [activeDaysRemaining, setActiveDaysRemaining] = useState(projection.daysRemaining);
  const [extraTodayRaw, setExtraTodayRaw] = useState('120000');
  const [savedFlag, setSavedFlag] = useState(false);

  const totalPendingDebts = liquidity.totalLiabilitiesCop;
  const activeDebts = useMemo(
    () => state.debts.filter((d) => d.status !== 'CANCELADO' && d.remainingBalanceCop > 0),
    [state.debts]
  );

  const customDailyRequired = Math.round(
    projection.remainingToTargetCop / Math.max(1, activeDaysRemaining)
  );

  const simulatedExtra = Math.max(0, toIntCop(extraTodayRaw));
  const simulatedEarned = projection.earnedThisWeekCop + simulatedExtra;
  const simulatedRemaining = Math.max(0, projection.weeklyTargetCop - simulatedEarned);
  const simulatedNetAfterWeekBills = simulatedEarned - projection.weeklyRequiredTotalCop;

  const projectedWeeklySurplus = Math.max(
    0,
    projection.weeklyTargetCop - projection.weeklyRequiredTotalCop + state.weeklyConfig.weeklySavingsGoalCop
  );
  const weeksToClearDebts =
    totalPendingDebts > 0 && projectedWeeklySurplus > 0
      ? Math.ceil(totalPendingDebts / projectedWeeklySurplus)
      : null;

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateWeeklyConfig({
      ...state.weeklyConfig,
      weeklyWorkGoalCop: Math.max(0, toIntCop(workGoalInput)),
      weeklySavingsGoalCop: Math.max(0, toIntCop(savingsGoalInput)),
    });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 2200);
  };

  const dailyTarget = Math.round(
    projection.weeklyTargetCop / Math.max(1, state.weeklyConfig.workDaysPerWeek || 6)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Proyecciones y Meta Semanal</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            Mira cuánto llevas ganado frente a tus deudas y gastos fijos para saber cuánto debes hacer cada día
          </p>
        </div>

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
      </div>

      {/* Main Diagnostic */}
      <section className="cf-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pb-5 border-b border-[var(--cf-border)]">
          <div>
            <p className="text-xs text-[var(--cf-text-muted)]">Llevas ganado esta semana</p>
            <p className="font-mono-num text-2xl sm:text-3xl font-bold text-emerald-400 mt-1">
              {formatCOP(projection.earnedThisWeekCop)}
            </p>
            <p className="text-xs text-[var(--cf-text-muted)] mt-1">
              Gastos: <span className="font-mono-num">{formatCOP(projection.expensesThisWeekCop)}</span> · Libre:{' '}
              <span className="font-mono-num">{formatCOP(projection.netThisWeekCop, true)}</span>
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--cf-text-muted)]">Te falta por hacer</p>
            <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[var(--cf-accent)] mt-1">
              {formatCOP(projection.remainingToTargetCop)}
            </p>
            <p className="text-xs text-[var(--cf-text-muted)] mt-1">
              Para cumplir meta de <span className="font-mono-num">{formatCOP(projection.weeklyTargetCop)}</span>
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--cf-text-muted)]">Debes hacer por día</p>
            <p className="font-mono-num text-2xl sm:text-3xl font-bold text-amber-300 mt-1">
              {formatCOP(customDailyRequired)}
            </p>
            <div className="flex items-center gap-2 mt-1.5 text-xs text-[var(--cf-text-muted)]">
              <Calendar className="w-3.5 h-3.5" />
              <span>Si trabajas</span>
              <select
                value={activeDaysRemaining}
                onChange={(e) => setActiveDaysRemaining(Number(e.target.value))}
                className="cf-input px-2 py-0.5 rounded-lg text-xs font-mono-num"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={d}>
                    {d} día(s)
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <WeeklyGoalBarChart dailyBars={projection.dailyBars} dailyTargetCop={dailyTarget} />
      </section>

      {/* Breakdown Chart & Debt Coverage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">¿Por qué necesitas {formatCOP(projection.weeklyRequiredTotalCop)} mínimo?</h3>
          <HorizontalBreakdownChart
            items={[
              {
                label: 'Gastos fijos próximos 7 días',
                amountCop: projection.upcomingCommitments7dCop,
                color: '#f59e0b',
              },
              {
                label: 'Cuotas de deuda cercanas',
                amountCop: projection.upcomingDebts7dCop,
                color: '#f43f5e',
              },
              {
                label: 'Gasolina y mantenimiento moto (promedio)',
                amountCop: projection.estimatedWeeklyMotoCostCop,
                color: '#38bdf8',
              },
              {
                label: 'Tu ahorro semanal deseado',
                amountCop: state.weeklyConfig.weeklySavingsGoalCop,
                color: '#10b981',
              },
            ]}
            emptyText="Sin obligaciones o metas configuradas aún."
          />
        </section>

        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Relación con tus deudas totales</h3>
          <div className="p-4 rounded-xl bg-white/[0.02] border border-[var(--cf-border)] space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--cf-text-muted)]">Total que debes hoy</span>
              <span className="font-mono-num text-sm font-bold text-rose-400">
                {formatCOP(totalPendingDebts)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--cf-text-muted)]">Dinero libre actual</span>
              <span className="font-mono-num font-semibold text-emerald-400">
                {formatCOP(liquidity.dineroDisponibleCop)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--cf-text-muted)]">Cobertura de pagos esta semana</span>
              <span className="font-mono-num font-semibold">
                {projection.earnedThisWeekCop >= projection.upcomingCommitments7dCop + projection.upcomingDebts7dCop
                  ? 'Ya cubriste los pagos de esta semana'
                  : `Faltan ${formatCOP(
                      projection.upcomingCommitments7dCop +
                        projection.upcomingDebts7dCop -
                        projection.earnedThisWeekCop
                    )}`}
              </span>
            </div>
            {weeksToClearDebts !== null && (
              <div className="flex justify-between pt-2 border-t border-[var(--cf-border)]">
                <span className="text-[var(--cf-text-muted)]">Tiempo estimado para quedar en $0 deuda</span>
                <span className="font-mono-num font-semibold text-[var(--cf-accent)]">
                  ~{weeksToClearDebts} semana(s)
                </span>
              </div>
            )}
          </div>

          {activeDebts.length > 0 && (
            <div className="divide-y divide-[var(--cf-border)] text-xs">
              {activeDebts.map((d) => (
                <div key={d.id} className="py-2 flex justify-between">
                  <span>
                    {d.name} <span className="text-[var(--cf-text-muted)]">({d.creditor})</span>
                  </span>
                  <span className="font-mono-num text-rose-400">{formatCOP(d.remainingBalanceCop)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Goal Config + Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveConfig} className="cf-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[var(--cf-accent)]" />
            <h3 className="text-sm font-semibold">Cambiar tus metas semanales</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                Meta de ganancia semanal (COP)
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={workGoalInput}
                onChange={(e) => setWorkGoalInput(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                Meta de ahorro semanal (COP)
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={savingsGoalInput}
                onChange={(e) => setSavingsGoalInput(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-emerald-400">{savedFlag ? '¡Metas guardadas!' : ''}</span>
            <button type="submit" className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold">
              Guardar metas
            </button>
          </div>
        </form>

        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[var(--cf-accent)]" />
            <h3 className="text-sm font-semibold">Simulador: ¿Y si hoy hago un extra?</h3>
          </div>
          <div>
            <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
              Si hoy genero (COP):
            </label>
            <input
              type="number"
              inputMode="numeric"
              value={extraTodayRaw}
              onChange={(e) => setExtraTodayRaw(e.target.value)}
              className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs pt-1">
            <div>
              <p className="text-[var(--cf-text-muted)]">Sumarías</p>
              <p className="font-mono-num text-sm font-bold mt-0.5">{formatCOP(simulatedEarned)}</p>
            </div>
            <div>
              <p className="text-[var(--cf-text-muted)]">Te faltaría</p>
              <p className="font-mono-num text-sm font-bold text-amber-300 mt-0.5">
                {formatCOP(simulatedRemaining)}
              </p>
            </div>
            <div>
              <p className="text-[var(--cf-text-muted)]">Sobrante tras pagos</p>
              <p
                className={`font-mono-num text-sm font-bold mt-0.5 ${
                  simulatedNetAfterWeekBills >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatCOP(simulatedNetAfterWeekBills, true)}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
