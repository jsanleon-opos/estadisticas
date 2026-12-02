import {
  BudgetRecord,
  CargoType,
  FactRecord,
  GlobalFilters,
  KpiSummary,
  OcClosureBucket,
  OcRawRow,
  OcRecordOverride,
  OperarioParam,
  SeccionType,
  UniqueOrRecord,
  WarrantyAlertStatus,
  WorkshopDataset,
} from '../types/workshop';
import { MONTH_NAMES_SHORT } from './formatters';
import { parseSpanishShortDate } from './csvParser';

function matchesDimensions(
  item: { taller: string; seccion: SeccionType; cargo: CargoType },
  filters: Pick<GlobalFilters, 'taller' | 'seccion' | 'cargo'>
): boolean {
  if (filters.taller !== 'ALL' && item.taller !== filters.taller) return false;
  if (filters.seccion !== 'ALL' && item.seccion !== filters.seccion) return false;
  if (filters.cargo !== 'ALL' && item.cargo !== filters.cargo) return false;
  return true;
}

function matchesPeriod(
  year: number,
  month: number,
  targetYear: number,
  targetMonth: number,
  periodMode: GlobalFilters['periodMode']
): boolean {
  if (year !== targetYear) return false;
  if (periodMode === 'mensual') return month === targetMonth;
  if (periodMode === 'ytd') return month <= targetMonth;
  return true; // anual
}

export function computeKpiSummary(
  dataset: WorkshopDataset,
  filters: GlobalFilters
): KpiSummary {
  let manoObra = 0;
  let recambios = 0;
  let costoRecambios = 0;
  let horasFacturadas = 0;
  let horasInvertidas = 0;

  let prevYearMo = 0;
  let prevYearRecambios = 0;
  let prevYearHoras = 0;

  for (const r of dataset.fact) {
    if (!matchesDimensions(r, filters)) continue;
    if (matchesPeriod(r.year, r.month, filters.year, filters.month, filters.periodMode)) {
      manoObra += r.manoObra;
      recambios += r.recambios;
      costoRecambios += r.costoRecambios;
      horasFacturadas += r.tiempoFacturado;
      horasInvertidas += r.tiempoInvertido;
    } else if (
      matchesPeriod(r.year, r.month, filters.year - 1, filters.month, filters.periodMode)
    ) {
      prevYearMo += r.manoObra;
      prevYearRecambios += r.recambios;
      prevYearHoras += r.tiempoFacturado;
    }
  }

  let budgetMo = 0;
  let budgetRecambios = 0;
  let budgetHoras = 0;

  for (const b of dataset.budget) {
    if (!matchesDimensions(b, filters)) continue;
    if (matchesPeriod(b.year, b.month, filters.year, filters.month, filters.periodMode)) {
      budgetMo += b.facturacionMo;
      budgetRecambios += b.facturacionRecambios;
      budgetHoras += b.horasFacturadas;
    }
  }

  const facturacionTotal = manoObra + recambios;
  const budgetTotal = budgetMo + budgetRecambios;
  const prevYearTotal = prevYearMo + prevYearRecambios;
  const margenRecambios = recambios - costoRecambios;
  const margenRecambiosPct = recambios > 0 ? (margenRecambios / recambios) * 100 : 0;
  const eficienciaPct = horasInvertidas > 0 ? (horasFacturadas / horasInvertidas) * 100 : 0;
  const tarifaMediaMo = horasFacturadas > 0 ? manoObra / horasFacturadas : 0;
  const ratioRecambiosMo = manoObra > 0 ? recambios / manoObra : 0;

  return {
    facturacionTotal,
    manoObra,
    recambios,
    costoRecambios,
    margenRecambios,
    margenRecambiosPct,
    horasFacturadas,
    horasInvertidas,
    diferenciaHoras: horasFacturadas - horasInvertidas,
    eficienciaPct,
    tarifaMediaMo,
    ratioRecambiosMo,
    budgetTotal,
    budgetMo,
    budgetRecambios,
    budgetHoras,
    cumplimientoTotalPct: budgetTotal > 0 ? (facturacionTotal / budgetTotal) * 100 : null,
    cumplimientoMoPct: budgetMo > 0 ? (manoObra / budgetMo) * 100 : null,
    cumplimientoRecambiosPct: budgetRecambios > 0 ? (recambios / budgetRecambios) * 100 : null,
    cumplimientoHorasPct: budgetHoras > 0 ? (horasFacturadas / budgetHoras) * 100 : null,
    prevYearTotal,
    prevYearMo,
    prevYearRecambios,
    prevYearHoras,
    yoyTotalPct: prevYearTotal > 0 ? ((facturacionTotal - prevYearTotal) / prevYearTotal) * 100 : null,
    yoyMoPct: prevYearMo > 0 ? ((manoObra - prevYearMo) / prevYearMo) * 100 : null,
    yoyRecambiosPct:
      prevYearRecambios > 0 ? ((recambios - prevYearRecambios) / prevYearRecambios) * 100 : null,
    yoyHorasPct:
      prevYearHoras > 0 ? ((horasFacturadas - prevYearHoras) / prevYearHoras) * 100 : null,
  };
}

