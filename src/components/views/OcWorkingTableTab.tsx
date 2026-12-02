import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FilterX,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { CargoType, OcRecordOverride, SeccionType, UniqueOrRecord } from '../../types/workshop';
import { serializeOcToCsv } from '../../utils/csvParser';
import {
  EDITABLE_ESTADO_CODES,
  formatCurrency,
  formatHours,
  formatNumber,
  formatPercent,
  getEstadoMeta,
} from '../../utils/formatters';

export type OcQuickPreset =
  | 'all'
  | 'warranty_expired'
  | 'warranty_warning'
  | 'dup_parts'
  | 'with_hours'
  | 'edited';

type SortColumn =
  | 'taller'
  | 'referencia'
  | 'matricula'
  | 'cliente'
  | 'seccion'
  | 'cargo'
  | 'estado'
  | 'recepcionista'
  | 'fecAper'
  | 'fecEntr'
  | 'dias'
  | 'diasUltimoFichaje'
  | 'horasInvertidas'
  | 'recambios'
  | 'valorTotalEstimado'
  | 'observaciones';

type SubtotalGroupBy = 'none' | 'estado' | 'taller' | 'seccion' | 'cargo' | 'recepcionista' | 'aging';

interface ColumnFilters {
  taller: string;
  referencia: string;
  matricula: string;
  cliente: string;
  seccion: string;
  cargo: string;
  estado: string;
  recepcionista: string;
  fecAper: string;
  fecEntr: string;
  dias: string;
  diasUltimoFichaje: string;
  horasInvertidas: string;
  recambios: string;
  valorTotalEstimado: string;
  observaciones: string;
}

const EMPTY_COL_FILTERS: ColumnFilters = {
  taller: '',
  referencia: '',
  matricula: '',
  cliente: '',
  seccion: '',
  cargo: '',
  estado: '',
  recepcionista: '',
  fecAper: '',
  fecEntr: '',
  dias: '',
  diasUltimoFichaje: '',
  horasInvertidas: '',
  recambios: '',
  valorTotalEstimado: '',
  observaciones: '',
};

/**
 * Supports Excel-style numeric filter expressions: ">30", ">=10", "<5", "<=0", "10-30", "=0", or plain number >= match
 */
function matchesNumericFilter(value: number, expr: string): boolean {
  const clean = expr.trim().replace(',', '.');
  if (!clean) return true;

  // Range "10-30"
  const rangeMatch = clean.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    return value >= min && value <= max;
  }

  const opMatch = clean.match(/^(>=|<=|>|<|=)\s*(-?\d+(?:\.\d+)?)$/);
  if (opMatch) {
    const op = opMatch[1];
    const target = Number(opMatch[2]);
    if (op === '>=') return value >= target;
    if (op === '<=') return value <= target;
    if (op === '>') return value > target;
    if (op === '<') return value < target;
    return Math.abs(value - target) < 0.01;
  }

  const num = Number(clean);
  if (Number.isFinite(num)) {
    return value >= num;
  }
  return String(value).includes(clean);
}

interface OcWorkingTableTabProps {
  ors: UniqueOrRecord[];
  centroMap: Record<string, string>;
  totalOcValue: number;
  totalOcHours: number;
  totalOcRecambios: number;
  editedCount: number;
  quickPreset: OcQuickPreset;
  onChangeQuickPreset: (preset: OcQuickPreset) => void;
  onUpdateOcRecord: (key: string, patch: Partial<Omit<OcRecordOverride, 'updatedAt'>>) => void;
  onResetOcRecord: (key: string) => void;
  onClearAllOcEdits: () => void;
}

