import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Banknote, Pencil, FileText } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { computeCustomerBalance, computeTripFinancials, evaluateCustomerBehavior } from '../../lib/finance';
import { exportRowsToCsv, formatEGP, formatPercent, PAYMENT_METHODS } from '../../lib/format';
import { CreditPolicy, Party } from '../../types/madar';
import { btnPetrolCls, btnPrimaryCls, btnSecondaryCls, EmptyState, Field, inputCls, KpiCard, Modal, StatusTag, Toolbar } from '../ui/Primitives';

export function CustomersView() {
  const { data, today, saveParty, recordPayment, navFocusSearch, clearNavFocusSearch } = useMadar();
  const [subTab, setSubTab] = useState<'directory' | 'credit_report'>('directory');
  const [search, setSearch] = useState('');
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [collectCustomer, setCollectCustomer] = useState<Party | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<Party | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Customer form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [creditPolicy, setCreditPolicy] = useState<CreditPolicy>('warn');
  const [reason, setReason] = useState('');

  // Collection form
  const [colTripId, setColTripId] = useState('');
  const [colAmount, setColAmount] = useState('');
  const [colDate, setColDate] = useState(today);
  const [colMethod, setColMethod] = useState(PAYMENT_METHODS[0]);
  const [colRef, setColRef] = useState('');
  const [colNotes, setColNotes] = useState('');

  useEffect(() => {
    if (navFocusSearch) {
      setSearch(navFocusSearch);
      clearNavFocusSearch();
    }
  }, [navFocusSearch, clearNavFocusSearch]);

  const customers = useMemo(() => {
    return data.parties
      .filter((p) => p.type === 'customer')
      .map((c) => {
        const custTrips = data.trips.filter((t) => t.customerId === c.id && t.status !== 'cancelled');
        const totalSales = custTrips.reduce((s, t) => s + computeTripFinancials(t, data.adjustments, data.payments, []).tripRevenue, 0);
        const totalCollected = data.payments.filter((p) => p.direction === 'collection' && p.partyId === c.id).reduce((s, p) => s + p.amount, 0);
        const balance = computeCustomerBalance(c.id, data.trips, data.adjustments, data.payments);
        const overdueAmount = custTrips
          .filter((t) => t.customerDueDate < today)
          .reduce((s, t) => s + Math.max(0, computeTripFinancials(t, data.adjustments, data.payments, []).customerReceivable), 0);
        const behavior = evaluateCustomerBehavior(c, data.invoices, data.payments, data.settings, today);
        const creditExceeded = c.creditLimit !== null && balance > c.creditLimit;
        return { customer: c, tripsCount: custTrips.length, totalSales, totalCollected, balance, overdueAmount, behavior, creditExceeded };
      })
      .filter((r) => {
        if (!search.trim()) return true;
        return `${r.customer.name} ${r.customer.phone} ${r.customer.taxNumber}`.toLowerCase().includes(search.trim().toLowerCase());
      });
  }, [data, today, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setTaxNumber('');
    setCreditLimit('');
    setCreditPolicy('warn');
    setReason('');
    setError(null);
    setPartyModalOpen(true);
  };

  const openEdit = (c: Party) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setTaxNumber(c.taxNumber);
    setCreditLimit(c.creditLimit === null ? '' : String(c.creditLimit));
    setCreditPolicy(c.creditPolicy);
    setReason('');
    setError(null);
    setPartyModalOpen(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedLimit = creditLimit.trim() === '' ? null : parseFloat(creditLimit);
    if (parsedLimit !== null && Number.isNaN(parsedLimit)) {
      setError('قيمة الحد الائتماني غير صالحة.');
      return;
    }
    const res = saveParty({
      id: editing?.id,
      expectedVersion: editing?.version,
      type: 'customer',
      name,
      phone,
      address,
      taxNumber,
      creditLimit: parsedLimit,
      creditPolicy,
      reason,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPartyModalOpen(false);
  };

  const handleCollect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectCustomer) return;
    setError(null);
    const res = recordPayment({
      direction: 'collection',
      partyId: collectCustomer.id,
      tripId: colTripId || null,
      invoiceId: null,
      amount: parseFloat(colAmount) || 0,
      date: colDate,
      method: colMethod,
      reference: colRef,
      notes: colNotes,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setColTripId('');
    setColAmount('');
    setColRef('');
    setColNotes('');
    setCollectCustomer(null);
  };

  const ratingTone = (r: string) =>
    r === 'disciplined' ? 'green' : r === 'occasional_late' ? 'orange' : r === 'defaulted' ? 'red' : 'slate';

  const openTripsForCollect = useMemo(() => {
    if (!collectCustomer) return [];
    return data.trips
      .filter((t) => t.customerId === collectCustomer.id && t.status !== 'cancelled')
      .map((t) => ({ trip: t, fin: computeTripFinancials(t, data.adjustments, data.payments, []) }))
      .filter((x) => x.fin.customerReceivable > 0.01);
  }, [collectCustomer, data]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">العملاء والتحصيل</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            إدارة حسابات العملاء والحدود الائتمانية والتحصيل وتصنيف سلوك السداد
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('directory')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                subTab === 'directory' ? 'bg-white text-[#0F1F3D] shadow-sm' : 'text-slate-600'
              }`}
            >
              قائمة العملاء
            </button>
            <button
              type="button"
              onClick={() => setSubTab('credit_report')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                subTab === 'credit_report' ? 'bg-white text-[#0F1F3D] shadow-sm' : 'text-slate-600'
              }`}
            >
              تقرير الائتمان وسلوك السداد
            </button>
          </div>
          <button type="button" onClick={openAdd} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            <span>إضافة عميل</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="عدد العملاء" value={String(customers.length)} />
        <KpiCard label="إجمالي المبيعات" value={formatEGP(customers.reduce((s, c) => s + c.totalSales, 0))} />
        <KpiCard label="إجمالي التحصيلات" value={formatEGP(customers.reduce((s, c) => s + c.totalCollected, 0))} tone="green" />
        <KpiCard label="إجمالي المديونيات المتبقية" value={formatEGP(customers.reduce((s, c) => s + c.balance, 0))} tone="orange" />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث باسم العميل أو الهاتف أو الرقم الضريبي..."
        onExportCsv={() =>
          exportRowsToCsv(
            subTab === 'credit_report' ? 'madar-credit-behavior-report' : 'madar-customers',
            ['العميل', 'المديونية', 'الحد الائتماني', 'السياسة', 'تصنيف السداد', 'فواتير مقيّمة', 'متأخرة', 'نسبة التأخر %', 'أقصى تأخير (يوم)'],
            customers.map((r) => [
              r.customer.name,
              r.balance,
              r.customer.creditLimit ?? 'غير محدد',
              r.customer.creditPolicy === 'block' ? 'منع' : 'تحذير',
              r.behavior.ratingLabel,
              r.behavior.totalInvoicesConsidered,
              r.behavior.lateInvoicesCount,
              r.behavior.latePercentage,
              r.behavior.maxDelayDays,
            ])
          )
        }
        onPrint={() => window.print()}
      />

      {customers.length === 0 ? (
        <EmptyState title="لا يوجد عملاء" description="أضف أول عميل لتسجيل الرحلات وضبط الحد الائتماني." actionLabel="إضافة عميل" onAction={openAdd} />
      ) : subTab === 'directory' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">العميل</th>
                  <th className="py-3 px-4 font-semibold">الرحلات</th>
                  <th className="py-3 px-4 font-semibold">المبيعات</th>
                  <th className="py-3 px-4 font-semibold">التحصيلات</th>
                  <th className="py-3 px-4 font-semibold">المديونية</th>
                  <th className="py-3 px-4 font-semibold">الحد الائتماني</th>
                  <th className="py-3 px-4 font-semibold">سلوك السداد</th>
                  <th className="py-3 px-4 font-semibold no-print">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((r) => (
                  <tr key={r.customer.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-bold text-[#0F1F3D]">{r.customer.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{r.customer.phone}</div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{r.tripsCount}</td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">{formatEGP(r.totalSales)}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-emerald-700 whitespace-nowrap">{formatEGP(r.totalCollected)}</td>
                    <td className={`py-3 px-4 font-mono font-bold tabular-nums whitespace-nowrap ${r.creditExceeded ? 'text-red-700' : 'text-[#0F1F3D]'}`}>
                      <div>{formatEGP(r.balance)}</div>
                      {r.creditExceeded && <div className="text-[10px] font-sans">تجاوز الحد الائتماني</div>}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <div className="font-mono tabular-nums">
                        {r.customer.creditLimit === null ? 'غير محدد' : formatEGP(r.customer.creditLimit)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {r.customer.creditPolicy === 'block' ? 'وضع المنع' : 'وضع التحذير'}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusTag tone={ratingTone(r.behavior.rating)}>{r.behavior.ratingLabel}</StatusTag>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap no-print">
                      <div className="flex items-center gap-2.5 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => {
                            setCollectCustomer(r.customer);
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          <span>تحصيل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStatementCustomer(r.customer)}
                          className="inline-flex items-center gap-1 text-[#0F766E] hover:underline"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>كشف</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(r.customer)}
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F1F3D]"
                        >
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
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden print-container">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200">
            <h2 className="text-base font-bold text-[#0F1F3D]">تقرير الائتمان وسلوك السداد</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يُقيّم آخر {data.settings.behaviorInvoiceWindow} فواتير بيع نشطة · الحد الأدنى للتصنيف: {data.settings.behaviorMinInvoices} فواتير · حد التعثر: {data.settings.behaviorDefaultMaxDelayDays} يومًا أو {data.settings.behaviorDefaultLatePercent}% تأخير
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">العميل</th>
                  <th className="py-3 px-4 font-semibold">المديونية</th>
                  <th className="py-3 px-4 font-semibold">الحد / السياسة</th>
                  <th className="py-3 px-4 font-semibold">الفواتير المحتسبة</th>
                  <th className="py-3 px-4 font-semibold">المتأخرة / النسبة</th>
                  <th className="py-3 px-4 font-semibold">أقصى تأخير</th>
                  <th className="py-3 px-4 font-semibold">التصنيف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((r) => (
                  <tr key={r.customer.id}>
                    <td className="py-3 px-4 font-bold text-[#0F1F3D] whitespace-nowrap">{r.customer.name}</td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold whitespace-nowrap">{formatEGP(r.balance)}</td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {r.customer.creditLimit === null ? 'بدون سقف' : formatEGP(r.customer.creditLimit)} · {r.customer.creditPolicy === 'block' ? 'منع' : 'تحذير'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{r.behavior.totalInvoicesConsidered}</td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                      {r.behavior.lateInvoicesCount} ({formatPercent(r.behavior.latePercentage)})
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{r.behavior.maxDelayDays} يوم</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusTag tone={ratingTone(r.behavior.rating)}>{r.behavior.ratingLabel}</StatusTag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Customer Modal */}
      <Modal
        open={partyModalOpen}
        onClose={() => setPartyModalOpen(false)}
        title={editing ? 'تعديل بيانات عميل' : 'إضافة عميل جديد'}
        size="md"
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <Field label="اسم العميل" required>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <Field label="الحد الائتماني (ج.م)" hint="اتركه فارغًا لعدم وجود سقف؛ الصفر يمنع أي مديونية جديدة في وضع المنع">
              <input type="number" min="0" step="100" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className={`${inputCls} font-mono tabular-nums`} placeholder="بدون سقف" />
            </Field>
            <Field label="سياسة التجاوز">
              <select value={creditPolicy} onChange={(e) => setCreditPolicy(e.target.value as CreditPolicy)} className={inputCls}>
                <option value="warn">تحذير وطلب موافقة صريحة</option>
                <option value="block">منع تسجيل الرحلة</option>
              </select>
            </Field>
          </div>
          {editing && (
            <Field label="سبب التعديل" required hint="يُسجَّل تعديل بيانات العميل والسياسة الائتمانية في سجل التعديلات">
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} required />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setPartyModalOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ العميل</button>
          </div>
        </form>
      </Modal>

      {/* Collection Modal */}
      <Modal
        open={Boolean(collectCustomer)}
        onClose={() => setCollectCustomer(null)}
        title={`تسجيل تحصيل من العميل: ${collectCustomer?.name ?? ''}`}
        size="md"
      >
        <form onSubmit={handleCollect} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <Field label="الرحلة المستحقة">
            <select value={colTripId} onChange={(e) => setColTripId(e.target.value)} className={inputCls}>
              <option value="">تحصيل عام على الحساب</option>
              {openTripsForCollect.map(({ trip, fin }) => (
                <option key={trip.id} value={trip.id}>
                  {trip.tripNumber} — متبقي {formatEGP(fin.customerReceivable)}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="المبلغ المحصّل (ج.م)" required>
              <input type="number" min="0.01" step="0.01" value={colAmount} onChange={(e) => setColAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} required />
            </Field>
            <Field label="التاريخ" required>
              <input type="date" value={colDate} onChange={(e) => setColDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="طريقة التحصيل">
              <select value={colMethod} onChange={(e) => setColMethod(e.target.value)} className={inputCls}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="رقم المرجع">
              <input type="text" value={colRef} onChange={(e) => setColRef(e.target.value)} className={inputCls} placeholder="رقم التحويل / الشيك" />
            </Field>
          </div>
          <Field label="ملاحظات">
            <input type="text" value={colNotes} onChange={(e) => setColNotes(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCollectCustomer(null)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPetrolCls}>حفظ التحصيل</button>
          </div>
        </form>
      </Modal>

      {/* Customer Statement Modal */}
      <Modal
        open={Boolean(statementCustomer)}
        onClose={() => setStatementCustomer(null)}
        title={`كشف حساب العميل: ${statementCustomer?.name ?? ''}`}
        size="lg"
      >
        {statementCustomer && (
          <div className="space-y-4">
            <div className="flex justify-end no-print">
              <button type="button" onClick={() => window.print()} className={btnSecondaryCls}>طباعة الكشف / PDF</button>
            </div>
            <div className="text-sm font-bold text-[#0F1F3D]">الرحلات غير الملغاة</div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-right">
                  <th className="py-2 px-2">الرحلة</th>
                  <th className="py-2 px-2">التاريخ</th>
                  <th className="py-2 px-2">الاستحقاق</th>
                  <th className="py-2 px-2">الإيراد النهائي</th>
                  <th className="py-2 px-2">صافي التحصيل</th>
                  <th className="py-2 px-2">المتبقي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.trips
                  .filter((t) => t.customerId === statementCustomer.id && t.status !== 'cancelled')
                  .map((t) => {
                    const fin = computeTripFinancials(t, data.adjustments, data.payments, []);
                    return (
                      <tr key={t.id}>
                        <td className="py-2 px-2 font-mono font-semibold">{t.tripNumber}</td>
                        <td className="py-2 px-2 font-mono">{t.tripDate}</td>
                        <td className="py-2 px-2 font-mono">{t.customerDueDate}</td>
                        <td className="py-2 px-2 font-mono tabular-nums">{formatEGP(fin.tripRevenue)}</td>
                        <td className="py-2 px-2 font-mono tabular-nums text-emerald-700">{formatEGP(fin.netCollections)}</td>
                        <td className="py-2 px-2 font-mono tabular-nums font-bold">{formatEGP(fin.customerReceivable)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
