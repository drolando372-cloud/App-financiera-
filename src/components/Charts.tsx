import React, { useState } from 'react';
import { formatCOP } from '../engine/accounting';

interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export const DonutDistributionChart: React.FC<{
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string;
}> = ({ segments, centerLabel, centerValue }) => {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--cf-border-strong)"
            strokeWidth="14"
            opacity="0.35"
          />
          {total > 0 &&
            segments.map((seg) => {
              const val = Math.max(0, seg.value);
              const pct = val / total;
              const dash = pct * circumference;
              const offset = -cumulative * circumference;
              cumulative += pct;
              if (val <= 0) return null;
              return (
                <circle
                  key={seg.label}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="text-[10px] text-[var(--cf-text-muted)] font-medium">{centerLabel}</span>
          <span className="font-mono-num text-xs font-bold mt-0.5 truncate max-w-[96px]">
            {centerValue}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
          return (
            <div key={seg.label} className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate text-[var(--cf-text-muted)]">{seg.label}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono-num">
                <span className="font-semibold">{formatCOP(seg.value)}</span>
                <span className="text-[11px] text-[var(--cf-text-muted)] w-8 text-right">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const WeeklyGoalBarChart: React.FC<{
  dailyBars: Array<{ label: string; dateKey: string; incomeCop: number; expenseCop: number }>;
  dailyTargetCop: number;
}> = ({ dailyBars, dailyTargetCop }) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const maxVal = Math.max(
    dailyTargetCop * 1.15,
    100000,
    ...dailyBars.map((b) => Math.max(b.incomeCop, b.expenseCop))
  );

  const targetLineBottomPct = Math.min(95, Math.round((dailyTargetCop / maxVal) * 100));
  const activeDay = selectedIdx !== null ? dailyBars[selectedIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[var(--cf-text-muted)]">
          {activeDay
            ? `${activeDay.label}: Ganado ${formatCOP(activeDay.incomeCop)} · Gastado ${formatCOP(activeDay.expenseCop)}`
            : 'Toca un día para ver el detalle · Línea punteada: ritmo diario meta'}
        </span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[var(--cf-text-muted)]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[var(--cf-accent)] inline-block" />
            Ganancias
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--cf-text-muted)]">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-400/80 inline-block" />
            Gastos
          </span>
        </div>
      </div>

      <div className="relative h-40 pt-4 pb-6 px-2 rounded-xl bg-white/[0.02] border border-[var(--cf-border)]">
        {/* Daily Target Reference Line */}
        {dailyTargetCop > 0 && (
          <div
            className="absolute left-2 right-2 border-t border-dashed border-amber-400/70 pointer-events-none flex justify-end"
            style={{ bottom: `calc(24px + ${targetLineBottomPct * 0.78}%)` }}
          >
            <span className="text-[10px] font-mono-num text-amber-300 bg-[var(--cf-surface)] px-1.5 -mt-2.5 rounded">
              Meta/día {formatCOP(dailyTargetCop)}
            </span>
          </div>
        )}

        <div className="grid grid-cols-7 gap-2 h-full items-end">
          {dailyBars.map((bar, idx) => {
            const incPct = Math.max(bar.incomeCop > 0 ? 6 : 0, Math.round((bar.incomeCop / maxVal) * 100));
            const expPct = Math.max(bar.expenseCop > 0 ? 6 : 0, Math.round((bar.expenseCop / maxVal) * 100));
            const isSelected = selectedIdx === idx;
            return (
              <button
                key={bar.dateKey}
                type="button"
                onClick={() => setSelectedIdx(isSelected ? null : idx)}
                className={`h-full flex flex-col items-center justify-end gap-1 rounded-lg p-1 transition-colors ${
                  isSelected ? 'bg-white/5' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-end justify-center gap-1 w-full flex-1">
                  <div
                    className="w-3 sm:w-4 rounded-t-sm transition-all"
                    style={{
                      height: `${incPct}%`,
                      backgroundColor: 'var(--cf-accent)',
                    }}
                  />
                  <div
                    className="w-3 sm:w-4 rounded-t-sm bg-rose-400/80 transition-all"
                    style={{ height: `${expPct}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono-num text-[var(--cf-text-muted)]">
                  {bar.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const HorizontalBreakdownChart: React.FC<{
  items: Array<{ label: string; amountCop: number; color?: string }>;
  emptyText?: string;
}> = ({ items, emptyText = 'Aún no hay movimientos registrados.' }) => {
  const max = Math.max(1, ...items.map((i) => i.amountCop));
  const total = items.reduce((s, i) => s + i.amountCop, 0);

  if (items.length === 0 || total === 0) {
    return <p className="text-xs text-[var(--cf-text-muted)] py-4">{emptyText}</p>;
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const widthPct = Math.max(4, Math.round((item.amountCop / max) * 100));
        const sharePct = Math.round((item.amountCop / total) * 100);
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium truncate">{item.label}</span>
              <span className="font-mono-num text-[var(--cf-text-muted)]">
                <strong className="text-[var(--cf-text)]">{formatCOP(item.amountCop)}</strong> · {sharePct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/5 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: item.color || 'var(--cf-secondary)',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
