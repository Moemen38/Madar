import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { computeVehicleEffectiveOdometer, getVehicleComputedStatus } from '../../lib/finance';
import { daysBetween, exportRowsToCsv, formatNumber, OWNERSHIP_LABELS } from '../../lib/format';
import { OwnershipType, Vehicle } from '../../types/madar';
import { btnPrimaryCls, btnSecondaryCls, EmptyState, Field, inputCls, KpiCard, Modal, StatusTag, Toolbar } from '../ui/Primitives';

export function FleetView() {
  const { data, today, saveVehicle, navFocusSearch, clearNavFocusSearch } = useMadar();
  const [search, setSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState<'all' | OwnershipType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [capacityTons, setCapacityTons] = useState('40');
  const [ownershipType, setOwnershipType] = useState<OwnershipType>('company');
  const [supplierId, setSupplierId] = useState('');
  const [odometerKm, setOdometerKm] = useState('0');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [insuranceExpiry, setInsuranceExpiry] = useState('');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (navFocusSearch) {
      setSearch(navFocusSearch);
      clearNavFocusSearch();
    }
  }, [navFocusSearch, clearNavFocusSearch]);

  const suppliers = useMemo(() => data.parties.filter((p) => p.type === 'supplier'), [data.parties]);

  const enriched = useMemo(() => {
    return data.vehicles.map((v) => ({
      vehicle: v,
      supplier: v.supplierId ? data.parties.find((p) => p.id === v.supplierId) : null,
      status: getVehicleComputedStatus(v.id, data.trips, data.maintenanceOrders),
      effectiveOdometer: computeVehicleEffectiveOdometer(v, data.expenses),
    }));
  }, [data]);

  const filtered = useMemo(() => {
    return enriched.filter((r) => {
      if (ownerFilter !== 'all' && r.vehicle.ownershipType !== ownerFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const text = `${r.vehicle.plateNumber} ${r.vehicle.vehicleType} ${r.supplier?.name ?? ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, ownerFilter, search]);

  const counts = useMemo(() => {
    return {
      total: enriched.length,
      company: enriched.filter((r) => r.vehicle.ownershipType === 'company').length,
      supplier: enriched.filter((r) => r.vehicle.ownershipType === 'supplier').length,
      available: enriched.filter((r) => r.status.status === 'available').length,
      busy: enriched.filter((r) => r.status.status === 'busy').length,
      maintenance: enriched.filter((r) => r.status.status === 'maintenance').length,
    };
  }, [enriched]);

  const openAdd = () => {
    setEditing(null);
    setPlateNumber('');
    setVehicleType('');
    setCapacityTons('40');
    setOwnershipType('company');
    setSupplierId('');
    setOdometerKm('0');
    setLicenseExpiry('');
    setInsuranceExpiry('');
    setNotes('');
    setReason('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setPlateNumber(v.plateNumber);
    setVehicleType(v.vehicleType);
    setCapacityTons(String(v.capacityTons));
    setOwnershipType(v.ownershipType);
    setSupplierId(v.supplierId ?? '');
    setOdometerKm(String(v.odometerKm));
    setLicenseExpiry(v.licenseExpiry);
    setInsuranceExpiry(v.insuranceExpiry);
    setNotes(v.notes ?? '');
    setReason('');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = saveVehicle({
      id: editing?.id,
      expectedVersion: editing?.version,
      plateNumber,
      vehicleType,
      capacityTons: parseFloat(capacityTons) || 0,
      ownershipType,
      supplierId: ownershipType === 'supplier' ? supplierId : null,
      odometerKm: parseFloat(odometerKm) || 0,
      licenseExpiry,
      insuranceExpiry,
      notes,
      reason,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setModalOpen(false);
  };

  const renderExpiryCell = (dateStr: string, warnDays: number) => {
    if (!dateStr) return <span className="text-xs text-slate-400">غير مسجل</span>;
    const diff = daysBetween(today, dateStr);
    if (diff < 0) return <StatusTag tone="red">منتهية · {dateStr}</StatusTag>;
    if (diff <= warnDays) return <StatusTag tone="orange">قريبة · {dateStr}</StatusTag>;
    return <span className="font-mono text-xs text-slate-700">{dateStr}</span>;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">إدارة الأسطول</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            تُحدَّد حالة السيارة تلقائيًا من الرحلات النشطة وأوامر الصيانة المفتوحة
          </p>
        </div>
        <button type="button" onClick={openAdd} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          <span>إضافة سيارة</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard label="إجمالي السيارات" value={String(counts.total)} />
        <KpiCard label="سيارات الشركة" value={String(counts.company)} />
        <KpiCard label="سيارات الموردين" value={String(counts.supplier)} tone="petrol" />
        <KpiCard label="متاحة" value={String(counts.available)} tone="green" />
        <KpiCard label="مشغولة برحلة" value={String(counts.busy)} tone="blue" />
        <KpiCard label="تحت الصيانة" value={String(counts.maintenance)} tone={counts.maintenance > 0 ? 'orange' : 'default'} />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث برقم اللوحة أو نوع السيارة أو المورد..."
        onExportCsv={() =>
          exportRowsToCsv(
            'madar-fleet',
            ['رقم اللوحة', 'النوع', 'الحمولة', 'الملكية', 'المورد', 'العداد (كم)', 'انتهاء الرخصة', 'انتهاء التأمين', 'الحالة'],
            filtered.map((r) => [
              r.vehicle.plateNumber,
              r.vehicle.vehicleType,
              r.vehicle.capacityTons,
              OWNERSHIP_LABELS[r.vehicle.ownershipType],
              r.supplier?.name ?? '',
              r.effectiveOdometer,
              r.vehicle.licenseExpiry || 'غير مسجل',
              r.vehicle.insuranceExpiry || 'غير مسجل',
              r.status.label,
            ])
          )
        }
        onPrint={() => window.print()}
        extra={
          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value as 'all' | OwnershipType)}
            className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
            aria-label="تصفية حسب الملكية"
          >
            <option value="all">كل السيارات</option>
            <option value="company">أسطول الشركة</option>
            <option value="supplier">سيارات الموردين</option>
          </select>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="لا توجد سيارات مسجلة"
          description="أضف سيارات الشركة أو سيارات الموردين لتتمكن من إسناد الرحلات لها."
          actionLabel="إضافة سيارة"
          onAction={openAdd}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">رقم اللوحة</th>
                  <th className="py-3 px-4 font-semibold">النوع والحمولة</th>
                  <th className="py-3 px-4 font-semibold">الملكية</th>
                  <th className="py-3 px-4 font-semibold">قراءة العداد</th>
                  <th className="py-3 px-4 font-semibold">انتهاء الرخصة</th>
                  <th className="py-3 px-4 font-semibold">انتهاء التأمين</th>
                  <th className="py-3 px-4 font-semibold">الحالة</th>
                  <th className="py-3 px-4 font-semibold no-print">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ vehicle, supplier, status, effectiveOdometer }) => (
                  <tr key={vehicle.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-bold text-[#0F1F3D] whitespace-nowrap">{vehicle.plateNumber}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-xs font-semibold text-[#0F1F3D]">{vehicle.vehicleType}</div>
                      <div className="text-[11px] text-slate-500">{vehicle.capacityTons} طن</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-xs font-semibold">{OWNERSHIP_LABELS[vehicle.ownershipType]}</div>
                      {supplier && <div className="text-[11px] text-[#0F766E]">{supplier.name}</div>}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs whitespace-nowrap">
                      {formatNumber(effectiveOdometer)} كم
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {renderExpiryCell(vehicle.licenseExpiry, data.settings.licenseExpiryAlertDays)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {renderExpiryCell(vehicle.insuranceExpiry, data.settings.insuranceExpiryAlertDays)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusTag
                        tone={
                          status.status === 'available'
                            ? 'green'
                            : status.status === 'busy'
                            ? 'blue'
                            : 'orange'
                        }
                      >
                        {status.label}
                      </StatusTag>
                    </td>
                    <td className="py-3 px-4 no-print whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(vehicle)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `تعديل بيانات السيارة (${editing.plateNumber})` : 'إضافة سيارة جديدة'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="رقم اللوحة" required>
              <input type="text" value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)} className={inputCls} required placeholder="مثال: ق ن ب 4582" />
            </Field>
            <Field label="نوع السيارة" required>
              <input type="text" value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className={inputCls} required placeholder="تريلا 40 طن" />
            </Field>
            <Field label="الحمولة (طن)" required>
              <input type="number" min="0.5" step="0.5" value={capacityTons} onChange={(e) => setCapacityTons(e.target.value)} className={`${inputCls} font-mono tabular-nums`} required />
            </Field>
            <Field label="نوع الملكية" required>
              <select value={ownershipType} onChange={(e) => setOwnershipType(e.target.value as OwnershipType)} className={inputCls}>
                <option value="company">أسطول الشركة</option>
                <option value="supplier">سيارة مورد خارجي</option>
              </select>
            </Field>
            {ownershipType === 'supplier' && (
              <div className="sm:col-span-2">
                <Field label="المورد المالك" required>
                  <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={inputCls} required>
                    <option value="">اختر المورد...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
            <Field label="قراءة العداد (كم)">
              <input type="number" min="0" value={odometerKm} onChange={(e) => setOdometerKm(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="انتهاء الرخصة">
              <input type="date" value={licenseExpiry} onChange={(e) => setLicenseExpiry(e.target.value)} className={inputCls} />
            </Field>
            <Field label="انتهاء التأمين">
              <input type="date" value={insuranceExpiry} onChange={(e) => setInsuranceExpiry(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <Field label="ملاحظات">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
          </Field>
          {editing && (
            <Field label="سبب التعديل" required hint="يُحفظ في سجل التعديلات">
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} required placeholder="مثال: تجديد الرخصة السنوية" />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ السيارة</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
