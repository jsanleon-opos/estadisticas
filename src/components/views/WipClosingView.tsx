import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  RotateCcw,
  TableProperties,
} from 'lucide-react';
import {
  GlobalFilters,
  OcClosureBucket,
  OcRecordOverride,
  WorkshopDataset,
} from '../../types/workshop';
import {
  buildUniqueOcRecords,
  getSpanishWorkingDays,
  getStaffCapacitySummary,
} from '../../utils/analytics';
import {
  formatCurrency,
  formatDateEs,
  formatHours,
  formatNumber,
  formatPercent,
  getEstadoMeta,
  MONTH_NAMES_FULL,
} from '../../utils/formatters';
import { KpiCard } from '../KpiCard';
import { OcQuickPreset, OcWorkingTableTab } from './OcWorkingTableTab';

interface WipClosingViewProps {
  dataset: WorkshopDataset;
  filters: GlobalFilters;
  ocEdits: Record<string, OcRecordOverride>;
  onChangeFilters: (next: GlobalFilters) => void;
  onUpdateOcRecord: (key: string, patch: Partial<Omit<OcRecordOverride, 'updatedAt'>>) => void;
  onResetOcRecord: (key: string) => void;
  onClearAllOcEdits: () => void;
}

type WipInnerTab = 'analisis' | 'listado';
type BridgeMetric = 'total' | 'material' | 'horas';

