import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { formatPercent } from '../utils/formatters';

interface KpiCardProps {
  label: string;
  value: string;
  sublabel?: string;
  deltaPct?: number | null;
  deltaContext?: string;
  progressPct?: number | null;
  progressLabel?: string;
  invertDeltaColor?: boolean;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  sublabel,
  deltaPct,
  deltaContext,
  progressPct,
  progressLabel,
  invertDeltaColor = false,
}) => {
  const hasDelta = deltaPct !== undefined && deltaPct !== null && Number.isFinite(deltaPct);
  const isPositive = hasDelta && deltaPct > 0.05;
  const isNegative = hasDelta && deltaPct < -0.05;

  const deltaColor = !hasDelta
    ? 'text-slate-500'
    : isPositive
      ? invertDeltaColor
        ? 'text-red-600'
        : 'text-emerald-600'
      : isNegative
        ? invertDeltaColor
          ? 'text-emerald-600'
          : 'text-red-600'
        : 'text-slate-500';

  const barWidth =
    progressPct !== undefined && progressPct !== null
      ? Math.max(0, Math.min(100, progressPct))
      : 0;

  const barColor =
    progressPct === undefined || progressPct === null
      ? 'bg-slate-300'
      : progressPct >= 100
        ? 'bg-emerald-600'
        : progressPct >= 88
          ? 'bg-amber-500'
          : 'bg-red-600';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between min-h-[126px]">
      <div>
        <div className="text-[12px] font-medium text-slate-500 tracking-tight">{label}</div>
        <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight leading-none">
          {value}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {progressPct !== undefined && progressPct !== null && (
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
              <span>{progressLabel || 'Cumplimiento'}</span>
              <span className="font-mono tabular-nums font-medium text-slate-700">
                {formatPercent(progressPct)}
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                style={{ width: `${barWidth}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[12px] leading-tight">
          {hasDelta ? (
            <span className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-medium ${deltaColor}`}>
              {isPositive && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />}
              {isNegative && <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />}
              {!isPositive && !isNegative && <Minus className="w-3.5 h-3.5 shrink-0" />}
              {formatPercent(deltaPct, true)}
              {deltaContext && (
                <span className="font-sans font-normal text-slate-400 ml-1">{deltaContext}</span>
              )}
            </span>
          ) : (
            <span className="text-slate-400 truncate">{sublabel || 'Sin referencia previa'}</span>
          )}
          {hasDelta && sublabel && (
            <span className="text-slate-400 truncate text-right font-mono tabular-nums text-[11px]">
              {sublabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
