import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Sparkles, X } from 'lucide-react';
import { FinanceState, MaintenanceConcept, MovementType } from '../types/finance';
import { computeProductBalance, formatCOP, toIntCop, uid } from '../engine/accounting';
import { cleanVoiceTranscript, parseNaturalEntry, pickBestTranscript } from '../engine/nlpParser';
import { isVoiceDictationSupported, startVoiceDictation } from '../engine/voiceDictation';

export type QuickActionKind = 'GASTO' | 'INGRESO' | 'TRANSFERENCIA' | 'DEUDA' | 'TANQUEO' | 'SERVICIO';

interface QuickActionSheetProps {
  open: boolean;
  initialKind?: QuickActionKind;
  state: FinanceState;
  onClose: () => void;
  onGoToProducts: () => void;
  onGoToMoto: () => void;
  onSubmitMovement: (payload: {
    idempotencyKey: string;
    type: MovementType;
    amountCop: number;
    accountId: string;
    toAccountId?: string;
    category: string;
    concept: string;
    notes?: string;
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
  { id: 'TRANSFERENCIA', label: 'Transferencia' },
  { id: 'TANQUEO', label: 'Tanqueo' },
  { id: 'SERVICIO', label: 'Servicio Moto' },
  { id: 'DEUDA', label: 'Pagar Deuda' },
];

export const QuickActionSheet: React.FC<QuickActionSheetProps> = ({
  open,
  initialKind = 'GASTO',
  state,
  onClose,
  onGoToProducts,
  onGoToMoto,
  onSubmitMovement,
  onSubmitFuel,
  onSubmitMaintenance,
  onSubmitDebtPayment,
}) => {
  const [smartText, setSmartText] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const cancelVoiceRef = useRef<(() => void) | null>(null);
  const prevOpenRef = useRef(false);

  const [kind, setKind] = useState<QuickActionKind>(initialKind);
  const [amountRaw, setAmountRaw] = useState('');
  const [accountId, setAccountId] = useState(() => state.products[0]?.id || '');
  const [toAccountId, setToAccountId] = useState(() => state.products[1]?.id || state.products[0]?.id || '');
  const [category, setCategory] = useState('Alimentación');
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

  // Only reset fields when transitioning from closed -> open, NEVER when accountId/toAccountId update while typing or dictating
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;

    if (justOpened) {
      setKind(initialKind);
      setSmartText('');
      setVoiceError(null);
      setError(null);
      setAmountRaw('');
      setConcept('');
      setNotes('');
      if (state.products[0]) {
        setAccountId((prev) => (prev && state.products.some((p) => p.id === prev) ? prev : state.products[0].id));
      }
      if (state.products.length > 0) {
        const fallbackTo = state.products[1]?.id || state.products[0].id;
        setToAccountId((prev) => (prev && state.products.some((p) => p.id === prev) ? prev : fallbackTo));
      }
      if (state.vehicles[0]) {
        setVehicleId((prev) => (prev && state.vehicles.some((v) => v.id === prev) ? prev : state.vehicles[0].id));
      }
      if (activeDebts[0]) {
        setDebtId((prev) => (prev && activeDebts.some((d) => d.id === prev) ? prev : activeDebts[0].id));
      }
    } else if (!open) {
      cancelVoiceRef.current?.();
      cancelVoiceRef.current = null;
      setListening(false);
    }
  }, [open, initialKind, state.products, state.vehicles, activeDebts]);

  const parsedPreview = useMemo(() => {
    if (!smartText.trim()) return null;
    return parseNaturalEntry(smartText, state.products);
  }, [smartText, state.products]);

  const handleSmartInputChange = (val: string) => {
    setSmartText(val);
    setVoiceError(null);
    if (!val.trim()) return;
    const parsed = parseNaturalEntry(val, state.products);
    if (parsed.type === 'INGRESO' || parsed.type === 'GASTO' || parsed.type === 'TRANSFERENCIA') {
      setKind(parsed.type);
    }
    if (parsed.amountCop > 0) {
      setAmountRaw(String(parsed.amountCop));
    }
    if (parsed.accountId) {
      setAccountId(parsed.accountId);
    }
    if (parsed.toAccountId) {
      setToAccountId(parsed.toAccountId);
    }
    setCategory(parsed.category);
    setConcept(parsed.concept);
  };

