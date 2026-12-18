import React, { useMemo, useState } from 'react';
import { Plus, Calculator, Wallet } from 'lucide-react';
import {
  AccountUsageType,
  ComponentType,
  FinanceState,
  FundCategory,
  InstitutionType,
  ProductType,
} from '../types/finance';
import {
  computeAccountAllocatedCop,
  computeAccountBalance,
  computeAccountUnassignedCop,
  computeFundBalance,
  formatCOP,
  toIntCop,
} from '../engine/accounting';

interface AccountsViewProps {
  state: FinanceState;
  onAddAccountHierarchy: (payload: {
    institutionName: string;
    institutionType: InstitutionType;
    productName: string;
    productType: ProductType;
    accountName: string;
    componentType: ComponentType;
    usageType: AccountUsageType;
    openingBalanceCop: number;
  }) => void;
  onCreateFund: (payload: {
    accountId: string;
    name: string;
    category: FundCategory;
    targetAmountCop?: number;
  }) => void;
  onAllocateOrReleaseFund: (payload: {
    fundId: string;
    type: 'ASIGNACION' | 'LIBERACION';
    amountCop: number;
    note?: string;
  }) => string | null;
  onRecordCashReconciliation: (payload: {
    accountId: string;
    observedBalanceCop: number;
    denominations: Record<string, number>;
    notes: string;
  }) => void;
}

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];

const USAGE_LABELS: Record<AccountUsageType, string> = {
  DISPONIBLE: 'Plata libre',
  AHORRO: 'Ahorro',
  OPERATIVO: 'Para trabajar',
  RESERVA: 'Apartado',
  PLATAFORMA: 'App / Uber',
  RESTRINGIDO: 'Bloqueado',
};

