import React, { useMemo, useState } from 'react';
import { useMadar } from '../../context/MadarContext';
import { exportRowsToCsv, formatCairoDateTime } from '../../lib/format';
import { EmptyState, Toolbar } from '../ui/Primitives';

export function AuditLogView() {
  const { data } = useMadar();
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('all');

  const logs = useMemo(() => {
    return data.auditLogs.filter((l) => {
      if (entityFilter !== 'all' && l.entityType !== entityFilter) return false;
      if (search.trim()) {
        const text = `${l.action} ${l.entityLabel} ${l.actorName} ${l.reason}`.toLowerCase();
        if (!text.includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [data.auditLogs, entityFilter, search]);

  return (
    <div className="space-y-5">
      <div className="no-print">
        <h1 className="text-2xl font-bold text-[#0F1F3D]">سجل التعديلات</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          توثيق كامل لتاريخ العملية ونوعها ومنفذها والسجل المتأثر وسبب التعديل والقيم قبل وبعد
        </p>
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث بالعملية أو السجل أو المنفذ أو السبب..."
        onExportCsv={() =>
          exportRowsToCsv(
            'madar-audit-log',
            ['التاريخ والوقت', 'العملية', 'النوع', 'السجل', 'المنفذ', 'السبب', 'قبل', 'بعد'],
            logs.map((l) => [
              formatCairoDateTime(l.timestamp),
              l.action,
              l.entityType,
              l.entityLabel,
              l.actorName,
              l.reason,
              l.previousValue ? JSON.stringify(l.previousValue) : '',
              l.newValue ? JSON.stringify(l.newValue) : '',
            ])
          )
        }
        onPrint={() => window.print()}
        extra={
          <select value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)} className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg">
            <option value="all">كل الأنواع</option>
            <option value="trip">الرحلات</option>
            <option value="payment">التحصيلات والمدفوعات</option>
            <option value="expense">المصروفات</option>
            <option value="adjustment">الإضافات والخصومات</option>
            <option value="invoice">الفواتير</option>
            <option value="bulkSettlement">التسويات الجماعية</option>
            <option value="vehicle">الأسطول</option>
            <option value="vehiclePartners">نسب الشركاء</option>
            <option value="party">العملاء والموردون</option>
            <option value="driver">السائقون</option>
            <option value="advance">العهد</option>
            <option value="maintenance">الصيانة</option>
            <option value="document">المستندات</option>
            <option value="settings">الإعدادات</option>
          </select>
        }
      />

      {logs.length === 0 ? (
        <EmptyState title="لا توجد سجلات مطابقة" description="سيظهر هنا أي تعديل أو قيد عكسي أو إصدار فاتورة." />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">التاريخ والوقت (القاهرة)</th>
                  <th className="py-3 px-4 font-semibold">العملية</th>
                  <th className="py-3 px-4 font-semibold">السجل المتأثر</th>
                  <th className="py-3 px-4 font-semibold">المنفذ</th>
                  <th className="py-3 px-4 font-semibold">السبب</th>
                  <th className="py-3 px-4 font-semibold">القيم قبل / بعد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 align-top">
                    <td className="py-3 px-4 whitespace-nowrap text-slate-600">{formatCairoDateTime(l.timestamp)}</td>
                    <td className="py-3 px-4 font-bold text-[#0F1F3D] whitespace-nowrap">{l.action}</td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">{l.entityLabel}</td>
                    <td className="py-3 px-4 whitespace-nowrap">{l.actorName}</td>
                    <td className="py-3 px-4 text-slate-700 min-w-[160px]">{l.reason}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 max-w-xs break-words">
                      {l.previousValue && <div>قبل: {JSON.stringify(l.previousValue)}</div>}
                      {l.newValue && <div className="text-[#0F766E]">بعد: {JSON.stringify(l.newValue)}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
