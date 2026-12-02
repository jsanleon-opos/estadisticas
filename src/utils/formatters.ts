export const MONTH_NAMES_FULL = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const MONTH_NAMES_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export function formatCurrency(value: number, compact = false): string {
  if (!Number.isFinite(value)) return '—';
  if (compact) {
    const abs = Math.abs(value);
    if (abs >= 1_000_000) {
      return `${(value / 1_000_000).toLocaleString('es-ES', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} M€`;
    }
    if (abs >= 10_000) {
      return `${(value / 1_000).toLocaleString('es-ES', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })} k€`;
    }
  }
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCurrencyExact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatHours(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} h`;
}

export function formatNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPercent(value: number | null, showSign = false, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = showSign && value > 0 ? '+' : '';
  return `${sign}${value.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function formatDateEs(date: Date | null): string {
  if (!date) return '—';
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const ESTADO_LABELS: Record<string, { label: string; group: 'activo' | 'espera' | 'bloqueado' | 'pendiente' }> = {
  S: { label: 'Sin iniciar', group: 'pendiente' },
  E: { label: 'En curso', group: 'activo' },
  V: { label: 'Validada / Lista', group: 'activo' },
  P: { label: 'Pendiente', group: 'espera' },
  PTE: { label: 'Pendiente cierre', group: 'bloqueado' },
  PM: { label: 'Pend. material', group: 'bloqueado' },
  AU: { label: 'Pend. autorización', group: 'bloqueado' },
  ECT: { label: 'Control técnico', group: 'espera' },
  EIP: { label: 'En peritación', group: 'espera' },
  PS: { label: 'Pend. seguro', group: 'espera' },
  TT: { label: 'Trabajos terceros', group: 'espera' },
  TP: { label: 'Terminada pend.', group: 'activo' },
  '01': { label: 'En reparación (01)', group: 'activo' },
  '03': { label: 'En pintura (03)', group: 'activo' },
  '04': { label: 'Montaje / acabado (04)', group: 'activo' },
  '05': { label: 'Control / espera (05)', group: 'espera' },
  '05C': { label: 'Espera carrocería (05C)', group: 'espera' },
  '06': { label: 'Lista entrega (06)', group: 'activo' },
  CERRADA: { label: 'Cerrada / Facturada', group: 'activo' },
};

export const EDITABLE_ESTADO_CODES = Object.keys(ESTADO_LABELS);

export function getEstadoMeta(code: string): { label: string; group: 'activo' | 'espera' | 'bloqueado' | 'pendiente' } {
  const clean = (code || '').trim().toUpperCase();
  if (ESTADO_LABELS[clean]) return ESTADO_LABELS[clean];
  return { label: clean || 'Sin estado', group: 'pendiente' };
}