export const WipClosingView: React.FC<WipClosingViewProps> = ({
  dataset,
  filters,
  ocEdits,
  onChangeFilters,
  onUpdateOcRecord,
  onResetOcRecord,
  onClearAllOcEdits,
}) => {
  const [innerTab, setInnerTab] = useState<WipInnerTab>('analisis');
  const [quickPreset, setQuickPreset] = useState<OcQuickPreset>('all');
  const [bridgeMetric, setBridgeMetric] = useState<BridgeMetric>('total');

  const oc = useMemo(
    () => buildUniqueOcRecords(dataset, filters, ocEdits),
    [dataset, filters, ocEdits]
  );

  const staffCap = useMemo(
    () => getStaffCapacitySummary(dataset.parametros.operarios),
    [dataset.parametros.operarios]
  );

  const cutoffYear = dataset.ocCutoffDate.getFullYear();
  const cutoffMonth = dataset.ocCutoffDate.getMonth() + 1;
  const cutoffDay = dataset.ocCutoffDate.getDate();
  const cal = useMemo(
    () => getSpanishWorkingDays(cutoffYear, cutoffMonth, cutoffDay),
    [cutoffYear, cutoffMonth, cutoffDay]
  );

  // Interactive EOM WIP closing model assumptions
  const [closeRateEnMes, setCloseRateEnMes] = useState<number>(85);
  const [closeRateBloqueada, setCloseRateBloqueada] = useState<number>(25);
  const [closeRateMesSig, setCloseRateMesSig] = useState<number>(10);
  // New WIP inflow staying open at closing (working days of pending hours + material)
  const [newInflowDays, setNewInflowDays] = useState<number>(3.5);

  // Bucket breakdown (separating already-marked CERRADA ORs as 100% closed)
  const buckets = useMemo(() => {
    const map: Record<
      OcClosureBucket | 'cerrada_manual',
      { count: number; hours: number; recambios: number; mo: number; total: number }
    > = {
      en_mes: { count: 0, hours: 0, recambios: 0, mo: 0, total: 0 },
      bloqueada: { count: 0, hours: 0, recambios: 0, mo: 0, total: 0 },
      mes_siguiente: { count: 0, hours: 0, recambios: 0, mo: 0, total: 0 },
      cerrada_manual: { count: 0, hours: 0, recambios: 0, mo: 0, total: 0 },
    };
    for (const r of oc.ors) {
      const b = r.estado === 'CERRADA' ? map.cerrada_manual : map[r.closureBucket];
      b.count++;
      b.hours += r.horasInvertidas;
      b.recambios += r.recambios;
      b.mo += r.valorMoEstimado;
      b.total += r.valorTotalEstimado;
    }
    return map;
  }, [oc.ors]);

  // EOM Projection Calculations covering BOTH Invested Hours (Tiempo) AND Material (Recambios)
  const projection = useMemo(() => {
    const pEnMes = closeRateEnMes / 100;
    const pBloq = closeRateBloqueada / 100;
    const pSig = closeRateMesSig / 100;

    const closedHours =
      buckets.cerrada_manual.hours +
      buckets.en_mes.hours * pEnMes +
      buckets.bloqueada.hours * pBloq +
      buckets.mes_siguiente.hours * pSig;
    const closedMo =
      buckets.cerrada_manual.mo +
      buckets.en_mes.mo * pEnMes +
      buckets.bloqueada.mo * pBloq +
      buckets.mes_siguiente.mo * pSig;
    const closedRecambios =
      buckets.cerrada_manual.recambios +
      buckets.en_mes.recambios * pEnMes +
      buckets.bloqueada.recambios * pBloq +
      buckets.mes_siguiente.recambios * pSig;
    const closedTotal = closedMo + closedRecambios;
    const closedOrs =
      buckets.cerrada_manual.count +
      buckets.en_mes.count * pEnMes +
      buckets.bloqueada.count * pBloq +
      buckets.mes_siguiente.count * pSig;

    // Estimate new WIP (hours + material) generated during remaining days that remains pending at closing
    const baseDailyHours =
      filters.seccion === 'Mecánica'
        ? staffCap.bySeccion.Mecánica.horasRealesDia
        : filters.seccion === 'Carrocería'
          ? staffCap.bySeccion.Carrocería.horasRealesDia
          : staffCap.totalHorasRealesDia;

    const tallerShare =
      filters.taller === 'ALL'
        ? 1
        : oc.ors.length > 0
          ? Math.max(0.25, Math.min(1, oc.ors.length / 450))
          : 0.35;

    const effectiveAvgRate = oc.totalHours > 0 ? oc.totalEstimatedMo / oc.totalHours : 65;
    const effectiveRecPerHour =
      oc.totalHours > 0 ? Math.min(260, oc.dedupRecambSum / oc.totalHours) : 140;

    const newInflowHours =
      Math.min(cal.remainingWorkingDays, newInflowDays) * baseDailyHours * tallerShare * 0.65;
    const newInflowMo = newInflowHours * effectiveAvgRate;
    const newInflowRec = newInflowHours * effectiveRecPerHour;
    const newInflowTotal = newInflowMo + newInflowRec;

    const avgOrHours =
      oc.ors.length > 0 && oc.totalHours > 0 ? Math.max(1.5, oc.totalHours / oc.ors.length) : 2.5;
    const newInflowOrs = newInflowHours / avgOrHours;

    const closingHours = Math.max(0, oc.totalHours - closedHours + newInflowHours);
    const closingMo = Math.max(0, oc.totalEstimatedMo - closedMo + newInflowMo);
    const closingRecambios = Math.max(0, oc.dedupRecambSum - closedRecambios + newInflowRec);
    const closingTotal = closingMo + closingRecambios;
    const closingOrs = Math.max(0, Math.round(oc.ors.length - closedOrs + newInflowOrs));

    const deltaTotalPct =
      oc.totalEstimatedValue > 0
        ? ((closingTotal - oc.totalEstimatedValue) / oc.totalEstimatedValue) * 100
        : null;
    const deltaHoursPct =
      oc.totalHours > 0 ? ((closingHours - oc.totalHours) / oc.totalHours) * 100 : null;
    const deltaRecPct =
      oc.dedupRecambSum > 0
        ? ((closingRecambios - oc.dedupRecambSum) / oc.dedupRecambSum) * 100
        : null;

    return {
      closedTotal,
      closedMo,
      closedHours,
      closedRecambios,
      closedOrs: Math.round(closedOrs),
      newInflowTotal,
      newInflowMo,
      newInflowHours,
      newInflowRec,
      newInflowOrs: Math.round(newInflowOrs),
      closingTotal,
      closingMo,
      closingHours,
      closingRecambios,
      closingOrs,
      deltaTotalPct,
      deltaHoursPct,
      deltaRecPct,
    };
  }, [
    buckets,
    closeRateEnMes,
    closeRateBloqueada,
    closeRateMesSig,
    newInflowDays,
    filters.seccion,
    filters.taller,
    staffCap,
    cal.remainingWorkingDays,
    oc,
  ]);

  const bridgeChartData = useMemo(() => {
    const monthAbbr = MONTH_NAMES_FULL[cutoffMonth - 1].slice(0, 3);
    if (bridgeMetric === 'horas') {
      return [
        { step: 'Horas Actual', valor: Number(oc.totalHours.toFixed(1)), color: '#334155' },
        { step: 'Cierres mes (-)', valor: -Number(projection.closedHours.toFixed(1)), color: '#16a34a' },
        { step: 'Nuevas entradas (+)', valor: Number(projection.newInflowHours.toFixed(1)), color: '#d97706' },
        { step: `Cierre ${monthAbbr}`, valor: Number(projection.closingHours.toFixed(1)), color: '#1d4ed8' },
      ];
    }
    if (bridgeMetric === 'material') {
      return [
        { step: 'Material Actual', valor: Math.round(oc.dedupRecambSum), color: '#334155' },
        { step: 'Cierres mes (-)', valor: -Math.round(projection.closedRecambios), color: '#16a34a' },
        { step: 'Nuevas entradas (+)', valor: Math.round(projection.newInflowRec), color: '#d97706' },
        { step: `Cierre ${monthAbbr}`, valor: Math.round(projection.closingRecambios), color: '#1d4ed8' },
      ];
    }
    return [
      { step: 'OC Actual', valor: Math.round(oc.totalEstimatedValue), color: '#334155' },
      { step: 'Cierres mes (-)', valor: -Math.round(projection.closedTotal), color: '#16a34a' },
      { step: 'Nuevas entradas (+)', valor: Math.round(projection.newInflowTotal), color: '#d97706' },
      { step: `OC Cierre ${monthAbbr}`, valor: Math.round(projection.closingTotal), color: '#1d4ed8' },
    ];
  }, [bridgeMetric, cutoffMonth, oc, projection]);

  // Aging distribution
  const agingData = useMemo(() => {
    const groups = [
      { id: '0-7', label: '0–7 días', count: 0, valor: 0, hours: 0, recambios: 0, color: '#1d4ed8' },
      { id: '8-15', label: '8–15 días', count: 0, valor: 0, hours: 0, recambios: 0, color: '#3b82f6' },
      { id: '16-30', label: '16–30 días', count: 0, valor: 0, hours: 0, recambios: 0, color: '#d97706' },
      { id: '31-60', label: '31–60 días', count: 0, valor: 0, hours: 0, recambios: 0, color: '#ea580c' },
      { id: '>60', label: '>60 días', count: 0, valor: 0, hours: 0, recambios: 0, color: '#dc2626' },
    ];
    for (const r of oc.ors) {
      const idx =
        r.dias <= 7 ? 0 : r.dias <= 15 ? 1 : r.dias <= 30 ? 2 : r.dias <= 60 ? 3 : 4;
      groups[idx].count++;
      groups[idx].valor += r.valorTotalEstimado;
      groups[idx].hours += r.horasInvertidas;
      groups[idx].recambios += r.recambios;
    }
    return groups;
  }, [oc.ors]);

  // By Estado summary (top 8)
  const byEstado = useMemo(() => {
    const map = new Map<
      string,
      { code: string; label: string; count: number; valor: number; hours: number; recambios: number }
    >();
    for (const r of oc.ors) {
      const meta = getEstadoMeta(r.estado);
      const cur = map.get(r.estado) ?? {
        code: r.estado || '—',
        label: meta.label,
        count: 0,
        valor: 0,
        hours: 0,
        recambios: 0,
      };
      cur.count++;
      cur.valor += r.valorTotalEstimado;
      cur.hours += r.horasInvertidas;
      cur.recambios += r.recambios;
      map.set(r.estado, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 8);
  }, [oc.ors]);

  // By Centro & Sección closing summary (BOTH pending Hours AND pending Material!)
  const byCentroSeccion = useMemo(() => {
    const pEnMes = closeRateEnMes / 100;
    const pBloq = closeRateBloqueada / 100;
    const pSig = closeRateMesSig / 100;
    const map = new Map<
      string,
      {
        label: string;
        count: number;
        warrantyExp: number;
        hoursActual: number;
        hoursClosing: number;
        recActual: number;
        recClosing: number;
        totalActual: number;
        totalClosing: number;
      }
    >();

    for (const r of oc.ors) {
      const centroName = dataset.parametros.centroMap[r.taller] || r.taller;
      const key = `${r.taller}_${r.seccion}`;
      const label = `${r.taller} ${centroName} · ${r.seccion}`;
      const row = map.get(key) ?? {
        label,
        count: 0,
        warrantyExp: 0,
        hoursActual: 0,
        hoursClosing: 0,
        recActual: 0,
        recClosing: 0,
        totalActual: 0,
        totalClosing: 0,
      };
      row.count++;
      if (r.warrantyAlert === 'caducada') row.warrantyExp++;
      row.hoursActual += r.horasInvertidas;
      row.recActual += r.recambios;
      row.totalActual += r.valorTotalEstimado;

      const closeP =
        r.estado === 'CERRADA'
          ? 1
          : r.closureBucket === 'en_mes'
            ? pEnMes
            : r.closureBucket === 'bloqueada'
              ? pBloq
              : pSig;
      row.hoursClosing += r.horasInvertidas * (1 - closeP);
      row.recClosing += r.recambios * (1 - closeP);
      row.totalClosing += r.valorTotalEstimado * (1 - closeP);
      map.set(key, row);
    }

    const totalHoursSum = oc.totalHours || 1;
    const totalRecSum = oc.dedupRecambSum || 1;
    const totalActualSum = oc.totalEstimatedValue || 1;

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        hoursClosing:
          row.hoursClosing + projection.newInflowHours * (row.hoursActual / totalHoursSum),
        recClosing:
          row.recClosing + projection.newInflowRec * (row.recActual / totalRecSum),
        totalClosing:
          row.totalClosing + projection.newInflowTotal * (row.totalActual / totalActualSum),
      }))
      .sort((a, b) => b.totalActual - a.totalActual);
  }, [
    oc,
    dataset.parametros.centroMap,
    closeRateEnMes,
    closeRateBloqueada,
    closeRateMesSig,
    projection,
  ]);

  const openWorkingListWithPreset = (preset: OcQuickPreset, estadoCode?: string) => {
    setQuickPreset(preset);
    if (estadoCode) {
      onChangeFilters({ ...filters, estado: estadoCode });
    }
    setInnerTab('listado');
  };

  return (
    <div className="space-y-5">
      {/* Header + Internal Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Gestión de Obra en Curso (OC) y Previsión de Cierre
          </h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Corte {formatDateEs(dataset.ocCutoffDate)} · {formatNumber(oc.ors.length)} ORs únicas
            ({formatNumber(oc.rawLineCount)} fichajes · recambios duplicados ignorados:{' '}
            <span className="font-mono font-medium text-emerald-700">
              {formatCurrency(oc.duplicatedRecambIgnored)}
            </span>{' '}
            en {oc.multiOperatorOrCount} ORs multi-operario)
          </p>
        </div>

        {/* 2-Tab Segmented Switch */}
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setInnerTab('analisis')}
            className={`px-3 py-1.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap ${
              innerTab === 'analisis'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            Análisis y Previsión Cierre
          </button>
          <button
            type="button"
            onClick={() => setInnerTab('listado')}
            className={`px-3 py-1.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap ${
              innerTab === 'listado'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TableProperties className="w-3.5 h-3.5" />
            Listado de Trabajo ({formatNumber(oc.ors.length)})
            {oc.editedCount > 0 && (
              <span className="ml-0.5 font-mono text-[11px] text-blue-700 font-semibold">
                · {oc.editedCount} ed.
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Persistent Top KPI Strip (Always visible across both tabs!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        <KpiCard
          label="Valor Total OC Actual"
          value={formatCurrency(oc.totalEstimatedValue)}
          sublabel={`${formatNumber(oc.ors.length)} ORs · MO ${formatCurrency(oc.totalEstimatedMo, true)}`}
        />
        <KpiCard
          label="Tiempo Invertido en OC"
          value={formatHours(oc.totalHours, 1)}
          sublabel={`Prev. cierre: ${formatHours(projection.closingHours, 1)}`}
          deltaPct={projection.deltaHoursPct}
          deltaContext="cierre"
          invertDeltaColor={true}
        />
        <KpiCard
          label="Material / Recambios (Únicos)"
          value={formatCurrency(oc.dedupRecambSum)}
          sublabel={`Prev. cierre: ${formatCurrency(projection.closingRecambios, true)}`}
          deltaPct={projection.deltaRecPct}
          deltaContext="cierre"
          invertDeltaColor={true}
        />
        <KpiCard
          label="Garantías Caducidad 30d"
          value={`${oc.warrantyExpiredCount} caduc.`}
          sublabel={`${oc.warrantyWarningCount} en aviso (21–29d) · ${formatCurrency(oc.warrantyExpiredValue, true)}`}
        />
        <KpiCard
          label={`OC Prevista Cierre ${MONTH_NAMES_FULL[cutoffMonth - 1].slice(0, 3)}`}
          value={formatCurrency(projection.closingTotal)}
          deltaPct={projection.deltaTotalPct}
          deltaContext="vs actual"
          invertDeltaColor={true}
          sublabel={`${formatHours(projection.closingHours, 0)} · Mat. ${formatCurrency(projection.closingRecambios, true)}`}
        />
      </div>

      {/* 30-Day Warranty Alert Banner (Visible when warranties are affected) */}
      {(oc.warrantyExpiredCount > 0 || oc.warrantyWarningCount > 0) && (
        <div className="bg-red-50/70 border border-red-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-[12px]">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-red-900">
                Control de caducidad de Garantías (límite 30 días):
              </span>{' '}
              <span className="text-red-800">
                <strong className="font-mono">{oc.warrantyExpiredCount}</strong> reparaciones en
                garantía superan los 30 días ({formatHours(oc.warrantyExpiredHours, 1)} ·{' '}
                {formatCurrency(oc.warrantyExpiredRecambios)} en recambios · Total{' '}
                {formatCurrency(oc.warrantyExpiredValue)})
                {oc.warrantyWarningCount > 0 && (
                  <>
                    {' '}
                    y <strong className="font-mono">{oc.warrantyWarningCount}</strong> están entre
                    21 y 29 días ({formatCurrency(oc.warrantyWarningValue)}).
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {oc.warrantyExpiredCount > 0 && (
              <button
                type="button"
                onClick={() => openWorkingListWithPreset('warranty_expired')}
                className="h-7 px-2.5 text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded-md inline-flex items-center gap-1 whitespace-nowrap"
              >
                Trabajar caducadas ({oc.warrantyExpiredCount})
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            {oc.warrantyWarningCount > 0 && (
              <button
                type="button"
                onClick={() => openWorkingListWithPreset('warranty_warning')}
                className="h-7 px-2.5 text-[11px] font-semibold bg-white border border-amber-300 text-amber-800 hover:bg-amber-50 rounded-md whitespace-nowrap"
              >
                Ver próximas ({oc.warrantyWarningCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: ANÁLISIS Y PREVISIÓN DE CIERRE (TIEMPO + MATERIAL) */}
      {innerTab === 'analisis' && (
        <div className="space-y-5">
          {/* EOM WIP Projection Simulator + Bridge Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left: Hypotheses Controls */}
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-semibold text-slate-900">
                    Simulador de Cierre ({MONTH_NAMES_FULL[cutoffMonth - 1]} {cutoffYear})
                  </h2>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Proyecta tanto el tiempo invertido pendiente como el material al cierre (
                    {cal.remainingWorkingDays} d lab. restantes)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCloseRateEnMes(85);
                    setCloseRateBloqueada(25);
                    setCloseRateMesSig(10);
                    setNewInflowDays(3.5);
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              {buckets.cerrada_manual.count > 0 && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-[11px] text-emerald-900 font-mono">
                  {buckets.cerrada_manual.count} ORs marcadas como CERRADA en el listado se
                  descuentan al 100% ({formatHours(buckets.cerrada_manual.hours, 1)} ·{' '}
                  {formatCurrency(buckets.cerrada_manual.recambios)} mat.)
                </div>
              )}

              {/* Bucket 1: En mes */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-slate-700">
                    Entrega en mes ({buckets.en_mes.count} ORs ·{' '}
                    {formatHours(buckets.en_mes.hours, 0)} ·{' '}
                    {formatCurrency(buckets.en_mes.recambios, true)} mat.)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-700">
                    {closeRateEnMes}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={closeRateEnMes}
                  onChange={(e) => setCloseRateEnMes(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              {/* Bucket 2: Bloqueadas / >30d */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-slate-700">
                    Atrasadas / Bloqueadas ({buckets.bloqueada.count} ORs ·{' '}
                    {formatHours(buckets.bloqueada.hours, 0)} ·{' '}
                    {formatCurrency(buckets.bloqueada.recambios, true)} mat.)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-amber-700">
                    {closeRateBloqueada}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  value={closeRateBloqueada}
                  onChange={(e) => setCloseRateBloqueada(Number(e.target.value))}
                  className="w-full accent-amber-600 cursor-pointer"
                />
              </div>

              {/* Bucket 3: Entrega mes siguiente */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-slate-700">
                    Entrega mes siguiente+ ({buckets.mes_siguiente.count} ORs ·{' '}
                    {formatHours(buckets.mes_siguiente.hours, 0)} ·{' '}
                    {formatCurrency(buckets.mes_siguiente.recambios, true)} mat.)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-700">
                    {closeRateMesSig}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={5}
                  value={closeRateMesSig}
                  onChange={(e) => setCloseRateMesSig(Number(e.target.value))}
                  className="w-full accent-slate-600 cursor-pointer"
                />
              </div>

              {/* Bucket 4: Nuevas entradas al cierre */}
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-slate-700">
                    Nuevas entradas abiertas al cierre (rotación)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-blue-700">
                    {newInflowDays.toFixed(1)} d · +{formatHours(projection.newInflowHours, 0)} · +
                    {formatCurrency(projection.newInflowRec, true)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={newInflowDays}
                  onChange={(e) => setNewInflowDays(Number(e.target.value))}
                  className="w-full accent-blue-700 cursor-pointer"
                />
              </div>
            </div>

            {/* Right: Multi-Dimension Bridge Chart (Total € | Material € | Tiempo h) */}
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-slate-900">
                    Puente de Previsión al Cierre de Mes
                  </h2>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Cambia la métrica para analizar el cierre en valor total, material o tiempo
                    invertido pendiente
                  </p>
                </div>

                <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                  {(
                    [
                      { id: 'total' as const, label: 'Valor Total €' },
                      { id: 'material' as const, label: 'Material €' },
                      { id: 'horas' as const, label: 'Tiempo (h)' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setBridgeMetric(m.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                        bridgeMetric === m.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[250px] w-full mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={bridgeChartData}
                    margin={{ top: 12, right: 16, left: 4, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="step"
                      tick={{ fill: '#334155', fontSize: 12, fontWeight: 500 }}
                      axisLine={{ stroke: '#e2e8f0' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) =>
                        bridgeMetric === 'horas'
                          ? `${v} h`
                          : formatCurrency(v, true)
                      }
                      width={76}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const val = Number(payload[0].value ?? 0);
                        const labelStr = String(label ?? '');
                        return (
                          <div className="bg-slate-900 text-white px-3.5 py-2 rounded-lg shadow-lg text-[12px]">
                            <div className="font-semibold">{labelStr}</div>
                            <div className="font-mono tabular-nums mt-1">
                              {val > 0 && labelStr.includes('(+)') ? '+' : ''}
                              {bridgeMetric === 'horas'
                                ? formatHours(val, 1)
                                : formatCurrency(val)}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="valor" radius={[4, 4, 0, 0]} maxBarSize={68}>
                      {bridgeChartData.map((entry) => (
                        <Cell key={entry.step} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Integrated Closing Forecast Summary Table (Tiempo + MO + Material + Total) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-[14px] font-semibold text-slate-900">
                Cuadro Integrado de Previsión al Cierre: Tiempo Invertido y Material Pendiente
              </h2>
              <p className="text-[12px] text-slate-500">
                Desglose simultáneo de horas pendientes, mano de obra valorizada y recambios deduplicados
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="text-left py-2.5 px-4">Concepto del Puente de Cierre</th>
                    <th className="text-right py-2.5 px-3">ORs Est.</th>
                    <th className="text-right py-2.5 px-3">Tiempo Invertido (h)</th>
                    <th className="text-right py-2.5 px-3">MO Estimada (€)</th>
                    <th className="text-right py-2.5 px-3">Material / Recambios (€)</th>
                    <th className="text-right py-2.5 px-4">Valor Total (€)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  <tr>
                    <td className="py-2.5 px-4 font-sans font-semibold text-slate-800">
                      1. Saldo Obra en Curso Actual ({formatDateEs(dataset.ocCutoffDate)})
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-800">
                      {formatNumber(oc.ors.length)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                      {formatHours(oc.totalHours, 1)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700">
                      {formatCurrency(oc.totalEstimatedMo)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                      {formatCurrency(oc.dedupRecambSum)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-slate-900">
                      {formatCurrency(oc.totalEstimatedValue)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-sans text-emerald-800">
                      2. (−) Cierres y facturación previstos antes de fin de mes
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-700">
                      -{formatNumber(projection.closedOrs)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-700">
                      -{formatHours(projection.closedHours, 1)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-700">
                      -{formatCurrency(projection.closedMo)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-700">
                      -{formatCurrency(projection.closedRecambios)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-medium text-emerald-700">
                      -{formatCurrency(projection.closedTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-sans text-amber-800">
                      3. (+) Nuevas entradas en taller que quedarán pendientes al cierre
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-700">
                      +{formatNumber(projection.newInflowOrs)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-700">
                      +{formatHours(projection.newInflowHours, 1)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-700">
                      +{formatCurrency(projection.newInflowMo)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-700">
                      +{formatCurrency(projection.newInflowRec)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-medium text-amber-700">
                      +{formatCurrency(projection.newInflowTotal)}
                    </td>
                  </tr>
                  <tr className="bg-blue-50/60">
                    <td className="py-3 px-4 font-sans font-bold text-slate-900">
                      4. (=) Previsión Obra en Curso al Cierre de {MONTH_NAMES_FULL[cutoffMonth - 1]}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-blue-800">
                      {formatNumber(projection.closingOrs)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-blue-800">
                      {formatHours(projection.closingHours, 1)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-blue-800">
                      {formatCurrency(projection.closingMo)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-blue-800">
                      {formatCurrency(projection.closingRecambios)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-blue-900">
                      {formatCurrency(projection.closingTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Aging Distribution + Top Estados */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-[14px] font-semibold text-slate-900">
                Antigüedad de la Obra en Curso
              </h2>
              <p className="text-[12px] text-slate-500 mb-4">
                Valor total estimado (€), horas y recambios por tramo de días abiertos
              </p>
              <div className="h-[230px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={agingData} margin={{ top: 6, right: 12, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#475569', fontSize: 11 }}
                      axisLine={{ stroke: '#e2e8f0' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatCurrency(v, true)}
                      width={70}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const p = payload[0].payload;
                        return (
                          <div className="bg-slate-900 text-white px-3 py-2 rounded-lg text-[12px]">
                            <div className="font-semibold">{p.label}</div>
                            <div className="font-mono tabular-nums text-[11px] mt-1 space-y-0.5">
                              <div>Total: {formatCurrency(p.valor)} · {p.count} ORs</div>
                              <div>Tiempo: {formatHours(p.hours, 1)} · Mat.: {formatCurrency(p.recambios)}</div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="valor" radius={[4, 4, 0, 0]} maxBarSize={48}>
                      {agingData.map((g) => (
                        <Cell key={g.id} fill={g.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-slate-900">
                    Principales Estados en OC
                  </h2>
                  <p className="text-[12px] text-slate-500">
                    Haz clic en un estado para filtrarlo y trabajar sus ORs en el listado
                  </p>
                </div>
              </div>
              <div className="divide-y divide-slate-100">
                {byEstado.map((st) => {
                  const share =
                    oc.totalEstimatedValue > 0 ? (st.valor / oc.totalEstimatedValue) * 100 : 0;
                  return (
                    <button
                      key={st.code}
                      type="button"
                      onClick={() => openWorkingListWithPreset('all', st.code)}
                      className="w-full py-2 px-1.5 -mx-1.5 rounded hover:bg-slate-50 flex items-center justify-between gap-3 text-[12px] text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-800 mr-2">
                          {st.code}
                        </span>
                        <span className="text-slate-600">{st.label}</span>
                      </div>
                      <div className="flex items-center gap-3.5 shrink-0 font-mono tabular-nums">
                        <span className="text-slate-500 text-[11px]">{st.count} ORs</span>
                        <span className="text-slate-500 text-[11px] w-14 text-right">
                          {formatHours(st.hours, 0)}
                        </span>
                        <span className="text-slate-600 text-[11px] w-16 text-right hidden sm:inline">
                          {formatCurrency(st.recambios, true)}
                        </span>
                        <span className="font-semibold text-slate-900 w-20 text-right">
                          {formatCurrency(st.valor)}
                        </span>
                        <span className="text-slate-400 text-[11px] w-10 text-right">
                          {formatPercent(share, false, 0)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Centro & Sección Closing Breakdown (Hours + Material + Total) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">
                  Previsión de Cierre por Centro y Sección (Tiempo + Material)
                </h2>
                <p className="text-[12px] text-slate-500">
                  Comparativa actual vs cierre previsto en horas invertidas pendientes y recambios
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInnerTab('listado')}
                className="text-[12px] font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                Ir al listado de trabajo
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="text-left py-2.5 px-4">Centro · Sección</th>
                    <th className="text-right py-2.5 px-3">ORs</th>
                    <th className="text-right py-2.5 px-3">Gar. ≥30d</th>
                    <th className="text-right py-2.5 px-3">H. Actual</th>
                    <th className="text-right py-2.5 px-3">H. Prev. Cierre</th>
                    <th className="text-right py-2.5 px-3">Mat. Actual</th>
                    <th className="text-right py-2.5 px-3">Mat. Prev. Cierre</th>
                    <th className="text-right py-2.5 px-3">Total Actual</th>
                    <th className="text-right py-2.5 px-4">Total Prev. Cierre</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byCentroSeccion.map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {row.label}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.count}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          row.warrantyExp > 0 ? 'text-red-600 font-semibold' : 'text-slate-300'
                        }`}
                      >
                        {row.warrantyExp}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatHours(row.hoursActual, 1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                        {formatHours(row.hoursClosing, 1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatCurrency(row.recActual)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                        {formatCurrency(row.recClosing)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.totalActual)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatCurrency(row.totalClosing)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LISTADO DE TRABAJO PERMANENTE (EDICIÓN, FILTROS POR COLUMNA, TOTALES Y SUBTOTALES) */}
      {innerTab === 'listado' && (
        <OcWorkingTableTab
          ors={oc.ors}
          centroMap={dataset.parametros.centroMap}
          totalOcValue={oc.totalEstimatedValue}
          totalOcHours={oc.totalHours}
          totalOcRecambios={oc.dedupRecambSum}
          editedCount={oc.editedCount}
          quickPreset={quickPreset}
          onChangeQuickPreset={setQuickPreset}
          onUpdateOcRecord={onUpdateOcRecord}
          onResetOcRecord={onResetOcRecord}
          onClearAllOcEdits={onClearAllOcEdits}
        />
      )}
    </div>
  );
};
