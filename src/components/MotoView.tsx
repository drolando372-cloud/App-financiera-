import React, { useState } from 'react';
import { Fuel, Wrench, Gauge, Bike, Plus } from 'lucide-react';
import { FinanceState, Vehicle } from '../types/finance';
import { computeFuelAnalytics, formatCOP, toIntCop } from '../engine/accounting';
import { QuickActionKind } from './QuickActionSheet';
import { HorizontalBreakdownChart } from './Charts';

interface MotoViewProps {
  state: FinanceState;
  onAddVehicle: (vehicle: Omit<Vehicle, 'id'>) => void;
  onUpdateOdometer: (vehicleId: string, odometerKm: number) => void;
  onOpenQuickAction: (kind: QuickActionKind) => void;
}

export const MotoView: React.FC<MotoViewProps> = ({
  state,
  onAddVehicle,
  onUpdateOdometer,
  onOpenQuickAction,
}) => {
  const vehicle = state.vehicles[0];
  const [odoInput, setOdoInput] = useState(vehicle ? String(vehicle.odometerKm) : '0');
  const [odoSaved, setOdoSaved] = useState(false);

  // Add vehicle form state (shown when vehicles.length === 0)
  const [name, setName] = useState('AKT NKD 125');
  const [plate, setPlate] = useState('');
  const [ccRaw, setCcRaw] = useState('125');
  const [kmRaw, setKmRaw] = useState('0');
  const [tankRaw, setTankRaw] = useState('10');

  const handleAddVehicleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddVehicle({
      name: name.trim(),
      type: 'moto',
      brandModel: name.trim(),
      displacementCc: Math.max(50, toIntCop(ccRaw) || 125),
      plate: plate.trim().toUpperCase() || 'SIN PLACA',
      fuelType: 'Gasolina Corriente',
      tankCapacityLiters: Number.parseFloat(tankRaw) || 10,
      odometerKm: Math.max(0, toIntCop(kmRaw)),
    });
  };

  if (!vehicle) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-semibold">Mi Moto</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            Registra tu moto real para controlar tanqueos, km/galón y alertas de cambio de aceite o repuestos
          </p>
        </div>

        <form onSubmit={handleAddVehicleSubmit} className="cf-surface rounded-2xl p-5 sm:p-6 space-y-4 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[var(--cf-accent-soft)] text-[var(--cf-accent)] flex items-center justify-center">
              <Bike className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold">Registrar mi moto</h3>
              <p className="text-xs text-[var(--cf-text-muted)]">
                Se crearán también alertas automáticas de cambio de aceite, frenos y kit de arrastre
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Modelo / Nombre</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: AKT NKD 125, Boxer CT 100"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Placa</label>
              <input
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="Ej: ABC-12D"
                className="cf-input w-full min-h-[42px] px-3 rounded-xl text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Cilindraje (cc)</label>
              <input
                type="number"
                inputMode="numeric"
                value={ccRaw}
                onChange={(e) => setCcRaw(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Kilometraje actual (km)</label>
              <input
                type="number"
                inputMode="numeric"
                value={kmRaw}
                onChange={(e) => setKmRaw(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--cf-text-muted)] mb-1">Capacidad tanque (Litros)</label>
              <input
                type="number"
                step="0.5"
                value={tankRaw}
                onChange={(e) => setTankRaw(e.target.value)}
                className="cf-input w-full min-h-[42px] px-3 rounded-xl font-mono-num text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="cf-btn-primary min-h-[44px] px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Guardar mi moto
          </button>
        </form>
      </div>
    );
  }

  const analytics = computeFuelAnalytics(state.fuelLogs, vehicle.id);
  const fuelHistory = state.fuelLogs.filter((l) => !l.voided && l.vehicleId === vehicle.id);
  const maintHistory = state.maintenanceLogs.filter((m) => !m.voided && m.vehicleId === vehicle.id);
  const rules = state.maintenanceRules.filter((r) => r.vehicleId === vehicle.id);

  const totalFuel = fuelHistory.reduce((s, f) => s + f.amountCop, 0);
  const totalMaint = maintHistory.reduce((s, m) => s + m.amountCop, 0);

  const handleOdometerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const km = Math.max(0, toIntCop(odoInput));
    onUpdateOdometer(vehicle.id, km);
    setOdoSaved(true);
    setTimeout(() => setOdoSaved(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Mi Moto · {vehicle.name}</h2>
          <p className="text-xs text-[var(--cf-text-muted)]">
            Placa {vehicle.plate} · {vehicle.displacementCc} cc · Kilometraje:{' '}
            <strong className="font-mono-num text-[var(--cf-text)]">
              {vehicle.odometerKm.toLocaleString('es-CO')} km
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenQuickAction('TANQUEO')}
            className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Fuel className="w-4 h-4" />
            + Tanqueo
          </button>
          <button
            type="button"
            onClick={() => onOpenQuickAction('SERVICIO')}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
          >
            <Wrench className="w-4 h-4 text-[var(--cf-accent)]" />
            + Servicio / Repuesto
          </button>
        </div>
      </div>

      {/* KPIs */}
      <section className="cf-surface rounded-2xl p-5 grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <p className="text-xs text-[var(--cf-text-muted)]">Gasolina hoy</p>
          <p className="font-mono-num text-lg font-bold mt-1">{formatCOP(analytics.todayCop)}</p>
        </div>
        <div>
          <p className="text-xs text-[var(--cf-text-muted)]">Últimos 7 días</p>
          <p className="font-mono-num text-lg font-bold mt-1">{formatCOP(analytics.last7DaysCop)}</p>
        </div>
        <div>
          <p className="text-xs text-[var(--cf-text-muted)]">Este mes</p>
          <p className="font-mono-num text-lg font-bold mt-1">{formatCOP(analytics.monthCop)}</p>
          <p className="text-[11px] text-[var(--cf-text-muted)]">Prom. {formatCOP(analytics.dailyMonthAvgCop)}/día</p>
        </div>
        <div>
          <p className="text-xs text-[var(--cf-text-muted)]">Rendimiento</p>
          <p className="font-mono-num text-lg font-bold text-[var(--cf-accent)] mt-1">
            {analytics.kmPerLiter !== null ? `${analytics.kmPerLiter} km/L` : 'Sin datos'}
          </p>
          <p className="text-[11px] text-[var(--cf-text-muted)]">
            {analytics.validSegmentsCount > 0 ? 'Tanque lleno a lleno' : 'Requiere 2 tanqueos llenos'}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--cf-text-muted)]">Costo por km</p>
          <p className="font-mono-num text-lg font-bold mt-1">
            {analytics.costPerKmCop !== null ? formatCOP(analytics.costPerKmCop) : '—'}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Maintenance Progress Bars */}
        <section className="cf-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Próximos cambios y mantenimientos</h3>
          <div className="space-y-4">
            {rules.map((r) => {
              const kmSince = r.lastKm !== undefined ? Math.max(0, vehicle.odometerKm - r.lastKm) : null;
              const kmLeft = r.intervalKm && kmSince !== null ? r.intervalKm - kmSince : null;
              const usedPct =
                r.intervalKm && kmSince !== null ? Math.min(100, Math.round((kmSince / r.intervalKm) * 100)) : 0;
              const isDue = kmLeft !== null && kmLeft <= 300;

              return (
                <div key={r.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{r.label}</span>
                    <span
                      className={`font-mono-num font-semibold ${
                        isDue ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {kmLeft !== null
                        ? kmLeft <= 0
                          ? `Vencido por ${Math.abs(kmLeft)} km`
                          : `Faltan ${kmLeft.toLocaleString('es-CO')} km`
                        : 'Sin km base'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${usedPct}%`,
                        backgroundColor: isDue ? '#f59e0b' : 'var(--cf-accent)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Fuel vs Maintenance Chart + Odometer */}
        <div className="space-y-6">
          <section className="cf-surface rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold">Gastos totales de tu moto</h3>
            <HorizontalBreakdownChart
              items={[
                { label: 'Gasolina', amountCop: totalFuel, color: '#f59e0b' },
                { label: 'Servicios y repuestos', amountCop: totalMaint, color: '#38bdf8' },
              ]}
            />
          </section>

          <form onSubmit={handleOdometerSubmit} className="cf-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Gauge className="w-5 h-5 text-[var(--cf-accent)]" />
              <div>
                <h3 className="text-sm font-semibold">Actualizar kilometraje</h3>
                <p className="text-xs text-[var(--cf-text-muted)]">Solo actualiza el tablero, sin tocar tu plata.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                value={odoInput}
                onChange={(e) => setOdoInput(e.target.value)}
                className="cf-input w-32 min-h-[40px] px-3 rounded-xl font-mono-num text-sm"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5"
              >
                {odoSaved ? 'Listo' : 'Guardar km'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">Últimos tanqueos</h3>
          {fuelHistory.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)] py-3">No has anotado tanqueos.</p>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {fuelHistory.map((f) => (
                <div key={f.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {new Date(f.dateIso).toLocaleDateString('es-CO')}
                      {f.isFullTank ? ' · Tanque lleno' : ''}
                    </p>
                    <p className="text-xs text-[var(--cf-text-muted)]">
                      {f.litersNormalized > 0 ? `${f.litersNormalized} L` : ''}
                      {f.odometerKm ? ` · ${f.odometerKm.toLocaleString('es-CO')} km` : ''}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-rose-400">
                    -{formatCOP(f.amountCop)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="cf-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">Servicios y repuestos</h3>
          {maintHistory.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)] py-3">Sin servicios anotados.</p>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {maintHistory.map((m) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{m.description}</p>
                    <p className="text-xs text-[var(--cf-text-muted)]">
                      {new Date(m.dateIso).toLocaleDateString('es-CO')}
                      {m.odometerKm ? ` · ${m.odometerKm.toLocaleString('es-CO')} km` : ''}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-rose-400">
                    -{formatCOP(m.amountCop)}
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