export interface MonthlySeriesPoint {
  month: number;
  label: string;
  realTotal: number;
  realMo: number;
  realRecambios: number;
  realHoras: number;
  realInvertidas: number;
  eficienciaPct: number;
  budgetTotal: number;
  budgetMo: number;
  budgetRecambios: number;
  budgetHoras: number;
  prevYearTotal: number;
  prevYearMo: number;
  prevYearRecambios: number;
  prevYearHoras: number;
  cumplimientoPct: number | null;
  yoyPct: number | null;
  isPartial: boolean;
}

export function computeMonthlySeries(
  dataset: WorkshopDataset,
  filters: Pick<GlobalFilters, 'year' | 'taller' | 'seccion' | 'cargo'>,
  compareYear?: number
): MonthlySeriesPoint[] {
  const prevY = compareYear ?? filters.year - 1;
  const points: MonthlySeriesPoint[] = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    label: MONTH_NAMES_SHORT[idx],
    realTotal: 0,
    realMo: 0,
    realRecambios: 0,
    realHoras: 0,
    realInvertidas: 0,
    eficienciaPct: 0,
    budgetTotal: 0,
    budgetMo: 0,
    budgetRecambios: 0,
    budgetHoras: 0,
    prevYearTotal: 0,
    prevYearMo: 0,
    prevYearRecambios: 0,
    prevYearHoras: 0,
    cumplimientoPct: null,
    yoyPct: null,
    isPartial:
      filters.year === dataset.ocCutoffDate.getFullYear() &&
      idx + 1 === dataset.ocCutoffDate.getMonth() + 1 &&
      dataset.ocCutoffDate.getDate() < 25,
  }));

  for (const r of dataset.fact) {
    if (!matchesDimensions(r, filters)) continue;
    const bucket = points[r.month - 1];
    if (!bucket) continue;
    if (r.year === filters.year) {
      bucket.realMo += r.manoObra;
      bucket.realRecambios += r.recambios;
      bucket.realTotal += r.totalFacturado;
      bucket.realHoras += r.tiempoFacturado;
      bucket.realInvertidas += r.tiempoInvertido;
    } else if (r.year === prevY) {
      bucket.prevYearMo += r.manoObra;
      bucket.prevYearRecambios += r.recambios;
      bucket.prevYearTotal += r.totalFacturado;
      bucket.prevYearHoras += r.tiempoFacturado;
    }
  }

  for (const b of dataset.budget) {
    if (!matchesDimensions(b, filters)) continue;
    if (b.year !== filters.year) continue;
    const bucket = points[b.month - 1];
    if (!bucket) continue;
    bucket.budgetMo += b.facturacionMo;
    bucket.budgetRecambios += b.facturacionRecambios;
    bucket.budgetTotal += b.facturacionTotal;
    bucket.budgetHoras += b.horasFacturadas;
  }

  for (const p of points) {
    p.eficienciaPct = p.realInvertidas > 0 ? (p.realHoras / p.realInvertidas) * 100 : 0;
    p.cumplimientoPct = p.budgetTotal > 0 ? (p.realTotal / p.budgetTotal) * 100 : null;
    p.yoyPct = p.prevYearTotal > 0 ? ((p.realTotal - p.prevYearTotal) / p.prevYearTotal) * 100 : null;
  }

  return points;
}

