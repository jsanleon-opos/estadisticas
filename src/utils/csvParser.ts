import {
  BudgetRecord,
  CanalParam,
  CargoType,
  CentroParam,
  FactMergeMode,
  FactMergePreview,
  FactPeriodImpact,
  FactRecord,
  OcRawRow,
  OperarioParam,
  ParametrosData,
  SeccionType,
  UniqueOrRecord,
  WorkshopDataset,
} from '../types/workshop';

const SPANISH_MONTH_PREFIXES: Record<string, number> = {
  ene: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dic: 12,
};

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parseSpanishNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/\u00A0/g, ' ')
    .replace(/€/g, '')
    .replace(/%/g, '')
    .trim();
  if (!cleaned || cleaned === '-') return 0;

  let normalized = cleaned;
  const hasComma = normalized.includes(',');
  const hasDot = normalized.includes('.');

  if (hasComma && hasDot) {
    // e.g. "37.883,98" -> "37883.98"
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    // e.g. "34450,39" -> "34450.39"
    normalized = normalized.replace(',', '.');
  } else if (hasDot) {
    // e.g. "1.400" or "46.718" or "27.292.373" -> thousands separator
    if (/^-?\d{1,3}(\.\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

export function parseSpanishMonthYear(raw: string | undefined): { year: number; month: number } | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();

  // 1. Matches "enero-15", "ene.-14", "sept.-24", "diciembre-26"
  const textMatch = cleaned.match(/^([a-záéíóú]+)\.?\s*[-/]\s*(\d{2,4})$/);
  if (textMatch) {
    const prefix = textMatch[1].slice(0, 3);
    const month = SPANISH_MONTH_PREFIXES[prefix];
    if (month) {
      let year = parseInt(textMatch[2], 10);
      if (year < 100) year += 2000;
      return { year, month };
    }
  }

  // 2. Matches daily date "DD/MM/YY" or "DD/MM/YYYY" (e.g. "02/12/26") -> bucketed into its month
  const dayDate = parseSpanishShortDate(cleaned);
  if (dayDate) {
    return { year: dayDate.getFullYear(), month: dayDate.getMonth() + 1 };
  }

  // 3. Matches "YYYY-MM" or "YYYY/MM"
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    if (month >= 1 && month <= 12) return { year, month };
  }

  // 4. Matches "MM/YYYY" or "MM-YYYY"
  const mmYyyyMatch = cleaned.match(/^(\d{1,2})[-/](\d{4})$/);
  if (mmYyyyMatch) {
    const month = parseInt(mmYyyyMatch[1], 10);
    const year = parseInt(mmYyyyMatch[2], 10);
    if (month >= 1 && month <= 12) return { year, month };
  }

  return null;
}

export function parseSpanishShortDate(raw: string | undefined): Date | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  const match = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!match) return null;
  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  let year = parseInt(match[3], 10);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(year, month - 1, day);
}

function normalizeSeccion(raw: string | undefined): SeccionType {
  const s = (raw || '').trim().toLowerCase();
  if (s.includes('carrocer') || s.includes('chapa') || s.includes('pint')) {
    return 'Carrocería';
  }
  return 'Mecánica';
}

function normalizeCargo(raw: string | undefined): CargoType {
  const c = (raw || '').trim().toLowerCase();
  if (c.includes('garant')) return 'Garantía';
  if (c.includes('intern')) return 'Interno';
  return 'Cliente';
}

function splitCsvLines(text: string): string[][] {
  return stripBom(text)
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => line.split(';'));
}

