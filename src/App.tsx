import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  ClipboardList,
  Database,
  GitCompare,
  LayoutDashboard,
  Menu,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  ActiveTab,
  DataSourceType,
  FactMergeMode,
  FactRecord,
  GlobalFilters,
  OcRecordOverride,
  UploadHistoryEntry,
  WorkshopDataset,
} from './types/workshop';
import {
  buildWorkshopDatasetFromRecords,
  loadDefaultWorkshopData,
  mergeFactRecords,
  parseBudgetCsv,
  parseOcCsv,
  parseParametrosCsv,
  previewFactMerge,
  removeFactPeriod,
} from './utils/csvParser';
import { getAvailableOcStatuses } from './utils/analytics';
import {
  clearPersistedState,
  loadPersistedState,
  PersistedWorkshopState,
  savePersistedState,
} from './utils/storage';
import { formatCurrency, formatDateEs, formatHours, MONTH_NAMES_SHORT } from './utils/formatters';
import { GlobalFilterBar } from './components/GlobalFilterBar';
import { DatabaseManagerView } from './components/views/DatabaseManagerView';
import { ExecutiveOverview } from './components/views/ExecutiveOverview';
import { BillingBudgetView } from './components/views/BillingBudgetView';
import { YoYComparisonView } from './components/views/YoYComparisonView';
import { BillingForecastView } from './components/views/BillingForecastView';
import { WipClosingView } from './components/views/WipClosingView';

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  shortDesc: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'datos',
    label: 'Base de Datos',
    shortDesc: 'Carga CSV e histórico',
    icon: Database,
  },
  {
    id: 'resumen',
    label: 'Resumen Ejecutivo',
    shortDesc: 'KPIs y pulso de taller',
    icon: LayoutDashboard,
  },
  {
    id: 'facturacion',
    label: 'Facturación y Budget',
    shortDesc: 'Cumplimiento y márgenes',
    icon: BarChart3,
  },
  {
    id: 'interanual',
    label: 'Comparativa YoY',
    shortDesc: 'Histórico 2014–2026',
    icon: GitCompare,
  },
  {
    id: 'prevision',
    label: 'Previsión Facturación',
    shortDesc: 'Días y horas disponibles',
    icon: CalendarClock,
  },
  {
    id: 'obra_en_curso',
    label: 'Obra en Curso (OC)',
    shortDesc: 'Cartera y cierre de mes',
    icon: ClipboardList,
  },
];

type SourceMetaMap = PersistedWorkshopState['sourceMeta'];

function buildDefaultSourceMeta(): SourceMetaMap {
  const nowIso = new Date().toISOString();
  return {
    fact: {
      fileName: 'fact.csv (muestra inicial)',
      updatedAt: nowIso,
      isCustom: false,
      note: 'Histórico precargado · listo para fusión mensual/diaria',
    },
    oc: {
      fileName: 'OC.csv (muestra inicial)',
      updatedAt: nowIso,
      isCustom: false,
      note: 'Foto diaria precargada · sustitución total',
    },
    budget: {
      fileName: 'budget.csv (muestra inicial)',
      updatedAt: nowIso,
      isCustom: false,
      note: 'Maestro único precargado',
    },
    parametros: {
      fileName: 'parametros.csv (muestra inicial)',
      updatedAt: nowIso,
      isCustom: false,
      note: 'Maestro único precargado',
    },
  };
}

