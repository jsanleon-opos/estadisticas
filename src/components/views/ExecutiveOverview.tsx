import React, { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { ActiveTab, GlobalFilters, OcRecordOverride, WorkshopDataset } from '../../types/workshop';
import {
  buildUniqueOcRecords,
  computeBreakdown,
  computeKpiSummary,
  computeMonthlySeries,
} from '../../utils/analytics';
import {
  formatCurrency,
  formatDateEs,
  formatHours,
  formatNumber,
  formatPercent,
  MONTH_NAMES_FULL,
} from '../../utils/formatters';
import { KpiCard } from '../KpiCard';

interface ExecutiveOverviewProps {
  dataset: WorkshopDataset;
  filters: GlobalFilters;
  ocEdits?: Record<string, OcRecordOverride>;
  onNavigate: (tab: ActiveTab) => void;
}

export const ExecutiveOverview: React.FC<ExecutiveOverviewProps> = ({
  dataset,
  filters,
  ocEdits = {},
  onNavigate,
}) => {
  const kpi = useMemo(() => computeKpiSummary(dataset, filters), [dataset, filters]);
  const monthlySeries = useMemo(() => computeMonthlySeries(dataset, filters), [dataset, filters]);
  const byCentro = useMemo(
    () => computeBreakdown(dataset, filters, 'taller'),
    [dataset, filters]
  );
  const bySeccion = useMemo(
    () => computeBreakdown(dataset, filters, 'seccion'),
    [dataset, filters]
  );
  const ocSummary = useMemo(
    () => buildUniqueOcRecords(dataset, filters, ocEdits),
    [dataset, filters, ocEdits]
  );

  const periodLabel =
    filters.periodMode === 'mensual'
      ? `${MONTH_NAMES_FULL[filters.month - 1]} ${filters.year}`
      : filters.periodMode === 'ytd'
        ? `Ene – ${MONTH_NAMES_FULL[filters.month - 1]} ${filters.year}`
        : `Año completo ${filters.year}`;

  const oldOrsCount = useMemo(
    () => ocSummary.ors.filter((o) => o.dias > 30).length,
    [ocSummary.ors]
  );

  const hasBudgetInSeries = monthlySeries.some((m) => m.budgetTotal > 0);

  return (
    <div className="space-y-5">
      {/* Period context strip */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Resumen Ejecutivo de Taller
          </h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Periodo analizado: <span className="font-medium text-slate-700">{periodLabel}</span>
            {' · '}
            Corte Obra en Curso:{' '}
            <span className="font-mono tabular-nums text-slate-700">
              {formatDateEs(dataset.ocCutoffDate)}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-3 text-[12px]">
          <button
            type="button"
            onClick={() => onNavigate('prevision')}
            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-800"
          >
            Simular previsión de cierre
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        <KpiCard
          label="Facturación Total"
          value={formatCurrency(kpi.facturacionTotal)}
          deltaPct={kpi.yoyTotalPct}
          deltaContext={`vs ${filters.year - 1}`}
          progressPct={kpi.cumplimientoTotalPct}
          progressLabel={
            kpi.budgetTotal > 0
              ? `Objetivo ${formatCurrency(kpi.budgetTotal, true)}`
              : 'Sin presupuesto asignado'
          }
          sublabel={
            kpi.prevYearTotal > 0 ? formatCurrency(kpi.prevYearTotal, true) : undefined
          }
        />

        <KpiCard
          label="Mano de Obra · Recambios"
          value={formatCurrency(kpi.manoObra, true)}
          sublabel={`Rec. ${formatCurrency(kpi.recambios, true)}`}
          deltaPct={kpi.yoyMoPct}
          deltaContext="MO YoY"
          progressPct={kpi.cumplimientoMoPct}
          progressLabel={`Tarifa media ${kpi.tarifaMediaMo.toFixed(1)} €/h`}
        />

        <KpiCard
          label="Horas Facturadas"
          value={formatHours(kpi.horasFacturadas, 0)}
          deltaPct={kpi.yoyHorasPct}
          deltaContext={`vs ${filters.year - 1}`}
          progressPct={kpi.cumplimientoHorasPct}
          progressLabel={
            kpi.budgetHoras > 0
              ? `Objetivo ${formatHours(kpi.budgetHoras, 0)}`
              : `Invertidas ${formatHours(kpi.horasInvertidas, 0)}`
          }
          sublabel={`Inv. ${formatHours(kpi.horasInvertidas, 0)}`}
        />

        <KpiCard
          label="Eficiencia MO · Margen Rec."
          value={formatPercent(kpi.eficienciaPct)}
          sublabel={`Margen Rec. ${formatPercent(kpi.margenRecambiosPct)}`}
          deltaPct={kpi.eficienciaPct - 100}
          deltaContext="vs 100%"
        />

        <KpiCard
          label="Obra en Curso Actual"
          value={formatCurrency(ocSummary.totalEstimatedValue)}
          sublabel={`${formatNumber(ocSummary.ors.length)} ORs · ${oldOrsCount} >30d`}
          deltaContext=""
          progressLabel=""
        />
      </div>

      {/* Main Evolution Chart + Section Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* 12-Month Trajectory */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">
                Evolución Mensual {filters.year} vs {filters.year - 1}
                {hasBudgetInSeries ? ' y Presupuesto' : ''}
              </h2>
              <p className="text-[12px] text-slate-500">
                Facturación total mensual (Mano de Obra + Recambios) en euros
              </p>
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              Acumulado {filters.year}:{' '}
              <span className="font-semibold text-slate-800">
                {formatCurrency(
                  monthlySeries.reduce((acc, p) => acc + p.realTotal, 0),
                  true
                )}
              </span>
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={monthlySeries}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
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
                  tickFormatter={(v) => formatCurrency(v, true)}
                  width={68}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const p = payload[0].payload;
                    return (
                      <div className="bg-slate-900 text-white px-3.5 py-2.5 rounded-lg shadow-lg text-[12px] border border-slate-800">
                        <div className="font-semibold mb-1.5 flex items-center justify-between gap-4">
                          <span>
                            {label} {filters.year}
                          </span>
                          {p.isPartial && (
                            <span className="text-[10px] text-amber-300 font-normal">
                              Mes en curso
                            </span>
                          )}
                        </div>
                        <div className="space-y-1 font-mono tabular-nums text-[11px]">
                          <div className="flex justify-between gap-5">
                            <span className="text-blue-300">Real {filters.year}</span>
                            <span className="font-semibold">{formatCurrency(p.realTotal)}</span>
                          </div>
                          {p.budgetTotal > 0 && (
                            <div className="flex justify-between gap-5">
                              <span className="text-emerald-300">Presupuesto</span>
                              <span>{formatCurrency(p.budgetTotal)}</span>
                            </div>
                          )}
                          <div className="flex justify-between gap-5">
                            <span className="text-slate-300">Año {filters.year - 1}</span>
                            <span>{formatCurrency(p.prevYearTotal)}</span>
                          </div>
                          {p.cumplimientoPct !== null && (
                            <div className="pt-1 mt-1 border-t border-slate-700 flex justify-between gap-5">
                              <span className="text-slate-400">Cumplimiento</span>
                              <span>{formatPercent(p.cumplimientoPct)}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                  iconType="square"
                  iconSize={10}
                />
                <Bar
                  dataKey="realTotal"
                  name={`Real ${filters.year}`}
                  fill="#1d4ed8"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="prevYearTotal"
                  name={`Real ${filters.year - 1}`}
                  fill="#cbd5e1"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
                {hasBudgetInSeries && (
                  <Line
                    type="monotone"
                    dataKey="budgetTotal"
                    name="Presupuesto"
                    stroke="#0f766e"
                    strokeWidth={2.2}
                    dot={{ r: 3, fill: '#0f766e' }}
                    activeDot={{ r: 5 }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Sección & Quick WIP Pulse */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Mix por Sección · {periodLabel}
            </h2>
            <p className="text-[12px] text-slate-500 mt-0.5">
              Peso sobre facturación, eficiencia y cumplimiento
            </p>

            <div className="mt-4 space-y-4">
              {bySeccion.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-slate-400">
                  No hay facturación registrada para el filtro actual.
                </div>
              ) : (
                bySeccion.map((sec) => {
                  const share = kpi.facturacionTotal > 0 ? (sec.total / kpi.facturacionTotal) * 100 : 0;
                  return (
                    <div key={sec.key} className="space-y-1.5">
                      <div className="flex items-baseline justify-between">
                        <span className="text-[13px] font-semibold text-slate-800">
                          {sec.label}
                        </span>
                        <span className="font-mono tabular-nums text-[13px] font-semibold text-slate-900">
                          {formatCurrency(sec.total)}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            sec.key === 'Mecánica' ? 'bg-blue-700' : 'bg-slate-700'
                          }`}
                          style={{ width: `${Math.min(100, share)}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums gap-2">
                        <span>
                          {formatPercent(share)} peso · {formatHours(sec.horasFacturadas, 0)}
                        </span>
                        <span>
                          Efic. {formatPercent(sec.eficienciaPct)}
                          {sec.cumplimientoPct !== null
                            ? ` · Obj. ${formatPercent(sec.cumplimientoPct)}`
                            : ''}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Snapshot OC summary strip */}
          <div className="mt-6 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-slate-800">
                Estado de Obra en Curso
              </span>
              <button
                type="button"
                onClick={() => onNavigate('obra_en_curso')}
                className="text-[12px] font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1"
              >
                Ver cierre OC
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2.5 border border-slate-200/70">
              <div>
                <div className="text-[11px] text-slate-500">ORs Únicas</div>
                <div className="text-[14px] font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatNumber(ocSummary.ors.length)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Horas Inv.</div>
                <div className="text-[14px] font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatHours(ocSummary.totalHours, 0)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Recambios</div>
                <div className="text-[14px] font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(ocSummary.dedupRecambSum, true)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Center Performance Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Desempeño por Centro / Taller · {periodLabel}
            </h2>
            <p className="text-[12px] text-slate-500">
              Facturación, horas facturadas, eficiencia, cumplimiento de presupuesto y variación interanual
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('facturacion')}
            className="text-[12px] font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            Detalle presupuestario
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="text-left py-2.5 px-4">Centro</th>
                <th className="text-right py-2.5 px-3">Mano de Obra</th>
                <th className="text-right py-2.5 px-3">Recambios</th>
                <th className="text-right py-2.5 px-3">Total Real</th>
                <th className="text-right py-2.5 px-3">Presupuesto</th>
                <th className="text-right py-2.5 px-3">Cumpl. %</th>
                <th className="text-right py-2.5 px-3">YoY %</th>
                <th className="text-right py-2.5 px-3">Horas Fac.</th>
                <th className="text-right py-2.5 px-3">Eficiencia</th>
                <th className="text-right py-2.5 px-4">Margen Rec.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {byCentro.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    No existen registros para el periodo y filtros seleccionados.
                  </td>
                </tr>
              ) : (
                byCentro.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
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
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatPercent(row.margenRecambiosPct)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
