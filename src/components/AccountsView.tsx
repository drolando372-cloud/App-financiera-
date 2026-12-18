import React, { useMemo, useState } from 'react';
import { Plus, Calculator, Trash2, Edit3, Percent, CreditCard, Landmark, Banknote, Smartphone, Car } from 'lucide-react';
import {
  FinanceState,
  FinancialProduct,
  ProductMoneyCategory,
  RealProductKind,
} from '../types/finance';
import {
  computeProductBalance,
  estimateMonthlyYieldCop,
  formatCOP,
  toIntCop,
} from '../engine/accounting';

interface AccountsViewProps {
  state: FinanceState;
  onAddProduct: (payload: Omit<FinancialProduct, 'id' | 'createdAt'>) => void;
  onUpdateProduct: (productId: string, updates: Partial<Omit<FinancialProduct, 'id' | 'createdAt'>>) => void;
  onDeleteProduct: (productId: string) => string | null;
  onChangeProductCategory: (productId: string, category: ProductMoneyCategory) => void;
  onRecordCashReconciliation: (payload: {
    accountId: string;
    observedBalanceCop: number;
    denominations: Record<string, number>;
    notes: string;
  }) => void;
}

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];

const KIND_META: Record<
  RealProductKind,
  { label: string; defaultCat: ProductMoneyCategory; icon: React.ComponentType<{ className?: string }> }
> = {
  billetera_digital: { label: 'Billetera digital', defaultCat: 'LIBRE', icon: Smartphone },
  cuenta_ahorros: { label: 'Cuenta de ahorros', defaultCat: 'LIBRE', icon: Landmark },
  cajita_rentable: { label: 'Cajita / Bolsillo rentable', defaultCat: 'AHORRO', icon: Percent },
  efectivo: { label: 'Efectivo', defaultCat: 'LIBRE', icon: Banknote },
  tarjeta_credito: { label: 'Tarjeta de crédito', defaultCat: 'PASIVO', icon: CreditCard },
  cdt: { label: 'CDT / Inversión', defaultCat: 'AHORRO', icon: Landmark },
  plataforma: { label: 'Plataforma (Uber / App)', defaultCat: 'PLATAFORMA', icon: Car },
};

const QUICK_TEMPLATES: Array<{
  label: string;
  name: string;
  institution: string;
  kind: RealProductKind;
  category: ProductMoneyCategory;
  annualYieldPct?: string;
}> = [
  { label: 'Nequi', name: 'Nequi', institution: 'Nequi', kind: 'billetera_digital', category: 'LIBRE' },
  { label: 'DaviPlata', name: 'DaviPlata', institution: 'DaviPlata', kind: 'billetera_digital', category: 'LIBRE' },
  { label: 'Bancolombia', name: 'Bancolombia Ahorros', institution: 'Bancolombia', kind: 'cuenta_ahorros', category: 'LIBRE' },
  { label: 'Cajita Nu', name: 'Cajita Nu', institution: 'Nu Colombia', kind: 'cajita_rentable', category: 'AHORRO', annualYieldPct: '12' },
  { label: 'Efectivo', name: 'Efectivo', institution: 'Caja física', kind: 'efectivo', category: 'LIBRE' },
  { label: 'Tarjeta de Crédito', name: 'Tarjeta de Crédito', institution: 'Banco', kind: 'tarjeta_credito', category: 'PASIVO' },
  { label: 'Billetera Uber', name: 'Billetera Uber', institution: 'Uber', kind: 'plataforma', category: 'PLATAFORMA' },
];

