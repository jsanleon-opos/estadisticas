import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  History,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DataSourceType,
  FactMergeMode,
  FactRecord,
  UploadHistoryEntry,
  WorkshopDataset,
} from '../../types/workshop';
import {
  parseBudgetCsv,
  parseFactCsv,
  parseOcCsv,
  parseParametrosCsv,
  previewFactMerge,
  serializeFactToCsv,
} from '../../utils/csvParser';
import { buildUniqueOcRecords, getStaffCapacitySummary } from '../../utils/analytics';
import {
  formatCurrency,
  formatDateEs,
  formatHours,
  formatNumber,
  MONTH_NAMES_FULL,
  MONTH_NAMES_SHORT,
} from '../../utils/formatters';

interface SourceMetaMap {
  fact: { fileName: string; updatedAt: string; isCustom: boolean; note: string };
  oc: { fileName: string; updatedAt: string; isCustom: boolean; note: string };
  budget: { fileName: string; updatedAt: string; isCustom: boolean; note: string };
  parametros: { fileName: string; updatedAt: string; isCustom: boolean; note: string };
}

interface DatabaseManagerViewProps {
  dataset: WorkshopDataset;
  sourceMeta: SourceMetaMap;
  uploadLog: UploadHistoryEntry[];
  onMergeFact: (incoming: FactRecord[], mode: FactMergeMode, fileName: string) => void;
  onDeleteFactPeriod: (year: number, month: number, taller?: string) => void;
  onReplaceOc: (rawText: string, fileName: string) => void;
  onReplaceBudget: (rawText: string, fileName: string) => void;
  onReplaceParametros: (rawText: string, fileName: string) => void;
  onResetAll: () => void;
}

type PendingUpload =
  | {
      type: 'fact';
      fileName: string;
      records: FactRecord[];
      mode: FactMergeMode;
    }
  | {
      type: 'oc';
      fileName: string;
      rawText: string;
      cutoffDate: Date;
      rawLineCount: number;
      uniqueOrCount: number;
      hours: number;
      recambios: number;
    }
  | {
      type: 'budget';
      fileName: string;
      rawText: string;
      rowCount: number;
      years: number[];
      talleres: string[];
      totalEur: number;
      totalHoras: number;
    }
  | {
      type: 'parametros';
      fileName: string;
      rawText: string;
      centrosCount: number;
      activosCount: number;
      totalStaffCount: number;
      horasRealesDia: number;
      canalesCount: number;
    };