  const handleVoiceToggle = () => {
    if (listening) {
      cancelVoiceRef.current?.();
      cancelVoiceRef.current = null;
      setListening(false);
      return;
    }
    setVoiceError(null);
    setListening(true);
    cancelVoiceRef.current = startVoiceDictation({
      onInterim: (interim) => {
        const cleaned = cleanVoiceTranscript(interim, state.products);
        handleSmartInputChange(cleaned);
      },
      onTranscript: (transcript, alternatives) => {
        const best = pickBestTranscript(
          alternatives && alternatives.length > 0 ? alternatives : [transcript],
          state.products
        );
        handleSmartInputChange(best || transcript);
      },
      onError: (msg) => {
        setVoiceError(msg);
      },
      onEnd: () => {
        setListening(false);
        cancelVoiceRef.current = null;
      },
    });
  };

  const activeShift = state.workShifts.find((s) => s.status === 'ABIERTA');
  const voiceSupported = isVoiceDictationSupported();

  if (!open) return null;

  const formatProductOptionLabel = (p: FinanceState['products'][number]) => {
    const bal = computeProductBalance(p, state.movements);
    if (p.kind === 'tarjeta_credito') {
      const avail = Math.max(0, (p.creditLimitCop || 0) - bal);
      return `${p.name} (Deuda ${formatCOP(bal)} · Disp ${formatCOP(avail)})`;
    }
    return `${p.name} (${formatCOP(bal)})`;
  };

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
            ? 'Entre mis productos'
            : kind === 'INGRESO'
              ? category || 'Ingreso general'
              : category || 'Gasto general',
        concept:
          concept.trim() ||
          (kind === 'TRANSFERENCIA' ? 'Movimiento entre mis productos' : category || kind.toLowerCase()),
        notes,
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

    setSmartText('');
    setAmountRaw('');
    setConcept('');
    setNotes('');
    setFuelVolume('');
    setOdometerRaw('');
    setInterestRaw('');
    setFeesRaw('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Registrar movimiento"
    >
      <div className="cf-surface w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--cf-border)]">
          <div>
            <h2 className="text-base font-semibold">Registrar movimiento</h2>
            {activeShift && (
              <p className="text-xs text-[var(--cf-accent)] mt-0.5">
                Turno activo · se asocia automáticamente a tu jornada
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-white/5 text-[var(--cf-text-muted)]"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Smart Natural Language + Voice Dictation Bar */}
        <div className="px-5 pt-4 pb-3 border-b border-[var(--cf-border)] bg-white/[0.02] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-accent)]">
              <Sparkles className="w-3.5 h-3.5" />
              Escribe o dicta tu movimiento
            </label>
            {listening && (
              <span className="text-[11px] font-semibold text-rose-400 animate-pulse">
                Escuchando... habla ahora
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={smartText}
              onChange={(e) => handleSmartInputChange(e.target.value)}
              placeholder="Ej: transferencia de Nequi a Cajita Nu 50.000"
              className="cf-input flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl text-sm"
            />
            {voiceSupported && (
              <button
                type="button"
                onClick={handleVoiceToggle}
                aria-label={listening ? 'Detener dictado' : 'Dictar por voz'}
                title={listening ? 'Detener dictado' : 'Dictar por voz'}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                  listening
                    ? 'bg-rose-600 text-white'
                    : 'bg-[var(--cf-accent-soft)] text-[var(--cf-accent)] hover:opacity-90 border border-[var(--cf-accent)]/30'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{listening ? 'Parar' : 'Dictar'}</span>
              </button>
            )}
          </div>

          {voiceError && (
            <p className="text-[11px] text-rose-300">{voiceError}</p>
          )}

          {parsedPreview && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--cf-text-muted)]">
              <span>
                Detectado:{' '}
                <strong className="text-[var(--cf-text)]">
                  {parsedPreview.type === 'GASTO'
                    ? 'Gasto'
                    : parsedPreview.type === 'INGRESO'
                      ? 'Ingreso'
                      : 'Transferencia'}
                </strong>
              </span>
              {parsedPreview.amountCop > 0 && (
                <span className="font-mono-num text-[var(--cf-accent)] font-semibold">
                  {formatCOP(parsedPreview.amountCop)}
                </span>
              )}
              {parsedPreview.type === 'TRANSFERENCIA' && parsedPreview.matchedProductName ? (
                <span>
                  · {parsedPreview.matchedProductName}
                  {parsedPreview.matchedToProductName ? ` → ${parsedPreview.matchedToProductName}` : ''}
                </span>
              ) : (
                <>
                  <span>· {parsedPreview.category}</span>
                  {parsedPreview.matchedProductName && <span>· {parsedPreview.matchedProductName}</span>}
                </>
              )}
            </div>
          )}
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
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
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
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
              {error}
            </div>
          )}

