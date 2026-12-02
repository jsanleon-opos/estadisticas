import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GlobalFilters, WorkshopDataset } from '../../types/workshop';
import { computeAnnualHistory, computeMonthlySeries } from '../../utils/analytics';
import {
  formatCurrency,
  formatHours,
  formatPercent,
  MONTH_NAMES_FULL,
} from '../../utils/formatters';
import { KpiCard } from '../KpiCard';

interface YoYComparisonViewProps {
  dataset: WorkshopDataset;
  filters: GlobalFilters;
}

export const YoYComparisonView: React.FC<YoYComparisonViewProps> = ({ dataset, filters }) => {
  const [compareYear, setCompareYear] = useState<number>(() =>
    dataset.availableYears.includes(filters.year - 1)
      ? filters.year - 1
      : dataset.availableYears[1] ?? filters.year - 1
  );
  const [samePeriodOnly, setSamePeriodOnly] = useState<boolean>(true);
  const [metric, setMetric] = useState<'total' | 'mo' | 'recambios' | 'horas'>('total');

  const effectiveUpToMonth = samePeriodOnly ? filters.month : 12;

  const annualHistory = useMemo(
    () => computeAnnualHistory(dataset, filters, effectiveUpToMonth),
    [dataset, filters, effectiveUpToMonth]
  );

  const monthlyComparison = useMemo(
    () => computeMonthlySeries(dataset, filters, compareYear),
    [dataset, filters, compareYear]
  );

  const totals = useMemo(() => {
    const slice = samePeriodOnly
      ? monthlyComparison.slice(0, filters.month)
      : monthlyComparison;
    let curTotal = 0;
    let cmpTotal = 0;
    let curMo = 0;
    let cmpMo = 0;
    let curRec = 0;
    let cmpRec = 0;
    let curH = 0;
    let cmpH = 0;

    for (const p of slice) {
      curTotal += p.realTotal;
      cmpTotal += p.prevYearTotal;
      curMo += p.realMo;
      cmpMo += p.prevYearMo;
      curRec += p.realRecambios;
      cmpRec += p.prevYearRecambios;
      curH += p.realHoras;
      cmpH += p.prevYearHoras;
    }

    return {
      curTotal,
      cmpTotal,
      diffTotal: curTotal - cmpTotal,
      pctTotal: cmpTotal > 0 ? ((curTotal - cmpTotal) / cmpTotal) * 100 : null,
      curMo,
      cmpMo,
      pctMo: cmpMo > 0 ? ((curMo - cmpMo) / cmpMo) * 100 : null,
      curRec,
      cmpRec,
      pctRec: cmpRec > 0 ? ((curRec - cmpRec) / cmpRec) * 100 : null,
      curH,
      cmpH,
      pctH: cmpH > 0 ? ((curH - cmpH) / cmpH) * 100 : null,
    };
  }, [monthlyComparison, samePeriodOnly, filters.month]);

  const sideBySideChartData = useMemo(() => {
    return monthlyComparison.map((p) => {
      const a =
        metric === 'total'
          ? p.realTotal
          : metric === 'mo'
            ? p.realMo
            : metric === 'recambios'
              ? p.realRecambios
              : p.realHoras;
      const b =
        metric === 'total'
          ? p.prevYearTotal
          : metric === 'mo'
            ? p.prevYearMo
            : metric === 'recambios'
              ? p.prevYearRecambios
              : p.prevYearHoras;
      const deltaPct = b > 0 ? ((a - b) / b) * 100 : null;
      return {
        month: p.month,
        label: p.label,
        yearA: a,
        yearB: b,
        delta: a - b,
        deltaPct,
      };
    });
  }, [monthlyComparison, metric]);

  const formatMetric = (v: number, compact = false) =>
    metric === 'horas' ? formatHours(v, compact ? 0 : 1) : formatCurrency(v, compact);

  return (
    <div className="space-y-5">
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Comparativa Interanual (Histórico 2014–2026)
          </h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Evolución plurianual y contraste directo entre {filters.year} y {compareYear}
            {samePeriodOnly
              ? ` · Corte homogéneo Ene–${MONTH_NAMES_FULL[filters.month - 1]}`
              : ' · Año natural completo (Ene–Dic)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="compare-year" className="text-[12px] font-medium text-slate-500">
              Comparar {filters.year} vs
            </label>
            <select
              id="compare-year"
              value={compareYear}
              onChange={(e) => setCompareYear(Number(e.target.value))}
              className="h-8 px-2.5 text-[12px] font-mono tabular-nums font-medium bg-white border border-slate-200 rounded-lg text-slate-800"
            >
              {dataset.availableYears
                .filter((y) => y !== filters.year)
                .map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setSamePeriodOnly((v) => !v)}
            className={`h-8 px-3 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
              samePeriodOnly
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {samePeriodOnly ? `Homogéneo (Ene–${MONTH_NAMES_FULL[filters.month - 1].slice(0, 3)})` : '12 meses completos'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label={`Facturación ${filters.year} vs ${compareYear}`}
          value={formatCurrency(totals.curTotal)}
          deltaPct={totals.pctTotal}
          deltaContext={`vs ${compareYear}`}
          sublabel={`${totals.diffTotal >= 0 ? '+' : ''}${formatCurrency(totals.diffTotal, true)}`}
        />
        <KpiCard
          label="Mano de Obra"
          value={formatCurrency(totals.curMo)}
          deltaPct={totals.pctMo}
          deltaContext={`vs ${compareYear}`}
          sublabel={formatCurrency(totals.cmpMo, true)}
        />
        <KpiCard
          label="Recambios"
          value={formatCurrency(totals.curRec)}
          deltaPct={totals.pctRec}
          deltaContext={`vs ${compareYear}`}
          sublabel={formatCurrency(totals.cmpRec, true)}
        />
        <KpiCard
          label="Horas Facturadas"
          value={formatHours(totals.curH, 0)}
          deltaPct={totals.pctH}
          deltaContext={`vs ${compareYear}`}
          sublabel={formatHours(totals.cmpH, 0)}
        />
      </div>

      {/* Side by side monthly chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Comparativa Mensual: {filters.year} vs {compareYear}
            </h2>
            <p className="text-[12px] text-slate-500">
              Contraste mes a mes para identificar estacionalidad y cambios de tendencia
            </p>
          </div>
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            {(
              [
                { id: 'total', label: 'Total' },
                { id: 'mo', label: 'Mano de Obra' },
                { id: 'recambios', label: 'Recambios' },
                { id: 'horas', label: 'Horas' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMetric(m.id)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-md transition-colors ${
                  metric === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sideBySideChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#64748b', fontSize: 11 }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatMetric(v, true)}
                width={72}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0].payload;
                  return (
                    <div className="bg-slate-900 text-white px-3.5 py-2.5 rounded-lg shadow-lg text-[12px]">
                      <div className="font-semibold mb-1.5">{label}</div>
                      <div className="space-y-1 font-mono tabular-nums text-[11px]">
                        <div className="flex justify-between gap-5">
                          <span className="text-blue-300">Año {filters.year}</span>
                          <span className="font-semibold">{formatMetric(p.yearA)}</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-slate-300">Año {compareYear}</span>
                          <span>{formatMetric(p.yearB)}</span>
                        </div>
                        <div className="pt-1 border-t border-slate-700 flex justify-between gap-5">
                          <span className="text-slate-400">Variación</span>
                          <span className={p.delta >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                            {formatPercent(p.deltaPct, true)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} iconSize={10} />
              <Bar
                dataKey="yearA"
                name={`Año ${filters.year}`}
                fill="#1d4ed8"
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
              />
              <Bar
                dataKey="yearB"
                name={`Año ${compareYear}`}
                fill="#94a3b8"
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Multi-Year Long-Term Evolution (2014 - 2026) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="mb-4">
          <h2 className="text-[14px] font-semibold text-slate-900">
            Serie Histórica Anual ({annualHistory[0]?.year ?? 2014}–
            {annualHistory[annualHistory.length - 1]?.year ?? 2026})
          </h2>
          <p className="text-[12px] text-slate-500">
            Evolución de Mano de Obra, Recambios y Tarifa Media horaria (€/h) en corte{' '}
            {samePeriodOnly ? `Ene–${MONTH_NAMES_FULL[filters.month - 1]}` : 'anual completo'}
          </p>
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={annualHistory} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="year"
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatCurrency(v, true)}
                width={74}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}€`}
                width={44}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0].payload;
                  return (
                    <div className="bg-slate-900 text-white px-3.5 py-2.5 rounded-lg shadow-lg text-[12px]">
                      <div className="font-semibold mb-1.5">Ejercicio {label}</div>
                      <div className="space-y-1 font-mono tabular-nums text-[11px]">
                        <div className="flex justify-between gap-5">
                          <span className="text-blue-300">Mano de Obra</span>
                          <span>{formatCurrency(p.manoObra)}</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-slate-300">Recambios</span>
                          <span>{formatCurrency(p.recambios)}</span>
                        </div>
                        <div className="flex justify-between gap-5 font-semibold border-t border-slate-700 pt-1">
                          <span>Total</span>
                          <span>{formatCurrency(p.total)}</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-amber-300">Tarifa media MO</span>
                          <span>{p.tarifaMedia.toFixed(1)} €/h</span>
                        </div>
                        {p.yoyPct !== null && (
                          <div className="flex justify-between gap-5">
                            <span className="text-slate-400">Var. interanual</span>
                            <span className={p.yoyPct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                              {formatPercent(p.yoyPct, true)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} iconSize={10} />
              <Bar
                yAxisId="left"
                dataKey="manoObra"
                name="Mano de Obra"
                stackId="rev"
                fill="#1d4ed8"
                maxBarSize={32}
              />
              <Bar
                yAxisId="left"
                dataKey="recambios"
                name="Recambios"
                stackId="rev"
                fill="#64748b"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="tarifaMedia"
                name="Tarifa Media (€/h)"
                stroke="#d97706"
                strokeWidth={2.2}
                dot={{ r: 3, fill: '#d97706' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Annual summary ledger table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-[14px] font-semibold text-slate-900">
            Tabla Histórica Comparativa por Ejercicio
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="text-left py-2.5 px-4">Año</th>
                <th className="text-right py-2.5 px-3">Mano de Obra</th>
                <th className="text-right py-2.5 px-3">Recambios</th>
                <th className="text-right py-2.5 px-3">Facturación Total</th>
                <th className="text-right py-2.5 px-3">Var. YoY</th>
                <th className="text-right py-2.5 px-3">Horas Fact.</th>
                <th className="text-right py-2.5 px-3">Eficiencia</th>
                <th className="text-right py-2.5 px-3">Tarifa Media</th>
                <th className="text-right py-2.5 px-4">Cumpl. Presup.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...annualHistory].reverse().map((row) => (
                <tr
                  key={row.year}
                  className={`hover:bg-slate-50/80 ${
                    row.year === filters.year ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                    {row.year}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {formatCurrency(row.manoObra)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {formatCurrency(row.recambios)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatCurrency(row.total)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                      row.yoyPct === null
                        ? 'text-slate-400'
                        : row.yoyPct >= 0
                          ? 'text-emerald-600'
                          : 'text-red-600'
                    }`}
                  >
                    {formatPercent(row.yoyPct, true)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {formatHours(row.horasFacturadas, 0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {formatPercent(row.eficienciaPct)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.tarifaMedia > 0 ? `${row.tarifaMedia.toFixed(1)} €/h` : '—'}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                      row.cumplimientoPct === null
                        ? 'text-slate-400'
                        : row.cumplimientoPct >= 100
                          ? 'text-emerald-600'
                          : 'text-amber-600'
                    }`}
                  >
                    {formatPercent(row.cumplimientoPct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
