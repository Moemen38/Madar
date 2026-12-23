import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Wallet, RotateCcw, Pencil } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { computeDriverAdvanceBalance, getDriverComputedStatus } from '../../lib/finance';
import { daysBetween, exportRowsToCsv, formatEGP } from '../../lib/format';
import { Driver } from '../../types/madar';
import { btnPetrolCls, btnPrimaryCls, btnSecondaryCls, EmptyState, Field, inputCls, KpiCard, Modal, StatusTag, Toolbar } from '../ui/Primitives';

export function DriversView() {
  const { data, today, saveDriver, recordAdvanceEntry, reverseAdvanceEntry, navFocusSearch, clearNavFocusSearch } = useMadar();
  const [search, setSearch] = useState('');
  const [driverModalOpen, setDriverModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [advModalDriver, setAdvModalDriver] = useState<Driver | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Driver form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [reason, setReason] = useState('');

  // Advance form
  const [advType, setAdvType] = useState<'issue' | 'return'>('issue');
  const [advAmount, setAdvAmount] = useState('');
  const [advDate, setAdvDate] = useState(today);
  const [advNotes, setAdvNotes] = useState('');

  useEffect(() => {
    if (navFocusSearch) {
      setSearch(navFocusSearch);
      clearNavFocusSearch();
    }
  }, [navFocusSearch, clearNavFocusSearch]);

  const enriched = useMemo(() => {
    return data.drivers
      .map((d) => ({
        driver: d,
        status: getDriverComputedStatus(d.id, data.trips),
        advanceBalance: computeDriverAdvanceBalance(d.id, data.advances),
      }))
      .filter((r) => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return `${r.driver.name} ${r.driver.phone}`.toLowerCase().includes(q);
      });
  }, [data, search]);

  const totalAdvancesHeld = useMemo(
    () => enriched.reduce((s, r) => s + r.advanceBalance, 0),
    [enriched]
  );

  const openAdd = () => {
    setEditingDriver(null);
    setName('');
    setPhone('');
    setLicenseExpiry('');
    setNationalId('');
    setReason('');
    setError(null);
    setDriverModalOpen(true);
  };

  const openEdit = (d: Driver) => {
    setEditingDriver(d);
    setName(d.name);
    setPhone(d.phone);
    setLicenseExpiry(d.licenseExpiry);
    setNationalId(d.nationalId ?? '');
    setReason('');
    setError(null);
    setDriverModalOpen(true);
  };

  const handleSaveDriver = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = saveDriver({
      id: editingDriver?.id,
      expectedVersion: editingDriver?.version,
      name,
      phone,
      licenseExpiry,
      nationalId,
      reason,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDriverModalOpen(false);
  };

  const handleAdvanceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!advModalDriver) return;
    setError(null);
    const res = recordAdvanceEntry({
      driverId: advModalDriver.id,
      type: advType,
      amount: parseFloat(advAmount) || 0,
      date: advDate,
      notes: advNotes,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setAdvAmount('');
    setAdvNotes('');
  };

  const selectedDriverEntries = useMemo(() => {
    if (!advModalDriver) return [];
    return data.advances.filter((a) => a.driverId === advModalDriver.id);
  }, [advModalDriver, data.advances]);
  const reversedIds = new Set(selectedDriverEntries.filter((a) => a.reversesId).map((a) => a.reversesId));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">السائقون والعهد</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            إدارة بيانات السائقين ورخصهم وأرصدة العهد المنصرفة والمستردة والمصروفة
          </p>
        </div>
        <button type="button" onClick={openAdd} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          <span>إضافة سائق</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard label="إجمالي السائقين" value={String(enriched.length)} />
        <KpiCard label="سائقون في رحلات نشطة" value={String(enriched.filter((r) => r.status.status === 'busy').length)} tone="blue" />
        <KpiCard label="إجمالي أرصدة العهد مع السائقين" value={formatEGP(totalAdvancesHeld)} tone="petrol" />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث باسم السائق أو رقم الهاتف..."
        onExportCsv={() =>
          exportRowsToCsv(
            'madar-drivers',
            ['الاسم', 'الهاتف', 'انتهاء الرخصة', 'الحالة', 'رصيد العهدة'],
            enriched.map((r) => [r.driver.name, r.driver.phone, r.driver.licenseExpiry || 'غير مسجل', r.status.label, r.advanceBalance])
          )
        }
        onPrint={() => window.print()}
      />

      {enriched.length === 0 ? (
        <EmptyState title="لا يوجد سائقون مسجلون" description="أضف السائقين لتخصيصهم على الرحلات وإدارة عهدهم." actionLabel="إضافة سائق" onAction={openAdd} />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">السائق</th>
                  <th className="py-3 px-4 font-semibold">الهاتف</th>
                  <th className="py-3 px-4 font-semibold">انتهاء الرخصة</th>
                  <th className="py-3 px-4 font-semibold">الحالة / الرحلة الحالية</th>
                  <th className="py-3 px-4 font-semibold">رصيد العهدة</th>
                  <th className="py-3 px-4 font-semibold no-print">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enriched.map(({ driver, status, advanceBalance }) => {
                  const licDiff = driver.licenseExpiry ? daysBetween(today, driver.licenseExpiry) : null;
                  return (
                    <tr key={driver.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-bold text-[#0F1F3D] whitespace-nowrap">{driver.name}</td>
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{driver.phone}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {!driver.licenseExpiry ? (
                          <span className="text-xs text-slate-400">غير مسجل</span>
                        ) : licDiff !== null && licDiff < 0 ? (
                          <StatusTag tone="red">منتهية · {driver.licenseExpiry}</StatusTag>
                        ) : licDiff !== null && licDiff <= data.settings.licenseExpiryAlertDays ? (
                          <StatusTag tone="orange">قريبة · {driver.licenseExpiry}</StatusTag>
                        ) : (
                          <span className="font-mono text-xs">{driver.licenseExpiry}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusTag tone={status.status === 'busy' ? 'blue' : 'green'}>{status.label}</StatusTag>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold tabular-nums text-[#0F766E] whitespace-nowrap">
                        {formatEGP(advanceBalance)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap no-print">
                        <div className="flex items-center gap-3 text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() => {
                              setAdvModalDriver(driver);
                              setError(null);
                            }}
                            className="inline-flex items-center gap-1 text-[#0F766E] hover:underline"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>إدارة العهدة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(driver)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F1F3D]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Driver Add/Edit Modal */}
      <Modal
        open={driverModalOpen}
        onClose={() => setDriverModalOpen(false)}
        title={editingDriver ? 'تعديل بيانات سائق' : 'إضافة سائق جديد'}
        size="md"
      >
        <form onSubmit={handleSaveDriver} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <Field label="اسم السائق" required>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} required />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="رقم الهاتف" required>
              <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputCls} font-mono`} required />
            </Field>
            <Field label="تاريخ انتهاء الرخصة">
              <input type="date" value={licenseExpiry} onChange={(e) => setLicenseExpiry(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <Field label="الرقم القومي">
            <input type="text" value={nationalId} onChange={(e) => setNationalId(e.target.value)} className={`${inputCls} font-mono`} />
          </Field>
          {editingDriver && (
            <Field label="سبب التعديل" required>
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} required />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setDriverModalOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ السائق</button>
          </div>
        </form>
      </Modal>

      {/* Advance Management Modal */}
      <Modal
        open={Boolean(advModalDriver)}
        onClose={() => setAdvModalDriver(null)}
        title={`عهدة السائق: ${advModalDriver?.name ?? ''}`}
        subtitle={`الرصيد المتبقي حاليًا: ${advModalDriver ? formatEGP(computeDriverAdvanceBalance(advModalDriver.id, data.advances)) : ''}`}
        size="lg"
      >
        {advModalDriver && (
          <div className="space-y-5">
            {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
            <form onSubmit={handleAdvanceSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end bg-slate-50 border border-slate-200 rounded-xl p-4">
              <Field label="نوع الحركة">
                <select value={advType} onChange={(e) => setAdvType(e.target.value as 'issue' | 'return')} className={inputCls}>
                  <option value="issue">صرف عهدة</option>
                  <option value="return">استرداد باقي العهدة</option>
                </select>
              </Field>
              <Field label="المبلغ (ج.م)" required>
                <input type="number" min="0.01" step="0.01" value={advAmount} onChange={(e) => setAdvAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} required />
              </Field>
              <Field label="التاريخ">
                <input type="date" value={advDate} onChange={(e) => setAdvDate(e.target.value)} className={inputCls} />
              </Field>
              <Field label="ملاحظات">
                <input type="text" value={advNotes} onChange={(e) => setAdvNotes(e.target.value)} className={inputCls} />
              </Field>
              <button type="submit" className={btnPetrolCls}>تسجيل</button>
            </form>

            <div className="text-xs text-slate-500">
              لتسجيل مصروف مدفوع من العهدة (وقود، كارتة، إلخ)، استخدم تبويب «الوقود والمصروفات» أو تفاصيل الرحلة وحدد خيار «سُدّد من عهدة السائق».
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-right">
                    <th className="py-2 px-2">التاريخ</th>
                    <th className="py-2 px-2">النوع</th>
                    <th className="py-2 px-2">المبلغ</th>
                    <th className="py-2 px-2">ملاحظات</th>
                    <th className="py-2 px-2">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedDriverEntries.map((a) => {
                    const isRev = reversedIds.has(a.id);
                    return (
                      <tr key={a.id}>
                        <td className="py-2 px-2 font-mono">{a.date}</td>
                        <td className="py-2 px-2">
                          {a.isReversal ? (
                            <StatusTag tone="red">قيد عكسي</StatusTag>
                          ) : a.type === 'issue' ? (
                            <StatusTag tone="blue">صرف عهدة</StatusTag>
                          ) : a.type === 'return' ? (
                            <StatusTag tone="green">استرداد</StatusTag>
                          ) : (
                            <StatusTag tone="orange">مصروف من العهدة</StatusTag>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono font-bold tabular-nums">{formatEGP(a.amount)}</td>
                        <td className="py-2 px-2 text-slate-600">{a.notes}</td>
                        <td className="py-2 px-2">
                          {!a.isReversal && !isRev && !a.linkedExpenseId && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = reverseAdvanceEntry(a.id, 'عكس حركة عهدة');
                                if (!res.ok) setError(res.error);
                              }}
                              className="inline-flex items-center gap-1 text-red-700 hover:underline font-semibold"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>عكس</span>
                            </button>
                          )}
                          {a.linkedExpenseId && <span className="text-slate-400">مرتبط بمصروف</span>}
                          {isRev && <span className="text-slate-400">معكوسة</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
