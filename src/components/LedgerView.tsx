import React, { useMemo, useState } from 'react';
import { Search, Edit3, Ban, History } from 'lucide-react';
import { FinanceState, Movement, MovementType } from '../types/finance';
import { formatCOP, toIntCop } from '../engine/accounting';

interface LedgerViewProps {
  state: FinanceState;
  onEditMovement: (
    movementId: string,
    updates: {
      amountCop: number;
      accountId: string;
      toAccountId?: string;
      dateIso: string;
      category: string;
      concept: string;
      notes: string;
      reason: string;
    }
  ) => string | null;
  onVoidMovement: (movementId: string, reason: string) => string | null;
}

export const LedgerView: React.FC<LedgerViewProps> = ({ state, onEditMovement, onVoidMovement }) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'TODOS' | MovementType>('TODOS');
  const [showVoided, setShowVoided] = useState(false);

  const [editingMov, setEditingMov] = useState<Movement | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editAccountId, setEditAccountId] = useState('');
  const [editToAccountId, setEditToAccountId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editConcept, setEditConcept] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const [voidingMov, setVoidingMov] = useState<Movement | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const accountNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    state.products.forEach((a) => (map[a.id] = a.name));
    return map;
  }, [state.products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.movements
      .filter((m) => (showVoided ? true : !m.voided))
      .filter((m) => (typeFilter === 'TODOS' ? true : m.type === typeFilter))
      .filter((m) => {
        if (!q) return true;
        return (
          m.concept.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          (accountNameMap[m.accountId] || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime());
  }, [state.movements, showVoided, typeFilter, query, accountNameMap]);

  const startEdit = (m: Movement) => {
    setEditingMov(m);
    setEditAmount(String(m.amountCop));
    setEditAccountId(m.accountId);
    setEditToAccountId(m.toAccountId || '');
    setEditDate(m.dateIso.slice(0, 16));
    setEditCategory(m.category);
    setEditConcept(m.concept);
    setEditNotes(m.notes);
    setEditReason('');
    setModalError(null);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMov) return;
    setModalError(null);
    const err = onEditMovement(editingMov.id, {
      amountCop: toIntCop(editAmount),
      accountId: editAccountId,
      toAccountId: editingMov.type === 'TRANSFERENCIA' ? editToAccountId : undefined,
      dateIso: new Date(editDate).toISOString(),
      category: editCategory,
      concept: editConcept,
      notes: editNotes,
      reason: editReason,
    });
    if (err) {
      setModalError(err);
      return;
    }
    setEditingMov(null);
  };

  const handleVoidSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidingMov) return;
    setModalError(null);
    const err = onVoidMovement(voidingMov.id, voidReason);
    if (err) {
      setModalError(err);
      return;
    }
    setVoidingMov(null);
    setVoidReason('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Historial de Movimientos</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            Consulta, corrige o anula cualquier entrada, gasto o movimiento entre cuentas
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={showVoided}
            onChange={(e) => setShowVoided(e.target.checked)}
            className="w-4 h-4 accent-[var(--cf-accent)]"
          />
          <span>Ver anulados</span>
        </label>
      </div>

      <div className="cf-surface rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--cf-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, categoría o cuenta..."
            className="cf-input w-full min-h-[42px] pl-9 pr-3 rounded-xl text-sm"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'TODOS', label: 'Todos' },
              { id: 'INGRESO', label: 'Ingresos' },
              { id: 'GASTO', label: 'Gastos' },
              { id: 'TRANSFERENCIA', label: 'Entre cuentas' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-medium whitespace-nowrap ${
                typeFilter === t.id ? 'cf-btn-primary' : 'bg-white/5 text-[var(--cf-text-muted)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <section className="cf-surface rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-6 text-xs text-[var(--cf-text-muted)]">No hay movimientos para mostrar.</p>
        ) : (
          <div className="divide-y divide-[var(--cf-border)]">
            {filtered.map((m) => (
              <div
                key={m.id}
                className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  m.voided ? 'opacity-50' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`text-sm font-medium ${m.voided ? 'line-through' : ''}`}>{m.concept}</p>
                    {m.editHistory.length > 0 && (
                      <span className="text-[11px] text-amber-300 inline-flex items-center gap-1">
                        <History className="w-3 h-3" /> Editado
                      </span>
                    )}
                    {m.voided && <span className="text-[11px] text-rose-400">Anulado: {m.voidReason}</span>}
                  </div>
                  <p className="text-xs text-[var(--cf-text-muted)] mt-0.5">
                    {new Date(m.dateIso).toLocaleString('es-CO')} · {m.category} ·{' '}
                    {accountNameMap[m.accountId] || m.accountId}
                    {m.toAccountId ? ` → ${accountNameMap[m.toAccountId] || m.toAccountId}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`font-mono-num text-sm font-semibold ${
                      m.type === 'INGRESO'
                        ? 'text-emerald-400'
                        : m.type === 'GASTO'
                          ? 'text-rose-400'
                          : 'text-sky-400'
                    }`}
                  >
                    {m.type === 'INGRESO' ? '+' : m.type === 'GASTO' ? '-' : ''}
                    {formatCOP(m.amountCop)}
                  </span>

                  {!m.voided && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(m)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-white/5 text-[var(--cf-text-muted)]"
                        title="Corregir"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVoidingMov(m);
                          setVoidReason('');
                          setModalError(null);
                        }}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-rose-500/10 text-rose-400"
                        title="Anular"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editingMov && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleEditSubmit} className="cf-surface rounded-2xl w-full max-w-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Corregir movimiento</h3>
            {modalError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 p-2.5 rounded-xl border border-rose-500/30">
                {modalError}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Valor (COP)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Fecha y hora</label>
                <input
                  type="datetime-local"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Producto</label>
                <select
                  value={editAccountId}
                  onChange={(e) => setEditAccountId(e.target.value)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                >
                  {state.products.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              {editingMov.type === 'TRANSFERENCIA' && (
                <div>
                  <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Producto destino</label>
                  <select
                    value={editToAccountId}
                    onChange={(e) => setEditToAccountId(e.target.value)}
                    className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                  >
                    {state.products.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Descripción</label>
                <input
                  required
                  value={editConcept}
                  onChange={(e) => setEditConcept(e.target.value)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Categoría</label>
                <input
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">¿Por qué lo corriges?</label>
              <input
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Ej: Valor mal digitado"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMov(null)}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Cancelar
              </button>
              <button type="submit" className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold">
                Guardar cambio
              </button>
            </div>
          </form>
        </div>
      )}

      {voidingMov && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleVoidSubmit} className="cf-surface rounded-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-semibold text-rose-400">Anular movimiento</h3>
            <p className="text-xs text-[var(--cf-text-muted)]">
              Se revertirá el efecto de "{voidingMov.concept}" ({formatCOP(voidingMov.amountCop)}) en tus saldos.
            </p>
            {modalError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 p-2.5 rounded-xl border border-rose-500/30">
                {modalError}
              </p>
            )}
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Motivo</label>
              <input
                required
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Ej: Lo anoté dos veces"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidingMov(null)}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
              >
                Confirmar anulación
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
