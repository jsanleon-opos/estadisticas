import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw, Users } from 'lucide-react';
import { GlobalFilters, WorkshopDataset } from '../../types/workshop';
import {
  computeForecastBaselines,
  getSpanishWorkingDays,
} from '../../utils/analytics';
import {
  formatCurrency,
  formatDateEs,
  formatHours,
  formatPercent,
  MONTH_NAMES_FULL,
} from '../../utils/formatters';
import { KpiCard } from '../KpiCard';

interface BillingForecastViewProps {
  dataset: WorkshopDataset;
  filters: GlobalFilters;
}

export const BillingForecastView: React.FC<BillingForecastViewProps> = ({ dataset, filters }) => {
  const cutoffYear = dataset.ocCutoffDate.getFullYear();
  const cutoffMonth = dataset.ocCutoffDate.getMonth() + 1;
  const cutoffDay = dataset.ocCutoffDate.getDate();

  const [targetYear, setTargetYear] = useState<number>(cutoffYear);
  const [targetMonth, setTargetMonth] = useState<number>(cutoffMonth);

  // Per-operator active overrides (initialized from parametros.csv where horasReales > 0)
  const [operatorHoursMap, setOperatorHoursMap] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const op of dataset.parametros.operarios) {
      initial[op.codigo] = op.horasReales;
    }
    return initial;
  });

  // Sync when dataset changes (e.g., user uploads new parametros.csv)
  useEffect(() => {
    const next: Record<string, number> = {};
    for (const op of dataset.parametros.operarios) {
      next[op.codigo] = op.horasReales;
    }
    setOperatorHoursMap(next);
  }, [dataset.parametros.operarios]);

  const calendarDefaults = useMemo(() => {
    const isCurrentMonth = targetYear === cutoffYear && targetMonth === cutoffMonth;
    const isPastMonth =
      targetYear < cutoffYear || (targetYear === cutoffYear && targetMonth < cutoffMonth);
    if (isCurrentMonth) {
      return getSpanishWorkingDays(targetYear, targetMonth, cutoffDay);
    }
    const full = getSpanishWorkingDays(targetYear, targetMonth, undefined);
    if (isPastMonth) {
      return {
        totalWorkingDays: full.totalWorkingDays,
        elapsedWorkingDays: full.totalWorkingDays,
        remainingWorkingDays: 0,
      };
    }
    return full;
  }, [targetYear, targetMonth, cutoffYear, cutoffMonth, cutoffDay]);

  const baselines = useMemo(
    () =>
      computeForecastBaselines(
        dataset,
        targetYear,
        targetMonth,
        filters.taller,
        filters.seccion
      ),
    [dataset, targetYear, targetMonth, filters.taller, filters.seccion]
  );

  const [totalWorkingDays, setTotalWorkingDays] = useState<number>(
    calendarDefaults.totalWorkingDays
  );
  const [elapsedWorkingDays, setElapsedWorkingDays] = useState<number>(
    calendarDefaults.elapsedWorkingDays
  );
  const [utilizationPct, setUtilizationPct] = useState<number>(92);
  const [tarifaMo, setTarifaMo] = useState<number>(baselines.avgTarifa);
  const [ratioRecMo, setRatioRecMo] = useState<number>(baselines.avgRatioRecMo);
  const [showStaffDrawer, setShowStaffDrawer] = useState<boolean>(false);

  // Sync calendar & historical baseline defaults when target period or filters change
  useEffect(() => {
    setTotalWorkingDays(calendarDefaults.totalWorkingDays);
    setElapsedWorkingDays(calendarDefaults.elapsedWorkingDays);
  }, [calendarDefaults.totalWorkingDays, calendarDefaults.elapsedWorkingDays]);

  useEffect(() => {
    setTarifaMo(baselines.avgTarifa);
    setRatioRecMo(baselines.avgRatioRecMo);
  }, [baselines.avgTarifa, baselines.avgRatioRecMo]);

  // Compute daily real hours from active staff matching current section filter
  const filteredOperarios = useMemo(() => {
    return dataset.parametros.operarios.filter(
      (op) => filters.seccion === 'ALL' || op.seccion === filters.seccion
    );
  }, [dataset.parametros.operarios, filters.seccion]);

  const capacityStats = useMemo(() => {
    let activos = 0;
    let horasRealesDia = 0;
    let horasTeoricasDia = 0;
    let mecHoras = 0;
    let carHoras = 0;

    for (const op of filteredOperarios) {
      const h = operatorHoursMap[op.codigo] ?? op.horasReales;
      if (h > 0) {
        activos++;
        horasRealesDia += h;
        horasTeoricasDia += op.horasTeoricas > 0 ? op.horasTeoricas : h;
        if (op.seccion === 'Mecánica') mecHoras += h;
        else carHoras += h;
      }
    }

    return { activos, horasRealesDia, horasTeoricasDia, mecHoras, carHoras };
  }, [filteredOperarios, operatorHoursMap]);

  const remainingWorkingDays = Math.max(0, totalWorkingDays - elapsedWorkingDays);
  const horasDisponiblesRestantes = remainingWorkingDays * capacityStats.horasRealesDia;
  const horasDisponiblesMes = totalWorkingDays * capacityStats.horasRealesDia;

  // Projected hours & billing for remaining days
  const horasProyectadasRestantes = horasDisponiblesRestantes * (utilizationPct / 100);
  const moProyectadaRestante = horasProyectadasRestantes * tarifaMo;
  const recProyectadosRestantes = moProyectadaRestante * ratioRecMo;
  const totalProyectadoRestante = moProyectadaRestante + recProyectadosRestantes;

  // Closing forecast = Actual MTD + Projected remaining
  const cierreHoras = baselines.actualHFac + horasProyectadasRestantes;
  const cierreMo = baselines.actualMo + moProyectadaRestante;
  const cierreRec = baselines.actualRec + recProyectadosRestantes;
  const cierreTotal = cierreMo + cierreRec;

  const cumplimientoPrevPct =
    baselines.budgetTotal > 0 ? (cierreTotal / baselines.budgetTotal) * 100 : null;
  const yoyPrevPct =
    baselines.prevYearTotal > 0
      ? ((cierreTotal - baselines.prevYearTotal) / baselines.prevYearTotal) * 100
      : null;

  // Daily required rate to achieve 100% Budget
  const faltaParaBudget = Math.max(0, baselines.budgetTotal - baselines.actualTotal);
  const ritmoDiarioNecesarioEur =
    remainingWorkingDays > 0 && baselines.budgetTotal > 0
      ? faltaParaBudget / remainingWorkingDays
      : 0;
  const faltaHorasBudget = Math.max(0, baselines.budgetHFac - baselines.actualHFac);
  const ritmoDiarioNecesarioHoras =
    remainingWorkingDays > 0 && baselines.budgetHFac > 0
      ? faltaHorasBudget / remainingWorkingDays
      : 0;
  const aprovechamientoNecesarioPct =
    horasDisponiblesRestantes > 0 && faltaHorasBudget > 0
      ? (faltaHorasBudget / horasDisponiblesRestantes) * 100
      : null;

  const comparisonChartData = [
    {
      name: 'Previsión Cierre',
      ManoObra: Math.round(cierreMo),
      Recambios: Math.round(cierreRec),
      Total: Math.round(cierreTotal),
    },
    ...(baselines.budgetTotal > 0
      ? [
          {
            name: 'Presupuesto',
            ManoObra: Math.round(baselines.budgetMo),
            Recambios: Math.round(baselines.budgetRec),
            Total: Math.round(baselines.budgetTotal),
          },
        ]
      : []),
    {
      name: `${MONTH_NAMES_FULL[targetMonth - 1].slice(0, 3)} ${targetYear - 1}`,
      ManoObra: Math.round(baselines.prevYearMo),
      Recambios: Math.round(baselines.prevYearRec),
      Total: Math.round(baselines.prevYearTotal),
    },
  ];

  // Sensitivity matrix (Productivity % scenarios)
  const sensitivityScenarios = [80, 90, 95, 100, 105, 115].map((pct) => {
    const hRem = horasDisponiblesRestantes * (pct / 100);
    const moRem = hRem * tarifaMo;
    const recRem = moRem * ratioRecMo;
    const tot = baselines.actualTotal + moRem + recRem;
    const hTot = baselines.actualHFac + hRem;
    return {
      pct,
      horasTotales: hTot,
      moTotal: baselines.actualMo + moRem,
      recTotal: baselines.actualRec + recRem,
      total: tot,
      cumplPct: baselines.budgetTotal > 0 ? (tot / baselines.budgetTotal) * 100 : null,
      desvBudget: baselines.budgetTotal > 0 ? tot - baselines.budgetTotal : null,
      yoyPct:
        baselines.prevYearTotal > 0
          ? ((tot - baselines.prevYearTotal) / baselines.prevYearTotal) * 100
          : null,
    };
  });

  const handleResetSimulation = () => {
    setTotalWorkingDays(calendarDefaults.totalWorkingDays);
    setElapsedWorkingDays(calendarDefaults.elapsedWorkingDays);
    setUtilizationPct(92);
    setTarifaMo(baselines.avgTarifa);
    setRatioRecMo(baselines.avgRatioRecMo);
    const resetOps: Record<string, number> = {};
    for (const op of dataset.parametros.operarios) {
      resetOps[op.codigo] = op.horasReales;
    }
    setOperatorHoursMap(resetOps);
  };

  const toggleOperator = (codigo: string, defaultHours: number) => {
    setOperatorHoursMap((prev) => ({
      ...prev,
      [codigo]: (prev[codigo] ?? defaultHours) > 0 ? 0 : defaultHours > 0 ? defaultHours : 8,
    }));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Previsión de Facturación por Días y Horas Disponibles
          </h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Proyección basada en capacidad real de plantilla ({capacityStats.activos} productivos ·{' '}
            {formatHours(capacityStats.horasRealesDia, 1)}/día) · Corte{' '}
            {formatDateEs(dataset.ocCutoffDate)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Mes de previsión"
            value={targetMonth}
            onChange={(e) => setTargetMonth(Number(e.target.value))}
            className="h-8 px-2.5 text-[12px] font-medium bg-white border border-slate-200 rounded-lg text-slate-800"
          >
            {MONTH_NAMES_FULL.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Año de previsión"
            value={targetYear}
            onChange={(e) => setTargetYear(Number(e.target.value))}
            className="h-8 px-2.5 text-[12px] font-mono tabular-nums font-medium bg-white border border-slate-200 rounded-lg text-slate-800"
          >
            {[cutoffYear + 1, cutoffYear, cutoffYear - 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowStaffDrawer((v) => !v)}
            className={`h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
              showStaffDrawer
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Plantilla ({capacityStats.activos})
          </button>
          <button
            type="button"
            onClick={handleResetSimulation}
            className="h-8 px-2.5 inline-flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reiniciar
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        <KpiCard
          label="Cierre Previsto Total"
          value={formatCurrency(cierreTotal)}
          deltaPct={yoyPrevPct}
          deltaContext={`vs ${targetYear - 1}`}
          progressPct={cumplimientoPrevPct}
          progressLabel={
            baselines.budgetTotal > 0
              ? `Obj. ${formatCurrency(baselines.budgetTotal, true)}`
              : 'Sin presupuesto'
          }
          sublabel={`Real hoy ${formatCurrency(baselines.actualTotal, true)}`}
        />

        <KpiCard
          label="MO Prevista · Recambios"
          value={formatCurrency(cierreMo, true)}
          sublabel={`Rec. ${formatCurrency(cierreRec, true)}`}
          progressPct={
            baselines.budgetMo > 0 ? (cierreMo / baselines.budgetMo) * 100 : null
          }
          progressLabel={
            baselines.budgetMo > 0
              ? `Obj. MO ${formatCurrency(baselines.budgetMo, true)}`
              : `Ratio Rec/MO ${ratioRecMo.toFixed(2)}x`
          }
        />

        <KpiCard
          label="Horas Proyectadas Cierre"
          value={formatHours(cierreHoras, 0)}
          sublabel={`Rest. ${formatHours(horasProyectadasRestantes, 0)}`}
          progressPct={
            baselines.budgetHFac > 0 ? (cierreHoras / baselines.budgetHFac) * 100 : null
          }
          progressLabel={
            baselines.budgetHFac > 0
              ? `Obj. ${formatHours(baselines.budgetHFac, 0)}`
              : `Capacidad ${formatHours(horasDisponiblesMes, 0)}`
          }
        />

        <KpiCard
          label="Horas Disponibles Rest."
          value={formatHours(horasDisponiblesRestantes, 0)}
          sublabel={`${remainingWorkingDays} días × ${capacityStats.horasRealesDia.toFixed(1)} h/d`}
          deltaContext=""
        />

        <KpiCard
          label="Ritmo Necesario p/ Objetivo"
          value={
            ritmoDiarioNecesarioEur > 0 ? `${formatCurrency(ritmoDiarioNecesarioEur)}/d` : '—'
          }
          sublabel={
            ritmoDiarioNecesarioHoras > 0
              ? `${formatHours(ritmoDiarioNecesarioHoras, 1)}/d · ${formatPercent(aprovechamientoNecesarioPct)} cap.`
              : 'Sin objetivo asignado'
          }
        />
      </div>

      {/* Expandable Staff Capacity Table (from parametros.csv) */}
      {showStaffDrawer && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">
                Plantilla Productiva y Horas Reales Diarias (parametros.csv)
              </h2>
              <p className="text-[12px] text-slate-500">
                Activa/desactiva operarios o ajusta sus horas reales diarias para simular bajas, vacaciones o refuerzos
              </p>
            </div>
            <div className="text-[12px] font-mono tabular-nums text-slate-700">
              Mecánica: <span className="font-semibold">{formatHours(capacityStats.mecHoras, 1)}/d</span>
              {' · '}
              Carrocería: <span className="font-semibold">{formatHours(capacityStats.carHoras, 1)}/d</span>
              {' · '}
              Total: <span className="font-semibold text-blue-700">{formatHours(capacityStats.horasRealesDia, 1)}/d</span>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[300px]">
            <table className="w-full text-[12px] border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <tr>
                  <th className="text-left py-2 px-4">Activo</th>
                  <th className="text-left py-2 px-3">Código</th>
                  <th className="text-left py-2 px-3">Nombre</th>
                  <th className="text-left py-2 px-3">Sección</th>
                  <th className="text-right py-2 px-3">Prod.</th>
                  <th className="text-right py-2 px-3">H. Teóricas</th>
                  <th className="text-right py-2 px-4">H. Reales / Día</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOperarios.map((op) => {
                  const curH = operatorHoursMap[op.codigo] ?? op.horasReales;
                  const active = curH > 0;
                  return (
                    <tr
                      key={op.codigo}
                      className={active ? 'hover:bg-slate-50/80' : 'bg-slate-50/60 text-slate-400'}
                    >
                      <td className="py-2 px-4">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleOperator(op.codigo, op.horasReales)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums font-medium">{op.codigo}</td>
                      <td className="py-2 px-3">{op.nombre}</td>
                      <td className="py-2 px-3">{op.seccion}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {op.productivo.toFixed(1)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {op.horasTeoricas.toFixed(1)} h
                      </td>
                      <td className="py-2 px-4 text-right">
                        <input
                          type="number"
                          min={0}
                          max={12}
                          step={0.4}
                          value={curH}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(12, Number(e.target.value) || 0));
                            setOperatorHoursMap((prev) => ({ ...prev, [op.codigo]: val }));
                          }}
                          className="w-20 h-7 px-2 text-right font-mono tabular-nums text-[12px] bg-white border border-slate-200 rounded text-slate-900"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Simulator Controls + Comparison Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Interactive Parameters */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Parámetros de Simulación · {MONTH_NAMES_FULL[targetMonth - 1]} {targetYear}
            </h2>
            <p className="text-[12px] text-slate-500 mt-0.5">
              Ajusta calendario laboral, aprovechamiento de horas y tarifas medias
            </p>
          </div>

          {/* Working Days Grid */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Días lab. mes
              </label>
              <input
                type="number"
                min={1}
                max={26}
                value={totalWorkingDays}
                onChange={(e) => {
                  const v = Math.max(1, Math.min(26, Number(e.target.value) || 1));
                  setTotalWorkingDays(v);
                  if (elapsedWorkingDays > v) setElapsedWorkingDays(v);
                }}
                className="w-full h-9 px-2.5 font-mono tabular-nums text-[13px] font-medium bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Transcurridos
              </label>
              <input
                type="number"
                min={0}
                max={totalWorkingDays}
                value={elapsedWorkingDays}
                onChange={(e) =>
                  setElapsedWorkingDays(
                    Math.max(0, Math.min(totalWorkingDays, Number(e.target.value) || 0))
                  )
                }
                className="w-full h-9 px-2.5 font-mono tabular-nums text-[13px] font-medium bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Restantes
              </label>
              <div className="h-9 px-2.5 flex items-center font-mono tabular-nums text-[13px] font-semibold bg-slate-50 border border-slate-200 rounded-lg text-blue-700">
                {remainingWorkingDays} días
              </div>
            </div>
          </div>

          {/* Utilization Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-slate-700">
                Aprovechamiento / Eficiencia sobre horas disp.
              </span>
              <span className="font-mono tabular-nums font-semibold text-blue-700">
                {utilizationPct}%
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={135}
              step={1}
              value={utilizationPct}
              onChange={(e) => setUtilizationPct(Number(e.target.value))}
              className="w-full accent-blue-700 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono tabular-nums">
              <span>50%</span>
              <span>Media hist. efic.: {baselines.avgEficiencia}%</span>
              <span>135%</span>
            </div>
          </div>

          {/* Tarifa Media MO */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Tarifa media MO (€/h)
              </label>
              <input
                type="number"
                min={20}
                max={180}
                step={0.5}
                value={tarifaMo}
                onChange={(e) => setTarifaMo(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-2.5 font-mono tabular-nums text-[13px] font-medium bg-white border border-slate-200 rounded-lg text-slate-900"
              />
              <span className="text-[11px] text-slate-400 font-mono">
                Ref. 3M: {baselines.avgTarifa.toFixed(1)} €/h
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Ratio Recambios / MO
              </label>
              <input
                type="number"
                min={0}
                max={4}
                step={0.05}
                value={ratioRecMo}
                onChange={(e) => setRatioRecMo(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-2.5 font-mono tabular-nums text-[13px] font-medium bg-white border border-slate-200 rounded-lg text-slate-900"
              />
              <span className="text-[11px] text-slate-400 font-mono">
                Ref. 3M: {baselines.avgRatioRecMo.toFixed(2)}x
              </span>
            </div>
          </div>

          {/* Composition Summary */}
          <div className="pt-3 border-t border-slate-200 space-y-1.5 text-[12px]">
            <div className="flex justify-between">
              <span className="text-slate-500">Facturado real acumulado en el mes</span>
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatCurrency(baselines.actualTotal)} ({formatHours(baselines.actualHFac, 1)})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Proyección días restantes ({remainingWorkingDays} d)</span>
              <span className="font-mono tabular-nums font-medium text-blue-700">
                +{formatCurrency(totalProyectadoRestante)} ({formatHours(horasProyectadasRestantes, 1)})
              </span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-slate-100 font-semibold text-slate-900">
              <span>Cierre Estimado Total</span>
              <span className="font-mono tabular-nums">{formatCurrency(cierreTotal)}</span>
            </div>
          </div>
        </div>

        {/* Right: Forecast vs Budget vs Prior Year Chart */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Comparativa de Cierre Estimado vs Presupuesto y Año Anterior
            </h2>
            <p className="text-[12px] text-slate-500 mt-0.5">
              Desglose apilado de Mano de Obra y Recambios para {MONTH_NAMES_FULL[targetMonth - 1]}{' '}
              {targetYear}
            </p>
          </div>

          <div className="h-[290px] w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={comparisonChartData}
                margin={{ top: 10, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#334155', fontSize: 12, fontWeight: 500 }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(v, true)}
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
                            <span className="text-blue-300">Mano de Obra</span>
                            <span>{formatCurrency(p.ManoObra)}</span>
                          </div>
                          <div className="flex justify-between gap-5">
                            <span className="text-slate-300">Recambios</span>
                            <span>{formatCurrency(p.Recambios)}</span>
                          </div>
                          <div className="flex justify-between gap-5 font-semibold border-t border-slate-700 pt-1">
                            <span>Total</span>
                            <span>{formatCurrency(p.Total)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} iconSize={10} />
                <Bar
                  dataKey="ManoObra"
                  name="Mano de Obra"
                  stackId="a"
                  fill="#1d4ed8"
                  maxBarSize={68}
                />
                <Bar
                  dataKey="Recambios"
                  name="Recambios"
                  stackId="a"
                  fill="#64748b"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={68}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Sensitivity Scenarios Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-[14px] font-semibold text-slate-900">
            Matriz de Sensibilidad por Aprovechamiento de Horas Disponibles
          </h2>
          <p className="text-[12px] text-slate-500">
            Impacto en facturación y cumplimiento según el porcentaje de horas facturadas sobre capacidad disponible restante
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="text-left py-2.5 px-4">Escenario Aprovechamiento</th>
                <th className="text-right py-2.5 px-3">Horas Proyectadas</th>
                <th className="text-right py-2.5 px-3">Mano de Obra</th>
                <th className="text-right py-2.5 px-3">Recambios</th>
                <th className="text-right py-2.5 px-3">Total Estimado</th>
                <th className="text-right py-2.5 px-3">Desv. Presupuesto</th>
                <th className="text-right py-2.5 px-3">Cumpl. %</th>
                <th className="text-right py-2.5 px-4">Var. YoY</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sensitivityScenarios.map((sc) => {
                const isSelected = Math.abs(sc.pct - utilizationPct) <= 2;
                return (
                  <tr
                    key={sc.pct}
                    onClick={() => setUtilizationPct(sc.pct)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70 font-medium' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-800">
                      {sc.pct}% capacidad
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatHours(sc.horasTotales, 0)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(sc.moTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(sc.recTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(sc.total)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                        sc.desvBudget === null
                          ? 'text-slate-400'
                          : sc.desvBudget >= 0
                            ? 'text-emerald-600'
                            : 'text-red-600'
                      }`}
                    >
                      {sc.desvBudget === null
                        ? '—'
                        : `${sc.desvBudget >= 0 ? '+' : ''}${formatCurrency(sc.desvBudget)}`}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        sc.cumplPct === null
                          ? 'text-slate-400'
                          : sc.cumplPct >= 100
                            ? 'text-emerald-600'
                            : sc.cumplPct >= 90
                              ? 'text-amber-600'
                              : 'text-red-600'
                      }`}
                    >
                      {formatPercent(sc.cumplPct)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                        sc.yoyPct === null
                          ? 'text-slate-400'
                          : sc.yoyPct >= 0
                            ? 'text-emerald-600'
                            : 'text-red-600'
                      }`}
                    >
                      {formatPercent(sc.yoyPct, true)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