export const AccountsView: React.FC<AccountsViewProps> = ({
  state,
  onAddAccountHierarchy,
  onCreateFund,
  onAllocateOrReleaseFund,
  onRecordCashReconciliation,
}) => {
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [instName, setInstName] = useState('');
  const [accName, setAccName] = useState('');
  const [accKind, setAccKind] = useState<'digital' | 'efectivo' | 'ahorro' | 'plataforma'>('digital');
  const [openingRaw, setOpeningRaw] = useState('0');

  const [showNewFund, setShowNewFund] = useState(false);
  const [fundAccId, setFundAccId] = useState(() => state.accounts[0]?.id || '');
  const [fundName, setFundName] = useState('');
  const [fundCat, setFundCat] = useState<FundCategory>('RESERVA');
  const [fundTargetRaw, setFundTargetRaw] = useState('');
  const [fundActionId, setFundActionId] = useState<string | null>(null);
  const [fundActionType, setFundActionType] = useState<'ASIGNACION' | 'LIBERACION'>('ASIGNACION');
  const [fundActionAmount, setFundActionAmount] = useState('');
  const [fundError, setFundError] = useState<string | null>(null);

  const cashAccounts = useMemo(
    () =>
      state.accounts.filter(
        (a) =>
          a.componentType === 'EFECTIVO_BILLETERA' ||
          a.componentType === 'EFECTIVO_MONEDAS' ||
          a.componentType === 'EFECTIVO_CASA'
      ),
    [state.accounts]
  );
  const [showCashCounter, setShowCashCounter] = useState(false);
  const [cashAccId, setCashAccId] = useState(() => cashAccounts[0]?.id || '');
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({});
  const [cashReconMessage, setCashReconMessage] = useState<string | null>(null);

  const countedTotalCop = useMemo(
    () => DENOMINATIONS.reduce((sum, d) => sum + d * (denomCounts[String(d)] || 0), 0),
    [denomCounts]
  );

  const selectedCashAcc = cashAccounts.find((a) => a.id === cashAccId) || cashAccounts[0];
  const selectedCashBook = selectedCashAcc ? computeAccountBalance(selectedCashAcc, state.movements) : 0;
  const cashDelta = countedTotalCop - selectedCashBook;

  const handleCreateAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    const mapKind: Record<
      typeof accKind,
      { instType: InstitutionType; prodType: ProductType; compType: ComponentType; usage: AccountUsageType }
    > = {
      digital: {
        instType: 'fintech',
        prodType: 'deposito_bajo_monto',
        compType: 'SALDO_PRINCIPAL',
        usage: 'DISPONIBLE',
      },
      efectivo: {
        instType: 'caja_fisica',
        prodType: 'efectivo',
        compType: 'EFECTIVO_BILLETERA',
        usage: 'OPERATIVO',
      },
      ahorro: {
        instType: 'banco',
        prodType: 'cuenta_ahorros',
        compType: 'CAJITA_REAL',
        usage: 'AHORRO',
      },
      plataforma: {
        instType: 'plataforma',
        prodType: 'billetera_plataforma',
        compType: 'SALDO_PLATAFORMA',
        usage: 'PLATAFORMA',
      },
    };
    const cfg = mapKind[accKind];
    onAddAccountHierarchy({
      institutionName: instName.trim() || accName.trim(),
      institutionType: cfg.instType,
      productName: accName.trim(),
      productType: cfg.prodType,
      accountName: accName.trim(),
      componentType: cfg.compType,
      usageType: cfg.usage,
      openingBalanceCop: toIntCop(openingRaw),
    });
    setInstName('');
    setAccName('');
    setOpeningRaw('0');
    setShowNewAccount(false);
  };

  const handleCreateFundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fundName.trim() || !fundAccId) return;
    onCreateFund({
      accountId: fundAccId,
      name: fundName.trim(),
      category: fundCat,
      targetAmountCop: fundTargetRaw ? toIntCop(fundTargetRaw) : undefined,
    });
    setFundName('');
    setFundTargetRaw('');
    setShowNewFund(false);
  };

  const handleFundTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fundActionId) return;
    setFundError(null);
    const err = onAllocateOrReleaseFund({
      fundId: fundActionId,
      type: fundActionType,
      amountCop: toIntCop(fundActionAmount),
    });
    if (err) {
      setFundError(err);
      return;
    }
    setFundActionId(null);
    setFundActionAmount('');
  };

  const handleSaveCashCount = () => {
    if (!selectedCashAcc) return;
    onRecordCashReconciliation({
      accountId: selectedCashAcc.id,
      observedBalanceCop: countedTotalCop,
      denominations: denomCounts,
      notes: `Conteo físico (${cashDelta === 0 ? 'Cuadrado exacto' : `Diferencia ${formatCOP(cashDelta, true)}`})`,
    });
    setCashReconMessage(
      `Contaste ${formatCOP(countedTotalCop)} · La app marcaba ${formatCOP(selectedCashBook)} (${formatCOP(cashDelta, true)}).`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Mis Cuentas y Apartados</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            Mira dónde está cada peso y separa plata en apartados para no gastártela por error
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCashCounter(!showCashCounter)}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
          >
            <Calculator className="w-4 h-4 text-[var(--cf-accent)]" />
            Contar billetes
          </button>
          <button
            type="button"
            onClick={() => setShowNewFund(!showNewFund)}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
          >
            <Wallet className="w-4 h-4 text-[var(--cf-accent)]" />
            Crear apartado
          </button>
          <button
            type="button"
            onClick={() => setShowNewAccount(!showNewAccount)}
            className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Agregar cuenta
          </button>
        </div>
      </div>

      {/* Simple New Account Form */}
      {showNewAccount && (
        <form onSubmit={handleCreateAccountSubmit} className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Nueva cuenta o billetera</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Nombre (ej. DaviPlata, Caja)</label>
              <input
                required
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="Ej: Bancolombia"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Tipo</label>
              <select
                value={accKind}
                onChange={(e) => setAccKind(e.target.value as typeof accKind)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                <option value="digital">Cuenta o billetera para gastar</option>
                <option value="ahorro">Cuenta o cajita de ahorro</option>
                <option value="efectivo">Efectivo en mano / casa</option>
                <option value="plataforma">Billetera de plataforma (Uber, etc.)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Cuánto tienes hoy ahí?</label>
              <input
                type="number"
                inputMode="numeric"
                value={openingRaw}
                onChange={(e) => setOpeningRaw(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button type="submit" className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold">
                Guardar
              </button>
              <button
                type="button"
                onClick={() => setShowNewAccount(false)}
                className="min-h-[42px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Cerrar
              </button>
            </div>
          </div>
        </form>
      )}

      {/* New Apartado / Fund Form */}
      {showNewFund && (
        <form onSubmit={handleCreateFundSubmit} className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Nuevo apartado (para separar plata sin sacarla de tu cuenta)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿En qué cuenta está guardada?</label>
              <select
                value={fundAccId}
                onChange={(e) => setFundAccId(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                {state.accounts
                  .filter((a) => a.usageType !== 'PLATAFORMA' && a.usageType !== 'RESTRINGIDO')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatCOP(computeAccountUnassignedCop(a, state))} libre)
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Para qué es?</label>
              <input
                required
                value={fundName}
                onChange={(e) => setFundName(e.target.value)}
                placeholder="Ej: Aceite moto, Arriendo"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Tipo</label>
              <select
                value={fundCat}
                onChange={(e) => setFundCat(e.target.value as FundCategory)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                <option value="RESERVA">Reserva para un gasto</option>
                <option value="AHORRO">Ahorro / Meta</option>
                <option value="OPERATIVO">Plata de trabajo</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                inputMode="numeric"
                value={fundTargetRaw}
                onChange={(e) => setFundTargetRaw(e.target.value)}
                placeholder="Meta (opcional)"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
              <button type="submit" className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold shrink-0">
                Crear
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Cash Counter */}
      {showCashCounter && (
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Contador rápido de billetes y monedas</h3>
              <p className="text-xs text-[var(--cf-text-muted)]">
                Cuenta tu efectivo físico y compáralo con lo que marca la app.
              </p>
            </div>
            {cashAccounts.length > 0 && (
              <select
                value={cashAccId}
                onChange={(e) => setCashAccId(e.target.value)}
                className="cf-input min-h-[40px] px-3 rounded-xl text-sm"
              >
                {cashAccounts.map((ca) => (
                  <option key={ca.id} value={ca.id}>
                    {ca.name} (En app: {formatCOP(computeAccountBalance(ca, state.movements))})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {DENOMINATIONS.map((denom) => (
              <div key={denom} className="p-2.5 rounded-xl bg-white/[0.02] border border-[var(--cf-border)]">
                <label className="block font-mono-num text-xs text-[var(--cf-text-muted)] mb-1">
                  {formatCOP(denom)}
                </label>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={denomCounts[String(denom)] || ''}
                  onChange={(e) =>
                    setDenomCounts((prev) => ({
                      ...prev,
                      [String(denom)]: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0),
                    }))
                  }
                  placeholder="0"
                  className="cf-input w-full min-h-[38px] px-2.5 rounded-lg font-mono-num text-sm"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[var(--cf-border)]">
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <span>
                Contado: <strong className="font-mono-num text-base">{formatCOP(countedTotalCop)}</strong>
              </span>
              <span>
                En app: <strong className="font-mono-num text-base">{formatCOP(selectedCashBook)}</strong>
              </span>
              <span>
                Diferencia:{' '}
                <strong
                  className={`font-mono-num text-base ${
                    cashDelta === 0 ? 'text-emerald-400' : cashDelta > 0 ? 'text-amber-300' : 'text-rose-400'
                  }`}
                >
                  {formatCOP(cashDelta, true)}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDenomCounts({})}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={handleSaveCashCount}
                className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold"
              >
                Guardar conteo
              </button>
            </div>
          </div>
          {cashReconMessage && <p className="text-xs text-emerald-400 font-medium">{cashReconMessage}</p>}
        </section>
      )}

      {/* Clean Cards Grid for Accounts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {state.accounts.map((acc) => {
          const bookBal = computeAccountBalance(acc, state.movements);
          const allocated = computeAccountAllocatedCop(acc.id, state);
          const unassigned = bookBal - allocated;
          const accFunds = state.funds.filter((f) => f.accountId === acc.id);

          return (
            <section key={acc.id} className="cf-surface rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">{acc.name}</h3>
                  <p className="text-xs text-[var(--cf-text-muted)] mt-0.5">
                    {USAGE_LABELS[acc.usageType]}
                    {allocated > 0 && ` · Libre sin apartados: ${formatCOP(unassigned)}`}
                  </p>
                </div>
                <span
                  className={`font-mono-num text-xl font-bold ${
                    bookBal < 0 ? 'text-rose-400' : 'text-[var(--cf-text)]'
                  }`}
                >
                  {formatCOP(bookBal)}
                </span>
              </div>

              {accFunds.length > 0 && (
                <div className="pt-3 border-t border-[var(--cf-border)] space-y-2.5">
                  <p className="text-[11px] font-medium text-[var(--cf-text-muted)]">Apartados dentro de esta cuenta</p>
                  {accFunds.map((f) => {
                    const fBal = computeFundBalance(f.id, state);
                    const pct = f.targetAmountCop
                      ? Math.min(100, Math.round((fBal / f.targetAmountCop) * 100))
                      : null;

                    return (
                      <div key={f.id} className="p-3 rounded-xl bg-white/[0.02] border border-[var(--cf-border)] space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <span className="font-semibold">{f.name}</span>
                            {f.targetAmountCop && (
                              <span className="text-[var(--cf-text-muted)]">
                                {' '}
                                · Meta {formatCOP(f.targetAmountCop)} ({pct}%)
                              </span>
                            )}
                          </div>
                          <span className="font-mono-num font-bold text-amber-300">{formatCOP(fBal)}</span>
                        </div>
                        {pct !== null && (
                          <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-amber-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setFundActionId(f.id);
                              setFundActionType('ASIGNACION');
                              setFundError(null);
                            }}
                            className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-medium"
                          >
                            + Meter plata
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFundActionId(f.id);
                              setFundActionType('LIBERACION');
                              setFundError(null);
                            }}
                            className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-medium"
                          >
                            Liberar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Fund Allocation / Release Modal */}
      {fundActionId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleFundTransfer} className="cf-surface rounded-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="text-sm font-semibold">
              {fundActionType === 'ASIGNACION' ? 'Separar plata en este apartado' : 'Devolver plata a saldo libre'}
            </h3>
            {fundError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 p-2.5 rounded-xl border border-rose-500/30">
                {fundError}
              </p>
            )}
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Valor (COP)</label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={fundActionAmount}
                onChange={(e) => setFundActionAmount(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFundActionId(null)}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Cancelar
              </button>
              <button type="submit" className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold">
                Confirmar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
