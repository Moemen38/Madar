import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Printer, XCircle, Layers } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { computeInvoicePaidAmount, computeInvoiceRemaining, computeTripFinancials } from '../../lib/finance';
import { exportRowsToCsv, formatEGP, PAYMENT_METHODS, round2 } from '../../lib/format';
import { Invoice, InvoiceType, PaymentDirection } from '../../types/madar';
import { btnPetrolCls, btnPrimaryCls, btnSecondaryCls, EmptyState, Field, inputCls, KpiCard, Modal, StatusTag, Toolbar } from '../ui/Primitives';

export function InvoicesView() {
  const { data, today, issueInvoice, cancelInvoice, recordBulkSettlement, navFocusSearch, clearNavFocusSearch } = useMadar();
  const [subTab, setSubTab] = useState<'invoices' | 'settlements'>('invoices');
  const [typeFilter, setTypeFilter] = useState<'all' | InvoiceType>('all');
  const [search, setSearch] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const [settlementOpen, setSettlementOpen] = useState(false);
  const [printInv, setPrintInv] = useState<Invoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Issue invoice state
  const [invType, setInvType] = useState<InvoiceType>('sales');
  const [partyId, setPartyId] = useState('');
  const [selectedTripIds, setSelectedTripIds] = useState<string[]>([]);
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState(today);
  const [notes, setNotes] = useState('');

  // Bulk settlement state
  const [stlDir, setStlDir] = useState<PaymentDirection>('collection');
  const [stlPartyId, setStlPartyId] = useState('');
  const [stlDate, setStlDate] = useState(today);
  const [stlMethod, setStlMethod] = useState(PAYMENT_METHODS[0]);
  const [stlRef, setStlRef] = useState('');
  const [stlNotes, setStlNotes] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (navFocusSearch) {
      setSearch(navFocusSearch);
      clearNavFocusSearch();
    }
  }, [navFocusSearch, clearNavFocusSearch]);

  const filteredInvoices = useMemo(() => {
    return data.invoices.filter((inv) => {
      if (typeFilter !== 'all' && inv.type !== typeFilter) return false;
      if (search.trim()) {
        const text = `${inv.invoiceNumber} ${inv.partyNameSnapshot}`.toLowerCase();
        if (!text.includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [data.invoices, typeFilter, search]);

  const partyOptions = useMemo(
    () => data.parties.filter((p) => p.type === (invType === 'sales' ? 'customer' : 'supplier')),
    [data.parties, invType]
  );

  const eligibleTrips = useMemo(() => {
    if (!partyId) return [];
    const activeInvoicedIds = new Set(
      data.invoices.filter((i) => i.type === invType && i.status === 'active').flatMap((i) => i.tripIds)
    );
    return data.trips
      .filter((t) => {
        if (t.status !== 'delivered' || activeInvoicedIds.has(t.id)) return false;
        if (invType === 'sales') return t.customerId === partyId;
        return t.source === 'supplier' && t.supplierId === partyId;
      })
      .map((t) => {
        const fin = computeTripFinancials(t, data.adjustments, data.payments, []);
        return { trip: t, amount: invType === 'sales' ? fin.tripRevenue : fin.supplierCost };
      });
  }, [partyId, invType, data]);

  const stlPartyOptions = useMemo(
    () => data.parties.filter((p) => p.type === (stlDir === 'collection' ? 'customer' : 'supplier')),
    [data.parties, stlDir]
  );

  const stlOpenInvoices = useMemo(() => {
    if (!stlPartyId) return [];
    const targetType: InvoiceType = stlDir === 'collection' ? 'sales' : 'purchase';
    return data.invoices
      .filter((i) => i.type === targetType && i.status === 'active' && i.partyId === stlPartyId)
      .map((i) => ({ invoice: i, remaining: computeInvoiceRemaining(i, data.payments) }))
      .filter((x) => x.remaining > 0.01);
  }, [stlPartyId, stlDir, data]);

  const stlTotalAllocated = round2(
    Object.values(allocMap).reduce((s, v) => s + (parseFloat(v) || 0), 0)
  );

  const handleIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = issueInvoice({ type: invType, partyId, tripIds: selectedTripIds, issueDate, dueDate, notes });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setIssueOpen(false);
    setSelectedTripIds([]);
    setNotes('');
  };

  const handleSettlementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const allocations = stlOpenInvoices
      .map(({ invoice }) => ({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        amount: parseFloat(allocMap[invoice.id] || '0') || 0,
      }))
      .filter((a) => a.amount > 0);
    const res = recordBulkSettlement({
      direction: stlDir,
      partyId: stlPartyId,
      date: stlDate,
      method: stlMethod,
      reference: stlRef,
      notes: stlNotes,
      allocations,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSettlementOpen(false);
    setAllocMap({});
    setStlRef('');
    setStlNotes('');
  };

  const totalSalesInv = data.invoices.filter((i) => i.type === 'sales' && i.status === 'active').reduce((s, i) => s + i.totalAmount, 0);
  const totalPurchaseInv = data.invoices.filter((i) => i.type === 'purchase' && i.status === 'active').reduce((s, i) => s + i.totalAmount, 0);
  const totalUnpaidSales = data.invoices.filter((i) => i.type === 'sales' && i.status === 'active').reduce((s, i) => s + computeInvoiceRemaining(i, data.payments), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">الفواتير والتسويات</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            إصدار فواتير البيع والشراء المجمعة، طباعة الفاتورة، وتنفيذ التسويات الجماعية
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { setError(null); setSettlementOpen(true); }} className={btnPetrolCls}>
            <Layers className="w-4 h-4" />
            <span>تسوية جماعية</span>
          </button>
          <button type="button" onClick={() => { setError(null); setIssueOpen(true); }} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            <span>إصدار فاتورة</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
        <KpiCard label="إجمالي فواتير البيع النشطة" value={formatEGP(totalSalesInv)} />
        <KpiCard label="المتبقي غير المحصّل (مبيعات)" value={formatEGP(totalUnpaidSales)} tone={totalUnpaidSales > 0 ? 'orange' : 'green'} />
        <KpiCard label="إجمالي فواتير الشراء النشطة" value={formatEGP(totalPurchaseInv)} tone="petrol" />
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit no-print">
        <button
          type="button"
          onClick={() => setSubTab('invoices')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-md ${subTab === 'invoices' ? 'bg-white text-[#0F1F3D] shadow-sm' : 'text-slate-600'}`}
        >
          الفواتير ({data.invoices.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('settlements')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-md ${subTab === 'settlements' ? 'bg-white text-[#0F1F3D] shadow-sm' : 'text-slate-600'}`}
        >
          التسويات الجماعية ({data.bulkSettlements.length})
        </button>
      </div>

      {subTab === 'invoices' ? (
        <>
          <Toolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="ابحث برقم الفاتورة أو اسم الطرف..."
            onExportCsv={() =>
              exportRowsToCsv(
                'madar-invoices',
                ['رقم الفاتورة', 'النوع', 'الطرف', 'الإصدار', 'الاستحقاق', 'الإجمالي', 'المدفوع', 'المتبقي', 'الحالة'],
                filteredInvoices.map((i) => [
                  i.invoiceNumber,
                  i.type === 'sales' ? 'بيع' : 'شراء',
                  i.partyNameSnapshot,
                  i.issueDate,
                  i.dueDate,
                  i.totalAmount,
                  computeInvoicePaidAmount(i, data.payments),
                  computeInvoiceRemaining(i, data.payments),
                  i.status === 'active' ? 'نشطة' : 'ملغاة',
                ])
              )
            }
            extra={
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | InvoiceType)} className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg">
                <option value="all">بيع وشراء</option>
                <option value="sales">فواتير بيع</option>
                <option value="purchase">فواتير شراء</option>
              </select>
            }
          />

          {filteredInvoices.length === 0 ? (
            <EmptyState title="لا توجد فواتير" description="أصدر أول فاتورة بيع أو شراء لرحلات مسلّمة." actionLabel="إصدار فاتورة" onAction={() => setIssueOpen(true)} />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden no-print">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                      <th className="py-3 px-4 font-semibold">رقم الفاتورة</th>
                      <th className="py-3 px-4 font-semibold">النوع</th>
                      <th className="py-3 px-4 font-semibold">الطرف</th>
                      <th className="py-3 px-4 font-semibold">الإصدار / الاستحقاق</th>
                      <th className="py-3 px-4 font-semibold">الإجمالي</th>
                      <th className="py-3 px-4 font-semibold">المدفوع / المتبقي</th>
                      <th className="py-3 px-4 font-semibold">الحالة</th>
                      <th className="py-3 px-4 font-semibold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInvoices.map((inv) => {
                      const paid = computeInvoicePaidAmount(inv, data.payments);
                      const rem = computeInvoiceRemaining(inv, data.payments);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-bold text-[#0F1F3D] whitespace-nowrap">{inv.invoiceNumber}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <StatusTag tone={inv.type === 'sales' ? 'blue' : 'petrol'}>
                              {inv.type === 'sales' ? 'فاتورة بيع' : 'فاتورة شراء'}
                            </StatusTag>
                          </td>
                          <td className="py-3 px-4 font-medium whitespace-nowrap">{inv.partyNameSnapshot}</td>
                          <td className="py-3 px-4 text-xs font-mono whitespace-nowrap">
                            <div>{inv.issueDate}</div>
                            <div className="text-slate-500">استحقاق: {inv.dueDate}</div>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold tabular-nums whitespace-nowrap">{formatEGP(inv.totalAmount)}</td>
                          <td className="py-3 px-4 text-xs font-mono tabular-nums whitespace-nowrap">
                            <div className="text-emerald-700">مدفوع: {formatEGP(paid)}</div>
                            <div className={rem > 0 ? 'text-amber-700 font-bold' : 'text-slate-500'}>متبقي: {formatEGP(rem)}</div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <StatusTag tone={inv.status === 'active' ? (rem <= 0.01 ? 'green' : 'blue') : 'red'}>
                              {inv.status === 'cancelled' ? 'ملغاة' : rem <= 0.01 ? 'مسددة بالكامل' : 'نشطة'}
                            </StatusTag>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-3 text-xs font-semibold">
                              <button type="button" onClick={() => setPrintInv(inv)} className="inline-flex items-center gap-1 text-[#0F1F3D] hover:underline">
                                <Printer className="w-3.5 h-3.5" />
                                <span>طباعة</span>
                              </button>
                              {inv.status === 'active' && Math.abs(paid) < 0.01 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = cancelInvoice(inv.id, 'إلغاء فاتورة غير مسددة وتحرير الرحلات');
                                    if (!res.ok) setError(res.error);
                                  }}
                                  className="inline-flex items-center gap-1 text-red-700 hover:underline"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>إلغاء</span>
                                </button>
                              )}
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
        </>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden no-print">
          {data.bulkSettlements.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              لا توجد تسويات جماعية مسجلة بعد. استخدم زر «تسوية جماعية» لتوزيع تحصيل أو دفعة على عدة فواتير.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-right">
                  <th className="py-3 px-4 font-semibold">رقم التسوية</th>
                  <th className="py-3 px-4 font-semibold">الطرف</th>
                  <th className="py-3 px-4 font-semibold">التاريخ</th>
                  <th className="py-3 px-4 font-semibold">الإجمالي الموزع</th>
                  <th className="py-3 px-4 font-semibold">الفواتير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.bulkSettlements.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-mono font-bold">{s.settlementNumber}</td>
                    <td className="py-3 px-4">{data.parties.find((p) => p.id === s.partyId)?.name ?? '-'}</td>
                    <td className="py-3 px-4 font-mono text-xs">{s.date}</td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700">{formatEGP(s.totalAmount)}</td>
                    <td className="py-3 px-4 text-xs">
                      {s.allocations.map((a) => `${a.invoiceNumber}: ${formatEGP(a.amount)}`).join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Standalone Printable Invoice Overlay */}
      {printInv && (
        <div className="fixed inset-0 z-50 bg-white overflow-y-auto p-6 md:p-10 print-container">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex items-center justify-between gap-3 no-print border-b border-slate-200 pb-4">
              <div className="font-bold text-[#0F1F3D]">معاينة طباعة الفاتورة</div>
              <div className="flex gap-2">
                <button type="button" onClick={() => window.print()} className={btnPrimaryCls}>
                  <Printer className="w-4 h-4" />
                  <span>طباعة / حفظ PDF</span>
                </button>
                <button type="button" onClick={() => setPrintInv(null)} className={btnSecondaryCls}>إغلاق</button>
              </div>
            </div>
            <div className="border border-slate-300 rounded-xl p-8 space-y-6">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5">
                <div>
                  <h2 className="text-2xl font-bold text-[#0F1F3D]">{data.settings.companyName}</h2>
                  <p className="text-xs text-slate-500 mt-1">خدمات النقل البري · الجنيه المصري (EGP)</p>
                </div>
                <div className="text-left">
                  <div className="text-lg font-bold text-[#0F766E]">{printInv.type === 'sales' ? 'فاتورة بيع' : 'فاتورة شراء'}</div>
                  <div className="font-mono font-bold text-sm mt-1">{printInv.invoiceNumber}</div>
                  <div className="text-xs text-slate-500 mt-1">تاريخ الإصدار: {printInv.issueDate}</div>
                  <div className="text-xs text-slate-500">تاريخ الاستحقاق: {printInv.dueDate}</div>
                </div>
              </div>
              <div className="bg-slate-50 p-4 rounded-lg text-sm">
                <div className="text-xs text-slate-500">{printInv.type === 'sales' ? 'إلى العميل' : 'من المورد'}</div>
                <div className="font-bold text-[#0F1F3D] mt-0.5">{printInv.partyNameSnapshot}</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {printInv.partyAddressSnapshot} {printInv.partyTaxNumberSnapshot ? `· رقم ضريبي: ${printInv.partyTaxNumberSnapshot}` : ''}
                </div>
              </div>
              <table className="w-full text-sm border border-slate-200">
                <thead>
                  <tr className="bg-slate-100 text-right text-xs">
                    <th className="py-2.5 px-3 border-b border-slate-200">رقم الرحلة</th>
                    <th className="py-2.5 px-3 border-b border-slate-200">التاريخ</th>
                    <th className="py-2.5 px-3 border-b border-slate-200">خط السير والبيان</th>
                    <th className="py-2.5 px-3 border-b border-slate-200">القيمة (ج.م)</th>
                  </tr>
                </thead>
                <tbody>
                  {printInv.lineItems.map((li) => (
                    <tr key={li.tripId} className="border-b border-slate-100">
                      <td className="py-2.5 px-3 font-mono">{li.tripNumber}</td>
                      <td className="py-2.5 px-3 font-mono text-xs">{li.tripDate}</td>
                      <td className="py-2.5 px-3">{li.route} · {li.cargoType}</td>
                      <td className="py-2.5 px-3 font-mono font-bold tabular-nums">{formatEGP(li.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={3} className="py-3 px-3 text-left">إجمالي الفاتورة</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#0F1F3D]">{formatEGP(printInv.totalAmount)}</td>
                  </tr>
                </tfoot>
              </table>
              {printInv.notes && <p className="text-xs text-slate-600">ملاحظات: {printInv.notes}</p>}
            </div>
          </div>
        </div>
      )}

      {/* Issue Invoice Modal */}
      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title="إصدار فاتورة مجمعة جديدة" size="lg">
        <form onSubmit={handleIssueSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="نوع الفاتورة">
              <select value={invType} onChange={(e) => { setInvType(e.target.value as InvoiceType); setPartyId(''); setSelectedTripIds([]); }} className={inputCls}>
                <option value="sales">فاتورة بيع (عميل)</option>
                <option value="purchase">فاتورة شراء (مورد)</option>
              </select>
            </Field>
            <Field label={invType === 'sales' ? 'العميل' : 'المورد'} required>
              <select value={partyId} onChange={(e) => { setPartyId(e.target.value); setSelectedTripIds([]); }} className={inputCls} required>
                <option value="">اختر الطرف...</option>
                {partyOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="تاريخ الإصدار" required>
              <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="تاريخ الاستحقاق" required>
              <input type="date" min={issueDate} value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} required />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-[#0F1F3D]">اختر الرحلات المسلّمة غير المفوترة</div>
            {!partyId ? (
              <p className="text-xs text-slate-500">اختر الطرف أولًا لعرض رحلاته المتاحة للفوترة.</p>
            ) : eligibleTrips.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد رحلات مسلّمة غير مفوترة لهذا الطرف.</p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {eligibleTrips.map(({ trip, amount }) => (
                  <label key={trip.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs hover:bg-slate-50 cursor-pointer">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedTripIds.includes(trip.id)}
                        onChange={(e) =>
                          setSelectedTripIds((prev) =>
                            e.target.checked ? [...prev, trip.id] : prev.filter((id) => id !== trip.id)
                          )
                        }
                        className="accent-[#0F766E]"
                      />
                      <span className="font-mono font-semibold">{trip.tripNumber}</span>
                      <span className="text-slate-600">{trip.origin} ← {trip.destination}</span>
                    </span>
                    <span className="font-mono font-bold tabular-nums">{formatEGP(amount)}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <Field label="ملاحظات">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setIssueOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" disabled={selectedTripIds.length === 0} className={btnPrimaryCls}>إصدار الفاتورة</button>
          </div>
        </form>
      </Modal>

      {/* Bulk Settlement Modal */}
      <Modal open={settlementOpen} onClose={() => setSettlementOpen(false)} title="تسوية جماعية على عدة فواتير" size="lg">
        <form onSubmit={handleSettlementSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="الاتجاه">
              <select value={stlDir} onChange={(e) => { setStlDir(e.target.value as PaymentDirection); setStlPartyId(''); setAllocMap({}); }} className={inputCls}>
                <option value="collection">تحصيل من عميل</option>
                <option value="supplier_payment">دفعة لمورد</option>
              </select>
            </Field>
            <Field label="الطرف" required>
              <select value={stlPartyId} onChange={(e) => { setStlPartyId(e.target.value); setAllocMap({}); }} className={inputCls} required>
                <option value="">اختر الطرف...</option>
                {stlPartyOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="التاريخ">
              <input type="date" value={stlDate} onChange={(e) => setStlDate(e.target.value)} className={inputCls} required />
            </Field>
            <Field label="الطريقة">
              <select value={stlMethod} onChange={(e) => setStlMethod(e.target.value)} className={inputCls}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          {stlOpenInvoices.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-right">
                    <th className="py-2 px-3">الفاتورة</th>
                    <th className="py-2 px-3">المستحق المتبقي</th>
                    <th className="py-2 px-3">المبلغ المخصص</th>
                    <th className="py-2 px-3">المتبقي بعد التوزيع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stlOpenInvoices.map(({ invoice, remaining }) => {
                    const alloc = parseFloat(allocMap[invoice.id] || '0') || 0;
                    return (
                      <tr key={invoice.id}>
                        <td className="py-2 px-3 font-mono font-bold">{invoice.invoiceNumber}</td>
                        <td className="py-2 px-3 font-mono tabular-nums">{formatEGP(remaining)}</td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="0"
                            max={remaining}
                            step="0.01"
                            value={allocMap[invoice.id] ?? ''}
                            onChange={(e) => setAllocMap((prev) => ({ ...prev, [invoice.id]: e.target.value }))}
                            className="w-32 px-2 py-1 border border-slate-300 rounded font-mono tabular-nums"
                            placeholder="0"
                          />
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums font-semibold">
                          {formatEGP(Math.max(0, round2(remaining - alloc)))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={2} className="py-2.5 px-3">إجمالي المبلغ الموزع</td>
                    <td colSpan={2} className="py-2.5 px-3 font-mono text-[#0F766E]">{formatEGP(stlTotalAllocated)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="رقم المرجع">
              <input type="text" value={stlRef} onChange={(e) => setStlRef(e.target.value)} className={inputCls} />
            </Field>
            <Field label="ملاحظات">
              <input type="text" value={stlNotes} onChange={(e) => setStlNotes(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setSettlementOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" disabled={stlTotalAllocated <= 0} className={btnPetrolCls}>تنفيذ التسوية الجماعية</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