export const OcWorkingTableTab: React.FC<OcWorkingTableTabProps> = ({
  ors,
  centroMap,
  totalOcValue,
  totalOcHours,
  totalOcRecambios,
  editedCount,
  quickPreset,
  onChangeQuickPreset,
  onUpdateOcRecord,
  onResetOcRecord,
  onClearAllOcEdits,
}) => {
  const [colFilters, setColFilters] = useState<ColumnFilters>(EMPTY_COL_FILTERS);
  const [sortCol, setSortCol] = useState<SortColumn>('dias');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [subtotalBy, setSubtotalBy] = useState<SubtotalGroupBy>('estado');
  const [visibleLimit, setVisibleLimit] = useState<number>(80);
  const [confirmClearEdits, setConfirmClearEdits] = useState<boolean>(false);

  const availableEstadosInList = useMemo(() => {
    const s = new Set<string>(EDITABLE_ESTADO_CODES);
    for (const r of ors) {
      if (r.estado) s.add(r.estado);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'));
  }, [ors]);

  const distinctTalleres = useMemo(
    () => Array.from(new Set(ors.map((r) => r.taller))).sort(),
    [ors]
  );

  const distinctEstadosPresent = useMemo(
    () => Array.from(new Set(ors.map((r) => r.estado).filter(Boolean))).sort(),
    [ors]
  );

  const hasColumnFilters = useMemo(
    () =>
      quickPreset !== 'all' ||
      Object.values(colFilters).some((v) => v.trim().length > 0),
    [colFilters, quickPreset]
  );

  const filteredOrs = useMemo(() => {
    const f = colFilters;
    const tRef = f.referencia.trim().toLowerCase();
    const tMat = f.matricula.trim().toLowerCase();
    const tCli = f.cliente.trim().toLowerCase();
    const tRec = f.recepcionista.trim().toLowerCase();
    const tAper = f.fecAper.trim().toLowerCase();
    const tEntr = f.fecEntr.trim().toLowerCase();
    const tObs = f.observaciones.trim().toLowerCase();

    const list = ors.filter((r) => {
      if (quickPreset === 'warranty_expired' && r.warrantyAlert !== 'caducada') return false;
      if (quickPreset === 'warranty_warning' && r.warrantyAlert !== 'proxima') return false;
      if (quickPreset === 'dup_parts' && r.duplicatedRecambiosIgnored <= 0.01) return false;
      if (quickPreset === 'with_hours' && r.horasInvertidas <= 0) return false;
      if (quickPreset === 'edited' && !r.isEdited) return false;

      if (f.taller && r.taller !== f.taller) return false;
      if (tRef && !r.referencia.toLowerCase().includes(tRef)) return false;
      if (tMat && !r.matricula.toLowerCase().includes(tMat)) return false;
      if (tCli && !r.cliente.toLowerCase().includes(tCli)) return false;
      if (f.seccion && r.seccion !== f.seccion) return false;
      if (f.cargo && r.cargo !== f.cargo) return false;
      if (f.estado && r.estado !== f.estado) return false;
      if (tRec && !r.recepcionista.toLowerCase().includes(tRec)) return false;
      if (tAper && !r.fecAperStr.toLowerCase().includes(tAper)) return false;
      if (tEntr && !r.fecEntrStr.toLowerCase().includes(tEntr)) return false;
      if (tObs && !r.observaciones.toLowerCase().includes(tObs)) return false;

      if (f.dias && !matchesNumericFilter(r.dias, f.dias)) return false;
      if (
        f.diasUltimoFichaje &&
        !matchesNumericFilter(r.diasUltimoFichaje, f.diasUltimoFichaje)
      ) {
        return false;
      }
      if (f.horasInvertidas && !matchesNumericFilter(r.horasInvertidas, f.horasInvertidas)) {
        return false;
      }
      if (f.recambios && !matchesNumericFilter(r.recambios, f.recambios)) return false;
      if (
        f.valorTotalEstimado &&
        !matchesNumericFilter(r.valorTotalEstimado, f.valorTotalEstimado)
      ) {
        return false;
      }

      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      switch (sortCol) {
        case 'taller':
          cmp = a.taller.localeCompare(b.taller);
          break;
        case 'referencia':
          cmp = a.referencia.localeCompare(b.referencia);
          break;
        case 'matricula':
          cmp = a.matricula.localeCompare(b.matricula);
          break;
        case 'cliente':
          cmp = a.cliente.localeCompare(b.cliente, 'es');
          break;
        case 'seccion':
          cmp = a.seccion.localeCompare(b.seccion, 'es');
          break;
        case 'cargo':
          cmp = a.cargo.localeCompare(b.cargo, 'es');
          break;
        case 'estado':
          cmp = a.estado.localeCompare(b.estado, 'es');
          break;
        case 'recepcionista':
          cmp = a.recepcionista.localeCompare(b.recepcionista, 'es');
          break;
        case 'fecAper':
          cmp = (a.fecAper?.getTime() ?? 0) - (b.fecAper?.getTime() ?? 0);
          break;
        case 'fecEntr':
          cmp = (a.fecEntr?.getTime() ?? 0) - (b.fecEntr?.getTime() ?? 0);
          break;
        case 'dias':
          cmp = a.dias - b.dias;
          break;
        case 'diasUltimoFichaje':
          cmp = a.diasUltimoFichaje - b.diasUltimoFichaje;
          break;
        case 'horasInvertidas':
          cmp = a.horasInvertidas - b.horasInvertidas;
          break;
        case 'recambios':
          cmp = a.recambios - b.recambios;
          break;
        case 'valorTotalEstimado':
          cmp = a.valorTotalEstimado - b.valorTotalEstimado;
          break;
        case 'observaciones':
          cmp = a.observaciones.localeCompare(b.observaciones, 'es');
          break;
      }
      return sortDesc ? -cmp : cmp;
    });

    return list;
  }, [ors, colFilters, quickPreset, sortCol, sortDesc]);

  // Dynamic Totals for filtered subset
  const filteredTotals = useMemo(() => {
    let lines = 0;
    let hours = 0;
    let mo = 0;
    let recambios = 0;
    let dupIgnored = 0;
    let total = 0;
    let warrantyExp = 0;
    let warrantyWarn = 0;

    for (const r of filteredOrs) {
      lines += r.lineCount;
      hours += r.horasInvertidas;
      mo += r.valorMoEstimado;
      recambios += r.recambios;
      dupIgnored += r.duplicatedRecambiosIgnored;
      total += r.valorTotalEstimado;
      if (r.warrantyAlert === 'caducada') warrantyExp++;
      else if (r.warrantyAlert === 'proxima') warrantyWarn++;
    }

    return {
      count: filteredOrs.length,
      lines,
      hours,
      mo,
      recambios,
      dupIgnored,
      total,
      warrantyExp,
      warrantyWarn,
      shareValuePct: totalOcValue > 0 ? (total / totalOcValue) * 100 : 0,
      shareHoursPct: totalOcHours > 0 ? (hours / totalOcHours) * 100 : 0,
      shareRecPct: totalOcRecambios > 0 ? (recambios / totalOcRecambios) * 100 : 0,
    };
  }, [filteredOrs, totalOcValue, totalOcHours, totalOcRecambios]);

  // Dynamic Subtotals by selected grouping for the filtered subset
  const subtotals = useMemo(() => {
    if (subtotalBy === 'none') return [];
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        count: number;
        hours: number;
        mo: number;
        recambios: number;
        dupIgnored: number;
        total: number;
        warrantyExp: number;
      }
    >();

    for (const r of filteredOrs) {
      let key = '';
      let label = '';
      if (subtotalBy === 'estado') {
        key = r.estado || 'SIN';
        label = `${r.estado || '—'} · ${getEstadoMeta(r.estado).label}`;
      } else if (subtotalBy === 'taller') {
        key = r.taller;
        label = `${r.taller} · ${centroMap[r.taller] || 'Taller'}`;
      } else if (subtotalBy === 'seccion') {
        key = r.seccion;
        label = r.seccion;
      } else if (subtotalBy === 'cargo') {
        key = r.cargo;
        label = r.cargo;
      } else if (subtotalBy === 'recepcionista') {
        key = r.recepcionista;
        label = r.recepcionista;
      } else {
        key =
          r.dias <= 7
            ? '01_0-7'
            : r.dias <= 15
              ? '02_8-15'
              : r.dias <= 30
                ? '03_16-30'
                : r.dias <= 60
                  ? '04_31-60'
                  : '05_>60';
        label =
          r.dias <= 7
            ? '0–7 días'
            : r.dias <= 15
              ? '8–15 días'
              : r.dias <= 30
                ? '16–30 días'
                : r.dias <= 60
                  ? '31–60 días'
                  : '>60 días';
      }

      const row = map.get(key) ?? {
        key,
        label,
        count: 0,
        hours: 0,
        mo: 0,
        recambios: 0,
        dupIgnored: 0,
        total: 0,
        warrantyExp: 0,
      };
      row.count++;
      row.hours += r.horasInvertidas;
      row.mo += r.valorMoEstimado;
      row.recambios += r.recambios;
      row.dupIgnored += r.duplicatedRecambiosIgnored;
      row.total += r.valorTotalEstimado;
      if (r.warrantyAlert === 'caducada') row.warrantyExp++;
      map.set(key, row);
    }

    const list = Array.from(map.values());
    if (subtotalBy === 'aging') {
      return list.sort((a, b) => a.key.localeCompare(b.key));
    }
    return list.sort((a, b) => b.total - a.total);
  }, [filteredOrs, subtotalBy, centroMap]);

  const handleSort = (col: SortColumn) => {
    if (sortCol === col) {
      setSortDesc((d) => !d);
    } else {
      setSortCol(col);
      setSortDesc(col === 'dias' || col === 'horasInvertidas' || col === 'recambios' || col === 'valorTotalEstimado' || col === 'diasUltimoFichaje');
    }
  };

  const renderSortIcon = (col: SortColumn) => {
    if (sortCol !== col) return <ArrowUpDown className="w-3 h-3 text-slate-300 shrink-0" />;
    return sortDesc ? (
      <ArrowDown className="w-3 h-3 text-blue-700 shrink-0" />
    ) : (
      <ArrowUp className="w-3 h-3 text-blue-700 shrink-0" />
    );
  };

  const setFilterField = (field: keyof ColumnFilters, val: string) => {
    setColFilters((prev) => ({ ...prev, [field]: val }));
    setVisibleLimit(80);
  };

  const handleExportFiltered = () => {
    const csv = serializeOcToCsv(filteredOrs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const today = new Date().toISOString().slice(0, 10);
    a.download = `obra_en_curso_trabajo_${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const presetCounts = useMemo(() => {
    let wExp = 0;
    let wWarn = 0;
    let dup = 0;
    let withH = 0;
    let ed = 0;
    for (const r of ors) {
      if (r.warrantyAlert === 'caducada') wExp++;
      if (r.warrantyAlert === 'proxima') wWarn++;
      if (r.duplicatedRecambiosIgnored > 0.01) dup++;
      if (r.horasInvertidas > 0) withH++;
      if (r.isEdited) ed++;
    }
    return { wExp, wWarn, dup, withH, ed };
  }, [ors]);

  return (
    <div className="space-y-4">
      {/* Quick Presets + Action Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all' as const, label: `Todas (${ors.length})`, tone: 'neutral' },
              {
                id: 'warranty_expired' as const,
                label: `Garantías caducadas ≥30d (${presetCounts.wExp})`,
                tone: 'danger',
              },
              {
                id: 'warranty_warning' as const,
                label: `Garantías aviso 21–29d (${presetCounts.wWarn})`,
                tone: 'warning',
              },
              {
                id: 'dup_parts' as const,
                label: `Recambio dup. filtrado (${presetCounts.dup})`,
                tone: 'neutral',
              },
              {
                id: 'with_hours' as const,
                label: `Con horas > 0 (${presetCounts.withH})`,
                tone: 'neutral',
              },
              {
                id: 'edited' as const,
                label: `Modificadas (${presetCounts.ed})`,
                tone: 'info',
              },
            ] as const
          ).map((btn) => {
            const active = quickPreset === btn.id;
            const style = active
              ? btn.tone === 'danger'
                ? 'bg-red-600 text-white border-red-600'
                : btn.tone === 'warning'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-blue-700 text-white border-blue-700'
              : btn.tone === 'danger' && presetCounts.wExp > 0
                ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                : btn.tone === 'warning' && presetCounts.wWarn > 0
                  ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50';
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  onChangeQuickPreset(btn.id);
                  setVisibleLimit(80);
                }}
                className={`h-8 px-2.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap ${style}`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasColumnFilters && (
            <button
              type="button"
              onClick={() => {
                setColFilters(EMPTY_COL_FILTERS);
                onChangeQuickPreset('all');
              }}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <FilterX className="w-3.5 h-3.5" />
              Limpiar filtros tabla
            </button>
          )}

          {editedCount > 0 && !confirmClearEdits && (
            <button
              type="button"
              onClick={() => setConfirmClearEdits(true)}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Revertir ediciones ({editedCount})
            </button>
          )}

          {confirmClearEdits && (
            <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 h-8 text-[12px]">
              <span className="text-red-800 font-medium">¿Deshacer los {editedCount} cambios?</span>
              <button
                type="button"
                onClick={() => {
                  onClearAllOcEdits();
                  setConfirmClearEdits(false);
                }}
                className="px-2 py-0.5 bg-red-600 text-white rounded font-medium hover:bg-red-700"
              >
                Sí
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearEdits(false)}
                className="px-1 text-slate-600 hover:text-slate-900"
              >
                No
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportFiltered}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar listado ({filteredOrs.length})
          </button>
        </div>
      </div>

      {/* Dynamic Filtered Totals & Subtotals Panel */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]">
            <div>
              <span className="text-slate-500">Total filtro: </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatNumber(filteredTotals.count)} ORs
              </span>
              <span className="text-slate-400 font-mono text-[11px] ml-1">
                ({formatNumber(filteredTotals.lines)} fichajes)
              </span>
            </div>
            <div>
              <span className="text-slate-500">Tiempo inv.: </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatHours(filteredTotals.hours, 1)}
              </span>
              <span className="text-slate-400 font-mono text-[11px] ml-1">
                ({formatPercent(filteredTotals.shareHoursPct, false, 0)})
              </span>
            </div>
            <div>
              <span className="text-slate-500">MO est.: </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(filteredTotals.mo)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Recambios: </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(filteredTotals.recambios)}
              </span>
              {filteredTotals.dupIgnored > 0.01 && (
                <span className="text-emerald-700 font-mono text-[11px] ml-1">
                  (-{formatCurrency(filteredTotals.dupIgnored, true)} dup.)
                </span>
              )}
            </div>
            <div>
              <span className="text-slate-500">Total OC filtro: </span>
              <span className="font-mono tabular-nums font-semibold text-blue-700">
                {formatCurrency(filteredTotals.total)}
              </span>
              <span className="text-slate-400 font-mono text-[11px] ml-1">
                ({formatPercent(filteredTotals.shareValuePct, false, 1)})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <label htmlFor="subtotal-group" className="text-[11px] font-medium text-slate-500">
              Subtotales por
            </label>
            <select
              id="subtotal-group"
              value={subtotalBy}
              onChange={(e) => setSubtotalBy(e.target.value as SubtotalGroupBy)}
              className="h-7 px-2 text-[12px] font-medium bg-white border border-slate-200 rounded-md text-slate-800"
            >
              <option value="none">Ocultar subtotales</option>
              <option value="estado">Estado</option>
              <option value="taller">Centro</option>
              <option value="seccion">Sección</option>
              <option value="cargo">Cargo</option>
              <option value="recepcionista">Recepcionista</option>
              <option value="aging">Antigüedad</option>
            </select>
          </div>
        </div>

        {/* Subtotals Table */}
        {subtotalBy !== 'none' && subtotals.length > 0 && (
          <div className="overflow-x-auto max-h-[210px] border-b border-slate-200">
            <table className="w-full text-[11px] border-collapse">
              <thead className="sticky top-0 bg-white border-b border-slate-200 text-slate-500 font-medium z-10">
                <tr>
                  <th className="text-left py-2 px-4">Subtotal ({subtotalBy})</th>
                  <th className="text-right py-2 px-3">ORs</th>
                  <th className="text-right py-2 px-3">Gar. ≥30d</th>
                  <th className="text-right py-2 px-3">Tiempo Inv.</th>
                  <th className="text-right py-2 px-3">MO Estimada</th>
                  <th className="text-right py-2 px-3">Recambios (dedup.)</th>
                  <th className="text-right py-2 px-3">Dup. ignorados</th>
                  <th className="text-right py-2 px-3">Valor Total Est.</th>
                  <th className="text-right py-2 px-4">% Filtro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subtotals.map((st) => {
                  const pct = filteredTotals.total > 0 ? (st.total / filteredTotals.total) * 100 : 0;
                  return (
                    <tr key={st.key} className="hover:bg-slate-50/70">
                      <td className="py-1.5 px-4 font-medium text-slate-800">{st.label}</td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {st.count}
                      </td>
                      <td
                        className={`py-1.5 px-3 text-right font-mono tabular-nums ${
                          st.warrantyExp > 0 ? 'text-red-600 font-semibold' : 'text-slate-300'
                        }`}
                      >
                        {st.warrantyExp}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatHours(st.hours, 1)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(st.mo)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(st.recambios)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-400">
                        {st.dupIgnored > 0.01 ? formatCurrency(st.dupIgnored) : '—'}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(st.total)}
                      </td>
                      <td className="py-1.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatPercent(pct, false, 1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Main Editable, Per-Column Filterable & Sortable Working Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Edición directa permanente: cambia el <strong className="text-slate-700">Estado</strong>,{' '}
            <strong className="text-slate-700">Fecha entrega</strong> o{' '}
            <strong className="text-slate-700">Observaciones</strong> en cualquier fila (guardado
            automático). Filtros numéricos admiten <code className="font-mono text-slate-700">&gt;30</code>,{' '}
            <code className="font-mono text-slate-700">&lt;10</code>,{' '}
            <code className="font-mono text-slate-700">15-30</code>.
          </span>
          <span className="font-mono tabular-nums text-slate-700 font-medium">
            {formatNumber(filteredOrs.length)} registros
          </span>
        </div>

        <div className="overflow-x-auto max-h-[640px]">
          <table className="w-full text-[12px] border-collapse min-w-[1440px]">
            <thead className="sticky top-0 z-20 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
              {/* Row 1: Sortable Headers */}
              <tr className="text-slate-600 font-medium border-b border-slate-200">
                <th className="text-left py-2 px-2.5 w-[72px]">
                  <button
                    type="button"
                    onClick={() => handleSort('taller')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Centro {renderSortIcon('taller')}
                  </button>
                </th>
                <th className="text-left py-2 px-2.5 w-[108px]">
                  <button
                    type="button"
                    onClick={() => handleSort('referencia')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Referencia {renderSortIcon('referencia')}
                  </button>
                </th>
                <th className="text-left py-2 px-2.5 w-[98px]">
                  <button
                    type="button"
                    onClick={() => handleSort('matricula')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Matrícula {renderSortIcon('matricula')}
                  </button>
                </th>
                <th className="text-left py-2 px-2.5 w-[180px]">
                  <button
                    type="button"
                    onClick={() => handleSort('cliente')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Cliente {renderSortIcon('cliente')}
                  </button>
                </th>
                <th className="text-left py-2 px-2 w-[92px]">
                  <button
                    type="button"
                    onClick={() => handleSort('seccion')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Sección {renderSortIcon('seccion')}
                  </button>
                </th>
                <th className="text-left py-2 px-2 w-[92px]">
                  <button
                    type="button"
                    onClick={() => handleSort('cargo')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Cargo {renderSortIcon('cargo')}
                  </button>
                </th>
                <th className="text-left py-2 px-2 w-[152px]">
                  <button
                    type="button"
                    onClick={() => handleSort('estado')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Estado (editable) {renderSortIcon('estado')}
                  </button>
                </th>
                <th className="text-left py-2 px-2 w-[145px]">
                  <button
                    type="button"
                    onClick={() => handleSort('recepcionista')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Recepcionista {renderSortIcon('recepcionista')}
                  </button>
                </th>
                <th className="text-left py-2 px-2 w-[84px]">
                  <button
                    type="button"
                    onClick={() => handleSort('fecAper')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    F. Aper {renderSortIcon('fecAper')}
                  </button>
                </th>
                <th className="text-left py-2 px-2 w-[92px]">
                  <button
                    type="button"
                    onClick={() => handleSort('fecEntr')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    F. Entr {renderSortIcon('fecEntr')}
                  </button>
                </th>
                <th className="text-right py-2 px-2 w-[94px]">
                  <button
                    type="button"
                    onClick={() => handleSort('dias')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Días {renderSortIcon('dias')}
                  </button>
                </th>
                <th className="text-right py-2 px-2 w-[74px]">
                  <button
                    type="button"
                    onClick={() => handleSort('diasUltimoFichaje')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Últ.F {renderSortIcon('diasUltimoFichaje')}
                  </button>
                </th>
                <th className="text-right py-2 px-2 w-[88px]">
                  <button
                    type="button"
                    onClick={() => handleSort('horasInvertidas')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    H. Inv. {renderSortIcon('horasInvertidas')}
                  </button>
                </th>
                <th className="text-right py-2 px-2 w-[108px]">
                  <button
                    type="button"
                    onClick={() => handleSort('recambios')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Recambios {renderSortIcon('recambios')}
                  </button>
                </th>
                <th className="text-right py-2 px-2 w-[96px]">
                  <button
                    type="button"
                    onClick={() => handleSort('valorTotalEstimado')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Valor Est. {renderSortIcon('valorTotalEstimado')}
                  </button>
                </th>
                <th className="text-left py-2 px-2.5 min-w-[190px]">
                  <button
                    type="button"
                    onClick={() => handleSort('observaciones')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Observaciones / Seguimiento {renderSortIcon('observaciones')}
                  </button>
                </th>
              </tr>

              {/* Row 2: Per-Column Filter Inputs */}
              <tr className="bg-white border-b border-slate-200 text-[11px]">
                <th className="p-1.5 font-normal">
                  <select
                    aria-label="Filtrar columna centro"
                    value={colFilters.taller}
                    onChange={(e) => setFilterField('taller', e.target.value)}
                    className="w-full h-7 px-1 border border-slate-200 rounded text-[11px] bg-slate-50/70"
                  >
                    <option value="">Todos</option>
                    {distinctTalleres.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.referencia}
                    onChange={(e) => setFilterField('referencia', e.target.value)}
                    placeholder="OR..."
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.matricula}
                    onChange={(e) => setFilterField('matricula', e.target.value)}
                    placeholder="Matrícula..."
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.cliente}
                    onChange={(e) => setFilterField('cliente', e.target.value)}
                    placeholder="Cliente..."
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <select
                    aria-label="Filtrar columna sección"
                    value={colFilters.seccion}
                    onChange={(e) => setFilterField('seccion', e.target.value)}
                    className="w-full h-7 px-1 border border-slate-200 rounded text-[11px] bg-slate-50/70"
                  >
                    <option value="">Todas</option>
                    <option value="Mecánica">Mecánica</option>
                    <option value="Carrocería">Carrocería</option>
                  </select>
                </th>
                <th className="p-1.5 font-normal">
                  <select
                    aria-label="Filtrar columna cargo"
                    value={colFilters.cargo}
                    onChange={(e) => setFilterField('cargo', e.target.value)}
                    className="w-full h-7 px-1 border border-slate-200 rounded text-[11px] bg-slate-50/70"
                  >
                    <option value="">Todos</option>
                    <option value="Cliente">Cliente</option>
                    <option value="Garantía">Garantía</option>
                    <option value="Interno">Interno</option>
                  </select>
                </th>
                <th className="p-1.5 font-normal">
                  <select
                    aria-label="Filtrar columna estado"
                    value={colFilters.estado}
                    onChange={(e) => setFilterField('estado', e.target.value)}
                    className="w-full h-7 px-1 border border-slate-200 rounded text-[11px] bg-slate-50/70"
                  >
                    <option value="">Todos</option>
                    {distinctEstadosPresent.map((st) => (
                      <option key={st} value={st}>
                        {st} · {getEstadoMeta(st).label}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.recepcionista}
                    onChange={(e) => setFilterField('recepcionista', e.target.value)}
                    placeholder="Recep..."
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.fecAper}
                    onChange={(e) => setFilterField('fecAper', e.target.value)}
                    placeholder="dd/mm/aa"
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.fecEntr}
                    onChange={(e) => setFilterField('fecEntr', e.target.value)}
                    placeholder="dd/mm/aa"
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.dias}
                    onChange={(e) => setFilterField('dias', e.target.value)}
                    placeholder=">=30"
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono text-right bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.diasUltimoFichaje}
                    onChange={(e) => setFilterField('diasUltimoFichaje', e.target.value)}
                    placeholder=">15"
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono text-right bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.horasInvertidas}
                    onChange={(e) => setFilterField('horasInvertidas', e.target.value)}
                    placeholder=">0"
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono text-right bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.recambios}
                    onChange={(e) => setFilterField('recambios', e.target.value)}
                    placeholder=">0"
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono text-right bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.valorTotalEstimado}
                    onChange={(e) => setFilterField('valorTotalEstimado', e.target.value)}
                    placeholder=">500"
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] font-mono text-right bg-slate-50/70"
                  />
                </th>
                <th className="p-1.5 font-normal">
                  <input
                    type="text"
                    value={colFilters.observaciones}
                    onChange={(e) => setFilterField('observaciones', e.target.value)}
                    placeholder="Notas..."
                    className="w-full h-7 px-1.5 border border-slate-200 rounded text-[11px] bg-slate-50/70"
                  />
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredOrs.length === 0 ? (
                <tr>
                  <td colSpan={16} className="py-10 text-center text-slate-400">
                    No existen órdenes abiertas que coincidan con los filtros de columna aplicados.
                  </td>
                </tr>
              ) : (
                filteredOrs.slice(0, visibleLimit).map((r) => {
                  const rowBg =
                    r.warrantyAlert === 'caducada'
                      ? 'bg-red-50/55 hover:bg-red-50/90'
                      : r.warrantyAlert === 'proxima'
                        ? 'bg-amber-50/45 hover:bg-amber-50/80'
                        : r.estado === 'CERRADA'
                          ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                          : r.isEdited
                            ? 'bg-blue-50/35 hover:bg-blue-50/60'
                            : 'hover:bg-slate-50/80';

                  return (
                    <tr key={r.key} className={`transition-colors ${rowBg}`}>
                      <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {r.taller}
                      </td>

                      <td className="py-1.5 px-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {r.referencia}
                          </span>
                          {r.isEdited && (
                            <button
                              type="button"
                              title="Restablecer valores originales del CSV"
                              onClick={() => onResetOcRecord(r.key)}
                              className="text-blue-600 hover:text-blue-800"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {r.lineCount > 1 && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {r.lineCount} fichajes
                          </div>
                        )}
                      </td>

                      <td className="py-1.5 px-2.5 font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                        {r.matricula || '—'}
                      </td>

                      <td className="py-1.5 px-2.5 max-w-[180px]">
                        <div className="truncate text-slate-800" title={r.cliente}>
                          {r.cliente}
                        </div>
                      </td>

                      <td className="py-1.5 px-2 whitespace-nowrap">
                        <select
                          aria-label={`Sección de ${r.referencia}`}
                          value={r.seccion}
                          onChange={(e) =>
                            onUpdateOcRecord(r.key, {
                              seccion: e.target.value as SeccionType,
                            })
                          }
                          className="h-7 px-1 text-[11px] bg-transparent hover:bg-white border border-transparent hover:border-slate-300 focus:bg-white focus:border-blue-500 rounded text-slate-700 cursor-pointer"
                        >
                          <option value="Mecánica">Mecánica</option>
                          <option value="Carrocería">Carrocería</option>
                        </select>
                      </td>

                      <td className="py-1.5 px-2 whitespace-nowrap">
                        <select
                          aria-label={`Cargo de ${r.referencia}`}
                          value={r.cargo}
                          onChange={(e) =>
                            onUpdateOcRecord(r.key, {
                              cargo: e.target.value as CargoType,
                            })
                          }
                          className={`h-7 px-1 text-[11px] bg-transparent hover:bg-white border border-transparent hover:border-slate-300 focus:bg-white focus:border-blue-500 rounded cursor-pointer ${
                            r.cargo === 'Garantía' ? 'font-semibold text-slate-900' : 'text-slate-700'
                          }`}
                        >
                          <option value="Cliente">Cliente</option>
                          <option value="Garantía">Garantía</option>
                          <option value="Interno">Interno</option>
                        </select>
                      </td>

                      {/* Editable Estado */}
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        <select
                          aria-label={`Estado de ${r.referencia}`}
                          value={r.estado}
                          onChange={(e) =>
                            onUpdateOcRecord(r.key, { estado: e.target.value })
                          }
                          className={`w-full h-7 px-1.5 text-[11px] font-medium border rounded focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer ${
                            r.estado === 'CERRADA'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : r.estado !== r.originalEstado
                                ? 'bg-blue-50 border-blue-400 text-blue-900'
                                : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                          }`}
                        >
                          {availableEstadosInList.map((code) => (
                            <option key={code} value={code}>
                              {code} · {getEstadoMeta(code).label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-1.5 px-2 max-w-[145px]">
                        <div className="truncate text-[11px] text-slate-600" title={r.recepcionista}>
                          {r.recepcionista}
                        </div>
                      </td>

                      <td className="py-1.5 px-2 font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                        {r.fecAperStr || '—'}
                      </td>

                      {/* Editable Fecha Entrega */}
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        <input
                          type="text"
                          aria-label={`Fecha entrega de ${r.referencia}`}
                          defaultValue={r.fecEntrStr}
                          key={`${r.key}_entr_${r.fecEntrStr}`}
                          onBlur={(e) => {
                            const next = e.target.value.trim();
                            if (next !== r.fecEntrStr) {
                              onUpdateOcRecord(r.key, { fecEntrStr: next });
                            }
                          }}
                          placeholder="dd/mm/aa"
                          className="w-[76px] h-7 px-1.5 font-mono tabular-nums text-[11px] bg-white/80 border border-slate-200 hover:border-slate-300 focus:border-blue-500 focus:bg-white rounded text-slate-800"
                        />
                      </td>

                      {/* Días + Warranty 30d Alert */}
                      <td className="py-1.5 px-2 text-right whitespace-nowrap">
                        <div
                          className={`font-mono tabular-nums font-semibold ${
                            r.warrantyAlert === 'caducada' || r.dias > 60
                              ? 'text-red-600'
                              : r.warrantyAlert === 'proxima' || r.dias > 30
                                ? 'text-amber-600'
                                : 'text-slate-700'
                          }`}
                        >
                          {r.dias} d
                        </div>
                        {r.warrantyAlert === 'caducada' && (
                          <div className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-700">
                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            <span>GAR. CADUC.</span>
                          </div>
                        )}
                        {r.warrantyAlert === 'proxima' && (
                          <div className="text-[10px] font-semibold text-amber-700 font-mono">
                            Gar. -{r.warrantyDaysRemaining}d
                          </div>
                        )}
                      </td>

                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                        {r.diasUltimoFichaje > 0 ? `${r.diasUltimoFichaje} d` : '—'}
                      </td>

                      <td className="py-1.5 px-2 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums font-medium text-slate-800">
                          {formatHours(r.horasInvertidas, 2)}
                        </div>
                        {r.operarios.length > 0 && (
                          <div
                            className="text-[10px] text-slate-400 font-mono truncate max-w-[80px] ml-auto"
                            title={r.operarios.join(', ')}
                          >
                            {r.operarios.slice(0, 2).join(',')}
                            {r.operarios.length > 2 ? `+${r.operarios.length - 2}` : ''}
                          </div>
                        )}
                      </td>

                      <td className="py-1.5 px-2 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-slate-800">
                          {formatCurrency(r.recambios)}
                        </div>
                        {r.duplicatedRecambiosIgnored > 0.01 && (
                          <div
                            className="text-[10px] text-emerald-700 font-mono"
                            title={`Suma bruta en ${r.lineCount} líneas de operarios: ${formatCurrency(r.rawRecambiosSum)}. Se ignora duplicado de ${formatCurrency(r.duplicatedRecambiosIgnored)}.`}
                          >
                            -{formatCurrency(r.duplicatedRecambiosIgnored, true)} dup
                          </div>
                        )}
                      </td>

                      <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(r.valorTotalEstimado)}
                      </td>

                      {/* Editable Observaciones */}
                      <td className="py-1.5 px-2.5">
                        <input
                          type="text"
                          aria-label={`Observaciones de ${r.referencia}`}
                          defaultValue={r.observaciones}
                          key={`${r.key}_obs_${r.observaciones}`}
                          onBlur={(e) => {
                            const next = e.target.value.trim();
                            if (next !== r.observaciones) {
                              onUpdateOcRecord(r.key, { observaciones: next });
                            }
                          }}
                          placeholder="Añadir nota de gestión..."
                          className="w-full h-7 px-2 text-[11px] bg-white/80 border border-slate-200 hover:border-slate-300 focus:border-blue-500 focus:bg-white rounded text-slate-800 placeholder:text-slate-300"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Sticky Footer Totals Row */}
            {filteredOrs.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 bg-slate-900 text-white font-mono tabular-nums text-[12px]">
                <tr>
                  <td colSpan={10} className="py-2.5 px-3 font-sans font-semibold">
                    TOTAL FILTRADO ({formatNumber(filteredTotals.count)} ORs únicas ·{' '}
                    {formatNumber(filteredTotals.lines)} fichajes)
                  </td>
                  <td className="py-2.5 px-2 text-right text-red-300 text-[11px]">
                    {filteredTotals.warrantyExp > 0 ? `${filteredTotals.warrantyExp} gar.` : ''}
                  </td>
                  <td className="py-2.5 px-2" />
                  <td className="py-2.5 px-2 text-right font-semibold">
                    {formatHours(filteredTotals.hours, 1)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold">
                    {formatCurrency(filteredTotals.recambios)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold text-blue-300">
                    {formatCurrency(filteredTotals.total)}
                  </td>
                  <td className="py-2.5 px-2.5 text-[11px] text-slate-300 font-sans">
                    MO est. {formatCurrency(filteredTotals.mo)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {filteredOrs.length > visibleLimit && (
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[12px]">
            <span className="text-slate-500">
              Mostrando {visibleLimit} de {formatNumber(filteredOrs.length)} órdenes filtradas
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 100)}
                className="font-medium text-blue-700 hover:text-blue-800"
              >
                Cargar 100 más
              </button>
              <button
                type="button"
                onClick={() => setVisibleLimit(filteredOrs.length)}
                className="font-medium text-slate-600 hover:text-slate-900"
              >
                Mostrar todas ({filteredOrs.length})
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