export default function App() {
  const [dataset, setDataset] = useState<WorkshopDataset | null>(null);
  const [rawMasters, setRawMasters] = useState<{
    parametros: string;
    budget: string;
    oc: string;
  } | null>(null);
  const [sourceMeta, setSourceMeta] = useState<SourceMetaMap>(buildDefaultSourceMeta);
  const [uploadLog, setUploadLog] = useState<UploadHistoryEntry[]>([]);
  const [ocEdits, setOcEdits] = useState<Record<string, OcRecordOverride>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('obra_en_curso');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [filters, setFilters] = useState<GlobalFilters>({
    year: 2026,
    month: 11,
    periodMode: 'ytd',
    taller: 'ALL',
    seccion: 'ALL',
    cargo: 'ALL',
    estado: 'ALL',
  });

  const applyDatasetFilters = (ds: WorkshopDataset) => {
    setFilters((prev) => ({
      ...prev,
      year: ds.latestClosedPeriod.year,
      month: ds.latestClosedPeriod.month,
    }));
  };

  const initializeData = async (forceDefaults = false) => {
    setLoading(true);
    setError(null);
    try {
      if (!forceDefaults) {
        const persisted = await loadPersistedState();
        if (
          persisted &&
          persisted.factRecords &&
          persisted.parametrosText &&
          persisted.budgetText &&
          persisted.ocText
        ) {
          const ds = buildWorkshopDatasetFromRecords(
            persisted.parametrosText,
            persisted.budgetText,
            persisted.factRecords,
            persisted.ocText
          );
          setDataset(ds);
          setRawMasters({
            parametros: persisted.parametrosText,
            budget: persisted.budgetText,
            oc: persisted.ocText,
          });
          setSourceMeta(persisted.sourceMeta ?? buildDefaultSourceMeta());
          setUploadLog(persisted.uploadLog ?? []);
          setOcEdits(persisted.ocEdits ?? {});
          applyDatasetFilters(ds);
          setLoading(false);
          return;
        }
      } else {
        await clearPersistedState();
      }

      const { dataset: ds, rawTexts: texts } = await loadDefaultWorkshopData();
      setDataset(ds);
      setRawMasters({
        parametros: texts.parametros,
        budget: texts.budget,
        oc: texts.oc,
      });
      setSourceMeta(buildDefaultSourceMeta());
      setUploadLog([]);
      setOcEdits({});
      applyDatasetFilters(ds);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al cargar los ficheros CSV de gestión de taller.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void initializeData(false);
  }, []);

  const persistAll = (
    nextFact: FactRecord[],
    nextMasters: { parametros: string; budget: string; oc: string },
    nextMeta: SourceMetaMap,
    nextLog: UploadHistoryEntry[],
    nextOcEdits: Record<string, OcRecordOverride> = ocEdits
  ) => {
    const state: PersistedWorkshopState = {
      version: 1,
      factRecords: nextFact,
      parametrosText: nextMasters.parametros,
      budgetText: nextMasters.budget,
      ocText: nextMasters.oc,
      sourceMeta: nextMeta,
      uploadLog: nextLog,
      ocEdits: nextOcEdits,
    };
    void savePersistedState(state);
  };

  const handleUpdateOcRecord = (
    key: string,
    patch: Partial<Omit<OcRecordOverride, 'updatedAt'>>
  ) => {
    if (!dataset || !rawMasters) return;
    const prev = ocEdits[key];
    const nextOverride: OcRecordOverride = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const nextEdits = { ...ocEdits, [key]: nextOverride };
    setOcEdits(nextEdits);
    persistAll(dataset.fact, rawMasters, sourceMeta, uploadLog, nextEdits);
  };

  const handleResetOcRecord = (key: string) => {
    if (!dataset || !rawMasters) return;
    const nextEdits = { ...ocEdits };
    delete nextEdits[key];
    setOcEdits(nextEdits);
    persistAll(dataset.fact, rawMasters, sourceMeta, uploadLog, nextEdits);
  };

  const handleClearAllOcEdits = () => {
    if (!dataset || !rawMasters) return;
    setOcEdits({});
    persistAll(dataset.fact, rawMasters, sourceMeta, uploadLog, {});
  };

  const createLogEntry = (
    source: DataSourceType,
    fileName: string,
    policyLabel: string,
    rowCount: number,
    periodsLabel: string,
    summaryText: string
  ): UploadHistoryEntry => ({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    source,
    fileName,
    policyLabel,
    rowCount,
    periodsLabel,
    summaryText,
  });

  const handleMergeFact = (incoming: FactRecord[], mode: FactMergeMode, fileName: string) => {
    if (!dataset || !rawMasters) return;
    const preview = previewFactMerge(dataset.fact, incoming, mode);
    const mergedFact = mergeFactRecords(dataset.fact, incoming, mode);
    const nextDataset = buildWorkshopDatasetFromRecords(
      rawMasters.parametros,
      rawMasters.budget,
      mergedFact,
      rawMasters.oc
    );

    const policyLabel =
      mode === 'month_center'
        ? 'Fusión mes y centro'
        : mode === 'month_all_centers'
          ? 'Fusión mes completo'
          : 'Reemplazo histórico';

    const periodsLabel =
      preview.periods.length <= 3
        ? preview.periods
            .map((p) => `${MONTH_NAMES_SHORT[p.month - 1]} ${p.year}`)
            .join(', ')
        : `${preview.periods.length} meses (${MONTH_NAMES_SHORT[preview.periods[preview.periods.length - 1].month - 1]} ${preview.periods[preview.periods.length - 1].year} – ${MONTH_NAMES_SHORT[preview.periods[0].month - 1]} ${preview.periods[0].year})`;

    const nowIso = new Date().toISOString();
    const nextMeta: SourceMetaMap = {
      ...sourceMeta,
      fact: {
        fileName,
        updatedAt: nowIso,
        isCustom: true,
        note: `${policyLabel} · ${periodsLabel}`,
      },
    };
    const nextLog = [
      createLogEntry(
        'fact',
        fileName,
        policyLabel,
        incoming.length,
        periodsLabel,
        `${incoming.length} filas · ${formatCurrency(preview.incomingTotalEur, true)} · ${formatHours(preview.incomingHoras, 0)}`
      ),
      ...uploadLog,
    ].slice(0, 50);

    setDataset(nextDataset);
    setSourceMeta(nextMeta);
    setUploadLog(nextLog);
    persistAll(mergedFact, rawMasters, nextMeta, nextLog);
  };

  const handleDeleteFactPeriod = (year: number, month: number, taller?: string) => {
    if (!dataset || !rawMasters) return;
    const nextFact = removeFactPeriod(dataset.fact, year, month, taller);
    const removedCount = dataset.fact.length - nextFact.length;
    if (removedCount === 0) return;

    const nextDataset = buildWorkshopDatasetFromRecords(
      rawMasters.parametros,
      rawMasters.budget,
      nextFact,
      rawMasters.oc
    );
    const label = `${MONTH_NAMES_SHORT[month - 1]} ${year}${taller ? ` (${taller})` : ''}`;
    const nextLog = [
      createLogEntry(
        'fact',
        'Borrado manual',
        'Eliminación de periodo',
        removedCount,
        label,
        `-${removedCount} filas eliminadas`
      ),
      ...uploadLog,
    ].slice(0, 50);

    setDataset(nextDataset);
    setUploadLog(nextLog);
    persistAll(nextFact, rawMasters, sourceMeta, nextLog);
  };

  const handleReplaceOc = (rawText: string, fileName: string) => {
    if (!dataset || !rawMasters) return;
    const nextMasters = { ...rawMasters, oc: rawText };
    const nextDataset = buildWorkshopDatasetFromRecords(
      nextMasters.parametros,
      nextMasters.budget,
      dataset.fact,
      nextMasters.oc
    );
    const parsed = parseOcCsv(rawText);
    const uniqueRefs = new Set(parsed.rows.map((r) => `${r.taller}_${r.referencia}`)).size;
    const nowIso = new Date().toISOString();

    const nextMeta: SourceMetaMap = {
      ...sourceMeta,
      oc: {
        fileName,
        updatedAt: nowIso,
        isCustom: true,
        note: `Sustituida · Corte ${formatDateEs(parsed.cutoffDate)}`,
      },
    };
    const nextLog = [
      createLogEntry(
        'oc',
        fileName,
        'Sustitución total diaria',
        parsed.rows.length,
        `Corte ${formatDateEs(parsed.cutoffDate)}`,
        `${uniqueRefs} ORs únicas (${parsed.rows.length} líneas)`
      ),
      ...uploadLog,
    ].slice(0, 50);

    setRawMasters(nextMasters);
    setDataset(nextDataset);
    setSourceMeta(nextMeta);
    setUploadLog(nextLog);
    persistAll(dataset.fact, nextMasters, nextMeta, nextLog);
  };

  const handleReplaceBudget = (rawText: string, fileName: string) => {
    if (!dataset || !rawMasters) return;
    const nextMasters = { ...rawMasters, budget: rawText };
    const nextDataset = buildWorkshopDatasetFromRecords(
      nextMasters.parametros,
      nextMasters.budget,
      dataset.fact,
      nextMasters.oc
    );
    const rows = parseBudgetCsv(rawText);
    const years = Array.from(new Set(rows.map((r) => r.year))).sort((a, b) => a - b);
    const yearsLabel =
      years.length > 0 ? `${years[0]}–${years[years.length - 1]}` : 'Sin años';
    const totalEur = rows.reduce((acc, r) => acc + r.facturacionTotal, 0);
    const nowIso = new Date().toISOString();

    const nextMeta: SourceMetaMap = {
      ...sourceMeta,
      budget: {
        fileName,
        updatedAt: nowIso,
        isCustom: true,
        note: `Maestro sustituido · ${yearsLabel}`,
      },
    };
    const nextLog = [
      createLogEntry(
        'budget',
        fileName,
        'Sustitución fichero único',
        rows.length,
        yearsLabel,
        `${rows.length} filas · ${formatCurrency(totalEur, true)}`
      ),
      ...uploadLog,
    ].slice(0, 50);

    setRawMasters(nextMasters);
    setDataset(nextDataset);
    setSourceMeta(nextMeta);
    setUploadLog(nextLog);
    persistAll(dataset.fact, nextMasters, nextMeta, nextLog);
  };

  const handleReplaceParametros = (rawText: string, fileName: string) => {
    if (!dataset || !rawMasters) return;
    const nextMasters = { ...rawMasters, parametros: rawText };
    const nextDataset = buildWorkshopDatasetFromRecords(
      nextMasters.parametros,
      nextMasters.budget,
      dataset.fact,
      nextMasters.oc
    );
    const parsed = parseParametrosCsv(rawText);
    const activeHours = parsed.operarios.reduce((acc, o) => acc + o.horasReales, 0);
    const nowIso = new Date().toISOString();

    const nextMeta: SourceMetaMap = {
      ...sourceMeta,
      parametros: {
        fileName,
        updatedAt: nowIso,
        isCustom: true,
        note: `Maestro sustituido · ${formatHours(activeHours, 1)}/d`,
      },
    };
    const nextLog = [
      createLogEntry(
        'parametros',
        fileName,
        'Sustitución fichero único',
        parsed.operarios.length,
        `${parsed.centros.length} centros`,
        `${parsed.operarios.filter((o) => o.horasReales > 0).length} activos · ${formatHours(activeHours, 1)}/día`
      ),
      ...uploadLog,
    ].slice(0, 50);

    setRawMasters(nextMasters);
    setDataset(nextDataset);
    setSourceMeta(nextMeta);
    setUploadLog(nextLog);
    persistAll(dataset.fact, nextMasters, nextMeta, nextLog);
  };

  const defaultFilters = useMemo<GlobalFilters>(() => {
    if (!dataset) {
      return {
        year: 2026,
        month: 11,
        periodMode: 'ytd',
        taller: 'ALL',
        seccion: 'ALL',
        cargo: 'ALL',
        estado: 'ALL',
      };
    }
    return {
      year: dataset.latestClosedPeriod.year,
      month: dataset.latestClosedPeriod.month,
      periodMode: 'ytd',
      taller: 'ALL',
      seccion: 'ALL',
      cargo: 'ALL',
      estado: 'ALL',
    };
  }, [dataset]);

  const availableEstados = useMemo(
    () => (dataset ? getAvailableOcStatuses(dataset, ocEdits) : []),
    [dataset, ocEdits]
  );

  const activeNavItem = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const showGlobalFilterBar = activeTab !== 'datos';
  const showPeriodControls = activeTab !== 'obra_en_curso' && activeTab !== 'prevision';
  const showEstadoFilter = activeTab === 'obra_en_curso';

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex">
        <div className="hidden lg:block w-[252px] bg-white border-r border-slate-200 p-5 space-y-4">
          <div className="h-7 w-40 bg-slate-200 rounded animate-pulse" />
          <div className="space-y-2 pt-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6 space-y-5">
          <div className="h-10 w-64 bg-slate-200 rounded animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[180px] bg-white border border-slate-200 rounded-xl animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !dataset) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md w-full text-center space-y-3">
          <h1 className="text-base font-semibold text-slate-900">
            No se pudieron cargar los datos del taller
          </h1>
          <p className="text-[13px] text-slate-600">{error || 'Datos no disponibles.'}</p>
          <button
            type="button"
            onClick={() => void initializeData(true)}
            className="px-4 py-2 text-[13px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Reintentar carga
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-200 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-[14px] font-bold text-slate-900 tracking-tight truncate">
              Postventa Analytics
            </div>
            <div className="text-[11px] text-slate-500 truncate">Gestión de Taller</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-700' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div
                    className={`text-[13px] leading-tight truncate ${
                      isActive ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {item.shortDesc}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-slate-200 space-y-2">
          <div className="px-2 text-[11px] text-slate-500 space-y-0.5">
            <div className="font-medium text-slate-700">Estado base de datos</div>
            <div className="font-mono tabular-nums">
              {dataset.fact.length.toLocaleString('es-ES')} reg. fact. ·{' '}
              {dataset.budget.length.toLocaleString('es-ES')} budget
            </div>
            <div className="font-mono tabular-nums">
              Corte OC: {formatDateEs(dataset.ocCutoffDate)}
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-700 text-white flex items-center justify-center">
                  <Wrench className="w-4 h-4" />
                </div>
                <span className="text-[14px] font-bold text-slate-900">Postventa Analytics</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
                aria-label="Cerrar menú"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left ${
                      isActive ? 'bg-blue-50 text-blue-800 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-[13px]">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-[252px] flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-[13px] min-w-0">
              <span className="text-slate-400 hidden sm:inline">Postventa Analytics</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeNavItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-[12px] text-slate-500 font-mono tabular-nums">
              Corte OC {formatDateEs(dataset.ocCutoffDate)}
            </span>
            {activeTab !== 'datos' && (
              <button
                type="button"
                onClick={() => setActiveTab('datos')}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Gestionar CSV
              </button>
            )}
          </div>
        </header>

        {/* Global Filter Bar (hidden on Base de Datos view) */}
        {showGlobalFilterBar && (
          <GlobalFilterBar
            filters={filters}
            onChange={setFilters}
            availableYears={dataset.availableYears}
            parametros={dataset.parametros}
            defaultFilters={defaultFilters}
            showPeriodControls={showPeriodControls}
            showEstadoFilter={showEstadoFilter}
            availableEstados={availableEstados}
          />
        )}

        {/* Active View Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {activeTab === 'datos' && (
            <DatabaseManagerView
              dataset={dataset}
              sourceMeta={sourceMeta}
              uploadLog={uploadLog}
              onMergeFact={handleMergeFact}
              onDeleteFactPeriod={handleDeleteFactPeriod}
              onReplaceOc={handleReplaceOc}
              onReplaceBudget={handleReplaceBudget}
              onReplaceParametros={handleReplaceParametros}
              onResetAll={() => void initializeData(true)}
            />
          )}
          {activeTab === 'resumen' && (
            <ExecutiveOverview
              dataset={dataset}
              filters={filters}
              ocEdits={ocEdits}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'facturacion' && (
            <BillingBudgetView dataset={dataset} filters={filters} />
          )}
          {activeTab === 'interanual' && (
            <YoYComparisonView dataset={dataset} filters={filters} />
          )}
          {activeTab === 'prevision' && (
            <BillingForecastView dataset={dataset} filters={filters} />
          )}
          {activeTab === 'obra_en_curso' && (
            <WipClosingView
              dataset={dataset}
              filters={filters}
              ocEdits={ocEdits}
              onChangeFilters={setFilters}
              onUpdateOcRecord={handleUpdateOcRecord}
              onResetOcRecord={handleResetOcRecord}
              onClearAllOcEdits={handleClearAllOcEdits}
            />
          )}
        </main>
      </div>
    </div>
  );
}