export function parseParametrosCsv(text: string): ParametrosData {
  const rows = splitCsvLines(text);
  const canales: CanalParam[] = [];
  const operarios: OperarioParam[] = [];
  const centros: CentroParam[] = [];
  const centroMap: Record<string, string> = {};

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];

    // Table 1: Cols 0..2 -> Código canal;Cargo;Sección
    const canalCode = (cols[0] || '').trim();
    if (canalCode && canalCode.toLowerCase() !== 'total') {
      canales.push({
        codigo: canalCode,
        cargo: normalizeCargo(cols[1]),
        seccion: normalizeSeccion(cols[2]),
      });
    }

    // Table 2: Cols 4..9 -> Código;Nombre;Sección;Productivo;Horas teóricas;Horas reales
    const opCode = (cols[4] || '').trim();
    const opName = (cols[5] || '').trim();
    if (opCode && opCode.toLowerCase() !== 'total' && opName) {
      operarios.push({
        codigo: opCode,
        nombre: opName,
        seccion: normalizeSeccion(cols[6]),
        productivo: parseSpanishNumber(cols[7]),
        horasTeoricas: parseSpanishNumber(cols[8]),
        horasReales: parseSpanishNumber(cols[9]),
      });
    }

    // Table 4: Cols 14..15 -> Taller;Centro
    const tallerCode = (cols[14] || '').trim();
    const centroName = (cols[15] || '').trim();
    if (tallerCode && centroName && /^\d+$/.test(tallerCode)) {
      centros.push({ taller: tallerCode, centro: centroName });
      centroMap[tallerCode] = centroName;
    }
  }

  // Fallback mapping if missing
  if (!centroMap['201']) centroMap['201'] = 'Pº de la Castellana';
  if (!centroMap['202']) centroMap['202'] = 'M40';
  if (!centroMap['210']) centroMap['210'] = 'Valderribas';

  return { canales, operarios, centros, centroMap };
}

export function parseBudgetCsv(text: string): BudgetRecord[] {
  const rows = splitCsvLines(text);
  const records: BudgetRecord[] = [];

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const taller = (cols[0] || '').trim();
    if (!taller || !/^\d+$/.test(taller)) continue; // skip Total or blank rows

    const parsedDate = parseSpanishMonthYear(cols[1]);
    if (!parsedDate) continue;

    const horasFacturadas = parseSpanishNumber(cols[4]);
    const facturacionMo = parseSpanishNumber(cols[5]);
    const facturacionRecambios = parseSpanishNumber(cols[6]);

    // Skip completely empty rows
    if (horasFacturadas === 0 && facturacionMo === 0 && facturacionRecambios === 0) {
      continue;
    }

    records.push({
      taller,
      year: parsedDate.year,
      month: parsedDate.month,
      seccion: normalizeSeccion(cols[2]),
      cargo: normalizeCargo(cols[3]),
      horasFacturadas,
      facturacionMo,
      facturacionRecambios,
      facturacionTotal: facturacionMo + facturacionRecambios,
    });
  }

  return records;
}

export function parseFactCsv(text: string): FactRecord[] {
  const rows = splitCsvLines(text);
  const records: FactRecord[] = [];

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const taller = (cols[0] || '').trim();
    if (!taller || !/^\d+$/.test(taller)) continue;

    const parsedDate = parseSpanishMonthYear(cols[1]);
    if (!parsedDate) continue;

    const tiempoFacturado = parseSpanishNumber(cols[5]);
    const tiempoInvertido = parseSpanishNumber(cols[6]);
    const diferenciaFact = parseSpanishNumber(cols[7]);
    const manoObra = parseSpanishNumber(cols[8]);
    const costoMo = parseSpanishNumber(cols[9]);
    const recambios = parseSpanishNumber(cols[10]);
    const costoRecambios = parseSpanishNumber(cols[11]);

    records.push({
      taller,
      year: parsedDate.year,
      month: parsedDate.month,
      seccion: normalizeSeccion(cols[2]),
      cargo: normalizeCargo(cols[3]),
      tipoOr: (cols[4] || '').trim(),
      tiempoFacturado,
      tiempoInvertido,
      diferenciaFact,
      manoObra,
      costoMo,
      recambios,
      costoRecambios,
      totalFacturado: manoObra + recambios,
    });
  }

  return records;
}

