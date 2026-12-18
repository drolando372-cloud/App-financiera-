import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  Wallet,
  Briefcase,
  Bike,
  CreditCard,
  BookOpen,
  Shield,
  Plus,
  MoreHorizontal,
  AlertOctagon,
  X,
} from 'lucide-react';
import { FinanceState, ThemeId } from './types/finance';
import {
  closeWorkShiftWithReconciliation,
  computeProductBalance,
  confirmUberTransitArrival,
  createEmptyState,
  createStarterDemoState,
  deleteFinancialProduct,
  editMovement,
  registerCommitmentPayment,
  registerDebtPayment,
  registerFuelLog,
  registerMaintenanceLog,
  registerMovement,
  registerUberPass,
  sendUberToTransit,
  uid,
  updateProductCategory,
  voidMovement,
} from './engine/accounting';
import { loadState, saveState } from './engine/storage';
import { DashboardView } from './components/DashboardView';
import { ProjectionsView } from './components/ProjectionsView';
import { AccountsView } from './components/AccountsView';
import { WorkUberView } from './components/WorkUberView';
import { MotoView } from './components/MotoView';
import { DebtsCommitmentsView } from './components/DebtsCommitmentsView';
import { LedgerView } from './components/LedgerView';
import { BackupTermuxView } from './components/BackupTermuxView';
import { QuickActionKind, QuickActionSheet } from './components/QuickActionSheet';

type TabId =
  | 'inicio'
  | 'proyecciones'
  | 'cuentas'
  | 'trabajo'
  | 'moto'
  | 'deudas'
  | 'movimientos'
  | 'respaldos';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'inicio', label: 'Resumen', icon: LayoutDashboard },
  { id: 'proyecciones', label: 'Proyecciones', icon: TrendingUp },
  { id: 'cuentas', label: 'Mis Productos', icon: Wallet },
  { id: 'trabajo', label: 'Trabajo', icon: Briefcase },
  { id: 'moto', label: 'Mi Moto', icon: Bike },
  { id: 'deudas', label: 'Deudas y Fijos', icon: CreditCard },
  { id: 'movimientos', label: 'Movimientos', icon: BookOpen },
  { id: 'respaldos', label: 'Respaldo y APK', icon: Shield },
];