          {state.products.length === 0 ? (
            <div className="p-4 rounded-xl bg-white/5 space-y-3 text-xs">
              <p className="text-[var(--cf-text-muted)] leading-relaxed">
                Todavía no has registrado ninguno de tus productos financieros reales (por ejemplo Nequi, Efectivo o tu
                cuenta de banco). Agrégalo primero para poder anotar movimientos.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToProducts();
                }}
                className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold"
              >
                Ir a agregar mi primer producto
              </button>
            </div>
          ) : (kind === 'TANQUEO' || kind === 'SERVICIO') && state.vehicles.length === 0 ? (
            <div className="p-4 rounded-xl bg-white/5 space-y-3 text-xs">
              <p className="text-[var(--cf-text-muted)] leading-relaxed">
                Aún no has registrado tu moto para llevar el conteo de tanqueos y servicios.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToMoto();
                }}
                className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold"
              >
                Registrar mi moto ahora
              </button>
            </div>
          ) : kind === 'DEUDA' && activeDebts.length === 0 ? (
            <div className="p-4 rounded-xl bg-white/5 text-xs text-[var(--cf-text-muted)]">
              No tienes deudas pendientes registradas. Crea una en la pestaña Deudas y Fijos.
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
                  className="cf-input w-full min-h-[44px] px-3.5 rounded-xl font-mono-num text-lg font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                    {kind === 'INGRESO'
                      ? 'Producto que recibe'
                      : kind === 'TRANSFERENCIA'
                        ? 'Desde el producto'
                        : 'Producto con el que pagas'}
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
                  >
                    {state.products.map((prod) => (
                      <option key={prod.id} value={prod.id}>
                        {formatProductOptionLabel(prod)}
                      </option>
                    ))}
                  </select>
                </div>

                {kind === 'TRANSFERENCIA' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                      Hacia el producto (o tarjeta a pagar)
                    </label>
                    <select
                      value={toAccountId}
                      onChange={(e) => setToAccountId(e.target.value)}
                      className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
                    >
                      {state.products.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {formatProductOptionLabel(prod)}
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
                      placeholder={kind === 'INGRESO' ? 'Ej: Trabajo, Propina' : 'Ej: Antojos / Café, Comida'}
                      className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
                    />
                  </div>
                )}
              </div>

              {(kind === 'TANQUEO' || kind === 'SERVICIO') && (
                <div className="space-y-3 pt-1 border-t border-[var(--cf-border)]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                        Moto
                      </label>
                      <select
                        value={vehicleId}
                        onChange={(e) => setVehicleId(e.target.value)}
                        className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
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
                        className="cf-input w-full min-h-[44px] px-3 rounded-xl font-mono-num text-sm"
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
                          className="cf-input w-full min-h-[44px] px-3 rounded-xl font-mono-num text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                          Unidad
                        </label>
                        <select
                          value={fuelUnit}
                          onChange={(e) => setFuelUnit(e.target.value as 'galones' | 'litros')}
                          className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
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
                        className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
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
                      className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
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
                        className="cf-input w-full min-h-[44px] px-3 rounded-xl font-mono-num text-sm"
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
                        className="cf-input w-full min-h-[44px] px-3 rounded-xl font-mono-num text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--cf-text-muted)] mb-1.5">
                  Concepto / Nota
                </label>
                <input
                  type="text"
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="Ej: Tinto, Almuerzo, Transferencia..."
                  className="cf-input w-full min-h-[44px] px-3 rounded-xl text-sm"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-sm font-medium hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="cf-btn-primary min-h-[44px] px-5 rounded-xl text-sm font-semibold"
                >
                  Confirmar y guardar
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