export const AccountsView: React.FC<AccountsViewProps> = ({
  state,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onChangeProductCategory,
  onRecordCashReconciliation,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [kind, setKind] = useState<RealProductKind>('billetera_digital');
  const [category, setCategory] = useState<ProductMoneyCategory>('LIBRE');
  const [openingRaw, setOpeningRaw] = useState('0');
  const [yieldRaw, setYieldRaw] = useState('');
  const [creditLimitRaw, setCreditLimitRaw] = useState('');
  const [cutoffDayRaw, setCutoffDayRaw] = useState('');
  const [dueDayRaw, setDueDayRaw] = useState('');
  const [linkedProductId, setLinkedProductId] = useState('');

  // Cash Counter
  const cashProducts = useMemo(
    () => state.products.filter((p) => p.kind === 'efectivo'),
    [state.products]
  );
  const [showCashCounter, setShowCashCounter] = useState(false);
  const [cashProdId, setCashProdId] = useState(() => cashProducts[0]?.id || '');
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({});
  const [cashReconMessage, setCashReconMessage] = useState<string | null>(null);

  const countedTotalCop = useMemo(
    () => DENOMINATIONS.reduce((sum, d) => sum + d * (denomCounts[String(d)] || 0), 0),
    [denomCounts]
  );

  const selectedCashProd = cashProducts.find((p) => p.id === cashProdId) || cashProducts[0];
  const selectedCashBook = selectedCashProd ? computeProductBalance(selectedCashProd, state.movements) : 0;
  const cashDelta = countedTotalCop - selectedCashBook;

  const destinationOptions = useMemo(
    () => state.products.filter((p) => p.kind !== 'plataforma' && p.kind !== 'tarjeta_credito'),
    [state.products]
  );

  const openNewForm = (tpl?: (typeof QUICK_TEMPLATES)[number]) => {
    setEditingId(null);
    if (tpl) {
      setName(tpl.name);
      setInstitution(tpl.institution);
      setKind(tpl.kind);
      setCategory(tpl.category);
      setYieldRaw(tpl.annualYieldPct || '');
    } else {
      setName('');
      setInstitution('');
      setKind('billetera_digital');
      setCategory('LIBRE');
      setYieldRaw('');
    }
    setOpeningRaw('0');
    setCreditLimitRaw('');
    setCutoffDayRaw('');
    setDueDayRaw('');
    setLinkedProductId(destinationOptions[0]?.id || '');
    setShowForm(true);
  };

  const openEditForm = (p: FinancialProduct) => {
    setEditingId(p.id);
    setName(p.name);
    setInstitution(p.institution);
    setKind(p.kind);
    setCategory(p.category);
    setOpeningRaw(String(p.openingBalanceCop));
    setYieldRaw(p.annualYieldPct !== undefined ? String(p.annualYieldPct) : '');
    setCreditLimitRaw(p.creditLimitCop !== undefined ? String(p.creditLimitCop) : '');
    setCutoffDayRaw(p.cutoffDay !== undefined ? String(p.cutoffDay) : '');
    setDueDayRaw(p.dueDay !== undefined ? String(p.dueDay) : '');
    setLinkedProductId(p.linkedSettlementProductId || '');
    setShowForm(true);
  };

  const handleKindChange = (newKind: RealProductKind) => {
    setKind(newKind);
    setCategory(KIND_META[newKind].defaultCat);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const payload: Omit<FinancialProduct, 'id' | 'createdAt'> = {
      name: name.trim(),
      institution: institution.trim() || name.trim(),
      kind,
      category:
        kind === 'tarjeta_credito'
          ? 'PASIVO'
          : kind === 'plataforma'
            ? 'PLATAFORMA'
            : category === 'PASIVO' || category === 'PLATAFORMA'
              ? 'LIBRE'
              : category,
      openingBalanceCop: Math.max(0, toIntCop(openingRaw)),
      annualYieldPct:
        yieldRaw && Number.parseFloat(yieldRaw) > 0 ? Number.parseFloat(yieldRaw) : undefined,
      creditLimitCop:
        kind === 'tarjeta_credito' && creditLimitRaw ? Math.max(0, toIntCop(creditLimitRaw)) : undefined,
      cutoffDay:
        kind === 'tarjeta_credito' && cutoffDayRaw
          ? Math.min(31, Math.max(1, toIntCop(cutoffDayRaw)))
          : undefined,
      dueDay:
        kind === 'tarjeta_credito' && dueDayRaw
          ? Math.min(31, Math.max(1, toIntCop(dueDayRaw)))
          : undefined,
      linkedSettlementProductId:
        kind === 'plataforma' && linkedProductId ? linkedProductId : undefined,
    };

    if (editingId) {
      onUpdateProduct(editingId, payload);
    } else {
      onAddProduct(payload);
    }
    setShowForm(false);
    setEditingId(null);
  };

  const handleSaveCashCount = () => {
    if (!selectedCashProd) return;
    onRecordCashReconciliation({
      accountId: selectedCashProd.id,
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
          <h2 className="text-lg font-semibold">Mis Productos Financieros</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            Registra tus cuentas reales (Nequi, Nu, Bancolombia, Efectivo, Tarjetas, Uber) y clasifica cada producto
            como Libre, Apartado o Ahorro
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cashProducts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCashCounter(!showCashCounter)}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
            >
              <Calculator className="w-4 h-4 text-[var(--cf-accent)]" />
              Contar billetes
            </button>
          )}
          <button
            type="button"
            onClick={() => openNewForm()}
            className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Agregar producto real
          </button>
        </div>
      </div>

      {/* Empty State / Quick Templates */}
      {state.products.length === 0 && !showForm && (
        <section className="cf-surface rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold">Empieza agregando tus productos reales</h3>
            <p className="text-xs text-[var(--cf-text-muted)] mt-1">
              No creamos cuentas falsas ni inventamos saldos. Elige uno de los productos más comunes o crea el tuyo:
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => openNewForm(tpl)}
                className="min-h-[42px] px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-[var(--cf-border-strong)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--cf-accent)]" />
                {tpl.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Create / Edit Product Form */}
      {showForm && (
        <form onSubmit={handleFormSubmit} className="cf-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {editingId ? 'Editar producto financiero' : 'Agregar producto financiero real'}
            </h3>
            {!editingId && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => openNewForm(tpl)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-[var(--cf-text-muted)]"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Tipo de producto</label>
              <select
                value={kind}
                onChange={(e) => handleKindChange(e.target.value as RealProductKind)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              >
                <option value="billetera_digital">Billetera digital (Nequi, DaviPlata)</option>
                <option value="cuenta_ahorros">Cuenta de ahorros (Bancolombia, etc.)</option>
                <option value="cajita_rentable">Cajita o bolsillo rentable (Nu, Lulo)</option>
                <option value="efectivo">Efectivo en mano / casa</option>
                <option value="tarjeta_credito">Tarjeta de crédito</option>
                <option value="cdt">CDT / Inversión</option>
                <option value="plataforma">Plataforma (Uber, DiDi, Rappi)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Nombre del producto</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Nequi, Cajita Nu, Tarjeta Bancolombia"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Entidad / Banco</label>
              <input
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ej: Nu Colombia, Bancolombia"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                {kind === 'tarjeta_credito'
                  ? editingId
                    ? 'Deuda inicial de tarjeta (COP)'
                    : '¿Cuánto debes hoy en la tarjeta? (COP)'
                  : editingId
                    ? 'Saldo inicial base (COP)'
                    : '¿Cuánto dinero tienes hoy ahí? (COP)'}
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={openingRaw}
                onChange={(e) => setOpeningRaw(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>

            {kind !== 'tarjeta_credito' && kind !== 'plataforma' && (
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                  Clasificación (toda la cuenta)
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductMoneyCategory)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                >
                  <option value="LIBRE">Libre (para gastos del día a día)</option>
                  <option value="APARTADO">Apartado (reservado para pagos/moto)</option>
                  <option value="AHORRO">Ahorro (metas / no tocar)</option>
                </select>
              </div>
            )}

            {(kind === 'cajita_rentable' || kind === 'cuenta_ahorros' || kind === 'cdt' || kind === 'billetera_digital') && (
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                  Rentabilidad anual (% E.A. opcional)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={yieldRaw}
                  onChange={(e) => setYieldRaw(e.target.value)}
                  placeholder="Ej: 12 o 9.5"
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
                />
              </div>
            )}

            {kind === 'tarjeta_credito' && (
              <>
                <div>
                  <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Cupo total (COP)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={creditLimitRaw}
                    onChange={(e) => setCreditLimitRaw(e.target.value)}
                    placeholder="Ej: 2000000"
                    className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Día corte</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={cutoffDayRaw}
                      onChange={(e) => setCutoffDayRaw(e.target.value)}
                      placeholder="15"
                      className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Día pago</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={dueDayRaw}
                      onChange={(e) => setDueDayRaw(e.target.value)}
                      placeholder="2"
                      className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
                    />
                  </div>
                </div>
              </>
            )}

            {kind === 'plataforma' && (
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">
                  ¿A qué cuenta te consigna los martes?
                </label>
                <select
                  value={linkedProductId}
                  onChange={(e) => setLinkedProductId(e.target.value)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                >
                  <option value="">Elegir después...</option>
                  {destinationOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium"
            >
              Cancelar
            </button>
            <button type="submit" className="cf-btn-primary min-h-[42px] px-5 rounded-xl text-xs font-semibold">
              {editingId ? 'Guardar cambios' : 'Crear producto'}
            </button>
          </div>
        </form>
      )}

      {/* Cash Counter */}
      {showCashCounter && cashProducts.length > 0 && (
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Contador rápido de billetes y monedas</h3>
              <p className="text-xs text-[var(--cf-text-muted)]">
                Cuenta tu efectivo físico y compáralo con lo que marca la app.
              </p>
            </div>
            <select
              value={cashProdId}
              onChange={(e) => setCashProdId(e.target.value)}
              className="cf-input min-h-[40px] px-3 rounded-xl text-sm"
            >
              {cashProducts.map((cp) => (
                <option key={cp.id} value={cp.id}>
                  {cp.name} (En app: {formatCOP(computeProductBalance(cp, state.movements))})
                </option>
              ))}
            </select>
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

      {/* Real Products Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {state.products.map((prod) => {
          const bal = computeProductBalance(prod, state.movements);
          const meta = KIND_META[prod.kind] || KIND_META.billetera_digital;
          const Icon = meta.icon;
          const monthlyYield = estimateMonthlyYieldCop(prod, bal);
          const isCard = prod.kind === 'tarjeta_credito';
          const isPlatform = prod.kind === 'plataforma';
          const linkedDest = prod.linkedSettlementProductId
            ? state.products.find((p) => p.id === prod.linkedSettlementProductId)
            : null;
          const creditAvail = isCard && prod.creditLimitCop ? Math.max(0, prod.creditLimitCop - bal) : 0;
          const creditUsagePct =
            isCard && prod.creditLimitCop && prod.creditLimitCop > 0
              ? Math.min(100, Math.round((Math.max(0, bal) / prod.creditLimitCop) * 100))
              : 0;

          return (
            <section key={prod.id} className="cf-surface rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-[var(--cf-accent-soft)] text-[var(--cf-accent)] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold truncate">{prod.name}</h3>
                    <p className="text-xs text-[var(--cf-text-muted)] truncate">
                      {meta.label}
                      {prod.institution && prod.institution !== prod.name ? ` · ${prod.institution}` : ''}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-[11px] text-[var(--cf-text-muted)]">
                    {isCard ? 'Deuda actual' : 'Saldo'}
                  </p>
                  <p
                    className={`font-mono-num text-xl font-bold ${
                      isCard ? 'text-rose-400' : bal < 0 ? 'text-rose-400' : 'text-[var(--cf-text)]'
                    }`}
                  >
                    {formatCOP(bal)}
                  </p>
                </div>
              </div>

              {/* Yield info */}
              {prod.annualYieldPct && prod.annualYieldPct > 0 && !isCard && (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs">
                  <span className="text-emerald-300 font-medium">
                    Rinde {prod.annualYieldPct}% E.A.
                  </span>
                  <span className="font-mono-num font-semibold text-emerald-300">
                    ~+{formatCOP(monthlyYield)}/mes
                  </span>
                </div>
              )}

              {/* Credit Card details */}
              {isCard && (
                <div className="space-y-2 pt-1">
                  {prod.creditLimitCop ? (
                    <>
                      <div className="flex justify-between text-xs text-[var(--cf-text-muted)]">
                        <span>Cupo: <strong className="font-mono-num text-[var(--cf-text)]">{formatCOP(prod.creditLimitCop)}</strong></span>
                        <span>Disponible: <strong className="font-mono-num text-emerald-400">{formatCOP(creditAvail)}</strong></span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-rose-400"
                          style={{ width: `${creditUsagePct}%` }}
                        />
                      </div>
                    </>
                  ) : null}
                  {(prod.cutoffDay || prod.dueDay) && (
                    <p className="text-[11px] text-[var(--cf-text-muted)]">
                      {prod.cutoffDay ? `Corte día ${prod.cutoffDay}` : ''}
                      {prod.cutoffDay && prod.dueDay ? ' · ' : ''}
                      {prod.dueDay ? `Pago día ${prod.dueDay}` : ''}
                    </p>
                  )}
                </div>
              )}

              {/* Platform linked settlement account */}
              {isPlatform && (
                <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-[var(--cf-border)] text-xs text-[var(--cf-text-muted)]">
                  Consignación semanal vinculada a:{' '}
                  <strong className="text-[var(--cf-text)]">
                    {linkedDest ? linkedDest.name : 'Sin vincular (edita para elegir)'}
                  </strong>
                </div>
              )}

              {/* Whole-product category selector (Libre / Apartado / Ahorro) */}
              {!isCard && !isPlatform && (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-[var(--cf-text-muted)]">Uso de este producto (todo el saldo):</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'LIBRE', label: 'Libre' },
                        { id: 'APARTADO', label: 'Apartado' },
                        { id: 'AHORRO', label: 'Ahorro' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => onChangeProductCategory(prod.id, cat.id)}
                        className={`min-h-[36px] rounded-xl text-xs font-medium transition-colors ${
                          prod.category === cat.id
                            ? 'cf-btn-primary'
                            : 'bg-white/[0.04] text-[var(--cf-text-muted)] hover:bg-white/[0.08]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Edit & Delete Actions */}
              <div className="pt-2 border-t border-[var(--cf-border)] flex items-center justify-between gap-2">
                {confirmDeleteId === prod.id ? (
                  <div className="flex items-center justify-between w-full gap-2 text-xs">
                    <span className="text-rose-300">¿Eliminar este producto y sus movimientos?</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteProduct(prod.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-rose-600 text-white font-semibold"
                      >
                        Sí, eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[var(--cf-border-strong)]"
                      >
                        No
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditForm(prod)}
                      className="min-h-[36px] px-3 rounded-xl hover:bg-white/5 text-xs text-[var(--cf-text-muted)] hover:text-[var(--cf-text)] inline-flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(prod.id)}
                      className="min-h-[36px] px-3 rounded-xl hover:bg-rose-500/10 text-xs text-rose-400 inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
