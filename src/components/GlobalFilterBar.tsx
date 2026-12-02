import React from 'react';
import { RotateCcw } from 'lucide-react';
import { CargoType, GlobalFilters, ParametrosData, SeccionType } from '../types/workshop';
import { getEstadoMeta, MONTH_NAMES_FULL } from '../utils/formatters';

interface GlobalFilterBarProps {
  filters: GlobalFilters;
  onChange: (next: GlobalFilters) => void;
  availableYears: number[];
  parametros: ParametrosData;
  defaultFilters: GlobalFilters;
  showPeriodControls?: boolean;
  showEstadoFilter?: boolean;
  availableEstados?: string[];
}

export const GlobalFilterBar: React.FC<GlobalFilterBarProps> = ({
  filters,
  onChange,
  availableYears,
  parametros,
  defaultFilters,
  showPeriodControls = true,
  showEstadoFilter = false,
  availableEstados = [],
}) => {
  const isModified =
    filters.taller !== defaultFilters.taller ||
    filters.seccion !== defaultFilters.seccion ||
    filters.cargo !== defaultFilters.cargo ||
    (showEstadoFilter && filters.estado !== defaultFilters.estado) ||
    (showPeriodControls &&
      (filters.year !== defaultFilters.year ||
        filters.month !== defaultFilters.month ||
        filters.periodMode !== defaultFilters.periodMode));

  const sortedCentros = [...parametros.centros].sort((a, b) => a.taller.localeCompare(b.taller));

  return (
    <div className="bg-white border-b border-slate-200 px-4 lg:px-6 py-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        {showPeriodControls && (
          <>
            {/* Period Mode Segmented Control */}
            <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
              {(
                [
                  { id: 'mensual', label: 'Mensual' },
                  { id: 'ytd', label: 'Acumulado YTD' },
                  { id: 'anual', label: 'Año completo' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChange({ ...filters, periodMode: m.id })}
                  className={`px-2.5 py-1 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    filters.periodMode === m.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Year Select */}
            <div className="flex items-center gap-1.5">
              <label htmlFor="filter-year" className="text-[11px] font-medium text-slate-500">
                Año
              </label>
              <select
                id="filter-year"
                value={filters.year}
                onChange={(e) => onChange({ ...filters, year: Number(e.target.value) })}
                className="h-8 px-2.5 text-[12px] font-mono tabular-nums font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Month Select */}
            {filters.periodMode !== 'anual' && (
              <div className="flex items-center gap-1.5">
                <label htmlFor="filter-month" className="text-[11px] font-medium text-slate-500">
                  {filters.periodMode === 'ytd' ? 'Hasta' : 'Mes'}
                </label>
                <select
                  id="filter-month"
                  value={filters.month}
                  onChange={(e) => onChange({ ...filters, month: Number(e.target.value) })}
                  className="h-8 px-2.5 text-[12px] font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  {MONTH_NAMES_FULL.map((name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="hidden sm:block h-5 w-px bg-slate-200 mx-0.5" />
          </>
        )}

        {/* Centro / Taller */}
        <div className="flex items-center gap-1.5">
          <label htmlFor="filter-taller" className="text-[11px] font-medium text-slate-500">
            Centro
          </label>
          <select
            id="filter-taller"
            value={filters.taller}
            onChange={(e) => onChange({ ...filters, taller: e.target.value })}
            className="h-8 px-2.5 text-[12px] font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          >
            <option value="ALL">Todos los centros</option>
            {sortedCentros.map((c) => (
              <option key={c.taller} value={c.taller}>
                {c.taller} · {c.centro}
              </option>
            ))}
          </select>
        </div>

        {/* Sección */}
        <div className="flex items-center gap-1.5">
          <label htmlFor="filter-seccion" className="text-[11px] font-medium text-slate-500">
            Sección
          </label>
          <select
            id="filter-seccion"
            value={filters.seccion}
            onChange={(e) =>
              onChange({ ...filters, seccion: e.target.value as 'ALL' | SeccionType })
            }
            className="h-8 px-2.5 text-[12px] font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          >
            <option value="ALL">Todas</option>
            <option value="Mecánica">Mecánica</option>
            <option value="Carrocería">Carrocería</option>
          </select>
        </div>

        {/* Cargo */}
        <div className="flex items-center gap-1.5">
          <label htmlFor="filter-cargo" className="text-[11px] font-medium text-slate-500">
            Cargo
          </label>
          <select
            id="filter-cargo"
            value={filters.cargo}
            onChange={(e) => onChange({ ...filters, cargo: e.target.value as 'ALL' | CargoType })}
            className="h-8 px-2.5 text-[12px] font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          >
            <option value="ALL">Todos</option>
            <option value="Cliente">Cliente</option>
            <option value="Garantía">Garantía</option>
            <option value="Interno">Interno</option>
          </select>
        </div>

        {/* Estado (Obra en Curso) */}
        {showEstadoFilter && (
          <div className="flex items-center gap-1.5">
            <label htmlFor="filter-estado" className="text-[11px] font-medium text-slate-500">
              Estado
            </label>
            <select
              id="filter-estado"
              value={filters.estado}
              onChange={(e) => onChange({ ...filters, estado: e.target.value })}
              className="h-8 px-2.5 text-[12px] font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="ALL">Todos los estados</option>
              {availableEstados.map((code) => (
                <option key={code} value={code}>
                  {code} · {getEstadoMeta(code).label}
                </option>
              ))}
            </select>
          </div>
        )}

        {isModified && (
          <button
            type="button"
            onClick={() => onChange(defaultFilters)}
            className="ml-auto inline-flex items-center gap-1.5 px-2.5 h-8 text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer
          </button>
        )}
      </div>
    </div>
  );
};
