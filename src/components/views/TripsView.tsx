import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { computeTripFinancials, getDeliveredTripsMissingDocs } from '../../lib/finance';
import {
  exportRowsToCsv,
  formatEGP,
  formatPercent,
  OWNERSHIP_LABELS,
  TRIP_STATUS_LABELS,
} from '../../lib/format';
import { OwnershipType, TripStatus } from '../../types/madar';
import { btnPrimaryCls, EmptyState, KpiCard, StatusTag, Toolbar } from '../ui/Primitives';

export function TripsView({
  onOpenNewTrip,
  onOpenTripDetail,
}: {
  onOpenNewTrip: () => void;
  onOpenTripDetail: (tripId: string) => void;
}) {
  const { data, navFocusSearch, clearNavFocusSearch } = useMadar();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TripStatus>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | OwnershipType>('all');
  const [onlyMissingDocs, setOnlyMissingDocs] = useState(false);

  useEffect(() => {
    if (navFocusSearch) {
      setSearch(navFocusSearch);
      clearNavFocusSearch();
    }
  }, [navFocusSearch, clearNavFocusSearch]);

  const missingDocIds = useMemo(
    () => new Set(getDeliveredTripsMissingDocs(data.trips, data.invoices, data.documents).map((x) => x.trip.id)),
    [data.trips, data.invoices, data.documents]
  );

  const enriched = useMemo(() => {
    return data.trips
      .map((trip) => {
        const customer = data.parties.find((p) => p.id === trip.customerId);
        const supplier = trip.supplierId ? data.parties.find((p) => p.id === trip.supplierId) : null;
        const vehicle = data.vehicles.find((v) => v.id === trip.vehicleId);
        const driver = data.drivers.find((d) => d.id === trip.driverId);
        const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
        return { trip, customer, supplier, vehicle, driver, fin, missingDocs: missingDocIds.has(trip.id) };
      })
      .filter((row) => {
        if (statusFilter !== 'all' && row.trip.status !== statusFilter) return false;
        if (sourceFilter !== 'all' && row.trip.source !== sourceFilter) return false;
        if (onlyMissingDocs && !row.missingDocs) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const haystack = [
            row.trip.tripNumber,
            row.customer?.name,
            row.supplier?.name,
            row.vehicle?.plateNumber,
            row.driver?.name,
            row.trip.origin,
            row.trip.destination,
            row.trip.cargoType,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.trip.tripDate > a.trip.tripDate ? 1 : b.trip.tripNumber.localeCompare(a.trip.tripNumber)));
  }, [data, statusFilter, sourceFilter, onlyMissingDocs, search, missingDocIds]);

  const handleExport = () => {
    exportRowsToCsv(
      'madar-trips',
      ['رقم الرحلة', 'التاريخ', 'العميل', 'المصدر', 'المورد', 'السيارة', 'السائق', 'خط السير', 'الإيراد', 'التكلفة', 'الربح', 'الهامش %', 'المتبقي عميل', 'الحالة'],
      enriched.map((r) => [
        r.trip.tripNumber,
        r.trip.tripDate,
        r.customer?.name ?? '',
        OWNERSHIP_LABELS[r.trip.source],
        r.supplier?.name ?? '',
        r.vehicle?.plateNumber ?? '',
        r.driver?.name ?? '',
        `${r.trip.origin} ← ${r.trip.destination}`,
        r.fin.tripRevenue,
        r.fin.tripCost,
        r.fin.tripProfit,
        r.fin.profitMarginPct ?? '',
        r.fin.customerReceivable,
        TRIP_STATUS_LABELS[r.trip.status],
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">إدارة الرحلات</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            السجل المركزي الذي يربط العميل والمورد والسيارة والسائق والحركات المالية
          </p>
        </div>
        <button type="button" onClick={onOpenNewTrip} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          <span>إضافة رحلة</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiCard label="الرحلات المعروضة" value={String(enriched.length)} />
        <KpiCard
          label="إجمالي الإيراد"
          value={formatEGP(enriched.filter((r) => r.trip.status !== 'cancelled').reduce((s, r) => s + r.fin.tripRevenue, 0))}
        />
        <KpiCard
          label="إجمالي الربح"
          value={formatEGP(enriched.filter((r) => r.trip.status !== 'cancelled').reduce((s, r) => s + r.fin.tripProfit, 0))}
          tone="green"
        />
        <KpiCard
          label="رحلات مسلّمة ناقصة مستندات"
          value={String(missingDocIds.size)}
          tone={missingDocIds.size > 0 ? 'orange' : 'green'}
        />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث برقم الرحلة، العميل، اللوحة، السائق، أو خط السير..."
        onExportCsv={handleExport}
        onPrint={() => window.print()}
        extra={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | TripStatus)}
              aria-label="تصفية حسب الحالة"
              className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">كل الحالات</option>
              {Object.entries(TRIP_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | OwnershipType)}
              aria-label="تصفية حسب المصدر"
              className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">كل المصادر</option>
              <option value="company">أسطول الشركة</option>
              <option value="supplier">سيارات الموردين</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={onlyMissingDocs}
                onChange={(e) => setOnlyMissingDocs(e.target.checked)}
                className="accent-[#0F766E]"
              />
              <span>ناقصة المستندات فقط</span>
            </label>
          </>
        }
      />

      {enriched.length === 0 ? (
        <EmptyState
          title="لا توجد رحلات مطابقة"
          description="جرّب تغيير الفلاتر أو ابدأ بتسجيل رحلة جديدة في النظام."
          actionLabel="إضافة رحلة"
          onAction={onOpenNewTrip}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">رقم الرحلة</th>
                  <th className="py-3 px-4 font-semibold">التاريخ</th>
                  <th className="py-3 px-4 font-semibold">العميل</th>
                  <th className="py-3 px-4 font-semibold">السيارة / المصدر</th>
                  <th className="py-3 px-4 font-semibold">خط السير</th>
                  <th className="py-3 px-4 font-semibold">الإيراد</th>
                  <th className="py-3 px-4 font-semibold">التكلفة</th>
                  <th className="py-3 px-4 font-semibold">الربح / الهامش</th>
                  <th className="py-3 px-4 font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enriched.map((row) => {
                  const tone =
                    row.trip.status === 'delivered'
                      ? 'green'
                      : row.trip.status === 'cancelled'
                      ? 'red'
                      : row.trip.status === 'in_transit'
                      ? 'blue'
                      : row.trip.status === 'loading'
                      ? 'orange'
                      : 'slate';
                  return (
                    <tr
                      key={row.trip.id}
                      onClick={() => onOpenTripDetail(row.trip.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F1F3D] whitespace-nowrap">
                        <div>{row.trip.tripNumber}</div>
                        {row.missingDocs && (
                          <div className="text-[10px] font-sans font-semibold text-amber-700">ناقصة مستندات</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{row.trip.tripDate}</td>
                      <td className="py-3 px-4 font-medium text-[#0F1F3D] whitespace-nowrap">{row.customer?.name ?? '-'}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-xs font-bold text-[#0F1F3D]">{row.vehicle?.plateNumber ?? '-'}</div>
                        <div className="text-[11px] text-slate-500">
                          {OWNERSHIP_LABELS[row.trip.source]}
                          {row.supplier ? ` · ${row.supplier.name}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {row.trip.origin} ← {row.trip.destination}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatEGP(row.fin.tripRevenue)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatEGP(row.fin.tripCost)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className={`font-bold ${row.fin.tripProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {formatEGP(row.fin.tripProfit)}
                        </div>
                        <div className="text-[11px] text-slate-500">{formatPercent(row.fin.profitMarginPct)}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusTag tone={tone}>{TRIP_STATUS_LABELS[row.trip.status]}</StatusTag>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
