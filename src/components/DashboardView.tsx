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
  Clock,
  Wallet,
} from 'lucide-react';
import { FinanceState } from '../types/finance';
import {
  computeLiquiditySummary,
  computeProductBalance,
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
  onConfirmUberTransit: (payload: {
    transitId: string;
    toProductId: string;
    receivedAmountCop: number;
  }) => string | null;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onNavigate,
  onOpenQuickAction,
  onUpdateWeeklyConfig,
  onConfirmUberTransit,
}) => {
  const liquidity = computeLiquiditySummary(state);
  const projection = computeWeeklyProjection(state);

  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(String(state.weeklyConfig.weeklyWorkGoalCop));
  const [savingsInput, setSavingsInput] = useState(String(state.weeklyConfig.weeklySavingsGoalCop));

  const [confirmingTransitId, setConfirmingTransitId] = useState<string | null>(null);
  const [confirmAmountRaw, setConfirmAmountRaw] = useState('');
  const [confirmDestId, setConfirmDestId] = useState('');
  const [transitError, setTransitError] = useState<string | null>(null);

  const activeShift = state.workShifts.find((s) => s.status === 'ABIERTA');
  const pendingTransits = state.uberInTransit.filter((t) => t.status === 'EN_TRANSITO');
  const liquidDestinations = state.products.filter(
    (p) => p.kind !== 'plataforma' && p.kind !== 'tarjeta_credito'
  );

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

  const handleConfirmTransitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmingTransitId) return;
    setTransitError(null);
    const err = onConfirmUberTransit({
      transitId: confirmingTransitId,
      toProductId: confirmDestId,
      receivedAmountCop: toIntCop(confirmAmountRaw),
    });
    if (err) {
      setTransitError(err);
      return;
    }
    setConfirmingTransitId(null);
  };

  const dailyGoalTarget = Math.round(
    projection.weeklyTargetCop / Math.max(1, state.weeklyConfig.workDaysPerWeek || 6)
  );

  return (
    <div className="space-y-6">
      {/* First-time Clean Onboarding Banner */}
      {state.products.length === 0 && (
        <section className="cf-surface-elevated rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-base font-semibold">Bienvenido a tu control financiero</h2>
            <p className="text-xs text-[var(--cf-text-muted)] leading-relaxed">
              Empezamos desde cero sin cuentas inventadas. Registra tus productos reales (Nequi, Bancolombia, Cajita
              Nu, Efectivo, Tarjeta de Crédito o Billetera Uber) para ver tu dinero real.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('cuentas')}
            className="cf-btn-primary min-h-[44px] px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 shrink-0"
          >
            <Wallet className="w-4 h-4" />
            Agregar mis productos reales
          </button>
        </section>
      )}

      {/* Pending Uber In-Transit Banner */}
      {pendingTransits.length > 0 && (
        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-300" />
              <h3 className="text-sm font-semibold">Pagos de Uber en camino (En tránsito)</h3>
            </div>
            <span className="text-xs text-[var(--cf-text-muted)]">
              Cuentan en tu patrimonio sin descuadrar tu cuenta destino hasta que confirmes
            </span>
          </div>

          {transitError && (
            <p className="text-xs text-rose-300 bg-rose-500/10 p-2.5 rounded-xl border border-rose-500/30">
              {transitError}
            </p>
          )}

          <div className="space-y-2.5">
            {pendingTransits.map((tr) => {
              const destProd = state.products.find((p) => p.id === tr.toProductId);
              const isConfirming = confirmingTransitId === tr.id;

              return (
                <div
                  key={tr.id}
                  className="p-3.5 rounded-xl bg-white/[0.03] border border-[var(--cf-border)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">
                        {formatCOP(tr.amountCop)} hacia {destProd?.name || 'tu cuenta'}
                      </p>
                      <p className="text-xs text-[var(--cf-text-muted)]">
                        Llegada esperada: {tr.expectedArrivalLabel} · Corte{' '}
                        {new Date(tr.cutoffDateIso).toLocaleDateString('es-CO')}
                      </p>
                    </div>
                    {!isConfirming && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingTransitId(tr.id);
                          setConfirmAmountRaw(String(tr.amountCop));
                          setConfirmDestId(tr.toProductId || liquidDestinations[0]?.id || '');
                          setTransitError(null);
                        }}
                        className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold"
                      >
                        Confirmar que ya llegó
                      </button>
                    )}
                  </div>

                  {isConfirming && (
                    <form
                      onSubmit={handleConfirmTransitSubmit}
                      className="pt-2 border-t border-[var(--cf-border)] grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
                    >
                      <div>
                        <label className="block text-[11px] text-[var(--cf-text-muted)] mb-1">
                          Valor recibido (COP)
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          required
                          value={confirmAmountRaw}
                          onChange={(e) => setConfirmAmountRaw(e.target.value)}
                          className="cf-input w-full min-h-[38px] px-3 rounded-lg font-mono-num text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--cf-text-muted)] mb-1">
                          Cuenta que lo recibió
                        </label>
                        <select
                          value={confirmDestId}
                          onChange={(e) => setConfirmDestId(e.target.value)}
                          className="cf-input w-full min-h-[38px] px-3 rounded-lg text-sm"
                        >
                          {liquidDestinations.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="cf-btn-primary min-h-[38px] px-4 rounded-lg text-xs font-semibold"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingTransitId(null)}
                          className="min-h-[38px] px-3 rounded-lg border border-[var(--cf-border-strong)] text-xs"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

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
            <p className="text-[11px] text-[var(--cf-text-muted)]">Ej: tinto 5000</p>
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
            <p className="text-[11px] text-[var(--cf-text-muted)]">O pagar tarjeta</p>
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
              <p className="text-xs font-medium text-[var(--cf-text-muted)]">Total en tus productos (incl. tránsito)</p>
              <h2 className="font-mono-num text-3xl sm:text-4xl font-bold tracking-tight mt-1">
                {formatCOP(liquidity.totalAssetsCop)}
              </h2>
              <p className="text-xs text-[var(--cf-text-muted)] mt-1.5 flex flex-wrap items-center gap-2">
                <span>
                  Deudas y tarjetas:{' '}
                  <strong className="font-mono-num text-rose-400">
                    {formatCOP(liquidity.totalLiabilitiesCop)}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Patrimonio neto:{' '}
                  <strong
                    className={`font-mono-num ${
                      liquidity.netWorthCop >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCOP(liquidity.netWorthCop)}
                  </strong>
                </span>
              </p>
              {liquidity.monthlyEstimatedYieldCop > 0 && (
                <p className="text-xs text-emerald-400 mt-1">
                  Tus ahorros generan aprox. +{formatCOP(liquidity.monthlyEstimatedYieldCop)}/mes
                </p>
              )}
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[var(--cf-border)]">
            <div>
              <p className="text-[11px] text-[var(--cf-text-muted)]">Libre</p>
              <p className="font-mono-num text-base font-bold text-emerald-400 mt-0.5">
                {formatCOP(liquidity.dineroDisponibleCop)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--cf-text-muted)]">Apartado</p>
              <p className="font-mono-num text-base font-bold text-amber-300 mt-0.5">
                {formatCOP(liquidity.dineroReservadoCop)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--cf-text-muted)]">Ahorro</p>
              <p className="font-mono-num text-base font-bold text-sky-400 mt-0.5">
                {formatCOP(liquidity.ahorroMetasCop)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--cf-text-muted)]">Uber + Tránsito</p>
              <p className="font-mono-num text-base font-bold text-violet-300 mt-0.5">
                {formatCOP(liquidity.uberWalletCop + liquidity.enTransitoCop)}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 lg:border-l lg:border-[var(--cf-border)] lg:pl-6">
          <DonutDistributionChart
            centerLabel="Distribución"
            centerValue={formatCOP(liquidity.totalAssetsCop)}
            segments={[
              { label: 'Libre', value: liquidity.dineroDisponibleCop, color: '#10b981' },
              { label: 'Apartado', value: liquidity.dineroReservadoCop, color: '#f59e0b' },
              { label: 'Ahorro', value: liquidity.ahorroMetasCop, color: '#38bdf8' },
              { label: 'En Uber', value: liquidity.uberWalletCop, color: '#a78bfa' },
              { label: 'Uber en tránsito', value: liquidity.enTransitoCop, color: '#fb7185' },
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

      {/* Bottom Grid: Expense Breakdown Chart + Products & Upcoming Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">¿En qué se ha ido la plata? (30 días)</h3>
          <HorizontalBreakdownChart items={expenseBreakdown} emptyText="Aún no tienes gastos este mes." />
        </section>

        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Tus productos</h3>
            <button
              type="button"
              onClick={() => onNavigate('cuentas')}
              className="text-xs text-[var(--cf-accent)] hover:underline inline-flex items-center gap-1"
            >
              Administrar <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {state.products.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)] py-4">
              Aún no agregas productos. Ve a Mis Productos para crear los tuyos.
            </p>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {state.products.map((prod) => {
                const bal = computeProductBalance(prod, state.movements);
                const isCard = prod.kind === 'tarjeta_credito';
                return (
                  <div key={prod.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{prod.name}</p>
                      <p className="text-[11px] text-[var(--cf-text-muted)]">
                        {isCard
                          ? 'Tarjeta de crédito (deuda)'
                          : prod.kind === 'plataforma'
                            ? 'Plataforma'
                            : prod.category.charAt(0) + prod.category.slice(1).toLowerCase()}
                      </p>
                    </div>
                    <span
                      className={`font-mono-num text-sm font-semibold shrink-0 ${
                        isCard || bal < 0 ? 'text-rose-400' : 'text-[var(--cf-text)]'
                      }`}
                    >
                      {isCard ? `Debe ${formatCOP(bal)}` : formatCOP(bal)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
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
