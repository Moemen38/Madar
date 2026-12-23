import React, { useMemo } from 'react';
import {
  Plus,
  Truck,
  Building2,
  Handshake,
  Banknote,
  CreditCard,
  Receipt,
  ArrowLeft,
  AlertCircle,
  Database,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { useMadar } from '../../context/MadarContext';
import {
  computeTripFinancials,
  getVehicleComputedStatus,
  isActiveTrip,
} from '../../lib/finance';
import { formatEGP, formatPercent, OWNERSHIP_LABELS, TRIP_STATUS_LABELS } from '../../lib/format';
import { btnPetrolCls, btnPrimaryCls, btnSecondaryCls, KpiCard, StatusTag } from '../ui/Primitives';

export function DashboardView({
  onOpenNewTrip,
  onOpenTripDetail,
}: {
  onOpenNewTrip: () => void;
  onOpenTripDetail: (tripId: string) => void;
}) {
  const { data, notifications, navigateTo, mode, isCloudEmpty, seedCurrentWorkspace } = useMadar();

  const stats = useMemo(() => {
    const activeNonCancelled = data.trips.filter((t) => t.status !== 'cancelled');
    let totalRevenue = 0;
    let totalTripCost = 0;
    let totalReceivables = 0;
    let totalPayables = 0;
    let companyTrips = 0;
    let supplierTrips = 0;

    for (const trip of activeNonCancelled) {
      const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
      totalRevenue += fin.tripRevenue;
      totalTripCost += fin.tripCost;
      if (trip.source === 'company') companyTrips++;
      else supplierTrips++;
    }

    // Account for unlinked bulk settlement payments accurately
    const allNetCollections = data.payments
      .filter((p) => p.direction === 'collection')
      .reduce((s, p) => s + p.amount, 0);
    const allNetSupplierPayments = data.payments
      .filter((p) => p.direction === 'supplier_payment')
      .reduce((s, p) => s + p.amount, 0);
    const totalSupplierPurchase = activeNonCancelled
      .filter((t) => t.source === 'supplier')
      .reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, data.expenses).supplierCost, 0);

    totalReceivables = totalRevenue - allNetCollections;
    totalPayables = totalSupplierPurchase - allNetSupplierPayments;
    const profit = totalRevenue - totalTripCost;
    const marginPct = totalRevenue > 0 ? (profit / totalRevenue) * 100 : null;

    const totalTrips = data.trips.length;
    const inProgressCount = data.trips.filter((t) => isActiveTrip(t.status)).length;
    const deliveredCount = data.trips.filter((t) => t.status === 'delivered').length;

    let vehAvailable = 0;
    let vehBusy = 0;
    let vehMaint = 0;
    for (const v of data.vehicles) {
      const s = getVehicleComputedStatus(v.id, data.trips, data.maintenanceOrders);
      if (s.status === 'available') vehAvailable++;
      else if (s.status === 'busy') vehBusy++;
      else vehMaint++;
    }

    const totalExec = companyTrips + supplierTrips;
    const companySharePct = totalExec > 0 ? (companyTrips / totalExec) * 100 : 0;
    const supplierSharePct = totalExec > 0 ? (supplierTrips / totalExec) * 100 : 0;

    return {
      totalRevenue,
      totalTripCost,
      profit,
      marginPct,
      totalReceivables,
      totalPayables,
      totalTrips,
      inProgressCount,
      deliveredCount,
      vehAvailable,
      vehBusy,
      vehMaint,
      companyTrips,
      supplierTrips,
      companySharePct,
      supplierSharePct,
    };
  }, [data]);

  const latestTrips = useMemo(
    () => [...data.trips].sort((a, b) => (b.tripDate > a.tripDate ? 1 : b.tripNumber.localeCompare(a.tripNumber))).slice(0, 6),
    [data.trips]
  );

  const comparisonData = [
    { name: 'أسطول الشركة', count: stats.companyTrips, color: '#0F1F3D' },
    { name: 'سيارات الموردين', count: stats.supplierTrips, color: '#0F766E' },
  ];

  const followUpBuckets = notifications.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">لوحة التشغيل</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            نظرة تنفيذية موحدة على الإيرادات والتكاليف والرحلات وحالة الأسطول
          </p>
        </div>
        <button type="button" onClick={onOpenNewTrip} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          <span>إضافة رحلة جديدة</span>
        </button>
      </div>

      {/* Empty Cloud Workspace Helper */}
      {mode === 'cloud' && isCloudEmpty && data.trips.length === 0 && (
        <div className="bg-white border border-teal-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-teal-50 text-[#0F766E] shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F1F3D]">مساحة العمل السحابية فارغة حاليًا</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                يمكنك البدء بتسجيل بياناتك مباشرة أو تحميل مجموعة بيانات تجريبية مصرية جاهزة لاختبار جميع الشاشات والتقارير فورًا.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void seedCurrentWorkspace()}
            className={btnPetrolCls}
          >
            تحميل بيانات تجريبية
          </button>
        </div>
      )}

      {/* Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          label="إجمالي الإيرادات"
          value={formatEGP(stats.totalRevenue)}
          subtext="من الرحلات غير الملغاة"
          onClick={() => navigateTo('reports')}
        />
        <KpiCard
          label="إجمالي تكاليف الرحلات"
          value={formatEGP(stats.totalTripCost)}
          subtext="شراء موردين + مصروفات رحلات"
          onClick={() => navigateTo('fuel_expenses')}
        />
        <KpiCard
          label="هامش الربح التشغيلي"
          value={formatEGP(stats.profit)}
          subtext={`النسبة: ${formatPercent(stats.marginPct)}`}
          tone={stats.profit >= 0 ? 'green' : 'red'}
          onClick={() => navigateTo('reports')}
        />
        <KpiCard
          label="مستحقات العملاء"
          value={formatEGP(stats.totalReceivables)}
          subtext="صافي المديونيات المتبقية"
          tone={stats.totalReceivables > 0 ? 'orange' : 'green'}
          onClick={() => navigateTo('customers')}
        />
        <KpiCard
          label="مستحقات الموردين"
          value={formatEGP(stats.totalPayables)}
          subtext="صافي الأرصدة المستحقة للموردين"
          tone={stats.totalPayables > 0 ? 'petrol' : 'green'}
          onClick={() => navigateTo('suppliers')}
        />
      </div>

      {/* Trip & Fleet Counts Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard label="إجمالي الرحلات" value={String(stats.totalTrips)} onClick={() => navigateTo('trips')} />
        <KpiCard label="رحلات جارية" value={String(stats.inProgressCount)} tone="blue" onClick={() => navigateTo('trips')} />
        <KpiCard label="رحلات مسلّمة" value={String(stats.deliveredCount)} tone="green" onClick={() => navigateTo('trips')} />
        <KpiCard label="سيارات متاحة" value={String(stats.vehAvailable)} tone="green" onClick={() => navigateTo('fleet')} />
        <KpiCard label="سيارات مشغولة" value={String(stats.vehBusy)} tone="blue" onClick={() => navigateTo('fleet')} />
        <KpiCard label="تحت الصيانة" value={String(stats.vehMaint)} tone={stats.vehMaint > 0 ? 'orange' : 'default'} onClick={() => navigateTo('maintenance')} />
      </div>

      {/* Quick Shortcuts */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h2 className="text-sm font-bold text-[#0F1F3D] mb-3">عمليات سريعة</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onOpenNewTrip} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            <span>إضافة رحلة</span>
          </button>
          <button type="button" onClick={() => navigateTo('fleet')} className={btnSecondaryCls}>
            <Truck className="w-4 h-4" />
            <span>إضافة سيارة</span>
          </button>
          <button type="button" onClick={() => navigateTo('customers')} className={btnSecondaryCls}>
            <Building2 className="w-4 h-4" />
            <span>إضافة عميل</span>
          </button>
          <button type="button" onClick={() => navigateTo('suppliers')} className={btnSecondaryCls}>
            <Handshake className="w-4 h-4" />
            <span>إضافة مورد</span>
          </button>
          <button type="button" onClick={() => navigateTo('customers')} className={btnSecondaryCls}>
            <Banknote className="w-4 h-4 text-emerald-700" />
            <span>تسجيل تحصيل</span>
          </button>
          <button type="button" onClick={() => navigateTo('suppliers')} className={btnSecondaryCls}>
            <CreditCard className="w-4 h-4 text-[#0F766E]" />
            <span>دفعة لمورد</span>
          </button>
          <button type="button" onClick={() => navigateTo('fuel_expenses')} className={btnSecondaryCls}>
            <Receipt className="w-4 h-4 text-amber-700" />
            <span>تسجيل مصروف</span>
          </button>
        </div>
      </div>

      {/* Split Section: Fleet vs Supplier Comparison & Needs Attention */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#0F1F3D]">أسطول الشركة مقابل الموردين</h2>
            <span className="text-xs text-slate-500">حسب عدد الرحلات</span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 12, right: 16, left: 16, bottom: 4 }}>
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#0F1F3D' }} />
                <YAxis width={36} allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip
                  formatter={(v: unknown) => [`${String(v)} رحلة`, 'العدد']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={68}>
                  {comparisonData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100">
            <div className="text-right">
              <div className="text-xs text-slate-500">مساهمة أسطول الشركة</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">
                {stats.companyTrips} <span className="text-xs font-normal text-slate-500">({formatPercent(stats.companySharePct)})</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">مساهمة سيارات الموردين</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#0F766E] mt-0.5">
                {stats.supplierTrips} <span className="text-xs font-normal text-slate-500">({formatPercent(stats.supplierSharePct)})</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#0F1F3D]">يحتاج متابعتك ({notifications.length})</h2>
            <button
              type="button"
              onClick={() => navigateTo('notifications')}
              className="text-xs font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
            >
              <span>عرض الكل</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          {followUpBuckets.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-emerald-700 font-semibold py-8">
              لا توجد تنبيهات أو متابعات عاجلة حاليًا.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {followUpBuckets.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => navigateTo(n.targetTab, n.searchHint)}
                  className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-3 text-right transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertCircle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        n.severity === 'urgent'
                          ? 'text-red-600'
                          : n.severity === 'warning'
                          ? 'text-amber-600'
                          : 'text-blue-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F1F3D] truncate">{n.title}</div>
                      <div className="text-xs text-slate-500 truncate">{n.description}</div>
                    </div>
                  </div>
                  <StatusTag tone={n.severity === 'urgent' ? 'red' : n.severity === 'warning' ? 'orange' : 'blue'}>
                    {n.severity === 'urgent' ? 'عاجل' : n.severity === 'warning' ? 'تحذير' : 'متابعة'}
                  </StatusTag>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Latest Trips Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#0F1F3D]">أحدث الرحلات</h2>
          <button
            type="button"
            onClick={() => navigateTo('trips')}
            className="text-xs font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
          >
            <span>إدارة جميع الرحلات</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
        {latestTrips.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            لا توجد رحلات مسجلة بعد. ابدأ بإضافة أول رحلة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">رقم الرحلة</th>
                  <th className="py-3 px-4 font-semibold">التاريخ</th>
                  <th className="py-3 px-4 font-semibold">العميل</th>
                  <th className="py-3 px-4 font-semibold">خط السير</th>
                  <th className="py-3 px-4 font-semibold">المصدر</th>
                  <th className="py-3 px-4 font-semibold">الإيراد</th>
                  <th className="py-3 px-4 font-semibold">الربح</th>
                  <th className="py-3 px-4 font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestTrips.map((trip) => {
                  const cust = data.parties.find((p) => p.id === trip.customerId);
                  const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
                  const tone =
                    trip.status === 'delivered'
                      ? 'green'
                      : trip.status === 'cancelled'
                      ? 'red'
                      : trip.status === 'in_transit'
                      ? 'blue'
                      : trip.status === 'loading'
                      ? 'orange'
                      : 'slate';
                  return (
                    <tr
                      key={trip.id}
                      onClick={() => onOpenTripDetail(trip.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F1F3D] whitespace-nowrap">
                        {trip.tripNumber}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {trip.tripDate}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0F1F3D] whitespace-nowrap">
                        {cust?.name ?? '-'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {trip.origin} ← {trip.destination}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {OWNERSHIP_LABELS[trip.source]}
                      </td>
                      <td className="py-3 px-4 tabular-nums font-semibold whitespace-nowrap">
                        {formatEGP(fin.tripRevenue)}
                      </td>
                      <td
                        className={`py-3 px-4 tabular-nums font-semibold whitespace-nowrap ${
                          fin.tripProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatEGP(fin.tripProfit)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusTag tone={tone}>{TRIP_STATUS_LABELS[trip.status]}</StatusTag>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