export default function App() {
  const [initialLoad] = useState(() => loadState());
  const [state, setState] = useState<FinanceState>(initialLoad.state);
  const [storageAlert, setStorageAlert] = useState<string | null>(initialLoad.warning || null);
  const [activeTab, setActiveTab] = useState<TabId>('inicio');
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickKind, setQuickKind] = useState<QuickActionKind>('GASTO');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme || 'verde');
  }, [state.theme]);

  const commitState = (nextState: FinanceState): string | null => {
    const res = saveState(nextState);
    if (!res.ok) {
      const msg = res.error || 'Error guardando en el dispositivo.';
      setStorageAlert(msg);
      return msg;
    }
    setStorageAlert(null);
    setState(nextState);
    return null;
  };

  const openQuickAction = (kind: QuickActionKind = 'GASTO') => {
    setQuickKind(kind);
    setQuickOpen(true);
  };

  const navigateTo = (tab: string) => {
    setActiveTab(tab as TabId);
    setMobileMoreOpen(false);
  };

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[var(--cf-border)] bg-[var(--cf-surface)] sticky top-0 h-dvh">
        <div className="px-5 py-5 border-b border-[var(--cf-border)]">
          <h1 className="text-base font-bold tracking-tight">Control Financiero</h1>
          <p className="text-xs text-[var(--cf-text-muted)] mt-0.5">Tus finanzas reales en COP</p>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => openQuickAction('GASTO')}
            className="cf-btn-primary w-full min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Anotar rápido
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--cf-accent-soft)] text-[var(--cf-accent)]'
                    : 'text-[var(--cf-text-muted)] hover:text-[var(--cf-text)] hover:bg-white/[0.03]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 border-b border-[var(--cf-border)] bg-[var(--cf-surface)]/95 backdrop-blur-md flex items-center justify-between gap-4">
        <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
          Control Financiero
        </span>
        <button
          type="button"
          onClick={() => openQuickAction('GASTO')}
          className="cf-btn-primary min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Anotar
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-28 lg:pb-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
          {storageAlert && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/50 text-rose-200 flex items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Aviso importante</p>
                  <p className="mt-0.5">{storageAlert}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStorageAlert(null)}
                className="p-1 hover:bg-white/10 rounded-lg"
                aria-label="Cerrar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'inicio' && (
            <DashboardView
              state={state}
              onNavigate={navigateTo}
              onOpenQuickAction={openQuickAction}
              onUpdateWeeklyConfig={(cfg) => commitState({ ...state, weeklyConfig: cfg })}
              onConfirmUberTransit={(payload) => {
                const res = confirmUberTransitArrival(state, payload);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
            />
          )}

          {activeTab === 'proyecciones' && (
            <ProjectionsView
              state={state}
              onUpdateWeeklyConfig={(cfg) => commitState({ ...state, weeklyConfig: cfg })}
            />
          )}

          {activeTab === 'cuentas' && (
            <AccountsView
              state={state}
              onAddProduct={(payload) => {
                commitState({
                  ...state,
                  products: [
                    ...state.products,
                    {
                      ...payload,
                      id: uid('prod'),
                      createdAt: new Date().toISOString(),
                    },
                  ],
                });
              }}
              onUpdateProduct={(productId, updates) => {
                commitState({
                  ...state,
                  products: state.products.map((p) => (p.id === productId ? { ...p, ...updates } : p)),
                });
              }}
              onDeleteProduct={(productId) => {
                const res = deleteFinancialProduct(state, productId);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
              onChangeProductCategory={(productId, category) => {
                commitState(updateProductCategory(state, productId, category));
              }}
              onRecordCashReconciliation={(payload) => {
                const prod = state.products.find((p) => p.id === payload.accountId);
                if (!prod) return;
                const bookBal = computeProductBalance(prod, state.movements);
                commitState({
                  ...state,
                  reconciliations: [
                    {
                      id: uid('rec'),
                      accountId: prod.id,
                      cutoffIso: new Date().toISOString(),
                      bookBalanceCop: bookBal,
                      observedBalanceCop: payload.observedBalanceCop,
                      differenceCop: payload.observedBalanceCop - bookBal,
                      source: 'EFECTIVO_CONTEO',
                      notes: payload.notes,
                      denominations: payload.denominations,
                    },
                    ...state.reconciliations,
                  ],
                });
              }}
            />
          )}

          {activeTab === 'trabajo' && (
            <WorkUberView
              state={state}
              onOpenQuickAction={openQuickAction}
              onNavigateToProducts={() => navigateTo('cuentas')}
              onStartShift={() => {
                if (state.workShifts.some((s) => s.status === 'ABIERTA')) {
                  return 'Ya tienes un turno abierto.';
                }
                return commitState({
                  ...state,
                  workShifts: [
                    {
                      id: uid('shift'),
                      status: 'ABIERTA',
                      startedAt: new Date().toISOString(),
                      grossProductionCop: 0,
                      platformCostCop: 0,
                      netProductionCop: 0,
                      localizedCop: 0,
                      pendingCop: 0,
                      surplusCop: 0,
                      notes: '',
                      accountReconciliations: [],
                    },
                    ...state.workShifts,
                  ],
                });
              }}
              onCloseShift={(payload) => {
                const res = closeWorkShiftWithReconciliation(state, payload);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
              onRegisterPass={(payload) => {
                const res = registerUberPass(state, payload);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
              onSendUberToTransit={(payload) => {
                const res = sendUberToTransit(state, payload);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
              onConfirmUberTransit={(payload) => {
                const res = confirmUberTransitArrival(state, payload);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
            />
          )}

          {activeTab === 'moto' && (
            <MotoView
              state={state}
              onOpenQuickAction={openQuickAction}
              onAddVehicle={(veh) => {
                const vehId = uid('veh');
                const newVeh = { ...veh, id: vehId };
                const defaultRules = [
                  {
                    id: uid('mr'),
                    vehicleId: vehId,
                    concept: 'aceite' as const,
                    label: 'Cambio de aceite motor',
                    intervalKm: 2500,
                    lastKm: veh.odometerKm,
                    approxCostCop: 38000,
                  },
                  {
                    id: uid('mr'),
                    vehicleId: vehId,
                    concept: 'pastillas' as const,
                    label: 'Pastillas / Bandas de freno',
                    intervalKm: 6000,
                    lastKm: veh.odometerKm,
                    approxCostCop: 45000,
                  },
                  {
                    id: uid('mr'),
                    vehicleId: vehId,
                    concept: 'kit_arrastre' as const,
                    label: 'Kit de arrastre',
                    intervalKm: 12000,
                    lastKm: veh.odometerKm,
                    approxCostCop: 115000,
                  },
                ];
                commitState({
                  ...state,
                  vehicles: [...state.vehicles, newVeh],
                  maintenanceRules: [...state.maintenanceRules, ...defaultRules],
                });
              }}
              onUpdateOdometer={(vehicleId, odometerKm) => {
                commitState({
                  ...state,
                  vehicles: state.vehicles.map((v) => (v.id === vehicleId ? { ...v, odometerKm } : v)),
                });
              }}
            />
          )}

          {activeTab === 'deudas' && (
            <DebtsCommitmentsView
              state={state}
              onOpenQuickAction={openQuickAction}
              onAddDebt={(payload) => {
                commitState({
                  ...state,
                  debts: [
                    {
                      id: uid('debt'),
                      name: payload.name,
                      type: payload.type,
                      creditor: payload.creditor,
                      originalCapitalCop: payload.originalCapitalCop,
                      remainingBalanceCop: payload.remainingBalanceCop,
                      minimumPaymentCop: payload.minimumPaymentCop,
                      dueDateIso: payload.dueDateIso,
                      status: 'AL_DIA',
                      notes: payload.notes,
                      createdAt: new Date().toISOString(),
                    },
                    ...state.debts,
                  ],
                });
              }}
              onAddCommitment={(payload) => {
                commitState({
                  ...state,
                  commitments: [
                    {
                      id: uid('comm'),
                      name: payload.name,
                      expectedAmountCop: payload.expectedAmountCop,
                      frequency: payload.frequency,
                      nextDueDateIso: payload.nextDueDateIso,
                      category: payload.category,
                      status: 'ACTIVO',
                      notes: '',
                    },
                    ...state.commitments,
                  ],
                });
              }}
              onPayCommitment={(payload) => {
                const res = registerCommitmentPayment(state, payload);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
              onToggleCommitmentStatus={(commitmentId) => {
                commitState({
                  ...state,
                  commitments: state.commitments.map((c) =>
                    c.id === commitmentId
                      ? { ...c, status: c.status === 'ACTIVO' ? 'PAUSADO' : 'ACTIVO' }
                      : c
                  ),
                });
              }}
            />
          )}

          {activeTab === 'movimientos' && (
            <LedgerView
              state={state}
              onEditMovement={(id, updates) => {
                const res = editMovement(state, id, updates);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
              onVoidMovement={(id, reason) => {
                const res = voidMovement(state, id, reason);
                if (res.error) return res.error;
                return commitState(res.state);
              }}
            />
          )}

          {activeTab === 'respaldos' && (
            <BackupTermuxView
              state={state}
              onChangeTheme={(theme: ThemeId) => commitState({ ...state, theme })}
              onRestoreState={(newState) => commitState(newState)}
              onResetZero={() => commitState(createEmptyState(state.theme))}
              onLoadDemo={() => commitState(createStarterDemoState())}
            />
          )}
        </div>
      </main>

      {/* Global Floating Action Button (+) for Natural-Language Quick Entry */}
      <button
        type="button"
        onClick={() => openQuickAction('GASTO')}
        aria-label="Anotar movimiento rápido"
        title="Anotar rápido (ej: tinto 5000 efectivo)"
        className="cf-btn-primary fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-30 w-14 h-14 rounded-full shadow-lg shadow-black/40 flex items-center justify-center transition-transform active:scale-95"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-[var(--cf-surface)]/95 backdrop-blur-md border-t border-[var(--cf-border)] grid grid-cols-5 items-center"
      >
        {(
          [
            { id: 'inicio', label: 'Resumen', icon: LayoutDashboard },
            { id: 'cuentas', label: 'Productos', icon: Wallet },
            { id: 'trabajo', label: 'Trabajo', icon: Briefcase },
            { id: 'moto', label: 'Moto', icon: Bike },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
                active ? 'text-[var(--cf-accent)]' : 'text-[var(--cf-text-muted)]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMoreOpen(!mobileMoreOpen)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            ['proyecciones', 'deudas', 'movimientos', 'respaldos'].includes(activeTab)
              ? 'text-[var(--cf-accent)]'
              : 'text-[var(--cf-text-muted)]'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span className="text-[10px] font-medium whitespace-nowrap">Más</span>
        </button>
      </nav>

      {/* Mobile "Más" Sheet */}
      {mobileMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="cf-surface w-full rounded-t-2xl p-4 pb-20 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-semibold text-[var(--cf-text-muted)] px-2 pb-1">Más secciones</p>
            {(
              [
                { id: 'proyecciones', label: 'Proyecciones y Meta Semanal', icon: TrendingUp },
                { id: 'deudas', label: 'Deudas y Gastos Fijos', icon: CreditCard },
                { id: 'movimientos', label: 'Historial de Movimientos', icon: BookOpen },
                { id: 'respaldos', label: 'Respaldo, Temas y APK GitHub', icon: Shield },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full min-h-[48px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium ${
                    activeTab === item.id
                      ? 'bg-[var(--cf-accent-soft)] text-[var(--cf-accent)]'
                      : 'hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Global Quick Action Sheet */}
      <QuickActionSheet
        open={quickOpen}
        initialKind={quickKind}
        state={state}
        onClose={() => setQuickOpen(false)}
        onGoToProducts={() => navigateTo('cuentas')}
        onGoToMoto={() => navigateTo('moto')}
        onSubmitMovement={(payload) => {
          const res = registerMovement(state, payload);
          if (res.error) return res.error;
          return commitState(res.state);
        }}
        onSubmitFuel={(payload) => {
          const res = registerFuelLog(state, payload);
          if (res.error) return res.error;
          return commitState(res.state);
        }}
        onSubmitMaintenance={(payload) => {
          const res = registerMaintenanceLog(state, payload);
          if (res.error) return res.error;
          return commitState(res.state);
        }}
        onSubmitDebtPayment={(payload) => {
          const res = registerDebtPayment(state, payload);
          if (res.error) return res.error;
          return commitState(res.state);
        }}
      />
    </div>
  );
}
