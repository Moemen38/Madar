import {
  AdjustmentDirection,
  BehaviorRating,
  ExpenseCategory,
  MaintenanceStatus,
  OwnershipType,
  TripStatus,
} from '../types/madar';

export const CAIRO_TZ = 'Africa/Cairo';

export function getCairoToday(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date()); // YYYY-MM-DD
}

export function getCairoDateLabel(): string {
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: CAIRO_TZ,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());
}

export function formatCairoDateTime(iso: string | null | undefined): string {
  if (!iso) return 'غير مسجل';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: CAIRO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'غير مسجل';
  return dateStr;
}

export function formatEGP(value: number, showSign = false): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  if (safe < 0) return `\u2066-${formatted}\u2069 ج.م`;
  if (showSign && safe > 0) return `\u2066+${formatted}\u2069 ج.م`;
  return `\u2066${formatted}\u2069 ج.م`;
}

export function formatNumber(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'غير قابل للحساب';
  }
  return `${value.toFixed(2)}%`;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function daysBetween(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00Z`).getTime();
  const e = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return 0;
  return Math.round((e - s) / 86_400_000);
}

export function hoursSince(iso: string | null | undefined, nowMs = Date.now()): number | null {
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return null;
  return Math.max(0, (nowMs - ts) / 3_600_000);
}

export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  planned: 'مخططة',
  loading: 'في التحميل',
  in_transit: 'في الطريق',
  delivered: 'تم التسليم',
  cancelled: 'ملغاة',
};

export const OWNERSHIP_LABELS: Record<OwnershipType, string> = {
  company: 'أسطول الشركة',
  supplier: 'سيارة مورد',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  fuel: 'وقود',
  maintenance: 'صيانة',
  oils: 'زيوت',
  tires: 'إطارات',
  tolls: 'كارتة',
  road_fees: 'رسوم طرق',
  loading_unloading: 'تحميل وتفريغ',
  driver_expenses: 'مصروفات سائق',
  other: 'مصروفات أخرى',
};

export const ADJUSTMENT_DIRECTION_LABELS: Record<AdjustmentDirection, string> = {
  addition: 'إضافة',
  discount: 'خصم',
};

export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatus, string> = {
  open: 'مفتوح',
  completed: 'مكتمل',
};

export const BEHAVIOR_RATING_LABELS: Record<BehaviorRating, string> = {
  insufficient: 'بيانات غير كافية',
  disciplined: 'منضبط',
  occasional_late: 'متأخر أحيانًا',
  defaulted: 'متعثر',
};

export const PAYMENT_METHODS = ['تحويل بنكي', 'نقدي', 'شيك', 'إنستاباي', 'محفظة إلكترونية'];

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]): void {
  const escapeCell = (val: string | number | null | undefined): string => {
    const str = (val === null || val === undefined ? '' : String(val)).replace(/[\u2066-\u2069\u200E\u200F]/g, '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' + // UTF-8 BOM for Arabic Excel compatibility
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