export const DatabaseManagerView: React.FC<DatabaseManagerViewProps> = ({
  dataset,
  sourceMeta,
  uploadLog,
  onMergeFact,
  onDeleteFactPeriod,
  onReplaceOc,
  onReplaceBudget,
  onReplaceParametros,
  onResetAll,
}) => {
  const [pending, setPending] = useState<PendingUpload | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Coverage Matrix state
  const [matrixCentro, setMatrixCentro] = useState<string>('ALL');
  const [showAllYears, setShowAllYears] = useState<boolean>(false);
  const [selectedCell, setSelectedCell] = useState<{ year: number; month: number } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const currentOcSummary = useMemo(
    () => buildUniqueOcRecords(dataset, { taller: 'ALL', seccion: 'ALL', cargo: 'ALL' }),
    [dataset]
  );

  const currentStaffSummary = useMemo(
    () => getStaffCapacitySummary(dataset.parametros.operarios),
    [dataset.parametros.operarios]
  );

  const currentBudgetStats = useMemo(() => {
    const years = new Set<number>();
    const talleres = new Set<string>();
    let totalEur = 0;
    let totalHoras = 0;
    for (const b of dataset.budget) {
      years.add(b.year);
      talleres.add(b.taller);
      totalEur += b.facturacionTotal;
      totalHoras += b.horasFacturadas;
    }
    const sortedYears = Array.from(years).sort((a, b) => a - b);
    return {
      rowCount: dataset.budget.length,
      minYear: sortedYears[0],
      maxYear: sortedYears[sortedYears.length - 1],
      talleres: Array.from(talleres).sort(),
      totalEur,
      totalHoras,
    };
  }, [dataset.budget]);

  const currentFactStats = useMemo(() => {
    const monthKeys = new Set<string>();
    let minY = 9999;
    let minM = 12;
    let maxY = 0;
    let maxM = 1;
    let latestMonthEur = 0;
    let latestMonthRows = 0;

    for (const r of dataset.fact) {
      monthKeys.add(`${r.year}-${r.month}`);
      if (r.year < minY || (r.year === minY && r.month < minM)) {
        minY = r.year;
        minM = r.month;
      }
      if (r.year > maxY || (r.year === maxY && r.month > maxM)) {
        maxY = r.year;
        maxM = r.month;
      }
    }
    for (const r of dataset.fact) {
      if (r.year === maxY && r.month === maxM) {
        latestMonthEur += r.totalFacturado;
        latestMonthRows++;
      }
    }

    return {
      rowCount: dataset.fact.length,
      monthsCount: monthKeys.size,
      rangeLabel:
        minY <= maxY
          ? `${MONTH_NAMES_SHORT[minM - 1]} ${minY} – ${MONTH_NAMES_SHORT[maxM - 1]} ${maxY}`
          : 'Sin registros',
      latestLabel: maxY > 0 ? `${MONTH_NAMES_SHORT[maxM - 1]} ${maxY}` : '—',
      latestMonthEur,
      latestMonthRows,
    };
  }, [dataset.fact]);

  const factPreview = useMemo(() => {
    if (!pending || pending.type !== 'fact') return null;
    return previewFactMerge(dataset.fact, pending.records, pending.mode);
  }, [pending, dataset.fact]);

  // Build Year x Month coverage matrix
  const coverageMatrix = useMemo(() => {
    const byYm = new Map<
      string,
      {
        rows: number;
        total: number;
        mo: number;
        rec: number;
        horas: number;
        talleres: Set<string>;
      }
    >();
    const yearsSet = new Set<number>();

    for (const r of dataset.fact) {
      if (matrixCentro !== 'ALL' && r.taller !== matrixCentro) continue;
      yearsSet.add(r.year);
      const key = `${r.year}-${r.month}`;
      let cell = byYm.get(key);
      if (!cell) {
        cell = { rows: 0, total: 0, mo: 0, rec: 0, horas: 0, talleres: new Set<string>() };
        byYm.set(key, cell);
      }
      cell.rows++;
      cell.total += r.totalFacturado;
      cell.mo += r.manoObra;
      cell.rec += r.recambios;
      cell.horas += r.tiempoFacturado;
      cell.talleres.add(r.taller);
    }

    const years = Array.from(yearsSet).sort((a, b) => b - a);
    return { years, byYm };
  }, [dataset.fact, matrixCentro]);

  const visibleYears = showAllYears ? coverageMatrix.years : coverageMatrix.years.slice(0, 4);

  const selectedCellDetail = useMemo(() => {
    if (!selectedCell) return null;
    const key = `${selectedCell.year}-${selectedCell.month}`;
    const cell = coverageMatrix.byYm.get(key);
    if (!cell) return null;
    return {
      ...selectedCell,
      ...cell,
      talleresList: Array.from(cell.talleres).sort(),
    };
  }, [selectedCell, coverageMatrix.byYm]);

  const handleFileSelect = (source: DataSourceType, file: File | undefined) => {
    if (!file) return;
    setValidationError(null);
    setFeedbackMessage(null);

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (!text.trim()) {
        setValidationError(`El archivo "${file.name}" está vacío.`);
        return;
      }

      if (source === 'fact') {
        const records = parseFactCsv(text);
        if (records.length === 0) {
          setValidationError(
            `No se han detectado registros válidos de facturación en "${file.name}". Comprueba que use separador ";" y columnas Taller;Fecha;Sección;Cargo;Tipo O.R.;...`
          );
          return;
        }
        setPending({
          type: 'fact',
          fileName: file.name,
          records,
          mode: 'month_center',
        });
      } else if (source === 'oc') {
        const { rows, cutoffDate } = parseOcCsv(text);
        if (rows.length === 0) {
          setValidationError(
            `No se han detectado órdenes válidas de Obra en Curso en "${file.name}". Comprueba el formato de OC.csv.`
          );
          return;
        }
        // Quick deduplication stats for preview
        const byRef = new Map<string, { hours: number; rec: number; maxAbs: number }>();
        for (const r of rows) {
          const k = `${r.taller}_${r.referencia}`;
          const prev = byRef.get(k) ?? { hours: 0, rec: 0, maxAbs: -1 };
          prev.hours += r.inver;
          if (Math.abs(r.recamb) > prev.maxAbs) {
            prev.maxAbs = Math.abs(r.recamb);
            prev.rec = r.recamb;
          }
          byRef.set(k, prev);
        }
        let hours = 0;
        let recambios = 0;
        for (const v of byRef.values()) {
          hours += v.hours;
          recambios += v.rec;
        }
        setPending({
          type: 'oc',
          fileName: file.name,
          rawText: text,
          cutoffDate,
          rawLineCount: rows.length,
          uniqueOrCount: byRef.size,
          hours,
          recambios,
        });
      } else if (source === 'budget') {
        const rows = parseBudgetCsv(text);
        if (rows.length === 0) {
          setValidationError(
            `No se han detectado registros válidos de presupuesto en "${file.name}". Comprueba las columnas Taller;fecha;Sección;cargo;Horas Facturadas;Facturación MO;Facturación Recambios.`
          );
          return;
        }
        const years = Array.from(new Set(rows.map((r) => r.year))).sort((a, b) => a - b);
        const talleres = Array.from(new Set(rows.map((r) => r.taller))).sort();
        const totalEur = rows.reduce((acc, r) => acc + r.facturacionTotal, 0);
        const totalHoras = rows.reduce((acc, r) => acc + r.horasFacturadas, 0);
        setPending({
          type: 'budget',
          fileName: file.name,
          rawText: text,
          rowCount: rows.length,
          years,
          talleres,
          totalEur,
          totalHoras,
        });
      } else if (source === 'parametros') {
        const parsed = parseParametrosCsv(text);
        if (parsed.operarios.length === 0 && parsed.centros.length === 0) {
          setValidationError(
            `No se han detectado parámetros válidos (operarios o centros) en "${file.name}".`
          );
          return;
        }
        const staff = getStaffCapacitySummary(parsed.operarios);
        setPending({
          type: 'parametros',
          fileName: file.name,
          rawText: text,
          centrosCount: parsed.centros.length,
          activosCount: staff.totalActivos,
          totalStaffCount: staff.totalStaff,
          horasRealesDia: staff.totalHorasRealesDia,
          canalesCount: parsed.canales.length,
        });
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmPending = () => {
    if (!pending) return;
    if (pending.type === 'fact') {
      onMergeFact(pending.records, pending.mode, pending.fileName);
      const count = factPreview?.periods.length ?? 0;
      setFeedbackMessage(
        `Facturación actualizada con "${pending.fileName}" (${count} ${count === 1 ? 'periodo' : 'periodos'} afectados; histórico preservado y guardado).`
      );
    } else if (pending.type === 'oc') {
      onReplaceOc(pending.rawText, pending.fileName);
      setFeedbackMessage(
        `Obra en Curso sustituida por "${pending.fileName}" (${pending.uniqueOrCount} ORs únicas · corte ${formatDateEs(pending.cutoffDate)}).`
      );
    } else if (pending.type === 'budget') {
      onReplaceBudget(pending.rawText, pending.fileName);
      setFeedbackMessage(
        `Presupuesto sustituido por "${pending.fileName}" (${formatNumber(pending.rowCount)} registros).`
      );
    } else if (pending.type === 'parametros') {
      onReplaceParametros(pending.rawText, pending.fileName);
      setFeedbackMessage(
        `Parámetros sustituidos por "${pending.fileName}" (${pending.activosCount} productivos · ${formatHours(pending.horasRealesDia, 1)}/día).`
      );
    }
    setPending(null);
  };

  const handleExportFactCsv = () => {
    const csv = serializeFactToCsv(dataset.fact);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const today = new Date().toISOString().slice(0, 10);
    a.download = `facturacion_consolidada_${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const sourceLabels: Record<DataSourceType, string> = {
    fact: 'Facturación',
    oc: 'Obra en Curso',
    budget: 'Presupuesto',
    parametros: 'Parámetros',
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Base de Datos y Gestión de Ficheros CSV
          </h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Reglas de actualización diferenciadas por fuente · Persistencia automática local en el
            navegador
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportFactCsv}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar facturación consolidada
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar muestra inicial
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 h-8 text-[12px]">
              <span className="text-red-800 font-medium">¿Restaurar los 4 CSV originales?</span>
              <button
                type="button"
                onClick={() => {
                  onResetAll();
                  setConfirmReset(false);
                  setPending(null);
                  setSelectedCell(null);
                  setFeedbackMessage('Base de datos restaurada a los 4 ficheros de muestra iniciales.');
                }}
                className="px-2 py-0.5 bg-red-600 text-white rounded font-medium hover:bg-red-700"
              >
                Sí, restaurar
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Feedback / Error Banners */}
      {validationError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-[12px] text-red-800">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">{validationError}</div>
          <button
            type="button"
            onClick={() => setValidationError(null)}
            className="text-red-600 hover:text-red-900 font-medium"
          >
            Cerrar
          </button>
        </div>
      )}

      {feedbackMessage && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-[12px] text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="flex-1">{feedbackMessage}</div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-emerald-700 hover:text-emerald-900 font-medium"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Pending Upload Confirmation Panel (Inline Preview before applying) */}
      {pending && (
        <div className="bg-white border-2 border-blue-600 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                Previsualización de carga · {sourceLabels[pending.type]}
              </div>
              <h2 className="text-[15px] font-semibold text-slate-900 mt-0.5">
                Fichero seleccionado: <span className="font-mono">{pending.fileName}</span>
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPending(null)}
                className="h-8 px-3 text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmPending}
                className="h-8 px-4 text-[12px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                {pending.type === 'fact'
                  ? 'Confirmar fusión en base de datos'
                  : `Confirmar sustitución de ${sourceLabels[pending.type]}`}
              </button>
            </div>
          </div>

          {pending.type === 'fact' && factPreview && (
            <div className="space-y-4">
              {/* Merge Mode Selector */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                <div className="text-[12px] font-semibold text-slate-800">
                  Política de actualización mensualizada
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'month_center' as const,
                        title: 'Por mes y centro (Recomendado)',
                        desc: 'Actualiza solo los meses y centros incluidos en el CSV. Ideal para cierres diarios de diciembre sin tocar el histórico ni otros centros.',
                      },
                      {
                        id: 'month_all_centers' as const,
                        title: 'Por mes completo (todos los centros)',
                        desc: 'Reemplaza todos los centros de los meses presentes en el CSV. Conserva intactos el resto de meses históricos.',
                      },
                      {
                        id: 'replace_all' as const,
                        title: 'Reemplazar histórico completo',
                        desc: 'Borra el histórico previo y carga únicamente este fichero (usar solo si subes un acumulado completo multi-año).',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setPending({ ...pending, mode: opt.id })
                      }
                      className={`text-left p-3 rounded-lg border transition-colors ${
                        pending.mode === opt.id
                          ? 'bg-white border-blue-600 ring-1 ring-blue-600'
                          : 'bg-white/60 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-[12px] font-semibold text-slate-900">{opt.title}</div>
                      <div className="text-[11px] text-slate-500 mt-1 leading-snug">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Impact Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Filas en el CSV</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
                    {formatNumber(factPreview.incomingRowCount)}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Filas previas actualizadas</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-amber-700 mt-0.5">
                    {formatNumber(factPreview.replacedRowCount)}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Histórico conservado intacto</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-emerald-700 mt-0.5">
                    {formatNumber(factPreview.preservedRowCount)}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Total base tras carga</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-blue-700 mt-0.5">
                    {formatNumber(factPreview.resultingRowCount)}
                  </div>
                </div>
              </div>

              {/* Detected Months Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-700">
                  Periodos detectados en el fichero ({factPreview.periods.length})
                </div>
                <div className="max-h-[200px] overflow-y-auto">
                  <table className="w-full text-[12px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                        <th className="text-left py-2 px-3">Periodo</th>
                        <th className="text-left py-2 px-3">Acción</th>
                        <th className="text-left py-2 px-3">Centros</th>
                        <th className="text-right py-2 px-3">Filas (ant. → nueva)</th>
                        <th className="text-right py-2 px-3">Importe (ant. → nuevo)</th>
                        <th className="text-right py-2 px-3">Horas CSV</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {factPreview.periods.map((p) => (
                        <tr key={`${p.year}-${p.month}`}>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {MONTH_NAMES_FULL[p.month - 1]} {p.year}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`text-[11px] font-semibold ${
                                p.status === 'new' ? 'text-emerald-700' : 'text-blue-700'
                              }`}
                            >
                              {p.status === 'new' ? 'Añade mes nuevo' : 'Actualiza acumulado'}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                            {p.talleres.join(', ')}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                            {p.previousRows} → <span className="font-semibold text-slate-900">{p.incomingRows}</span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                            {p.previousRows > 0 ? formatCurrency(p.previousTotal) : '—'} →{' '}
                            <span className="font-semibold text-slate-900">
                              {formatCurrency(p.incomingTotal)}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                            {formatHours(p.incomingHoras, 1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {pending.type === 'oc' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-[12px]">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Fecha de corte</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {formatDateEs(dataset.ocCutoffDate)} →{' '}
                  <span className="text-blue-700">{formatDateEs(pending.cutoffDate)}</span>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">ORs únicas</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {formatNumber(currentOcSummary.ors.length)} →{' '}
                  <span className="text-blue-700">{formatNumber(pending.uniqueOrCount)}</span>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Horas invertidas</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {formatHours(currentOcSummary.totalHours, 1)} →{' '}
                  <span className="text-blue-700">{formatHours(pending.hours, 1)}</span>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Recambios (dedup.)</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {formatCurrency(currentOcSummary.dedupRecambSum, true)} →{' '}
                  <span className="text-blue-700">{formatCurrency(pending.recambios, true)}</span>
                </div>
              </div>
            </div>
          )}

          {pending.type === 'budget' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-[12px]">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Registros</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {formatNumber(currentBudgetStats.rowCount)} →{' '}
                  <span className="text-blue-700">{formatNumber(pending.rowCount)}</span>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Ejercicios cubiertos</div>
                <div className="font-mono tabular-nums font-semibold text-blue-700 mt-1">
                  {pending.years[0]} – {pending.years[pending.years.length - 1]}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Centros incluidos</div>
                <div className="font-mono font-semibold text-slate-900 mt-1">
                  {pending.talleres.join(', ')}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Volumen presupuestado</div>
                <div className="font-mono tabular-nums font-semibold text-blue-700 mt-1">
                  {formatCurrency(pending.totalEur, true)} · {formatHours(pending.totalHoras, 0)}
                </div>
              </div>
            </div>
          )}

          {pending.type === 'parametros' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-[12px]">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Productivos activos</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {currentStaffSummary.totalActivos} →{' '}
                  <span className="text-blue-700">{pending.activosCount}</span>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Horas reales / día</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                  {formatHours(currentStaffSummary.totalHorasRealesDia, 1)} →{' '}
                  <span className="text-blue-700">{formatHours(pending.horasRealesDia, 1)}</span>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Centros</div>
                <div className="font-mono tabular-nums font-semibold text-blue-700 mt-1">
                  {pending.centrosCount} centros
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Canales mapeados</div>
                <div className="font-mono tabular-nums font-semibold text-blue-700 mt-1">
                  {pending.canalesCount} códigos
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4 Data Source Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. FACTURACIÓN */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-blue-700 shrink-0" />
                  <h2 className="text-[14px] font-semibold text-slate-900">
                    1. Facturación (Mensualizado · Diario incremental)
                  </h2>
                </div>
                <p className="text-[12px] text-slate-500 mt-1">
                  Fusión por mes y centro · Sube el acumulado diario del mes en curso (ej.
                  diciembre) sin sobrescribir el histórico de meses anteriores.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-lg p-3 text-[12px]">
              <div>
                <div className="text-[11px] text-slate-500">Cobertura</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {currentFactStats.rangeLabel}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Registros / Meses</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatNumber(currentFactStats.rowCount)} · {currentFactStats.monthsCount}m
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Último mes ({currentFactStats.latestLabel})</div>
                <div className="font-mono tabular-nums font-semibold text-blue-700 mt-0.5">
                  {formatCurrency(currentFactStats.latestMonthEur, true)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="text-[11px] text-slate-500 min-w-0">
              <div className="truncate font-medium text-slate-700">{sourceMeta.fact.fileName}</div>
              <div className="font-mono tabular-nums text-slate-400">
                {sourceMeta.fact.note}
              </div>
            </div>

            <label className="cursor-pointer shrink-0 h-8 px-3.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Subir mes / diario</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  handleFileSelect('fact', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* 2. OBRA EN CURSO */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-amber-600 shrink-0" />
                  <h2 className="text-[14px] font-semibold text-slate-900">
                    2. Obra en Curso — OC (Diario · Sustitución total)
                  </h2>
                </div>
                <p className="text-[12px] text-slate-500 mt-1">
                  Foto instantánea de órdenes abiertas · Cada fichero diario sustituye por completo
                  al anterior.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-lg p-3 text-[12px]">
              <div>
                <div className="text-[11px] text-slate-500">Fecha de corte</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatDateEs(dataset.ocCutoffDate)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">ORs únicas</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatNumber(currentOcSummary.ors.length)} ORs
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Horas · Recambios</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatHours(currentOcSummary.totalHours, 0)} ·{' '}
                  {formatCurrency(currentOcSummary.dedupRecambSum, true)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="text-[11px] text-slate-500 min-w-0">
              <div className="truncate font-medium text-slate-700">{sourceMeta.oc.fileName}</div>
              <div className="font-mono tabular-nums text-slate-400">{sourceMeta.oc.note}</div>
            </div>

            <label className="cursor-pointer shrink-0 h-8 px-3.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Sustituir OC diaria</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  handleFileSelect('oc', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* 3. BUDGET */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-slate-700 shrink-0" />
                <h2 className="text-[14px] font-semibold text-slate-900">
                  3. Presupuesto — Budget (Fichero único · Sobrescribe)
                </h2>
              </div>
              <p className="text-[12px] text-slate-500 mt-1">
                Maestro único de objetivos mensuales de horas, mano de obra y recambios. Al subir
                un fichero nuevo se sobrescribe el anterior.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-lg p-3 text-[12px]">
              <div>
                <div className="text-[11px] text-slate-500">Ejercicios</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {currentBudgetStats.minYear ?? '—'} – {currentBudgetStats.maxYear ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Registros</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatNumber(currentBudgetStats.rowCount)} filas
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Centros</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {currentBudgetStats.talleres.join(', ') || '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="text-[11px] text-slate-500 min-w-0">
              <div className="truncate font-medium text-slate-700">{sourceMeta.budget.fileName}</div>
              <div className="font-mono tabular-nums text-slate-400">{sourceMeta.budget.note}</div>
            </div>

            <label className="cursor-pointer shrink-0 h-8 px-3.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Sustituir Budget</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  handleFileSelect('budget', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* 4. PARÁMETROS */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div>
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-slate-700 shrink-0" />
                <h2 className="text-[14px] font-semibold text-slate-900">
                  4. Parámetros de Taller (Fichero único · Sobrescribe)
                </h2>
              </div>
              <p className="text-[12px] text-slate-500 mt-1">
                Maestro único de centros, canales de cargo/sección y capacidad diaria de operarios.
                Al cargar una nueva versión sobrescribe la anterior.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-lg p-3 text-[12px]">
              <div>
                <div className="text-[11px] text-slate-500">Productivos</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {currentStaffSummary.totalActivos} / {currentStaffSummary.totalStaff}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Capacidad real</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatHours(currentStaffSummary.totalHorasRealesDia, 1)}/d
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Centros · Canales</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {dataset.parametros.centros.length} · {dataset.parametros.canales.length}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="text-[11px] text-slate-500 min-w-0">
              <div className="truncate font-medium text-slate-700">
                {sourceMeta.parametros.fileName}
              </div>
              <div className="font-mono tabular-nums text-slate-400">
                {sourceMeta.parametros.note}
              </div>
            </div>

            <label className="cursor-pointer shrink-0 h-8 px-3.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Sustituir Parámetros</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  handleFileSelect('parametros', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Monthly Facturación Coverage Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Mapa Mensual de Facturación en Base de Datos
            </h2>
            <p className="text-[12px] text-slate-500">
              Haz clic en cualquier mes para inspeccionar su detalle, centros cargados o eliminar un periodo erróneo
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar matriz por centro"
              value={matrixCentro}
              onChange={(e) => {
                setMatrixCentro(e.target.value);
                setSelectedCell(null);
              }}
              className="h-8 px-2.5 text-[12px] bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">Todos los centros</option>
              {dataset.parametros.centros.map((c) => (
                <option key={c.taller} value={c.taller}>
                  {c.taller} · {c.centro}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowAllYears((v) => !v)}
              className="h-8 px-3 text-[12px] font-medium bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg text-slate-700"
            >
              {showAllYears
                ? 'Mostrar últimos 4 años'
                : `Ver histórico completo (${coverageMatrix.years.length} años)`}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="text-left py-2 px-4 w-16">Año</th>
                {MONTH_NAMES_SHORT.map((m) => (
                  <th key={m} className="text-center py-2 px-1.5 min-w-[68px]">
                    {m}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleYears.map((yr) => (
                <tr key={yr} className="hover:bg-slate-50/40">
                  <td className="py-2 px-4 font-mono tabular-nums font-semibold text-slate-900">
                    {yr}
                  </td>
                  {MONTH_NAMES_SHORT.map((_, idx) => {
                    const month = idx + 1;
                    const cell = coverageMatrix.byYm.get(`${yr}-${month}`);
                    const isSelected =
                      selectedCell?.year === yr && selectedCell?.month === month;
                    const isCurrentOpenMonth =
                      yr === dataset.ocCutoffDate.getFullYear() &&
                      month === dataset.ocCutoffDate.getMonth() + 1;

                    return (
                      <td key={month} className="p-1 text-center">
                        {cell ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCell({ year: yr, month });
                              setConfirmDeleteKey(null);
                            }}
                            className={`w-full py-1.5 px-1 rounded-md font-mono tabular-nums transition-colors border ${
                              isSelected
                                ? 'bg-blue-700 text-white border-blue-700'
                                : isCurrentOpenMonth
                                  ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                  : 'bg-emerald-50/70 text-slate-800 border-emerald-200/80 hover:bg-emerald-100/70'
                            }`}
                          >
                            <div className="font-semibold text-[11px] leading-tight">
                              {formatCurrency(cell.total, true)}
                            </div>
                            <div
                              className={`text-[9px] leading-tight mt-0.5 ${
                                isSelected ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              {cell.rows} reg.
                            </div>
                          </button>
                        ) : (
                          <div className="py-2 text-slate-300 font-mono">—</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Selected Month Detail Inspector */}
        {selectedCellDetail && (
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-[12px]">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900">
                {MONTH_NAMES_FULL[selectedCellDetail.month - 1]} {selectedCellDetail.year}
                {' · '}
                <span className="font-mono text-slate-600 font-normal">
                  Centros: {selectedCellDetail.talleresList.join(', ')}
                </span>
              </div>
              <div className="font-mono tabular-nums text-slate-600">
                {selectedCellDetail.rows} filas · MO {formatCurrency(selectedCellDetail.mo)} ·
                Recambios {formatCurrency(selectedCellDetail.rec)} · Total{' '}
                <span className="font-semibold text-slate-900">
                  {formatCurrency(selectedCellDetail.total)}
                </span>{' '}
                · {formatHours(selectedCellDetail.horas, 1)}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {confirmDeleteKey !== `${selectedCellDetail.year}-${selectedCellDetail.month}` ? (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteKey(
                      `${selectedCellDetail.year}-${selectedCellDetail.month}`
                    )
                  }
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Eliminar {matrixCentro === 'ALL' ? 'mes completo' : `centro ${matrixCentro}`}
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 h-8">
                  <span className="text-red-800 font-medium">¿Confirmar borrado?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteFactPeriod(
                        selectedCellDetail.year,
                        selectedCellDetail.month,
                        matrixCentro === 'ALL' ? undefined : matrixCentro
                      );
                      setConfirmDeleteKey(null);
                      setSelectedCell(null);
                      setFeedbackMessage(
                        `Eliminados los registros de ${MONTH_NAMES_FULL[selectedCellDetail.month - 1]} ${selectedCellDetail.year}${matrixCentro === 'ALL' ? '' : ` (centro ${matrixCentro})`}.`
                      );
                    }}
                    className="px-2 py-0.5 bg-red-600 text-white rounded font-medium hover:bg-red-700"
                  >
                    Eliminar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteKey(null)}
                    className="px-1.5 text-slate-600 hover:text-slate-900"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Upload Audit Log */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-500" />
          <h2 className="text-[14px] font-semibold text-slate-900">
            Registro de Actualizaciones de Base de Datos
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="text-left py-2.5 px-4">Fecha / Hora</th>
                <th className="text-left py-2.5 px-3">Fuente</th>
                <th className="text-left py-2.5 px-3">Fichero</th>
                <th className="text-left py-2.5 px-3">Política aplicada</th>
                <th className="text-left py-2.5 px-3">Alcance</th>
                <th className="text-right py-2.5 px-4">Resumen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {uploadLog.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Todavía no se han cargado ficheros adicionales sobre los datos iniciales de muestra.
                  </td>
                </tr>
              ) : (
                uploadLog.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatTimestamp(entry.timestamp)}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                      {sourceLabels[entry.source]}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 max-w-[200px] truncate">
                      {entry.fileName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {entry.policyLabel}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {entry.periodsLabel}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {entry.summaryText}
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
