import React, { useMemo, useState } from 'react';
import { useMadar } from '../../context/MadarContext';
import {
  computeDriverAdvanceBalance,
  computeInvoiceRemaining,
  computeSupplierBalance,
  computeTripFinancials,
  getDeliveredTripsMissingDocs,
} from '../../lib/finance';
import {
  daysBetween,
  EXPENSE_CATEGORY_LABELS,
  exportRowsToCsv,
  formatEGP,
  formatNumber,
  formatPercent,
  OWNERSHIP_LABELS,
  round2,
  TRIP_STATUS_LABELS,
} from '../../lib/format';
import { OwnershipType, TripStatus } from '../../types/madar';
import { StatusTag, Toolbar } from '../ui/Primitives';

const REPORT_DEFS = [
  { id: 1, title: '١. هامش الرحلات', basis: 'الرحلات غير الملغاة حسب تاريخ الرحلة — بالجنيه المصري' },
  { id: 2, title: '٢. أداء العملاء', basis: 'عدد الرحلات والإيرادات والتكاليف والربحية لكل عميل' },
  { id: 3, title: '٣. أعمار المستحقات', basis: 'المبالغ الحالية والمتأخرة مصنفة حسب مدة التأخير وتاريخ الاستحقاق' },
  { id: 4, title: '٤. مستحقات الموردين', basis: 'المشتريات والمدفوعات الصافية والأرصدة المتبقية لكل مورد' },
  { id: 5, title: '٥. أداء السيارات', basis: 'الرحلات والإيرادات والتكاليف والمصروفات المستقلة وربحية كل سيارة' },
  { id: 6, title: '٦. خطوط السير', basis: 'مقارنة ربحية مسارات التحميل والتفريغ' },
  { id: 7, title: '٧. أسطول الشركة والموردون', basis: 'مقارنة حجم التشغيل والنتائج المالية بين المصدرين' },
  { id: 8, title: '٨. متابعة التشغيل', basis: 'حالات الرحلات وتقدم التنفيذ وتاريخ آخر تحديث' },
  { id: 9, title: '٩. الصيانة والوقود', basis: 'المصروفات وكميات الوقود وتكاليف التشغيل خلال الفترة' },
  { id: 10, title: '١٠. العهد والمستندات', basis: 'أرصدة عهد السائقين والرحلات المسلّمة ناقصة المستندات' },
  { id: 11, title: '١١. حركة النقدية', basis: 'التحصيلات والمدفوعات والحركات النقدية الصافية والقيود العكسية' },
  { id: 12, title: '١٢. نتيجة التشغيل الشهرية', basis: 'الإيرادات والتكاليف ونتيجة التشغيل مجمّعة حسب الشهر' },
];

