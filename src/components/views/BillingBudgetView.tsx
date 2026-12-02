import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GlobalFilters, WorkshopDataset } from '../../types/workshop';
import {
  computeBreakdown,
  computeKpiSummary,
  computeMonthlySeries,
} from '../../utils/analytics';
import {
  formatCurrency,
  formatHours,
  formatPercent,
  MONTH_NAMES_FULL,
} from '../../utils/formatters';
import { KpiCard } from '../KpiCard';

interface BillingBudgetViewProps {
  dataset: WorkshopDataset;
  filters: GlobalFilters;
}

type MetricFocus = 'total' | 'mo' | 'recambios' | 'horas';

export const BillingBudgetView: React.FC<BillingBudgetViewProps> = ({ dataset, filters }) => {
  const [metricFocus, setMetricFocus] = useState<MetricFocus>('total');

  const kpi = useMemo(() => computeKpiSummary(dataset, filters), [dataset, filters]);
  const monthlySeries = useMemo(() => computeMonthlySeries(dataset, filters), [dataset, filters]);
  const breakdownSeccionCargo = useMemo(
    () => computeBreakdown(dataset, filters, 'seccion_cargo'),
    [dataset, filters]
  );

  const periodLabel =
    filters.periodMode === 'mensual'
      ? `${MONTH_NAMES_FULL[filters.month - 1]} ${filters.year}`
      : filters.periodMode === 'ytd'
        ? `Ene – ${MONTH_NAMES_FULL[filters.month - 1]} ${filters.year}`
        : `Año completo ${filters.year}`;

  const chartData = useMemo(() => {
    return monthlySeries.map((p) => {
      const real =
        metricFocus === 'total'
          ? p.realTotal
          : metricFocus === 'mo'
            ? p.realMo
            : metricFocus === 'recambios'
              ? p.realRecambios
              : p.realHoras;
      const budget =
        metricFocus === 'total'
          ? p.budgetTotal
          : metricFocus === 'mo'
            ? p.budgetMo
            : metricFocus === 'recambios'
              ? p.budgetRecambios
              : p.budgetHoras;
      const prev =
        metricFocus === 'total'
          ? p.prevYearTotal
          : metricFocus === 'mo'
            ? p.prevYearMo
            : metricFocus === 'recambios'
              ? p.prevYearRecambios
              : p.prevYearHoras;
      const cumpl = budget > 0 ? (real / budget) * 100 : null;
      return {
        label: p.label,
        real,
        budget,
        prev,
        cumpl,
        desviacion: budget > 0 ? real - budget : 0,
      };
    });
  }, [monthlySeries, metricFocus]);

  const formatMetric = (v: number, compact = false) =>
    metricFocus === 'horas' ? formatHours(v, compact ? 0 : 1) : formatCurrency(v, compact);

  const noBudgetHint = kpi.budgetTotal === 0 && filters.taller !== '210' && filters.year === 2026;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Facturación y Cumplimentación Presupuestaria
          </h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Control de desviaciones Real vs Presupuesto · {periodLabel}
          </p>
        </div>

        {/* Metric focus segmented switch */}
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
          {(
            [
              { id: 'total', label: 'Facturación Total' },
              { id: 'mo', label: 'Mano de Obra' },
              { id: 'recambios', label: 'Recambios' },
              { id: 'horas', label: 'Horas Facturadas' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMetricFocus(tab.id)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap ${
                metricFocus === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {noBudgetHint && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-[12px] text-amber-900">
          En el fichero de presupuesto actual para 2026 solo figura objetivo asignado al centro{' '}
          <span className="font-semibold">210 · Valderribas</span>. Selecciona Valderribas o un año
          anterior para ver el cumplimiento completo.
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Cumplimiento Total"
          value={formatPercent(kpi.cumplimientoTotalPct)}
          sublabel={
            kpi.budgetTotal > 0
              ? `Desv. ${formatCurrency(kpi.facturacionTotal - kpi.budgetTotal, true)}`
              : 'Sin presupuesto'
          }
          progressPct={kpi.cumplimientoTotalPct}
          progressLabel={`Real ${formatCurrency(kpi.facturacionTotal, true)} / Obj ${formatCurrency(kpi.budgetTotal, true)}`}
        />
        <KpiCard
          label="Cumplimiento Mano de Obra"
          value={formatPercent(kpi.cumplimientoMoPct)}
          sublabel={`Tarifa ${kpi.tarifaMediaMo.toFixed(1)} €/h`}
          progressPct={kpi.cumplimientoMoPct}
          progressLabel={`Real ${formatCurrency(kpi.manoObra, true)} / Obj ${formatCurrency(kpi.budgetMo, true)}`}
        />
        <KpiCard
          label="Cumplimiento Recambios"
          value={formatPercent(kpi.cumplimientoRecambiosPct)}
          sublabel={`Margen ${formatPercent(kpi.margenRecambiosPct)}`}
          progressPct={kpi.cumplimientoRecambiosPct}
          progressLabel={`Real ${formatCurrency(kpi.recambios, true)} / Obj ${formatCurrency(kpi.budgetRecambios, true)}`}
        />
        <KpiCard
          label="Cumplimiento Horas Fact."
          value={formatPercent(kpi.cumplimientoHorasPct)}
          sublabel={`Efic. ${formatPercent(kpi.eficienciaPct)}`}
          progressPct={kpi.cumplimientoHorasPct}
          progressLabel={`${formatHours(kpi.horasFacturadas, 0)} / ${formatHours(kpi.budgetHoras, 0)}`}
        />
      </div>

      {/* Main Chart: Real vs Budget + Attainment % Line */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Seguimiento Mensual Real vs Presupuesto ({filters.year})
            </h2>
            <p className="text-[12px] text-slate-500">
              Barras de volumen real y objetivo con línea de % de cumplimentación sobre eje derecho
            </p>
          </div>
        </div>

        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#64748b', fontSize: 11 }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatMetric(v, true)}
                width={72}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 140]}
                tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}%`}
                width={44}
              />
              <ReferenceLine
                yAxisId="right"
                y={100}
                stroke="#94a3b8"
                strokeDasharray="4 4"
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0].payload;
                  return (
                    <div className="bg-slate-900 text-white px-3.5 py-2.5 rounded-lg shadow-lg text-[12px] border border-slate-800">
                      <div className="font-semibold mb-1.5">
                        {label} {filters.year}
                      </div>
                      <div className="space-y-1 font-mono tabular-nums text-[11px]">
                        <div className="flex justify-between gap-5">
                          <span className="text-blue-300">Real</span>
                          <span className="font-semibold">{formatMetric(p.real)}</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-slate-300">Presupuesto</span>
                          <span>{p.budget > 0 ? formatMetric(p.budget) : '—'}</span>
                        </div>
                        {p.budget > 0 && (
                          <>
                            <div className="flex justify-between gap-5">
                              <span className="text-slate-400">Desviación</span>
                              <span className={p.desviacion >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                                {p.desviacion >= 0 ? '+' : ''}
                                {formatMetric(p.desviacion)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-5 pt-1 border-t border-slate-700">
                              <span className="text-amber-300">Cumplimiento</span>
                              <span className="font-semibold">{formatPercent(p.cumpl)}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} iconSize={10} />
              <Bar
                yAxisId="left"
                dataKey="real"
                name="Real"
                fill="#1d4ed8"
                radius={[4, 4, 0, 0]}
                maxBarSize={26}
              />
              <Bar
                yAxisId="left"
                dataKey="budget"
                name="Presupuesto"
                fill="#94a3b8"
                radius={[4, 4, 0, 0]}
                maxBarSize={26}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="cumpl"
                name="% Cumplimiento"
                stroke="#d97706"
                strokeWidth={2.2}
                connectNulls={false}
                dot={{ r: 3.5, fill: '#d97706' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detailed Matrix by Sección & Cargo */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-[14px] font-semibold text-slate-900">
            Desglose por Sección y Tipo de Cargo · {periodLabel}
          </h2>
          <p className="text-[12px] text-slate-500">
            Detalle de facturación, desviación sobre presupuesto, productividad y margen de recambios
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="text-left py-2.5 px-4">Sección · Cargo</th>
                <th className="text-right py-2.5 px-3">Mano de Obra</th>
                <th className="text-right py-2.5 px-3">Recambios</th>
                <th className="text-right py-2.5 px-3">Total Real</th>
                <th className="text-right py-2.5 px-3">Presupuesto</th>
                <th className="text-right py-2.5 px-3">Desv. €</th>
                <th className="text-right py-2.5 px-3">Cumpl. %</th>
                <th className="text-right py-2.5 px-3">Horas Fac.</th>
                <th className="text-right py-2.5 px-3">Tarifa €/h</th>
                <th className="text-right py-2.5 px-3">Eficiencia</th>
                <th className="text-right py-2.5 px-4">Margen Rec.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {breakdownSeccionCargo.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-400">
                    No existen datos para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                breakdownSeccionCargo.map((row) => {
                  const desv = row.budgetTotal > 0 ? row.total - row.budgetTotal : null;
                  return (
                    <tr key={row.key} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {row.label}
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
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {row.budgetTotal > 0 ? formatCurrency(row.budgetTotal) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          desv === null
                            ? 'text-slate-400'
                            : desv >= 0
                              ? 'text-emerald-600'
                              : 'text-red-600'
                        }`}
                      >
                        {desv === null ? '—' : `${desv >= 0 ? '+' : ''}${formatCurrency(desv)}`}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          row.cumplimientoPct === null
                            ? 'text-slate-400'
                            : row.cumplimientoPct >= 100
                              ? 'text-emerald-600'
                              : row.cumplimientoPct >= 90
                                ? 'text-amber-600'
                                : 'text-red-600'
                        }`}
                      >
                        {formatPercent(row.cumplimientoPct)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatHours(row.horasFacturadas, 1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.tarifaMedia > 0 ? `${row.tarifaMedia.toFixed(1)} €` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatPercent(row.eficienciaPct)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatPercent(row.margenRecambiosPct)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
