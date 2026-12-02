export type SeccionType = 'Mecánica' | 'Carrocería';
export type CargoType = 'Cliente' | 'Garantía' | 'Interno';

export interface CanalParam {
  codigo: string;
  cargo: CargoType;
  seccion: SeccionType;
}

export interface OperarioParam {
  codigo: string;
  nombre: string;
  seccion: SeccionType;
  productivo: number;
  horasTeoricas: number;
  horasReales: number;
}

export interface CentroParam {
  taller: string;
  centro: string;
}

export interface ParametrosData {
  canales: CanalParam[];
  operarios: OperarioParam[];
  centros: CentroParam[];
  centroMap: Record<string, string>;
}

export interface BudgetRecord {
  taller: string;
  year: number;
  month: number; // 1-12
  seccion: SeccionType;
  cargo: CargoType;
  horasFacturadas: number;
  facturacionMo: number;
  facturacionRecambios: number;
  facturacionTotal: number;
}

export interface FactRecord {
  taller: string;
  year: number;
  month: number; // 1-12
  seccion: SeccionType;
  cargo: CargoType;
  tipoOr: string;
  tiempoFacturado: number;
  tiempoInvertido: number;
  diferenciaFact: number;
  manoObra: number;
  costoMo: number;
  recambios: number;
  costoRecambios: number;
  totalFacturado: number;
}

export interface OcRawRow {
  taller: string;
  fecUlt: Date | null;
  fecUltStr: string;
  referencia: string;
  fecAper: Date | null;
  fecAperStr: string;
  fecEntr: Date | null;
  fecEntrStr: string;
  matricula: string;
  estado: string;
  tipo: string;
  tipoNumero: string;
  ctaCarg: string;
  cliente: string;
  operar: string;
  inver: number;
  recamb: number;
  dias: number;
  recep: string;
  recepcionista: string;
  fecEntr2: Date | null;
  cargo: CargoType;
  seccion: SeccionType;
  diasUltimoFichaje: number;
  observaciones: string;
}

export type OcClosureBucket = 'en_mes' | 'bloqueada' | 'mes_siguiente';

export type WarrantyAlertStatus = 'none' | 'en_plazo' | 'proxima' | 'caducada';

export interface OcRecordOverride {
  estado?: string;
  fecEntrStr?: string;
  observaciones?: string;
  cargo?: CargoType;
  seccion?: SeccionType;
  updatedAt: string;
}

export interface UniqueOrRecord {
  key: string;
  taller: string;
  referencia: string;
  matricula: string;
  cliente: string;
  estado: string;
  originalEstado: string;
  tipo: string;
  tipoNumero: string;
  cargo: CargoType;
  seccion: SeccionType;
  recep: string;
  recepcionista: string;
  fecAper: Date | null;
  fecAperStr: string;
  fecEntr: Date | null;
  fecEntrStr: string;
  fecUlt: Date | null;
  fecUltStr: string;
  dias: number;
  diasUltimoFichaje: number;
  horasInvertidas: number;
  recambios: number;
  rawRecambiosSum: number;
  duplicatedRecambiosIgnored: number;
  valorMoEstimado: number;
  valorTotalEstimado: number;
  operarios: string[];
  lineCount: number;
  observaciones: string;
  closureBucket: OcClosureBucket;
  warrantyAlert: WarrantyAlertStatus;
  warrantyDaysRemaining: number | null;
  isEdited: boolean;
}

export interface WorkshopDataset {
  parametros: ParametrosData;
  budget: BudgetRecord[];
  fact: FactRecord[];
  ocRaw: OcRawRow[];
  ocCutoffDate: Date;
  availableYears: number[];
  latestClosedPeriod: { year: number; month: number };
  latestDataPeriod: { year: number; month: number };
}

export interface GlobalFilters {
  year: number;
  month: number; // 1-12
  periodMode: 'mensual' | 'ytd' | 'anual';
  taller: string; // 'ALL' or '201' | '202' | '210'
  seccion: 'ALL' | SeccionType;
  cargo: 'ALL' | CargoType;
  estado: string; // 'ALL' or OC status code (e.g. 'S', 'E', 'AU', 'PM', ...)
}

export interface KpiSummary {
  facturacionTotal: number;
  manoObra: number;
  recambios: number;
  costoRecambios: number;
  margenRecambios: number;
  margenRecambiosPct: number;
  horasFacturadas: number;
  horasInvertidas: number;
  diferenciaHoras: number;
  eficienciaPct: number; // horasFacturadas / horasInvertidas * 100
  tarifaMediaMo: number; // manoObra / horasFacturadas
  ratioRecambiosMo: number; // recambios / manoObra
  budgetTotal: number;
  budgetMo: number;
  budgetRecambios: number;
  budgetHoras: number;
  cumplimientoTotalPct: number | null;
  cumplimientoMoPct: number | null;
  cumplimientoRecambiosPct: number | null;
  cumplimientoHorasPct: number | null;
  prevYearTotal: number;
  prevYearMo: number;
  prevYearRecambios: number;
  prevYearHoras: number;
  yoyTotalPct: number | null;
  yoyMoPct: number | null;
  yoyRecambiosPct: number | null;
  yoyHorasPct: number | null;
}

export type DataSourceType = 'fact' | 'oc' | 'budget' | 'parametros';

export type FactMergeMode = 'month_center' | 'month_all_centers' | 'replace_all';

export interface UploadHistoryEntry {
  id: string;
  timestamp: string;
  source: DataSourceType;
  fileName: string;
  policyLabel: string;
  rowCount: number;
  periodsLabel: string;
  summaryText: string;
}

export interface FactPeriodImpact {
  year: number;
  month: number;
  talleres: string[];
  incomingRows: number;
  incomingTotal: number;
  incomingHoras: number;
  previousRows: number;
  previousTotal: number;
  status: 'update' | 'new';
}

export interface FactMergePreview {
  mode: FactMergeMode;
  incomingRowCount: number;
  replacedRowCount: number;
  preservedRowCount: number;
  resultingRowCount: number;
  periods: FactPeriodImpact[];
  incomingTotalEur: number;
  incomingHoras: number;
}

export type ActiveTab =
  | 'datos'
  | 'resumen'
  | 'facturacion'
  | 'interanual'
  | 'prevision'
  | 'obra_en_curso';