export function ReportsView({ onOpenTripDetail }: { onOpenTripDetail: (tripId: string) => void }) {
  const { data, today } = useMadar();
  const [activeReport, setActiveReport] = useState<number>(1);
  const [startDate, setStartDate] = useState(`${today.slice(0, 4)}-01-01`);
  const [endDate, setEndDate] = useState(today);
  const [customerId, setCustomerId] = useState('all');
  const [supplierId, setSupplierId] = useState('all');
  const [vehicleId, setVehicleId] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | OwnershipType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TripStatus>('all');

  const filteredTrips = useMemo(() => {
    return data.trips.filter((t) => {
      if (startDate && t.tripDate < startDate) return false;
      if (endDate && t.tripDate > endDate) return false;
      if (customerId !== 'all' && t.customerId !== customerId) return false;
      if (supplierId !== 'all' && t.supplierId !== supplierId) return false;
      if (vehicleId !== 'all' && t.vehicleId !== vehicleId) return false;
      if (sourceFilter !== 'all' && t.source !== sourceFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      return true;
    });
  }, [data.trips, startDate, endDate, customerId, supplierId, vehicleId, sourceFilter, statusFilter]);

  const nonCancelledTrips = filteredTrips.filter((t) => t.status !== 'cancelled');
  const reportDef = REPORT_DEFS.find((r) => r.id === activeReport)!;

  const builtTable = useMemo((): {
    headers: string[];
    rows: (string | number)[][];
    tripIds?: string[];
  } => {
    switch (activeReport) {
      case 1:
        return {
          headers: ['رقم الرحلة', 'التاريخ', 'العميل', 'الإيراد', 'التكلفة', 'الربح', 'الهامش %'],
          rows: nonCancelledTrips.map((t) => {
            const f = computeTripFinancials(t, data.adjustments, data.payments, data.expenses);
            return [t.tripNumber, t.tripDate, data.parties.find((p) => p.id === t.customerId)?.name ?? '-', f.tripRevenue, f.tripCost, f.tripProfit, f.profitMarginPct ?? 'غير قابل للحساب'];
          }),
          tripIds: nonCancelledTrips.map((t) => t.id),
        };
      case 2:
        return {
          headers: ['العميل', 'عدد الرحلات', 'الإيرادات', 'التكاليف', 'الربح', 'الهامش %'],
          rows: data.parties
            .filter((p) => p.type === 'customer' && (customerId === 'all' || p.id === customerId))
            .map((c) => {
              const ct = nonCancelledTrips.filter((t) => t.customerId === c.id);
              const rev = ct.reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, data.expenses).tripRevenue, 0);
              const cost = ct.reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, data.expenses).tripCost, 0);
              const prof = round2(rev - cost);
              return [c.name, ct.length, round2(rev), round2(cost), prof, rev > 0 ? round2((prof / rev) * 100) : 'غير قابل للحساب'];
            }),
        };
      case 3: {
        const invRows = data.invoices
          .filter((i) => i.type === 'sales' && i.status === 'active')
          .map((i) => {
            const rem = computeInvoiceRemaining(i, data.payments);
            const lateDays = Math.max(0, daysBetween(i.dueDate, today));
            const bucket = rem <= 0.01 ? 'مسددة' : lateDays === 0 ? 'حالية (غير متأخرة)' : lateDays <= 30 ? '1 - 30 يوم' : lateDays <= 60 ? '31 - 60 يوم' : 'أكثر من 60 يوم';
            return [i.invoiceNumber, i.partyNameSnapshot, i.dueDate, rem, lateDays, bucket];
          });
        return {
          headers: ['رقم الفاتورة', 'العميل', 'تاريخ الاستحقاق', 'المتبقي', 'أيام التأخير', 'الشريحة'],
          rows: invRows,
        };
      }
      case 4:
        return {
          headers: ['المورد', 'الرحلات', 'إجمالي الشراء', 'صافي المدفوع', 'الرصيد المتبقي'],
          rows: data.parties
            .filter((p) => p.type === 'supplier' && (supplierId === 'all' || p.id === supplierId))
            .map((s) => {
              const st = nonCancelledTrips.filter((t) => t.source === 'supplier' && t.supplierId === s.id);
              const purchase = st.reduce((sum, t) => sum + computeTripFinancials(t, data.adjustments, data.payments, []).supplierCost, 0);
              const paid = data.payments.filter((p) => p.direction === 'supplier_payment' && p.partyId === s.id).reduce((sum, p) => sum + p.amount, 0);
              const bal = computeSupplierBalance(s.id, data.trips, data.adjustments, data.payments);
              return [s.name, st.length, round2(purchase), round2(paid), bal];
            }),
        };
      case 5:
        return {
          headers: ['السيارة', 'المصدر', 'الرحلات', 'الإيراد', 'تكاليف الرحلات', 'مصروفات مستقلة', 'الربح التشغيلي'],
          rows: data.vehicles
            .filter((v) => vehicleId === 'all' || v.id === vehicleId)
            .map((v) => {
              const vt = nonCancelledTrips.filter((t) => t.vehicleId === v.id);
              const rev = vt.reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, data.expenses).tripRevenue, 0);
              const tCost = vt.reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, data.expenses).tripCost, 0);
              const indExp = data.expenses
                .filter((e) => e.vehicleId === v.id && !e.tripId && (!startDate || e.date >= startDate) && (!endDate || e.date <= endDate))
                .reduce((s, e) => s + e.amount, 0);
              return [v.plateNumber, OWNERSHIP_LABELS[v.ownershipType], vt.length, round2(rev), round2(tCost), round2(indExp), round2(rev - tCost - indExp)];
            }),
        };
      case 6: {
        const routeMap = new Map<string, { count: number; rev: number; cost: number }>();
        for (const t of nonCancelledTrips) {
          const key = `${t.origin} ← ${t.destination}`;
          const f = computeTripFinancials(t, data.adjustments, data.payments, data.expenses);
          const cur = routeMap.get(key) ?? { count: 0, rev: 0, cost: 0 };
          routeMap.set(key, { count: cur.count + 1, rev: cur.rev + f.tripRevenue, cost: cur.cost + f.tripCost });
        }
        return {
          headers: ['خط السير', 'عدد الرحلات', 'الإيرادات', 'التكاليف', 'الربح', 'الهامش %'],
          rows: Array.from(routeMap.entries()).map(([route, v]) => {
            const prof = round2(v.rev - v.cost);
            return [route, v.count, round2(v.rev), round2(v.cost), prof, v.rev > 0 ? round2((prof / v.rev) * 100) : 'غير قابل للحساب'];
          }),
        };
      }
      case 7: {
        const summarize = (src: OwnershipType) => {
          const ts = nonCancelledTrips.filter((t) => t.source === src);
          const rev = ts.reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, data.expenses).tripRevenue, 0);
          const cost = ts.reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, data.expenses).tripCost, 0);
          const prof = round2(rev - cost);
          return [OWNERSHIP_LABELS[src], ts.length, round2(rev), round2(cost), prof, rev > 0 ? round2((prof / rev) * 100) : 'غير قابل للحساب'];
        };
        return {
          headers: ['مصدر التنفيذ', 'عدد الرحلات', 'الإيرادات', 'التكاليف', 'الربح', 'الهامش %'],
          rows: [summarize('company'), summarize('supplier')],
        };
      }
      case 8:
        return {
          headers: ['رقم الرحلة', 'التاريخ', 'خط السير', 'السيارة', 'السائق', 'الحالة'],
          rows: filteredTrips.map((t) => [
            t.tripNumber,
            t.tripDate,
            `${t.origin} ← ${t.destination}`,
            data.vehicles.find((v) => v.id === t.vehicleId)?.plateNumber ?? '-',
            data.drivers.find((d) => d.id === t.driverId)?.name ?? '-',
            TRIP_STATUS_LABELS[t.status],
          ]),
          tripIds: filteredTrips.map((t) => t.id),
        };
      case 9: {
        const exps = data.expenses.filter((e) => {
          if (startDate && e.date < startDate) return false;
          if (endDate && e.date > endDate) return false;
          if (vehicleId !== 'all' && e.vehicleId !== vehicleId) return false;
          return true;
        });
        return {
          headers: ['التاريخ', 'الفئة', 'السيارة', 'المبلغ', 'لترات الوقود', 'ملاحظات'],
          rows: exps.map((e) => [
            e.date,
            EXPENSE_CATEGORY_LABELS[e.category],
            data.vehicles.find((v) => v.id === e.vehicleId)?.plateNumber ?? 'غير مربوط',
            e.amount,
            e.fuelLiters ?? 0,
            e.notes,
          ]),
        };
      }
      case 10: {
        const missing = getDeliveredTripsMissingDocs(data.trips, data.invoices, data.documents);
        const drvRows = data.drivers.map((d) => ['عهدة سائق', d.name, formatEGP(computeDriverAdvanceBalance(d.id, data.advances)), 'رصيد حالي']);
        const docRows = missing.map((m) => [
          'مستندات ناقصة',
          m.trip.tripNumber,
          `${m.missingInvoice ? 'فاتورة بيع ' : ''}${m.missingPod ? 'إثبات تسليم' : ''}`.trim(),
          m.trip.actualDeliveryDate || m.trip.tripDate,
        ]);
        return {
          headers: ['القسم', 'الاسم / الرقم', 'القيمة / النواقص', 'التاريخ / الوصف'],
          rows: [...drvRows, ...docRows],
        };
      }
      case 11: {
        const pays = data.payments.filter((p) => {
          if (startDate && p.date < startDate) return false;
          if (endDate && p.date > endDate) return false;
          return true;
        });
        return {
          headers: ['التاريخ', 'الاتجاه', 'الطرف', 'المبلغ', 'الطريقة', 'المرجع'],
          rows: pays.map((p) => [
            p.date,
            p.isReversal ? 'قيد عكسي' : p.direction === 'collection' ? 'تحصيل عميل' : 'دفعة مورد',
            data.parties.find((x) => x.id === p.partyId)?.name ?? '-',
            p.amount,
            p.method,
            p.reference || p.notes,
          ]),
        };
      }
      case 12:
      default: {
        const map = new Map<string, { trips: number; rev: number; cost: number }>();
        for (const t of nonCancelledTrips) {
          const month = t.tripDate.slice(0, 7);
          const f = computeTripFinancials(t, data.adjustments, data.payments, data.expenses);
          const cur = map.get(month) ?? { trips: 0, rev: 0, cost: 0 };
          map.set(month, { trips: cur.trips + 1, rev: cur.rev + f.tripRevenue, cost: cur.cost + f.tripCost });
        }
        return {
          headers: ['الشهر', 'الرحلات', 'الإيرادات', 'التكاليف', 'نتيجة التشغيل', 'الهامش %'],
          rows: Array.from(map.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([m, v]) => {
              const prof = round2(v.rev - v.cost);
              return [m, v.trips, round2(v.rev), round2(v.cost), prof, v.rev > 0 ? round2((prof / v.rev) * 100) : 'غير قابل للحساب'];
            }),
        };
      }
    }
  }, [activeReport, nonCancelledTrips, filteredTrips, data, customerId, supplierId, vehicleId, startDate, endDate, today]);

  const formatCell = (val: string | number, header: string) => {
    if (typeof val === 'number') {
      if (['الإيراد', 'الإيرادات', 'التكلفة', 'التكاليف', 'تكاليف الرحلات', 'مصروفات مستقلة', 'الربح', 'الربح التشغيلي', 'نتيجة التشغيل', 'المتبقي', 'إجمالي الشراء', 'صافي المدفوع', 'الرصيد المتبقي', 'المبلغ'].includes(header)) {
        return <span className={`tabular-nums font-semibold ${val < 0 ? 'text-red-700' : ''}`}>{formatEGP(val)}</span>;
      }
      if (header.includes('%')) return <span className="font-mono tabular-nums">{formatPercent(val)}</span>;
      return <span className="font-mono tabular-nums">{formatNumber(val, val % 1 === 0 ? 0 : 1)}</span>;
    }
    return val;
  };

  return (
    <div className="space-y-5">
      <div className="no-print">
        <h1 className="text-2xl font-bold text-[#0F1F3D]">مركز التقارير (١٢ تقريرًا مركزيًا)</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          تقرير الائتمان وسلوك السداد في قسم العملاء · تقرير ربحية السيارات وأنصبة الشركاء في قسم رأس المال
        </p>
      </div>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 no-print">
        {REPORT_DEFS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setActiveReport(r.id)}
            className={`px-3 py-2.5 text-xs font-semibold rounded-lg border text-right transition-colors ${
              activeReport === r.id
                ? 'bg-[#0F1F3D] text-white border-[#0F1F3D]'
                : 'bg-white text-[#0F1F3D] border-slate-200 hover:border-[#0F766E]'
            }`}
          >
            {r.title}
          </button>
        ))}
      </div>

      {/* Filters + Export */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 no-print">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="من تاريخ" className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} aria-label="إلى تاريخ" className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg" />
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg">
            <option value="all">كل العملاء</option>
            {data.parties.filter((p) => p.type === 'customer').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg">
            <option value="all">كل الموردين</option>
            {data.parties.filter((p) => p.type === 'supplier').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg">
            <option value="all">كل السيارات</option>
            {data.vehicles.map((v) => <option key={v.id} value={v.id}>{v.plateNumber}</option>)}
          </select>
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as 'all' | OwnershipType)} className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg">
            <option value="all">كل المصادر</option>
            <option value="company">أسطول الشركة</option>
            <option value="supplier">موردون</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | TripStatus)} className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg">
            <option value="all">كل الحالات</option>
            {Object.entries(TRIP_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <Toolbar
          onExportCsv={() => exportRowsToCsv(`madar-report-${activeReport}`, builtTable.headers, builtTable.rows)}
          onPrint={() => window.print()}
        />
      </div>

      {/* Report Output */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0F1F3D]">{reportDef.title}</h2>
            <StatusTag tone="petrol">الفترة: {startDate} إلى {endDate}</StatusTag>
          </div>
          <p className="text-xs text-slate-500 mt-1">أساس الحساب: {reportDef.basis}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                {builtTable.headers.map((h) => (
                  <th key={h} className="py-3 px-4 font-semibold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {builtTable.rows.length === 0 ? (
                <tr>
                  <td colSpan={builtTable.headers.length} className="py-10 text-center text-sm text-slate-500">
                    لا توجد بيانات مطابقة لفلاتر هذا التقرير.
                  </td>
                </tr>
              ) : (
                builtTable.rows.map((row, idx) => {
                  const linkedTripId = builtTable.tripIds?.[idx];
                  return (
                    <tr
                      key={idx}
                      onClick={linkedTripId ? () => onOpenTripDetail(linkedTripId) : undefined}
                      className={linkedTripId ? 'hover:bg-slate-50 cursor-pointer' : ''}
                    >
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="py-3 px-4 whitespace-nowrap text-xs">
                          {formatCell(cell, builtTable.headers[cIdx])}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
