import React from 'react';
import { X, Download, Printer, Search } from 'lucide-react';

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  size = 'lg',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  children: React.ReactNode;
}) {
  if (!open) return null;
  const maxWidthClass =
    size === 'sm'
      ? 'max-w-md'
      : size === 'md'
      ? 'max-w-xl'
      : size === 'lg'
      ? 'max-w-3xl'
      : size === 'xl'
      ? 'max-w-5xl'
      : 'max-w-6xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091326]/55 backdrop-blur-[2px] p-3 sm:p-6 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[92vh] flex flex-col bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#0F1F3D] truncate">{title}</h2>
            {subtitle && <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`إغلاق ${title}`}
            className="p-2 rounded-lg text-slate-500 hover:text-[#0F1F3D] hover:bg-slate-200/70 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 p-5">{children}</div>
      </div>
    </div>
  );
}

export type BadgeTone = 'green' | 'red' | 'orange' | 'blue' | 'slate' | 'petrol';

export function StatusTag({
  tone,
  children,
}: {
  tone: BadgeTone;
  children: React.ReactNode;
}) {
  const styles: Record<BadgeTone, string> = {
    green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    red: 'bg-red-50 text-red-800 border-red-200',
    orange: 'bg-amber-50 text-amber-800 border-amber-200',
    blue: 'bg-blue-50 text-blue-800 border-blue-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    petrol: 'bg-teal-50 text-[#0F766E] border-teal-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string;
  subtext?: string;
  tone?: 'default' | 'green' | 'red' | 'orange' | 'blue' | 'petrol';
  onClick?: () => void;
}) {
  const valueColors: Record<string, string> = {
    default: 'text-[#0F1F3D]',
    green: 'text-emerald-700',
    red: 'text-red-700',
    orange: 'text-amber-700',
    blue: 'text-blue-700',
    petrol: 'text-[#0F766E]',
  };
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`bg-white rounded-xl border border-slate-200 p-4 text-right transition-all ${
        onClick ? 'hover:border-[#0F766E] hover:shadow-sm cursor-pointer w-full' : ''
      }`}
    >
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`text-xl font-bold mt-1.5 tabular-nums ${valueColors[tone]}`}>
        {value}
      </div>
      {subtext && <div className="text-xs text-slate-500 mt-1">{subtext}</div>}
    </Wrapper>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
      <h3 className="text-base font-bold text-[#0F1F3D]">{title}</h3>
      <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0F1F3D] text-white hover:bg-[#172E59] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Toolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'بحث...',
  onExportCsv,
  onPrint,
  extra,
}: {
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  onExportCsv?: () => void;
  onPrint?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 no-print">
      {onSearchChange !== undefined && (
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchValue ?? ''}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full pr-9 pl-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
          />
        </div>
      )}
      {extra}
      {onExportCsv && (
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1F3D] bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>تصدير CSV</span>
        </button>
      )}
      {onPrint && (
        <button
          type="button"
          onClick={onPrint}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1F3D] bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Printer className="w-4 h-4" />
          <span>طباعة / PDF</span>
        </button>
      )}
    </div>
  );
}

export function Field({
  label,
  required,
  hint,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-[#0F1F3D] flex items-center gap-1">
        {label}
        {required && <span className="text-red-600">*</span>}
      </span>
      {children}
      {hint && !error && <span className="block text-[11px] text-slate-500">{hint}</span>}
      {error && <span className="block text-[11px] font-semibold text-red-600">{error}</span>}
    </label>
  );
}

export const inputCls =
  'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-[#0F1F3D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E] disabled:bg-slate-100 disabled:text-slate-500';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F1F3D] text-white hover:bg-[#172E59] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnPetrolCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F766E] text-white hover:bg-[#0B5D56] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-white text-[#0F1F3D] border border-slate-300 hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnDangerCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0';
