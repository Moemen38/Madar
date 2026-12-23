import React, { useState } from 'react';
import { FileUp, RotateCcw, MessageSquarePlus, ArrowLeft } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { ALLOWED_TRIP_TRANSITIONS, computeTripFinancials } from '../../lib/finance';
import {
  ADJUSTMENT_DIRECTION_LABELS,
  EXPENSE_CATEGORY_LABELS,
  formatCairoDateTime,
  formatEGP,
  formatPercent,
  OWNERSHIP_LABELS,
  PAYMENT_METHODS,
  TRIP_STATUS_LABELS,
} from '../../lib/format';
import { AdjustmentDirection, AdjustmentTarget, ExpenseCategory, TripDocument, TripStatus } from '../../types/madar';
import { btnPetrolCls, btnPrimaryCls, btnSecondaryCls, Field, inputCls, Modal, StatusTag } from '../ui/Primitives';

export function TripDetailModal({
  tripId,
  onClose,
}: {
  tripId: string | null;
  onClose: () => void;
}) {
  const {
    data,
    today,
    transitionTripStatus,
    addTripFollowUp,
    addAdjustment,
    reverseAdjustment,
    recordPayment,
    reversePayment,
    recordExpense,
    reverseExpense,
    addTripDocument,
  } = useMadar();

  const [section, setSection] = useState<'overview' | 'finance' | 'docs' | 'log'>('overview');
  const [deliveryDate, setDeliveryDate] = useState(today);
  const [followUpNote, setFollowUpNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  // Adjustment inline form
  const [adjTarget, setAdjTarget] = useState<AdjustmentTarget>('customer');
  const [adjDir, setAdjDir] = useState<AdjustmentDirection>('addition');
  const [adjLabel, setAdjLabel] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Payment inline form
  const [payDir, setPayDir] = useState<'collection' | 'supplier_payment'>('collection');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState(PAYMENT_METHODS[0]);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Expense inline form
  const [expCat, setExpCat] = useState<ExpenseCategory>('fuel');
  const [expAmount, setExpAmount] = useState('');
  const [expLiters, setExpLiters] = useState('');
  const [expOdo, setExpOdo] = useState('');
  const [expFromAdv, setExpFromAdv] = useState(false);
  const [expNotes, setExpNotes] = useState('');

  // Document inline form
  const [docType, setDocType] = useState<TripDocument['docType']>('pod');
  const [docNote, setDocNote] = useState('');

  const trip = data.trips.find((t) => t.id === tripId);
  if (!trip) return null;

  const customer = data.parties.find((p) => p.id === trip.customerId);
  const supplier = trip.supplierId ? data.parties.find((p) => p.id === trip.supplierId) : null;
  const vehicle = data.vehicles.find((v) => v.id === trip.vehicleId);
  const driver = data.drivers.find((d) => d.id === trip.driverId);

  const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
  const tripAdjustments = data.adjustments.filter((a) => a.tripId === trip.id);
  const tripPayments = data.payments.filter((p) => p.tripId === trip.id);
  const tripExpenses = data.expenses.filter((e) => e.tripId === trip.id);
  const tripDocs = data.documents.filter((d) => d.tripId === trip.id);
  const tripFollowUps = data.followUps.filter((f) => f.tripId === trip.id);
  const tripAudit = data.auditLogs.filter((l) => l.entityId === trip.id || l.entityLabel.includes(trip.tripNumber));
  const nextStatuses = ALLOWED_TRIP_TRANSITIONS[trip.status];

  const statusTone =
    trip.status === 'delivered'
      ? 'green'
      : trip.status === 'cancelled'
      ? 'red'
      : trip.status === 'in_transit'
      ? 'blue'
      : trip.status === 'loading'
      ? 'orange'
      : 'slate';

  const handleTransition = (next: TripStatus) => {
    setActionError(null);
    const res = transitionTripStatus(
      trip.id,
      trip.version,
      next,
      next === 'delivered' ? deliveryDate : undefined,
      `تحديث الحالة إلى ${TRIP_STATUS_LABELS[next]}`
    );
    if (!res.ok) setActionError(res.error);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionError(null);
    if (file.size > 2 * 1024 * 1024) {
      setActionError('حجم الملف يتجاوز 2 ميجابايت.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' && file.size <= 150 * 1024 ? reader.result : undefined;
      const res = addTripDocument({
        tripId: trip.id,
        docType,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        referenceNote: docNote || 'مستند مرفق بالرحلة',
        dataUrl,
      });
      if (!res.ok) setActionError(res.error);
      else setDocNote('');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const reversedAdjIds = new Set(tripAdjustments.filter((a) => a.reversesId).map((a) => a.reversesId));
  const reversedPayIds = new Set(tripPayments.filter((p) => p.reversesId).map((p) => p.reversesId));
  const reversedExpIds = new Set(tripExpenses.filter((ex) => ex.reversesId).map((ex) => ex.reversesId));

  return (
    <Modal
      open={Boolean(tripId)}
      onClose={() => {
        setActionError(null);
        onClose();
      }}
      title={`تفاصيل الرحلة ${trip.tripNumber}`}
      subtitle={`${trip.origin} ← ${trip.destination} · ${trip.tripDate} · ${OWNERSHIP_LABELS[trip.source]}`}
      size="full"
    >
      <div className="space-y-5">
        {actionError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {actionError}
          </div>
        )}

        {/* Top Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-[11px] text-slate-500">الإيراد النهائي</div>
            <div className="text-base font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">
              {formatEGP(fin.tripRevenue)}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-[11px] text-slate-500">التكلفة الكلية</div>
            <div className="text-base font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">
              {formatEGP(fin.tripCost)}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-[11px] text-slate-500">الربح التشغيلي</div>
            <div
              className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                fin.tripProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatEGP(fin.tripProfit)}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-[11px] text-slate-500">هامش الربح</div>
            <div className="text-base font-bold font-mono tabular-nums text-[#0F766E] mt-0.5">
              {formatPercent(fin.profitMarginPct)}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-[11px] text-slate-500">الحالة</div>
            <div className="mt-1">
              <StatusTag tone={statusTone}>{TRIP_STATUS_LABELS[trip.status]}</StatusTag>
            </div>
          </div>
        </div>

        {/* Sub Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {[
            { id: 'overview', label: 'البيانات والتشغيل' },
            { id: 'finance', label: 'الحركات المالية والبنود' },
            { id: 'docs', label: `المستندات (${tripDocs.length})` },
            { id: 'log', label: `المتابعة والتعديلات (${tripFollowUps.length + tripAudit.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id as typeof section)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                section === t.id ? 'bg-white text-[#0F1F3D] shadow-sm' : 'text-slate-600 hover:text-[#0F1F3D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {section === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div className="border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">العميل</div>
                <div className="font-bold text-[#0F1F3D] mt-1">{customer?.name ?? 'غير معروف'}</div>
                <div className="text-xs text-slate-500 mt-1">الاستحقاق: {trip.customerDueDate}</div>
                <div className="text-xs font-semibold text-amber-800 mt-1 font-mono tabular-nums">
                  متبقي التحصيل: {formatEGP(fin.customerReceivable)}
                </div>
              </div>
              <div className="border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">السيارة والمصدر</div>
                <div className="font-bold text-[#0F1F3D] mt-1">{vehicle?.plateNumber ?? '-'}</div>
                <div className="text-xs text-slate-500 mt-1">{vehicle?.vehicleType} · {OWNERSHIP_LABELS[trip.source]}</div>
                {supplier && (
                  <div className="text-xs text-[#0F766E] font-semibold mt-1">
                    المورد: {supplier.name} · متبقي: {formatEGP(fin.supplierPayable)}
                  </div>
                )}
              </div>
              <div className="border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">السائق</div>
                <div className="font-bold text-[#0F1F3D] mt-1">{driver?.name ?? '-'}</div>
                <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">{driver?.phone}</div>
              </div>
              <div className="border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">الشحنة والمسافة</div>
                <div className="font-bold text-[#0F1F3D] mt-1">{trip.cargoType} ({trip.weightTons} طن)</div>
                <div className="text-xs text-slate-500 mt-1">
                  محمّلة: {trip.loadedDistanceKm} كم · فارغة: {trip.emptyDistanceKm} كم
                </div>
              </div>
            </div>

            {/* Lifecycle Transition Box */}
            {nextStatuses.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="text-sm font-bold text-[#0F1F3D]">الانتقال في دورة حياة الرحلة</div>
                <div className="flex flex-wrap items-end gap-3">
                  {nextStatuses.includes('delivered') && (
                    <Field label="تاريخ التسليم الفعلي">
                      <input
                        type="date"
                        min={trip.tripDate}
                        max={today}
                        value={deliveryDate}
                        onChange={(e) => setDeliveryDate(e.target.value)}
                        className={inputCls}
                      />
                    </Field>
                  )}
                  {nextStatuses.map((ns) => (
                    <button
                      key={ns}
                      type="button"
                      onClick={() => handleTransition(ns)}
                      className={
                        ns === 'cancelled'
                          ? 'inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700'
                          : btnPetrolCls
                      }
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>تحويل إلى «{TRIP_STATUS_LABELS[ns]}»</span>
                    </button>
                  ))}
                </div>
                <div className="text-xs text-slate-500">
                  آخر تحديث للحالة: {formatCairoDateTime(trip.statusUpdatedAt)} · آخر متابعة: {formatCairoDateTime(trip.lastFollowUpAt)}
                </div>
              </div>
            )}

            {/* Quick Follow-Up Note */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="text-sm font-bold text-[#0F1F3D]">تسجيل ملاحظة متابعة تشغيلية (تُعيد احتساب مهلة التأخر)</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  placeholder="مثال: تم التواصل مع السائق ووصل إلى الكيلو 120..."
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = addTripFollowUp(trip.id, followUpNote);
                    if (!res.ok) setActionError(res.error);
                    else setFollowUpNote('');
                  }}
                  className={btnPrimaryCls}
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  <span>حفظ المتابعة</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {section === 'finance' && (
          <div className="space-y-6">
            {/* Financial Breakdown Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">البيع الأصلي / الإضافات / الخصومات</div>
                <div className="font-mono tabular-nums font-bold text-[#0F1F3D] mt-1">
                  {formatEGP(fin.baseSellingPrice)} / +{formatEGP(fin.customerAdditions)} / -{formatEGP(fin.customerDiscounts)}
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">صافي التحصيل / المتبقي من العميل</div>
                <div className="font-mono tabular-nums font-bold text-emerald-700 mt-1">
                  {formatEGP(fin.netCollections)} / {formatEGP(fin.customerReceivable)}
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">تكلفة المورد / مصروفات الرحلة</div>
                <div className="font-mono tabular-nums font-bold text-[#0F1F3D] mt-1">
                  {formatEGP(fin.supplierCost)} / {formatEGP(fin.tripExpenses)}
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">صافي المدفوع للمورد / المتبقي</div>
                <div className="font-mono tabular-nums font-bold text-[#0F766E] mt-1">
                  {formatEGP(fin.netSupplierPayments)} / {formatEGP(fin.supplierPayable)}
                </div>
              </div>
            </div>

            {/* Record Collection / Supplier Payment */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#0F1F3D]">تسجيل تحصيل عميل أو دفعة لمورد</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                <Field label="نوع الحركة">
                  <select
                    value={payDir}
                    onChange={(e) => setPayDir(e.target.value as 'collection' | 'supplier_payment')}
                    className={inputCls}
                  >
                    <option value="collection">تحصيل من العميل</option>
                    {trip.source === 'supplier' && (
                      <option value="supplier_payment">دفعة للمورد</option>
                    )}
                  </select>
                </Field>
                <Field label="المبلغ (ج.م)">
                  <input type="number" min="0" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
                </Field>
                <Field label="طريقة الدفع">
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className={inputCls}>
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </Field>
                <Field label="مرجع">
                  <input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} className={inputCls} placeholder="رقم الإيصال" />
                </Field>
                <Field label="ملاحظات">
                  <input type="text" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputCls} />
                </Field>
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    const partyId = payDir === 'collection' ? trip.customerId : trip.supplierId || '';
                    const res = recordPayment({
                      direction: payDir,
                      partyId,
                      tripId: trip.id,
                      invoiceId: null,
                      amount: parseFloat(payAmount) || 0,
                      date: today,
                      method: payMethod,
                      reference: payRef,
                      notes: payNotes,
                    });
                    if (!res.ok) setActionError(res.error);
                    else {
                      setPayAmount('');
                      setPayRef('');
                      setPayNotes('');
                    }
                  }}
                  className={btnPrimaryCls}
                >
                  تسجيل الحركة
                </button>
              </div>
              {tripPayments.length > 0 && (
                <div className="overflow-x-auto pt-2">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 text-right">
                        <th className="py-2 px-2">التاريخ</th>
                        <th className="py-2 px-2">النوع</th>
                        <th className="py-2 px-2">المبلغ</th>
                        <th className="py-2 px-2">الطريقة</th>
                        <th className="py-2 px-2">ملاحظات</th>
                        <th className="py-2 px-2">إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tripPayments.map((p) => {
                        const alreadyReversed = reversedPayIds.has(p.id);
                        return (
                          <tr key={p.id} className="border-b border-slate-100">
                            <td className="py-2 px-2 font-mono">{p.date}</td>
                            <td className="py-2 px-2">
                              {p.isReversal ? (
                                <StatusTag tone="red">قيد عكسي</StatusTag>
                              ) : (
                                <StatusTag tone={p.direction === 'collection' ? 'green' : 'petrol'}>
                                  {p.direction === 'collection' ? 'تحصيل' : 'دفعة مورد'}
                                </StatusTag>
                              )}
                            </td>
                            <td className={`py-2 px-2 font-mono font-bold tabular-nums ${p.amount < 0 ? 'text-red-700' : 'text-[#0F1F3D]'}`}>
                              {formatEGP(p.amount)}
                            </td>
                            <td className="py-2 px-2">{p.method}</td>
                            <td className="py-2 px-2 text-slate-600">{p.notes || p.reference}</td>
                            <td className="py-2 px-2">
                              {!p.isReversal && !alreadyReversed && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = reversePayment(p.id, 'عكس حركة من تفاصيل الرحلة');
                                    if (!res.ok) setActionError(res.error);
                                  }}
                                  className="inline-flex items-center gap-1 text-red-700 hover:underline font-semibold"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>عكس</span>
                                </button>
                              )}
                              {alreadyReversed && <span className="text-slate-400">معكوسة</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Record Financial Adjustment */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#0F1F3D]">إضافات وخصومات مالية على الرحلة</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                <Field label="الطرف">
                  <select value={adjTarget} onChange={(e) => setAdjTarget(e.target.value as AdjustmentTarget)} className={inputCls}>
                    <option value="customer">العميل</option>
                    {trip.source === 'supplier' && <option value="supplier">المورد</option>}
                  </select>
                </Field>
                <Field label="الاتجاه">
                  <select value={adjDir} onChange={(e) => setAdjDir(e.target.value as AdjustmentDirection)} className={inputCls}>
                    <option value="addition">إضافة</option>
                    <option value="discount">خصم</option>
                  </select>
                </Field>
                <Field label="اسم البند">
                  <input type="text" value={adjLabel} onChange={(e) => setAdjLabel(e.target.value)} className={inputCls} placeholder="رسوم انتظار" />
                </Field>
                <Field label="القيمة (ج.م)">
                  <input type="number" min="0" step="0.01" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
                </Field>
                <Field label="السبب">
                  <input type="text" value={adjReason} onChange={(e) => setAdjReason(e.target.value)} className={inputCls} placeholder="تأخر التفريغ" />
                </Field>
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    const res = addAdjustment({
                      tripId: trip.id,
                      target: adjTarget,
                      direction: adjDir,
                      label: adjLabel,
                      amount: parseFloat(adjAmount) || 0,
                      date: today,
                      reason: adjReason,
                    });
                    if (!res.ok) setActionError(res.error);
                    else {
                      setAdjLabel('');
                      setAdjAmount('');
                      setAdjReason('');
                    }
                  }}
                  className={btnPetrolCls}
                >
                  إضافة البند
                </button>
              </div>
              {tripAdjustments.length > 0 && (
                <div className="overflow-x-auto pt-2">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 text-right">
                        <th className="py-2 px-2">البند</th>
                        <th className="py-2 px-2">الطرف / الاتجاه</th>
                        <th className="py-2 px-2">المبلغ</th>
                        <th className="py-2 px-2">السبب</th>
                        <th className="py-2 px-2">إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tripAdjustments.map((a) => {
                        const isRev = reversedAdjIds.has(a.id);
                        return (
                          <tr key={a.id} className="border-b border-slate-100">
                            <td className="py-2 px-2 font-semibold">{a.label}</td>
                            <td className="py-2 px-2">
                              {a.target === 'customer' ? 'العميل' : 'المورد'} · {ADJUSTMENT_DIRECTION_LABELS[a.direction]}
                            </td>
                            <td className="py-2 px-2 font-mono font-bold tabular-nums">{formatEGP(a.amount)}</td>
                            <td className="py-2 px-2 text-slate-600">{a.reason}</td>
                            <td className="py-2 px-2">
                              {!a.isReversal && !isRev && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = reverseAdjustment(a.id, 'عكس بند مالي من تفاصيل الرحلة');
                                    if (!res.ok) setActionError(res.error);
                                  }}
                                  className="text-red-700 hover:underline font-semibold"
                                >
                                  عكس
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Record Trip Expense */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#0F1F3D]">تسجيل مصروف للرحلة</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                <Field label="النوع">
                  <select value={expCat} onChange={(e) => setExpCat(e.target.value as ExpenseCategory)} className={inputCls}>
                    {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </Field>
                <Field label="المبلغ (ج.م)">
                  <input type="number" min="0" step="0.01" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
                </Field>
                <Field label="لترات الوقود">
                  <input type="number" min="0" value={expLiters} onChange={(e) => setExpLiters(e.target.value)} disabled={expCat !== 'fuel'} className={`${inputCls} font-mono tabular-nums`} />
                </Field>
                <Field label="قراءة العداد">
                  <input type="number" min="0" value={expOdo} onChange={(e) => setExpOdo(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
                </Field>
                <Field label="ملاحظات">
                  <input type="text" value={expNotes} onChange={(e) => setExpNotes(e.target.value)} className={inputCls} />
                </Field>
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    const res = recordExpense({
                      date: today,
                      category: expCat,
                      amount: parseFloat(expAmount) || 0,
                      vehicleId: trip.vehicleId,
                      tripId: trip.id,
                      driverId: trip.driverId,
                      paidFromAdvance: expFromAdv,
                      fuelLiters: parseFloat(expLiters) || null,
                      odometerKm: parseFloat(expOdo) || null,
                      notes: expNotes,
                    });
                    if (!res.ok) setActionError(res.error);
                    else {
                      setExpAmount('');
                      setExpLiters('');
                      setExpOdo('');
                      setExpNotes('');
                      setExpFromAdv(false);
                    }
                  }}
                  className={btnSecondaryCls}
                >
                  تسجيل مصروف
                </button>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={expFromAdv}
                  onChange={(e) => setExpFromAdv(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>سُدّد المصروف من عهدة السائق ({driver?.name})</span>
              </label>
              {tripExpenses.length > 0 && (
                <div className="overflow-x-auto pt-2">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 text-right">
                        <th className="py-2 px-2">التاريخ</th>
                        <th className="py-2 px-2">النوع</th>
                        <th className="py-2 px-2">المبلغ</th>
                        <th className="py-2 px-2">التفاصيل</th>
                        <th className="py-2 px-2">إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tripExpenses.map((ex) => {
                        const isRev = reversedExpIds.has(ex.id);
                        return (
                          <tr key={ex.id} className="border-b border-slate-100">
                            <td className="py-2 px-2 font-mono">{ex.date}</td>
                            <td className="py-2 px-2">{EXPENSE_CATEGORY_LABELS[ex.category]}</td>
                            <td className="py-2 px-2 font-mono font-bold tabular-nums">{formatEGP(ex.amount)}</td>
                            <td className="py-2 px-2 text-slate-600">
                              {ex.notes} {ex.paidFromAdvance ? '· من العهدة' : ''}
                            </td>
                            <td className="py-2 px-2">
                              {!ex.isReversal && !isRev && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = reverseExpense(ex.id, 'عكس مصروف من تفاصيل الرحلة');
                                    if (!res.ok) setActionError(res.error);
                                  }}
                                  className="text-red-700 hover:underline font-semibold"
                                >
                                  عكس
                                </button>
                              )}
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
        )}

        {section === 'docs' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3 border border-slate-200 rounded-xl p-4 bg-slate-50">
              <Field label="نوع المستند">
                <select value={docType} onChange={(e) => setDocType(e.target.value as TripDocument['docType'])} className={inputCls}>
                  <option value="pod">إثبات تسليم (POD)</option>
                  <option value="trip_doc">مستند رحلة</option>
                  <option value="invoice">فاتورة</option>
                  <option value="supporting">ملف داعم</option>
                </select>
              </Field>
              <Field label="مرجع / ملاحظة">
                <input type="text" value={docNote} onChange={(e) => setDocNote(e.target.value)} className={inputCls} placeholder="توقيع المخزن..." />
              </Field>
              <label className={`${btnPrimaryCls} cursor-pointer`}>
                <FileUp className="w-4 h-4" />
                <span>رفع ملف (PDF / صورة)</span>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {tripDocs.length === 0 ? (
              <div className="text-sm text-slate-500 text-center py-8 border border-dashed border-slate-300 rounded-xl">
                لا توجد مستندات مرفقة بهذه الرحلة بعد.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {tripDocs.map((d) => (
                  <div key={d.id} className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#0F1F3D] truncate">{d.fileName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {d.docType === 'pod' ? 'إثبات تسليم' : d.docType === 'invoice' ? 'فاتورة' : d.docType === 'trip_doc' ? 'مستند رحلة' : 'داعم'} · {(d.sizeBytes / 1024).toFixed(1)} KB · {formatCairoDateTime(d.uploadedAt)}
                      </div>
                      {d.referenceNote && <div className="text-xs text-slate-600 mt-1">{d.referenceNote}</div>}
                    </div>
                    {d.dataUrl && (
                      <a
                        href={d.dataUrl}
                        download={d.fileName}
                        className="px-3 py-1.5 text-xs font-semibold text-[#0F766E] bg-teal-50 rounded-lg border border-teal-200 hover:bg-teal-100 shrink-0"
                      >
                        تنزيل
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {section === 'log' && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-[#0F1F3D]">ملاحظات المتابعة التشغيلية</h3>
            {tripFollowUps.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد متابعات مسجلة.</p>
            ) : (
              <div className="space-y-2">
                {tripFollowUps.map((f) => (
                  <div key={f.id} className="border border-slate-200 rounded-lg p-3 text-xs">
                    <div className="font-semibold text-[#0F1F3D]">{f.note}</div>
                    <div className="text-slate-500 mt-1">{f.authorName} · {formatCairoDateTime(f.createdAt)}</div>
                  </div>
                ))}
              </div>
            )}

            <h3 className="text-sm font-bold text-[#0F1F3D] pt-2 border-t border-slate-200">سجل التعديلات والحركات</h3>
            {tripAudit.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد تعديلات مسجلة بعد.</p>
            ) : (
              <div className="space-y-2">
                {tripAudit.map((l) => (
                  <div key={l.id} className="border border-slate-200 rounded-lg p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0F1F3D]">{l.action}</span>
                      <span className="text-slate-500">{formatCairoDateTime(l.timestamp)}</span>
                    </div>
                    <div className="text-slate-600 mt-1">{l.actorName} · السبب: {l.reason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