export interface AnnualHistoryPoint {
  year: number;
  total: number;
  manoObra: number;
  recambios: number;
  horasFacturadas: number;
  horasInvertidas: number;
  eficienciaPct: number;
  budgetTotal: number;
  cumplimientoPct: number | null;
  tarifaMedia: number;
  yoyPct: number | null;
}

export function computeAnnualHistory(
  dataset: WorkshopDataset,
  filters: Pick<GlobalFilters, 'taller' | 'seccion' | 'cargo'>,
  upToMonth = 12
): AnnualHistoryPoint[] {
  const byYear = new Map<number, AnnualHistoryPoint>();

  for (const r of dataset.fact) {
    if (!matchesDimensions(r, filters)) continue;
    if (r.month > upToMonth) continue;
    let entry = byYear.get(r.year);
    if (!entry) {
      entry = {
        year: r.year,
        total: 0,
        manoObra: 0,
        recambios: 0,
        horasFacturadas: 0,
        horasInvertidas: 0,
        eficienciaPct: 0,
        budgetTotal: 0,
        cumplimientoPct: null,
        tarifaMedia: 0,
        yoyPct: null,
      };
      byYear.set(r.year, entry);
    }
    entry.manoObra += r.manoObra;
    entry.recambios += r.recambios;
    entry.total += r.totalFacturado;
    entry.horasFacturadas += r.tiempoFacturado;
    entry.horasInvertidas += r.tiempoInvertido;
  }

  for (const b of dataset.budget) {
    if (!matchesDimensions(b, filters)) continue;
    if (b.month > upToMonth) continue;
    const entry = byYear.get(b.year);
    if (entry) {
      entry.budgetTotal += b.facturacionTotal;
    }
  }

  const sorted = Array.from(byYear.values()).sort((a, b) => a.year - b.year);
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    cur.eficienciaPct = cur.horasInvertidas > 0 ? (cur.horasFacturadas / cur.horasInvertidas) * 100 : 0;
    cur.tarifaMedia = cur.horasFacturadas > 0 ? cur.manoObra / cur.horasFacturadas : 0;
    cur.cumplimientoPct = cur.budgetTotal > 0 ? (cur.total / cur.budgetTotal) * 100 : null;
    if (i > 0 && sorted[i - 1].total > 0) {
      cur.yoyPct = ((cur.total - sorted[i - 1].total) / sorted[i - 1].total) * 100;
    }
  }

  return sorted;
}

export interface BreakdownRow {
  key: string;
  label: string;
  manoObra: number;
  recambios: number;
  total: number;
  horasFacturadas: number;
  horasInvertidas: number;
  eficienciaPct: number;
  tarifaMedia: number;
  margenRecambiosPct: number;
  budgetTotal: number;
  budgetHoras: number;
  cumplimientoPct: number | null;
  prevYearTotal: number;
  yoyPct: number | null;
}

