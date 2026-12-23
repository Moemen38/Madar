import React, { useEffect, useMemo, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { exportRowsToCsv, formatEGP, formatNumber, MAINTENANCE_STATUS_LABELS } from '../../lib/format';
import { MaintenanceOrder, MaintenanceStatus } from '../../types/madar';
import { btnPetrolCls, btnPrimaryCls, btnSecondaryCls, EmptyState, Field, inputCls, KpiCard, Modal, StatusTag, Toolbar } from '../ui/Primitives';

export function MaintenanceView() {
  const { data, today, createMaintenanceOrder, completeMaintenanceOrder, navFocusSearch, clearNavFocusSearch } = useMadar();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MaintenanceStatus>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [closingOrder, setClosingOrder] = useState<MaintenanceOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [vehicleId, setVehicleId] = useState('');
  const [maintenanceType, setMaintenanceType] = useState('');
  const [dueDate, setDueDate] = useState(today);
  const [targetOdometerKm, setTargetOdometerKm] = useState('0');
  const [workshopName, setWorkshopName] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('0');
  const [notes, setNotes] = useState('');

  const [actualCost, setActualCost] = useState('');
  const [closeDate, setCloseDate] = useState(today);
  const [closeOdo, setCloseOdo] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  useEffect(() => {
    if (navFocusSearch) {
      setSearch(navFocusSearch);
      clearNavFocusSearch();
    }
  }, [navFocusSearch, clearNavFocusSearch]);

  const rows = useMemo(() => {
    return data.maintenanceOrders
      .map((m) => ({ order: m, vehicle: data.vehicles.find((v) => v.id === m.vehicleId) }))
      .filter((r) => {
        if (statusFilter !== 'all' && r.order.status !== statusFilter) return false;
        if (search.trim()) {
          const text = `${r.order.orderNumber} ${r.order.maintenanceType} ${r.order.workshopName} ${r.vehicle?.plateNumber ?? ''}`.toLowerCase();
          if (!text.includes(search.trim().toLowerCase())) return false;
        }
        return true;
      });
  }, [data, statusFilter, search]);

  const openCount = data.maintenanceOrders.filter((m) => m.status === 'open').length;
  const completedCount = data.maintenanceOrders.filter((m) => m.status === 'completed').length;
  const totalCost = data.maintenanceOrders.reduce((s, m) => s + (m.actualCost ?? 0), 0);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = createMaintenanceOrder({
      vehicleId,
      maintenanceType,
      dueDate,
      targetOdometerKm: parseFloat(targetOdometerKm) || 0,
      workshopName,
      estimatedCost: parseFloat(estimatedCost) || 0,
      notes,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setAddOpen(false);
    setMaintenanceType('');
    setWorkshopName('');
    setNotes('');
  };

  const handleCloseOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingOrder) return;
    setError(null);
    const res = completeMaintenanceOrder(
      closingOrder.id,
      closingOrder.version,
      parseFloat(actualCost) || 0,
      closeDate,
      parseFloat(closeOdo) || null,
      closeNotes
    );
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setClosingOrder(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">إدارة الصيانة</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            تمنع أوامر الصيانة المفتوحة تخصيص السيارة للرحلات، وتُسجَّل التكلفة الفعلية كمصروف مباشر على السيارة
          </p>
        </div>
        <button type="button" onClick={() => { setError(null); setAddOpen(true); }} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          <span>فتح أمر صيانة</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard label="أوامر صيانة مفتوحة" value={String(openCount)} tone={openCount > 0 ? 'orange' : 'green'} />
        <KpiCard label="أوامر مكتملة" value={String(completedCount)} tone="green" />
        <KpiCard label="إجمالي تكلفة الصيانة المنفذة" value={formatEGP(totalCost)} />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث برقم الأمر أو اللوحة أو الورشة..."
        onExportCsv={() =>
          exportRowsToCsv(
            'madar-maintenance',
            ['رقم الأمر', 'السيارة', 'نوع الصيانة', 'الاستحقاق', 'الورشة', 'التقديري', 'الفعلي', 'الحالة'],
            rows.map((r) => [
              r.order.orderNumber,
              r.vehicle?.plateNumber ?? '',
              r.order.maintenanceType,
              r.order.dueDate,
              r.order.workshopName,
              r.order.estimatedCost,
              r.order.actualCost ?? '',
              MAINTENANCE_STATUS_LABELS[r.order.status],
            ])
          )
        }
        onPrint={() => window.print()}
        extra={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | MaintenanceStatus)}
            className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">كل الحالات</option>
            <option value="open">مفتوح</option>
            <option value="completed">مكتمل</option>
          </select>
        }
      />

      {rows.length === 0 ? (
        <EmptyState title="لا توجد أوامر صيانة" description="افتح أمر صيانة لتسجيل الأعمال الدورية أو الأعطال." actionLabel="فتح أمر صيانة" onAction={() => setAddOpen(true)} />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">رقم الأمر</th>
                  <th className="py-3 px-4 font-semibold">السيارة</th>
                  <th className="py-3 px-4 font-semibold">نوع الصيانة</th>
                  <th className="py-3 px-4 font-semibold">الورشة</th>
                  <th className="py-3 px-4 font-semibold">الاستحقاق / العداد</th>
                  <th className="py-3 px-4 font-semibold">التكلفة</th>
                  <th className="py-3 px-4 font-semibold">الحالة</th>
                  <th className="py-3 px-4 font-semibold no-print">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(({ order, vehicle }) => (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-[#0F1F3D] whitespace-nowrap">{order.orderNumber}</td>
                    <td className="py-3 px-4 font-bold whitespace-nowrap">{vehicle?.plateNumber ?? '-'}</td>
                    <td className="py-3 px-4">{order.maintenanceType}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">{order.workshopName}</td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <div className="font-mono">{order.dueDate}</div>
                      <div className="text-slate-500 font-mono">{formatNumber(order.targetOdometerKm)} كم</div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                      {order.status === 'completed' && order.actualCost !== null
                        ? formatEGP(order.actualCost)
                        : `تقديري: ${formatEGP(order.estimatedCost)}`}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusTag tone={order.status === 'open' ? 'orange' : 'green'}>
                        {MAINTENANCE_STATUS_LABELS[order.status]}
                      </StatusTag>
                    </td>
                    <td className="py-3 px-4 no-print whitespace-nowrap">
                      {order.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => {
                            setClosingOrder(order);
                            setActualCost(String(order.estimatedCost));
                            setCloseDate(today);
                            setCloseOdo(String(vehicle?.odometerKm ?? ''));
                            setCloseNotes('');
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>إغلاق وتسجيل المصروف</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="فتح أمر صيانة جديد" size="md">
        <form onSubmit={handleAdd} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <Field label="السيارة" required>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputCls} required>
              <option value="">اختر السيارة...</option>
              {data.vehicles.map((v) => <option key={v.id} value={v.id}>{v.plateNumber} — {v.vehicleType}</option>)}
            </select>
          </Field>
          <Field label="نوع الصيانة" required>
            <input type="text" value={maintenanceType} onChange={(e) => setMaintenanceType(e.target.value)} className={inputCls} required placeholder="مثال: صيانة فرامل وتغيير زيوت" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="تاريخ الاستحقاق" required>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="قراءة العداد المستهدفة">
              <input type="number" min="0" value={targetOdometerKm} onChange={(e) => setTargetOdometerKm(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="اسم الورشة" required>
              <input type="text" value={workshopName} onChange={(e) => setWorkshopName(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="التكلفة التقديرية (ج.م)">
              <input type="number" min="0" value={estimatedCost} onChange={(e) => setEstimatedCost(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
          </div>
          <Field label="ملاحظات">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>فتح الأمر</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(closingOrder)} onClose={() => setClosingOrder(null)} title={`إغلاق أمر الصيانة ${closingOrder?.orderNumber ?? ''}`} size="md">
        <form onSubmit={handleCloseOrder} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <p className="text-xs text-slate-600">
            سيُحوَّل أمر الصيانة إلى «مكتمل»، وستُسجَّل التكلفة الفعلية تلقائيًا كمصروف صيانة مستقل على السيارة ليظهر في تقرير ربحيتها.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="التكلفة الفعلية (ج.م)" required>
              <input type="number" min="0" step="0.01" value={actualCost} onChange={(e) => setActualCost(e.target.value)} className={`${inputCls} font-mono tabular-nums`} required />
            </Field>
            <Field label="تاريخ الإتمام" required>
              <input type="date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)} className={inputCls} required />
            </Field>
          </div>
          <Field label="قراءة العداد عند الإتمام (كم)">
            <input type="number" min="0" value={closeOdo} onChange={(e) => setCloseOdo(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </Field>
          <Field label="ملاحظات الإغلاق">
            <input type="text" value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setClosingOrder(null)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPetrolCls}>إتمام الصيانة وتسجيل المصروف</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
