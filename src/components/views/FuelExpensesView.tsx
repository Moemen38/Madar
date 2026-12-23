import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { EXPENSE_CATEGORY_LABELS, exportRowsToCsv, formatEGP, formatNumber } from '../../lib/format';
import { ExpenseCategory } from '../../types/madar';
import { btnPrimaryCls, btnSecondaryCls, EmptyState, Field, inputCls, KpiCard, Modal, StatusTag, Toolbar } from '../ui/Primitives';

export function FuelExpensesView() {
  const { data, today, recordExpense, reverseExpense } = useMadar();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ExpenseCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<ExpenseCategory>('fuel');
  const [amount, setAmount] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [tripId, setTripId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [paidFromAdvance, setPaidFromAdvance] = useState(false);
  const [fuelLiters, setFuelLiters] = useState('');
  const [odometerKm, setOdometerKm] = useState('');
  const [notes, setNotes] = useState('');

  const reversedIds = useMemo(
    () => new Set(data.expenses.filter((e) => e.reversesId).map((e) => e.reversesId)),
    [data.expenses]
  );

  const rows = useMemo(() => {
    return data.expenses
      .filter((e) => {
        if (catFilter !== 'all' && e.category !== catFilter) return false;
        if (search.trim()) {
          const v = data.vehicles.find((x) => x.id === e.vehicleId);
          const t = data.trips.find((x) => x.id === e.tripId);
          const text = `${EXPENSE_CATEGORY_LABELS[e.category]} ${e.notes} ${v?.plateNumber ?? ''} ${t?.tripNumber ?? ''}`.toLowerCase();
          if (!text.includes(search.trim().toLowerCase())) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date > a.date ? 1 : b.createdAt.localeCompare(a.createdAt)));
  }, [data, catFilter, search]);

  const totalAmount = rows.reduce((s, e) => s + e.amount, 0);
  const totalLiters = rows.filter((e) => e.category === 'fuel').reduce((s, e) => s + (e.fuelLiters ?? 0), 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = recordExpense({
      date,
      category,
      amount: parseFloat(amount) || 0,
      vehicleId: vehicleId || null,
      tripId: tripId || null,
      driverId: driverId || null,
      paidFromAdvance,
      fuelLiters: parseFloat(fuelLiters) || null,
      odometerKm: parseFloat(odometerKm) || null,
      notes,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setModalOpen(false);
    setAmount('');
    setFuelLiters('');
    setOdometerKm('');
    setNotes('');
    setPaidFromAdvance(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">الوقود والمصروفات</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            تُسجَّل مصروفات الرحلات والسيارات المستقلة وتُخصم من العهد عند تحديد ذلك دون تكرار التكلفة
          </p>
        </div>
        <button type="button" onClick={() => { setError(null); setModalOpen(true); }} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          <span>تسجيل مصروف</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard label="صافي المصروفات المعروضة" value={formatEGP(totalAmount)} />
        <KpiCard label="صافي كميات الوقود" value={`${formatNumber(totalLiters, 1)} لتر`} tone="petrol" />
        <KpiCard label="عدد القيود" value={String(rows.length)} />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث باللوحة أو رقم الرحلة أو البيان..."
        onExportCsv={() =>
          exportRowsToCsv(
            'madar-expenses',
            ['التاريخ', 'النوع', 'المبلغ', 'لترات الوقود', 'العداد', 'السيارة', 'الرحلة', 'من العهدة', 'ملاحظات'],
            rows.map((e) => [
              e.date,
              EXPENSE_CATEGORY_LABELS[e.category],
              e.amount,
              e.fuelLiters ?? '',
              e.odometerKm ?? '',
              data.vehicles.find((v) => v.id === e.vehicleId)?.plateNumber ?? '',
              data.trips.find((t) => t.id === e.tripId)?.tripNumber ?? '',
              e.paidFromAdvance ? 'نعم' : 'لا',
              e.notes,
            ])
          )
        }
        onPrint={() => window.print()}
        extra={
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value as 'all' | ExpenseCategory)} className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg">
            <option value="all">كل الفئات</option>
            {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        }
      />

      {rows.length === 0 ? (
        <EmptyState title="لا توجد مصروفات" description="سجّل أول مصروف وقود أو صيانة أو تشغيل." actionLabel="تسجيل مصروف" onAction={() => setModalOpen(true)} />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">التاريخ</th>
                  <th className="py-3 px-4 font-semibold">الفئة</th>
                  <th className="py-3 px-4 font-semibold">المبلغ</th>
                  <th className="py-3 px-4 font-semibold">السيارة / الرحلة</th>
                  <th className="py-3 px-4 font-semibold">الوقود / العداد</th>
                  <th className="py-3 px-4 font-semibold">ملاحظات</th>
                  <th className="py-3 px-4 font-semibold no-print">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((e) => {
                  const v = data.vehicles.find((x) => x.id === e.vehicleId);
                  const t = data.trips.find((x) => x.id === e.tripId);
                  const isRev = reversedIds.has(e.id);
                  return (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{e.date}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {e.isReversal ? (
                          <StatusTag tone="red">قيد عكسي</StatusTag>
                        ) : (
                          <span className="text-xs font-semibold text-[#0F1F3D]">{EXPENSE_CATEGORY_LABELS[e.category]}</span>
                        )}
                      </td>
                      <td className={`py-3 px-4 font-mono font-bold tabular-nums whitespace-nowrap ${e.amount < 0 ? 'text-red-700' : 'text-[#0F1F3D]'}`}>
                        {formatEGP(e.amount)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div>{v?.plateNumber ?? 'غير مربوط بسيارة'}</div>
                        <div className="text-slate-500 font-mono">{t ? t.tripNumber : 'مصروف مستقل'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums whitespace-nowrap">
                        {e.fuelLiters ? `${e.fuelLiters} لتر` : '-'}
                        {e.odometerKm ? ` · ${formatNumber(e.odometerKm)} كم` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {e.notes}
                        {e.paidFromAdvance && <span className="text-[#0F766E] font-semibold"> · من عهدة السائق</span>}
                      </td>
                      <td className="py-3 px-4 no-print whitespace-nowrap">
                        {!e.isReversal && !isRev && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = reverseExpense(e.id, 'تصحيح مصروف خاطئ');
                              if (!res.ok) setError(res.error);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>عكس</span>
                          </button>
                        )}
                        {isRev && <span className="text-xs text-slate-400">معكوس</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="تسجيل مصروف تشغيل أو وقود" size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="التاريخ" required>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="فئة المصروف" required>
              <select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} className={inputCls}>
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="المبلغ (ج.م)" required>
              <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} required />
            </Field>
            <Field label="السيارة">
              <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputCls}>
                <option value="">غير محدد</option>
                {data.vehicles.map((v) => <option key={v.id} value={v.id}>{v.plateNumber}</option>)}
              </select>
            </Field>
            <Field label="الرحلة (اختياري)" hint="إذا تُرك فارغًا يُحسب كمصروف سيارة مستقل">
              <select value={tripId} onChange={(e) => setTripId(e.target.value)} className={inputCls}>
                <option value="">مصروف مستقل للسيارة</option>
                {data.trips.filter((t) => t.status !== 'cancelled').map((t) => (
                  <option key={t.id} value={t.id}>{t.tripNumber} — {t.origin} ← {t.destination}</option>
                ))}
              </select>
            </Field>
            <Field label="السائق">
              <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={inputCls}>
                <option value="">غير محدد</option>
                {data.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            {category === 'fuel' && (
              <Field label="عدد لترات الوقود">
                <input type="number" min="0" step="0.1" value={fuelLiters} onChange={(e) => setFuelLiters(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </Field>
            )}
            <Field label="قراءة العداد (كم)">
              <input type="number" min="0" value={odometerKm} onChange={(e) => setOdometerKm(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F1F3D] cursor-pointer">
            <input type="checkbox" checked={paidFromAdvance} onChange={(e) => setPaidFromAdvance(e.target.checked)} className="w-4 h-4 accent-[#0F766E]" />
            <span>سُدّد المصروف من عهدة السائق (يخفض رصيد العهدة تلقائيًا دون تكرار التكلفة)</span>
          </label>
          <Field label="البيان / الملاحظات">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} placeholder="وصف مختصر للمصروف..." />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ المصروف</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