export function computeBreakdown(
  dataset: WorkshopDataset,
  filters: GlobalFilters,
  groupBy: 'taller' | 'seccion' | 'cargo' | 'seccion_cargo'
): BreakdownRow[] {
  const map = new Map<
    string,
    {
      label: string;
      manoObra: number;
      recambios: number;
      costoRecambios: number;
      horasFacturadas: number;
      horasInvertidas: number;
      budgetTotal: number;
      budgetHoras: number;
      prevYearTotal: number;
    }
  >();

  const getKeyLabel = (item: { taller: string; seccion: SeccionType; cargo: CargoType }) => {
    if (groupBy === 'taller') {
      const name = dataset.parametros.centroMap[item.taller] || `Taller ${item.taller}`;
      return { key: item.taller, label: `${item.taller} · ${name}` };
    }
    if (groupBy === 'seccion') return { key: item.seccion, label: item.seccion };
    if (groupBy === 'cargo') return { key: item.cargo, label: item.cargo };
    return { key: `${item.seccion}_${item.cargo}`, label: `${item.seccion} · ${item.cargo}` };
  };

  const ensure = (key: string, label: string) => {
    let row = map.get(key);
    if (!row) {
      row = {
        label,
        manoObra: 0,
        recambios: 0,
        costoRecambios: 0,
        horasFacturadas: 0,
        horasInvertidas: 0,
        budgetTotal: 0,
        budgetHoras: 0,
        prevYearTotal: 0,
      };
      map.set(key, row);
    }
    return row;
  };

  for (const r of dataset.fact) {
    if (!matchesDimensions(r, filters)) continue;
    const { key, label } = getKeyLabel(r);
    if (matchesPeriod(r.year, r.month, filters.year, filters.month, filters.periodMode)) {
      const row = ensure(key, label);
      row.manoObra += r.manoObra;
      row.recambios += r.recambios;
      row.costoRecambios += r.costoRecambios;
      row.horasFacturadas += r.tiempoFacturado;
      row.horasInvertidas += r.tiempoInvertido;
    } else if (
      matchesPeriod(r.year, r.month, filters.year - 1, filters.month, filters.periodMode)
    ) {
      const row = ensure(key, label);
      row.prevYearTotal += r.totalFacturado;
    }
  }

  for (const b of dataset.budget) {
    if (!matchesDimensions(b, filters)) continue;
    if (!matchesPeriod(b.year, b.month, filters.year, filters.month, filters.periodMode)) continue;
    const { key, label } = getKeyLabel(b);
    const row = ensure(key, label);
    row.budgetTotal += b.facturacionTotal;
    row.budgetHoras += b.horasFacturadas;
  }

  return Array.from(map.entries())
    .map(([key, v]) => {
      const total = v.manoObra + v.recambios;
      return {
        key,
        label: v.label,
        manoObra: v.manoObra,
        recambios: v.recambios,
        total,
        horasFacturadas: v.horasFacturadas,
        horasInvertidas: v.horasInvertidas,
        eficienciaPct: v.horasInvertidas > 0 ? (v.horasFacturadas / v.horasInvertidas) * 100 : 0,
        tarifaMedia: v.horasFacturadas > 0 ? v.manoObra / v.horasFacturadas : 0,
        margenRecambiosPct:
          v.recambios > 0 ? ((v.recambios - v.costoRecambios) / v.recambios) * 100 : 0,
        budgetTotal: v.budgetTotal,
        budgetHoras: v.budgetHoras,
        cumplimientoPct: v.budgetTotal > 0 ? (total / v.budgetTotal) * 100 : null,
        prevYearTotal: v.prevYearTotal,
        yoyPct: v.prevYearTotal > 0 ? ((total - v.prevYearTotal) / v.prevYearTotal) * 100 : null,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/**
 * Historical average hourly rate (€/h) by taller & seccion (using recent closed year data)
 */
export function computeAverageHourlyRates(
  fact: FactRecord[],
  refYear: number
): { byKey: Record<string, number>; bySeccion: Record<SeccionType, number>; global: number } {
  const acc: Record<string, { mo: number; h: number }> = {};
  const secAcc: Record<SeccionType, { mo: number; h: number }> = {
    Mecánica: { mo: 0, h: 0 },
    Carrocería: { mo: 0, h: 0 },
  };
  let totalMo = 0;
  let totalH = 0;

  for (const r of fact) {
    if (r.year !== refYear && r.year !== refYear - 1) continue;
    const k = `${r.taller}_${r.seccion}`;
    if (!acc[k]) acc[k] = { mo: 0, h: 0 };
    acc[k].mo += r.manoObra;
    acc[k].h += r.tiempoFacturado;
    secAcc[r.seccion].mo += r.manoObra;
    secAcc[r.seccion].h += r.tiempoFacturado;
    totalMo += r.manoObra;
    totalH += r.tiempoFacturado;
  }

  const global = totalH > 0 ? totalMo / totalH : 62;
  const bySeccion: Record<SeccionType, number> = {
    Mecánica: secAcc.Mecánica.h > 0 ? secAcc.Mecánica.mo / secAcc.Mecánica.h : global,
    Carrocería: secAcc.Carrocería.h > 0 ? secAcc.Carrocería.mo / secAcc.Carrocería.h : global,
  };
  const byKey: Record<string, number> = {};
  for (const [k, v] of Object.entries(acc)) {
    byKey[k] = v.h > 0 ? v.mo / v.h : global;
  }

  return { byKey, bySeccion, global };
}

/**
 * Return sorted distinct OC status codes present in dataset + user edits.
 */
export function getAvailableOcStatuses(
  dataset: WorkshopDataset,
  ocEdits: Record<string, OcRecordOverride> = {}
): string[] {
  const set = new Set<string>();
  for (const row of dataset.ocRaw) {
    const key = `${row.taller}_${row.referencia}`;
    const eff = (ocEdits[key]?.estado ?? row.estado ?? '').trim().toUpperCase();
    if (eff) set.add(eff);
  }
  for (const ov of Object.values(ocEdits)) {
    if (ov.estado) set.add(ov.estado.trim().toUpperCase());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
}

/**
 * Deduplicate OC operator lines into unique Repair Orders (ORs).
 * Sums invested hours across all mechanics on the same OR while ignoring duplicated parts amounts.
 * Applies persistent user edits, top-bar filters (including estado), and 30-day warranty expiration flags.
 */
export function buildUniqueOcRecords(
  dataset: WorkshopDataset,
  filters: Pick<GlobalFilters, 'taller' | 'seccion' | 'cargo'> & { estado?: string },
  ocEdits: Record<string, OcRecordOverride> = {}
): {
  ors: UniqueOrRecord[];
  rawLineCount: number;
  rawRecambSum: number;
  dedupRecambSum: number;
  duplicatedRecambIgnored: number;
  multiOperatorOrCount: number;
  totalHours: number;
  totalEstimatedMo: number;
  totalEstimatedValue: number;
  warrantyExpiredCount: number;
  warrantyExpiredHours: number;
  warrantyExpiredRecambios: number;
  warrantyExpiredValue: number;
  warrantyWarningCount: number;
  warrantyWarningValue: number;
  editedCount: number;
} {
  const rates = computeAverageHourlyRates(dataset.fact, dataset.ocCutoffDate.getFullYear());
  const monthEnd = new Date(
    dataset.ocCutoffDate.getFullYear(),
    dataset.ocCutoffDate.getMonth() + 1,
    0,
    23,
    59,
    59
  );

  // Group ALL raw lines by unique OR key first so user edits to estado/cargo/seccion are respected during filtering
  const grouped = new Map<string, OcRawRow[]>();
  for (const row of dataset.ocRaw) {
    const key = `${row.taller}_${row.referencia}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }

  const blockedStatuses = new Set(['AU', 'PM', 'PTE', 'PS', 'TT']);
  const ors: UniqueOrRecord[] = [];
  let rawLineCount = 0;
  let rawRecambSum = 0;
  let dedupRecambSum = 0;
  let duplicatedRecambIgnored = 0;
  let multiOperatorOrCount = 0;
  let totalHours = 0;
  let totalEstimatedMo = 0;
  let warrantyExpiredCount = 0;
  let warrantyExpiredHours = 0;
  let warrantyExpiredRecambios = 0;
  let warrantyExpiredValue = 0;
  let warrantyWarningCount = 0;
  let warrantyWarningValue = 0;
  let editedCount = 0;

  const estadoFilter = filters.estado && filters.estado !== 'ALL' ? filters.estado.toUpperCase() : 'ALL';

  for (const [key, lines] of grouped.entries()) {
    const first = lines[0];
    const override = ocEdits[key];
    const effectiveCargo = override?.cargo ?? first.cargo;
    const effectiveSeccion = override?.seccion ?? first.seccion;
    const effectiveEstado = (override?.estado ?? first.estado ?? '').trim().toUpperCase();

    // Apply top global filters (Centro, Sección, Cargo, Estado)
    if (filters.taller !== 'ALL' && first.taller !== filters.taller) continue;
    if (filters.seccion !== 'ALL' && effectiveSeccion !== filters.seccion) continue;
    if (filters.cargo !== 'ALL' && effectiveCargo !== filters.cargo) continue;
    if (estadoFilter !== 'ALL' && effectiveEstado !== estadoFilter) continue;

    let horasInvertidas = 0;
    let recambios = 0;
    let orRawRecambSum = 0;
    let maxRecambAbs = -1;
    let maxDias = first.dias;
    let minDiasUltimoFichaje = first.diasUltimoFichaje;
    let latestFecUlt = first.fecUlt;
    let latestFecUltStr = first.fecUltStr;
    const opSet = new Set<string>();
    const obsSet = new Set<string>();

    for (const l of lines) {
      horasInvertidas += l.inver;
      orRawRecambSum += l.recamb;
      if (Math.abs(l.recamb) > maxRecambAbs) {
        maxRecambAbs = Math.abs(l.recamb);
        recambios = l.recamb;
      }
      if (l.dias > maxDias) maxDias = l.dias;
      if (l.operar) opSet.add(l.operar);
      if (l.observaciones) obsSet.add(l.observaciones);
      if (l.fecUlt && (!latestFecUlt || l.fecUlt.getTime() > latestFecUlt.getTime())) {
        latestFecUlt = l.fecUlt;
        latestFecUltStr = l.fecUltStr;
        minDiasUltimoFichaje = l.diasUltimoFichaje;
      }
    }

    const dupIgnored = Math.max(0, orRawRecambSum - recambios);
    if (lines.length > 1 && dupIgnored > 0.01) {
      multiOperatorOrCount++;
    }

    const rate =
      rates.byKey[`${first.taller}_${effectiveSeccion}`] ??
      rates.bySeccion[effectiveSeccion] ??
      rates.global;
    const valorMoEstimado = horasInvertidas * rate;
    const valorTotalEstimado = valorMoEstimado + recambios;

    // Effective delivery date (overrideable by user)
    const effectiveFecEntrStr = override?.fecEntrStr !== undefined ? override.fecEntrStr : first.fecEntrStr;
    const effectiveDelivery =
      override?.fecEntrStr !== undefined
        ? parseSpanishShortDate(override.fecEntrStr)
        : first.fecEntr2 || first.fecEntr;

    const effectiveObservaciones =
      override?.observaciones !== undefined
        ? override.observaciones
        : Array.from(obsSet).join(' | ');

    // Classify into EOM closure bucket
    let closureBucket: OcClosureBucket = 'en_mes';
    if (effectiveEstado === 'CERRADA') {
      closureBucket = 'en_mes';
    } else if (effectiveDelivery && effectiveDelivery.getTime() > monthEnd.getTime()) {
      closureBucket = 'mes_siguiente';
    } else if (
      maxDias > 30 ||
      blockedStatuses.has(effectiveEstado) ||
      minDiasUltimoFichaje > 15 ||
      (effectiveDelivery &&
        effectiveDelivery.getTime() < dataset.ocCutoffDate.getTime() - 10 * 86400_000)
    ) {
      closureBucket = 'bloqueada';
    }

    // 30-day warranty expiration rule
    let warrantyAlert: WarrantyAlertStatus = 'none';
    let warrantyDaysRemaining: number | null = null;
    if (effectiveCargo === 'Garantía' && effectiveEstado !== 'CERRADA') {
      warrantyDaysRemaining = 30 - maxDias;
      if (maxDias >= 30) {
        warrantyAlert = 'caducada';
        warrantyExpiredCount++;
        warrantyExpiredHours += horasInvertidas;
        warrantyExpiredRecambios += recambios;
        warrantyExpiredValue += valorTotalEstimado;
      } else if (maxDias >= 21) {
        warrantyAlert = 'proxima';
        warrantyWarningCount++;
        warrantyWarningValue += valorTotalEstimado;
      } else {
        warrantyAlert = 'en_plazo';
      }
    }

    const isEdited = Boolean(override);
    if (isEdited) editedCount++;

    rawLineCount += lines.length;
    rawRecambSum += orRawRecambSum;
    dedupRecambSum += recambios;
    duplicatedRecambIgnored += dupIgnored;
    totalHours += horasInvertidas;
    totalEstimatedMo += valorMoEstimado;

    ors.push({
      key,
      taller: first.taller,
      referencia: first.referencia,
      matricula: first.matricula,
      cliente: first.cliente,
      estado: effectiveEstado,
      originalEstado: first.estado,
      tipo: first.tipo,
      tipoNumero: first.tipoNumero,
      cargo: effectiveCargo,
      seccion: effectiveSeccion,
      recep: first.recep,
      recepcionista: first.recepcionista || first.recep || 'Sin asignar',
      fecAper: first.fecAper,
      fecAperStr: first.fecAperStr,
      fecEntr: effectiveDelivery,
      fecEntrStr: effectiveFecEntrStr,
      fecUlt: latestFecUlt,
      fecUltStr: latestFecUltStr,
      dias: maxDias,
      diasUltimoFichaje: minDiasUltimoFichaje,
      horasInvertidas,
      recambios,
      rawRecambiosSum: orRawRecambSum,
      duplicatedRecambiosIgnored: dupIgnored,
      valorMoEstimado,
      valorTotalEstimado,
      operarios: Array.from(opSet),
      lineCount: lines.length,
      observaciones: effectiveObservaciones,
      closureBucket,
      warrantyAlert,
      warrantyDaysRemaining,
      isEdited,
    });
  }

  ors.sort((a, b) => b.valorTotalEstimado - a.valorTotalEstimado);

  return {
    ors,
    rawLineCount,
    rawRecambSum,
    dedupRecambSum,
    duplicatedRecambIgnored,
    multiOperatorOrCount,
    totalHours,
    totalEstimatedMo,
    totalEstimatedValue: totalEstimatedMo + dedupRecambSum,
    warrantyExpiredCount,
    warrantyExpiredHours,
    warrantyExpiredRecambios,
    warrantyExpiredValue,
    warrantyWarningCount,
    warrantyWarningValue,
    editedCount,
  };
}

/**
 * Working days calculator for Spain (Madrid national/regional fixed holidays)
 */
const FIXED_HOLIDAYS_MM_DD = new Set([
  '01-01',
  '01-06',
  '05-01',
  '05-02',
  '05-15',
  '08-15',
  '10-12',
  '11-01',
  '11-09',
  '12-06',
  '12-08',
  '12-25',
]);

export function getSpanishWorkingDays(year: number, month: number, cutoffDay?: number): {
  totalWorkingDays: number;
  elapsedWorkingDays: number;
  remainingWorkingDays: number;
} {
  const daysInMonth = new Date(year, month, 0).getDate();
  let totalWorkingDays = 0;
  let elapsedWorkingDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month - 1, d);
    const dow = dt.getDay();
    if (dow === 0 || dow === 6) continue;
    const key = `${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (FIXED_HOLIDAYS_MM_DD.has(key)) continue;

    totalWorkingDays++;
    if (cutoffDay !== undefined && d <= cutoffDay) {
      elapsedWorkingDays++;
    }
  }

  if (cutoffDay === undefined) {
    elapsedWorkingDays = 0;
  }

  return {
    totalWorkingDays,
    elapsedWorkingDays,
    remainingWorkingDays: Math.max(0, totalWorkingDays - elapsedWorkingDays),
  };
}

export function getStaffCapacitySummary(operarios: OperarioParam[]) {
  const bySeccion: Record<
    SeccionType,
    { total: number; activos: number; horasTeoricasDia: number; horasRealesDia: number }
  > = {
    Mecánica: { total: 0, activos: 0, horasTeoricasDia: 0, horasRealesDia: 0 },
    Carrocería: { total: 0, activos: 0, horasTeoricasDia: 0, horasRealesDia: 0 },
  };

  for (const op of operarios) {
    const bucket = bySeccion[op.seccion];
    bucket.total++;
    if (op.horasReales > 0) {
      bucket.activos++;
      bucket.horasTeoricasDia += op.horasTeoricas;
      bucket.horasRealesDia += op.horasReales;
    }
  }

  return {
    bySeccion,
    totalActivos: bySeccion.Mecánica.activos + bySeccion.Carrocería.activos,
    totalStaff: operarios.length,
    totalHorasTeoricasDia:
      bySeccion.Mecánica.horasTeoricasDia + bySeccion.Carrocería.horasTeoricasDia,
    totalHorasRealesDia:
      bySeccion.Mecánica.horasRealesDia + bySeccion.Carrocería.horasRealesDia,
  };
}

/**
 * Helper to compute historical baseline metrics for Forecast defaults
 */
export function computeForecastBaselines(
  dataset: WorkshopDataset,
  targetYear: number,
  targetMonth: number,
  taller: string,
  seccion: 'ALL' | SeccionType
) {
  // Trailing 3 closed months prior to targetMonth for realistic tariff, efficiency & parts ratio
  const trailingMonths: { year: number; month: number }[] = [];
  let y = targetYear;
  let m = targetMonth;
  for (let i = 0; i < 3; i++) {
    m--;
    if (m === 0) {
      m = 12;
      y--;
    }
    trailingMonths.push({ year: y, month: m });
  }

  let trailMo = 0;
  let trailRec = 0;
  let trailHFac = 0;
  let trailHInv = 0;

  let actualMo = 0;
  let actualRec = 0;
  let actualHFac = 0;
  let actualHInv = 0;

  let prevYearMo = 0;
  let prevYearRec = 0;
  let prevYearHFac = 0;

  for (const r of dataset.fact) {
    if (taller !== 'ALL' && r.taller !== taller) continue;
    if (seccion !== 'ALL' && r.seccion !== seccion) continue;

    if (r.year === targetYear && r.month === targetMonth) {
      actualMo += r.manoObra;
      actualRec += r.recambios;
      actualHFac += r.tiempoFacturado;
      actualHInv += r.tiempoInvertido;
    }

    if (r.year === targetYear - 1 && r.month === targetMonth) {
      prevYearMo += r.manoObra;
      prevYearRec += r.recambios;
      prevYearHFac += r.tiempoFacturado;
    }

    if (trailingMonths.some((tm) => tm.year === r.year && tm.month === r.month)) {
      trailMo += r.manoObra;
      trailRec += r.recambios;
      trailHFac += r.tiempoFacturado;
      trailHInv += r.tiempoInvertido;
    }
  }

  let budgetMo = 0;
  let budgetRec = 0;
  let budgetHFac = 0;

  for (const b of dataset.budget) {
    if (taller !== 'ALL' && b.taller !== taller) continue;
    if (seccion !== 'ALL' && b.seccion !== seccion) continue;
    if (b.year === targetYear && b.month === targetMonth) {
      budgetMo += b.facturacionMo;
      budgetRec += b.facturacionRecambios;
      budgetHFac += b.horasFacturadas;
    }
  }

  const avgTarifa = trailHFac > 0 ? trailMo / trailHFac : 64;
  const avgEficiencia = trailHInv > 0 ? (trailHFac / trailHInv) * 100 : 102;
  const avgRatioRecMo = trailMo > 0 ? trailRec / trailMo : 1.15;

  return {
    actualMo,
    actualRec,
    actualTotal: actualMo + actualRec,
    actualHFac,
    actualHInv,
    budgetMo,
    budgetRec,
    budgetTotal: budgetMo + budgetRec,
    budgetHFac,
    prevYearMo,
    prevYearRec,
    prevYearTotal: prevYearMo + prevYearRec,
    prevYearHFac,
    avgTarifa: Math.round(avgTarifa * 10) / 10,
    avgEficiencia: Math.round(avgEficiencia * 10) / 10,
    avgRatioRecMo: Math.round(avgRatioRecMo * 100) / 100,
    trailingAvgMonthlyHours: trailHFac / 3,
  };
}