export function parseOcCsv(text: string): { rows: OcRawRow[]; cutoffDate: Date } {
  const lines = splitCsvLines(text);
  const rows: OcRawRow[] = [];
  let maxTimestamp = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i];
    const taller = (cols[0] || '').trim();
    if (!taller || !/^\d+$/.test(taller)) continue; // skip Total row

    const referencia = (cols[2] || '').trim();
    if (!referencia) continue;

    const fecUltStr = (cols[1] || '').trim();
    const fecAperStr = (cols[3] || '').trim();
    const fecEntrStr = (cols[4] || '').trim();
    const fecEntr2Str = (cols[17] || '').trim();

    const fecUlt = parseSpanishShortDate(fecUltStr);
    const fecAper = parseSpanishShortDate(fecAperStr);
    const fecEntr = parseSpanishShortDate(fecEntrStr);
    const fecEntr2 = parseSpanishShortDate(fecEntr2Str);

    if (fecAper && fecAper.getTime() > maxTimestamp) maxTimestamp = fecAper.getTime();
    if (fecUlt && fecUlt.getTime() > maxTimestamp) maxTimestamp = fecUlt.getTime();

    rows.push({
      taller,
      fecUlt,
      fecUltStr,
      referencia,
      fecAper,
      fecAperStr,
      fecEntr,
      fecEntrStr,
      matricula: (cols[5] || '').trim(),
      estado: (cols[6] || '').trim().toUpperCase(),
      tipo: (cols[7] || '').trim(),
      tipoNumero: (cols[8] || '').trim(),
      ctaCarg: (cols[9] || '').trim(),
      cliente: (cols[10] || '').trim(),
      operar: (cols[11] || '').trim(),
      inver: parseSpanishNumber(cols[12]),
      recamb: parseSpanishNumber(cols[13]),
      dias: parseSpanishNumber(cols[14]),
      recep: (cols[15] || '').trim(),
      recepcionista: (cols[16] || '').trim(),
      fecEntr2,
      cargo: normalizeCargo(cols[18]),
      seccion: normalizeSeccion(cols[19]),
      diasUltimoFichaje: parseSpanishNumber(cols[20]),
      observaciones: (cols[21] || '').trim(),
    });
  }

  const cutoffDate = maxTimestamp > 0 ? new Date(maxTimestamp) : new Date(2026, 11, 2);
  return { rows, cutoffDate };
}

export function buildWorkshopDatasetFromRecords(
  parametrosText: string,
  budgetText: string,
  fact: FactRecord[],
  ocText: string
): WorkshopDataset {
  const parametros = parseParametrosCsv(parametrosText);
  const budget = parseBudgetCsv(budgetText);
  const { rows: ocRaw, cutoffDate: ocCutoffDate } = parseOcCsv(ocText);

  const yearSet = new Set<number>();
  for (const r of fact) yearSet.add(r.year);
  for (const b of budget) yearSet.add(b.year);
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  // Determine latest period in fact data
  let latestYear = availableYears[0] ?? 2026;
  let latestMonth = 1;
  for (const r of fact) {
    if (r.year > latestYear || (r.year === latestYear && r.month > latestMonth)) {
      latestYear = r.year;
      latestMonth = r.month;
    }
  }

  // If latest month is the same month as OC cutoff and cutoff day < 25, latest closed month is the previous month
  const cutoffYear = ocCutoffDate.getFullYear();
  const cutoffMonth = ocCutoffDate.getMonth() + 1;
  let latestClosedYear = latestYear;
  let latestClosedMonth = latestMonth;

  if (latestYear === cutoffYear && latestMonth === cutoffMonth && ocCutoffDate.getDate() < 25) {
    if (latestMonth === 1) {
      latestClosedYear = latestYear - 1;
      latestClosedMonth = 12;
    } else {
      latestClosedMonth = latestMonth - 1;
    }
  }

  return {
    parametros,
    budget,
    fact,
    ocRaw,
    ocCutoffDate,
    availableYears,
    latestClosedPeriod: { year: latestClosedYear, month: latestClosedMonth },
    latestDataPeriod: { year: latestYear, month: latestMonth },
  };
}

export function buildWorkshopDataset(
  parametrosText: string,
  budgetText: string,
  factText: string,
  ocText: string
): WorkshopDataset {
  const fact = parseFactCsv(factText);
  return buildWorkshopDatasetFromRecords(parametrosText, budgetText, fact, ocText);
}

/**
 * Preview the exact impact of merging incoming billing records without overwriting untouched historical months.
 */
