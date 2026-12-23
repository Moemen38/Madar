import React, { useEffect, useMemo, useState } from 'react';
import { Plus, CreditCard, Pencil, FileText } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { computeSupplierBalance, computeTripFinancials } from '../../lib/finance';
import { exportRowsToCsv, formatEGP, PAYMENT_METHODS } from '../../lib/format';
import { Party } from '../../types/madar';
import { btnPetrolCls, btnPrimaryCls, btnSecondaryCls, EmptyState, Field, inputCls, KpiCard, Modal, Toolbar } from '../ui/Primitives';

export function SuppliersView() {
  const { data, today, saveParty, recordPayment, navFocusSearch, clearNavFocusSearch } = useMadar();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [paySupplier, setPaySupplier] = useState<Party | null>(null);
  const [stmtSupplier, setStmtSupplier] = useState<Party | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [reason, setReason] = useState('');

  const [payTripId, setPayTripId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(today);
  const [payMethod, setPayMethod] = useState(PAYMENT_METHODS[0]);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  useEffect(() => {
    if (navFocusSearch) {
      setSearch(navFocusSearch);
      clearNavFocusSearch();
    }
  }, [navFocusSearch, clearNavFocusSearch]);

  const suppliers = useMemo(() => {
    return data.parties
      .filter((p) => p.type === 'supplier')
      .map((s) => {
        const supTrips = data.trips.filter((t) => t.source === 'supplier' && t.supplierId === s.id && t.status !== 'cancelled');
        const supVehicles = data.vehicles.filter((v) => v.ownershipType === 'supplier' && v.supplierId === s.id);
        const totalPurchase = supTrips.reduce((sum, t) => sum + computeTripFinancials(t, data.adjustments, data.payments, []).supplierCost, 0);
        const totalPaid = data.payments.filter((p) => p.direction === 'supplier_payment' && p.partyId === s.id).reduce((sum, p) => sum + p.amount, 0);
        const balance = computeSupplierBalance(s.id, data.trips, data.adjustments, data.payments);
        return { supplier: s, vehiclesCount: supVehicles.length, tripsCount: supTrips.length, totalPurchase, totalPaid, balance };
      })
      .filter((r) => !search.trim() || `${r.supplier.name} ${r.supplier.phone}`.toLowerCase().includes(search.trim().toLowerCase()));
  }, [data, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setTaxNumber('');
    setReason('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (s: Party) => {
    setEditing(s);
    setName(s.name);
    setPhone(s.phone);
    setAddress(s.address);
    setTaxNumber(s.taxNumber);
    setReason('');
    setError(null);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = saveParty({
      id: editing?.id,
      expectedVersion: editing?.version,
      type: 'supplier',
      name,
      phone,
      address,
      taxNumber,
      creditLimit: null,
      creditPolicy: 'warn',
      reason,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setModalOpen(false);
  };

  const handlePay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplier) return;
    setError(null);
    const res = recordPayment({
      direction: 'supplier_payment',
      partyId: paySupplier.id,
      tripId: payTripId || null,
      invoiceId: null,
      amount: parseFloat(payAmount) || 0,
      date: payDate,
      method: payMethod,
      reference: payRef,
      notes: payNotes,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPayTripId('');
    setPayAmount('');
    setPayRef('');
    setPayNotes('');
    setPaySupplier(null);
  };

  const openTripsForPay = useMemo(() => {
    if (!paySupplier) return [];
    return data.trips
      .filter((t) => t.source === 'supplier' && t.supplierId === paySupplier.id && t.status !== 'cancelled')
      .map((t) => ({ trip: t, fin: computeTripFinancials(t, data.adjustments, data.payments, []) }))
      .filter((x) => x.fin.supplierPayable > 0.01);
  }, [paySupplier, data]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">الموردون والمدفوعات</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            حسابات الموردين منفصلة تمامًا عن حسابات العملاء وتواريخ تحصيلهم
          </p>
        </div>
        <button type="button" onClick={openAdd} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          <span>إضافة مورد</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard label="إجمالي المشتريات" value={formatEGP(suppliers.reduce((s, x) => s + x.totalPurchase, 0))} />
        <KpiCard label="المدفوع للموردين" value={formatEGP(suppliers.reduce((s, x) => s + x.totalPaid, 0))} tone="green" />
        <KpiCard label="المتبقي للموردين" value={formatEGP(suppliers.reduce((s, x) => s + x.balance, 0))} tone="petrol" />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث باسم المورد أو رقم الهاتف..."
        onExportCsv={() =>
          exportRowsToCsv(
            'madar-suppliers',
            ['المورد', 'السيارات', 'الرحلات', 'إجمالي الشراء', 'المدفوع', 'المتبقي'],
            suppliers.map((r) => [r.supplier.name, r.vehiclesCount, r.tripsCount, r.totalPurchase, r.totalPaid, r.balance])
          )
        }
        onPrint={() => window.print()}
      />

      {suppliers.length === 0 ? (
        <EmptyState title="لا يوجد موردون" description="أضف موردي النقل الخارجي لتسجيل سياراتهم وحساباتهم." actionLabel="إضافة مورد" onAction={openAdd} />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">المورد</th>
                  <th className="py-3 px-4 font-semibold">السيارات</th>
                  <th className="py-3 px-4 font-semibold">الرحلات</th>
                  <th className="py-3 px-4 font-semibold">إجمالي الشراء</th>
                  <th className="py-3 px-4 font-semibold">المدفوع</th>
                  <th className="py-3 px-4 font-semibold">المتبقي</th>
                  <th className="py-3 px-4 font-semibold no-print">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((r) => (
                  <tr key={r.supplier.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-bold text-[#0F1F3D]">{r.supplier.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{r.supplier.phone}</div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{r.vehiclesCount}</td>
                    <td className="py-3 px-4 font-mono tabular-nums">{r.tripsCount}</td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">{formatEGP(r.totalPurchase)}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-emerald-700 whitespace-nowrap">{formatEGP(r.totalPaid)}</td>
                    <td className="py-3 px-4 font-mono font-bold tabular-nums text-[#0F766E] whitespace-nowrap">{formatEGP(r.balance)}</td>
                    <td className="py-3 px-4 whitespace-nowrap no-print">
                      <div className="flex items-center gap-2.5 text-xs font-semibold">
                        <button type="button" onClick={() => { setPaySupplier(r.supplier); setError(null); }} className="inline-flex items-center gap-1 text-[#0F766E] hover:underline">
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>سداد</span>
                        </button>
                        <button type="button" onClick={() => setStmtSupplier(r.supplier)} className="inline-flex items-center gap-1 text-slate-700 hover:underline">
                          <FileText className="w-3.5 h-3.5" />
                          <span>كشف</span>
                        </button>
                        <button type="button" onClick={() => openEdit(r.supplier)} className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F1F3D]">
                          <Pencil className="w-3.5 h-3.5" />
                          <span>تعديل</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'تعديل بيانات مورد' : 'إضافة مورد جديد'} size="md">
        <form onSubmit={handleSave} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <Field label="اسم المورد" required>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} required />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="الهاتف">
              <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="الرقم الضريبي">
              <input type="text" value={taxNumber} onChange={(e) => setTaxNumber(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
          </div>
          <Field label="العنوان">
            <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
          </Field>
          {editing && (
            <Field label="سبب التعديل" required>
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} required />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ المورد</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(paySupplier)} onClose={() => setPaySupplier(null)} title={`تسجيل دفعة للمورد: ${paySupplier?.name ?? ''}`} size="md">
        <form onSubmit={handlePay} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <Field label="الرحلة">
            <select value={payTripId} onChange={(e) => setPayTripId(e.target.value)} className={inputCls}>
              <option value="">دفعة عامة للمورد</option>
              {openTripsForPay.map(({ trip, fin }) => (
                <option key={trip.id} value={trip.id}>
                  {trip.tripNumber} — متبقي {formatEGP(fin.supplierPayable)}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="المبلغ (ج.م)" required>
              <input type="number" min="0.01" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} required />
            </Field>
            <Field label="التاريخ" required>
              <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="الطريقة">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className={inputCls}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="المرجع">
              <input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <Field label="ملاحظات">
            <input type="text" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setPaySupplier(null)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPetrolCls}>حفظ الدفعة</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(stmtSupplier)} onClose={() => setStmtSupplier(null)} title={`كشف حساب المورد: ${stmtSupplier?.name ?? ''}`} size="lg">
        {stmtSupplier && (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-right">
                <th className="py-2 px-2">الرحلة</th>
                <th className="py-2 px-2">التاريخ</th>
                <th className="py-2 px-2">سعر الشراء النهائي</th>
                <th className="py-2 px-2">المدفوع</th>
                <th className="py-2 px-2">المتبقي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.trips
                .filter((t) => t.source === 'supplier' && t.supplierId === stmtSupplier.id && t.status !== 'cancelled')
                .map((t) => {
                  const fin = computeTripFinancials(t, data.adjustments, data.payments, []);
                  return (
                    <tr key={t.id}>
                      <td className="py-2 px-2 font-mono font-semibold">{t.tripNumber}</td>
                      <td className="py-2 px-2 font-mono">{t.tripDate}</td>
                      <td className="py-2 px-2 font-mono tabular-nums">{formatEGP(fin.supplierCost)}</td>
                      <td className="py-2 px-2 font-mono tabular-nums text-emerald-700">{formatEGP(fin.netSupplierPayments)}</td>
                      <td className="py-2 px-2 font-mono tabular-nums font-bold">{formatEGP(fin.supplierPayable)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}