export function previewFactMerge(
  existing: FactRecord[],
  incoming: FactRecord[],
  mode: FactMergeMode
): FactMergePreview {
  const incomingMonthKeys = new Set<string>();
  const incomingMonthCenterKeys = new Set<string>();
  const periodMap = new Map<
    string,
    {
      year: number;
      month: number;
      talleres: Set<string>;
      incomingRows: number;
      incomingTotal: number;
      incomingHoras: number;
    }
  >();

  let incomingTotalEur = 0;
  let incomingHoras = 0;

  for (const r of incoming) {
    const mKey = `${r.year}-${r.month}`;
    const mcKey = `${r.year}-${r.month}-${r.taller}`;
    incomingMonthKeys.add(mKey);
    incomingMonthCenterKeys.add(mcKey);
    incomingTotalEur += r.totalFacturado;
    incomingHoras += r.tiempoFacturado;

    let entry = periodMap.get(mKey);
    if (!entry) {
      entry = {
        year: r.year,
        month: r.month,
        talleres: new Set<string>(),
        incomingRows: 0,
        incomingTotal: 0,
        incomingHoras: 0,
      };
      periodMap.set(mKey, entry);
    }
    entry.talleres.add(r.taller);
    entry.incomingRows++;
    entry.incomingTotal += r.totalFacturado;
    entry.incomingHoras += r.tiempoFacturado;
  }

  const shouldReplace = (r: FactRecord): boolean => {
    if (mode === 'replace_all') return true;
    if (mode === 'month_all_centers') {
      return incomingMonthKeys.has(`${r.year}-${r.month}`);
    }
    return incomingMonthCenterKeys.has(`${r.year}-${r.month}-${r.taller}`);
  };

  const prevByMonth = new Map<string, { rows: number; total: number }>();
  let replacedRowCount = 0;
  let preservedRowCount = 0;

  for (const r of existing) {
    if (shouldReplace(r)) {
      replacedRowCount++;
      const mKey = `${r.year}-${r.month}`;
      const prev = prevByMonth.get(mKey) ?? { rows: 0, total: 0 };
      prev.rows++;
      prev.total += r.totalFacturado;
      prevByMonth.set(mKey, prev);
    } else {
      preservedRowCount++;
    }
  }

  const periods: FactPeriodImpact[] = Array.from(periodMap.values())
    .map((p) => {
      const mKey = `${p.year}-${p.month}`;
      const prev = prevByMonth.get(mKey);
      return {
        year: p.year,
        month: p.month,
        talleres: Array.from(p.talleres).sort(),
        incomingRows: p.incomingRows,
        incomingTotal: p.incomingTotal,
        incomingHoras: p.incomingHoras,
        previousRows: prev?.rows ?? 0,
        previousTotal: prev?.total ?? 0,
        status: prev && prev.rows > 0 ? ('update' as const) : ('new' as const),
      };
    })
    .sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));

  return {
    mode,
    incomingRowCount: incoming.length,
    replacedRowCount,
    preservedRowCount,
    resultingRowCount: preservedRowCount + incoming.length,
    periods,
    incomingTotalEur,
    incomingHoras,
  };
}

/**
 * Merge incoming billing records into existing history according to the selected monthly update policy.
 */
export function mergeFactRecords(
  existing: FactRecord[],
  incoming: FactRecord[],
  mode: FactMergeMode
): FactRecord[] {
  if (mode === 'replace_all') {
    return [...incoming];
  }

  const monthKeys = new Set<string>();
  const monthCenterKeys = new Set<string>();
  for (const r of incoming) {
    monthKeys.add(`${r.year}-${r.month}`);
    monthCenterKeys.add(`${r.year}-${r.month}-${r.taller}`);
  }

  const preserved = existing.filter((r) => {
    if (mode === 'month_all_centers') {
      return !monthKeys.has(`${r.year}-${r.month}`);
    }
    return !monthCenterKeys.has(`${r.year}-${r.month}-${r.taller}`);
  });

  return [...preserved, ...incoming];
}

export function removeFactPeriod(
  existing: FactRecord[],
  year: number,
  month: number,
  taller?: string
): FactRecord[] {
  return existing.filter((r) => {
    if (r.year !== year || r.month !== month) return true;
    if (taller && r.taller !== taller) return true;
    return false;
  });
}

const SPANISH_MONTH_ABBR = [
  'ene.',
  'feb.',
  'mar.',
  'abr.',
  'may.',
  'jun.',
  'jul.',
  'ago.',
  'sep.',
  'oct.',
  'nov.',
  'dic.',
];

function fmtEsNum(n: number): string {
  return n.toFixed(2).replace('.', ',');
}

export function serializeFactToCsv(records: FactRecord[]): string {
  const header =
    'Taller;Fecha;Sección;Cargo;Tipo O.R.;Tiem.fac;Tiempo i;Dif.fact;Mano obra;Costo mo;Recamb.;Costo rec';
  const sorted = [...records].sort((a, b) =>
    a.year !== b.year
      ? a.year - b.year
      : a.month !== b.month
        ? a.month - b.month
        : a.taller.localeCompare(b.taller)
  );
  const lines = sorted.map((r) => {
    const yy = String(r.year).slice(-2);
    const fecha = `${SPANISH_MONTH_ABBR[r.month - 1] ?? 'ene.'}-${yy}`;
    return [
      r.taller,
      fecha,
      r.seccion,
      r.cargo,
      r.tipoOr,
      fmtEsNum(r.tiempoFacturado),
      fmtEsNum(r.tiempoInvertido),
      fmtEsNum(r.diferenciaFact),
      fmtEsNum(r.manoObra),
      fmtEsNum(r.costoMo),
      fmtEsNum(r.recambios),
      fmtEsNum(r.costoRecambios),
    ].join(';');
  });
  return '\uFEFF' + [header, ...lines].join('\r\n');
}

export function serializeOcToCsv(records: UniqueOrRecord[]): string {
  const header =
    'Taller;Referencia;Matrícula;Cliente;Sección;Cargo;Estado;Recepcionista;Fec.aper;Fec.entr;Fec.ult;Dias;Dias ult.fich.;Operarios;Horas inv.;Recambios dedup.;Recambios dup. ignorados;MO estimada;Valor total est.;Alerta Garantía;Observaciones';
  const sanitize = (v: string) => (v || '').replace(/;/g, ',').replace(/\r?\n/g, ' ');
  const lines = records.map((r) =>
    [
      r.taller,
      r.referencia,
      sanitize(r.matricula),
      sanitize(r.cliente),
      r.seccion,
      r.cargo,
      r.estado,
      sanitize(r.recepcionista),
      r.fecAperStr,
      r.fecEntrStr,
      r.fecUltStr,
      String(r.dias),
      String(r.diasUltimoFichaje),
      sanitize(r.operarios.join(', ')),
      fmtEsNum(r.horasInvertidas),
      fmtEsNum(r.recambios),
      fmtEsNum(r.duplicatedRecambiosIgnored),
      fmtEsNum(r.valorMoEstimado),
      fmtEsNum(r.valorTotalEstimado),
      r.warrantyAlert === 'caducada'
        ? 'CADUCADA (>=30d)'
        : r.warrantyAlert === 'proxima'
          ? `PROXIMA (${r.warrantyDaysRemaining}d)`
          : r.warrantyAlert === 'en_plazo'
            ? 'EN PLAZO'
            : '',
      sanitize(r.observaciones),
    ].join(';')
  );
  return '\uFEFF' + [header, ...lines].join('\r\n');
}

export const DEFAULT_CSV_PATHS = {
  parametros: '/assets/aistudio/parametros_e63fea6e.csv',
  budget: '/assets/aistudio/budget_c17fb267.csv',
  fact: '/assets/aistudio/fact_ad359329.csv',
  oc: '/assets/aistudio/OC_c2c1551f.csv',
} as const;

export async function loadDefaultWorkshopData(): Promise<{
  dataset: WorkshopDataset;
  rawTexts: { parametros: string; budget: string; fact: string; oc: string };
}> {
  const [paramRes, budgetRes, factRes, ocRes] = await Promise.all([
    fetch(DEFAULT_CSV_PATHS.parametros),
    fetch(DEFAULT_CSV_PATHS.budget),
    fetch(DEFAULT_CSV_PATHS.fact),
    fetch(DEFAULT_CSV_PATHS.oc),
  ]);

  if (!paramRes.ok || !budgetRes.ok || !factRes.ok || !ocRes.ok) {
    throw new Error('No se pudieron cargar los ficheros CSV de datos del taller.');
  }

  const [parametros, budget, fact, oc] = await Promise.all([
    paramRes.text(),
    budgetRes.text(),
    factRes.text(),
    ocRes.text(),
  ]);

  return {
    dataset: buildWorkshopDataset(parametros, budget, fact, oc),
    rawTexts: { parametros, budget, fact, oc },
  };
}
