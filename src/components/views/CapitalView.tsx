import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Save } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { computeVehicleProfitability } from '../../lib/finance';
import { exportRowsToCsv, formatEGP, formatPercent, round2 } from '../../lib/format';
import { btnPetrolCls, btnPrimaryCls, Field, inputCls, KpiCard, Toolbar } from '../ui/Primitives';

export function CapitalView() {
  const { data, today, saveVehiclePartners } = useMadar();
  const companyVehicles = useMemo(
    () => data.vehicles.filter((v) => v.ownershipType === 'company'),
    [data.vehicles]
  );

  const [subTab, setSubTab] = useState<'ownership' | 'profitability'>('ownership');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(companyVehicles[0]?.id ?? '');
  const [draftPartners, setDraftPartners] = useState<{ id?: string; partnerName: string; percentage: string }[]>([]);
  const [loadedForVehicle, setLoadedForVehicle] = useState<string>('');
  const [partnerReason, setPartnerReason] = useState('');
  const [partnerError, setPartnerError] = useState<string | null>(null);

  // Profitability report filters
  const defaultStart = `${today.slice(0, 7)}-01`;
  const [reportVehicleId, setReportVehicleId] = useState<string>('all');
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(today);

  // Sync draft when switching vehicle
  if (selectedVehicleId && loadedForVehicle !== selectedVehicleId) {
    const existing = data.vehiclePartners.filter((vp) => vp.vehicleId === selectedVehicleId);
    setDraftPartners(
      existing.map((e) => ({ id: e.id, partnerName: e.partnerName, percentage: String(e.percentage) }))
    );
    setLoadedForVehicle(selectedVehicleId);
    setPartnerError(null);
    setPartnerReason('');
  }

  const totalDraftPct = round2(
    draftPartners.reduce((s, p) => s + (parseFloat(p.percentage) || 0), 0)
  );
  const undistributedDraftPct = round2(Math.max(0, 100 - totalDraftPct));

  const handleSavePartners = (e: React.FormEvent) => {
    e.preventDefault();
    setPartnerError(null);
    const parsed = draftPartners.map((p) => ({
      id: p.id,
      partnerName: p.partnerName,
      percentage: parseFloat(p.percentage) || 0,
    }));
    const res = saveVehiclePartners(selectedVehicleId, parsed, partnerReason);
    if (!res.ok) {
      setPartnerError(res.error);
      return;
    }
    setPartnerReason('');
    setLoadedForVehicle(''); // trigger reload of saved ids
  };

  const invalidRange = startDate > endDate;
  const profitRows = useMemo(() => {
    if (invalidRange) return [];
    return computeVehicleProfitability(
      data.vehicles,
      data.vehiclePartners,
      data.trips,
      data.adjustments,
      data.payments,
      data.expenses,
      startDate,
      endDate,
      reportVehicleId
    );
  }, [data, startDate, endDate, reportVehicleId, invalidRange]);

  const totalOpProfit = round2(profitRows.reduce((s, r) => s + r.operatingProfit, 0));
  const totalRevenue = round2(profitRows.reduce((s, r) => s + r.deliveredRevenue, 0));

  const handleExportReport = () => {
    const rows: (string | number)[][] = [];
    for (const r of profitRows) {
      if (r.partnerShares.length === 0) {
        rows.push([r.plateNumber, r.deliveredTripsCount, r.deliveredRevenue, r.deliveredTripCosts, r.independentExpenses, r.operatingProfit, 'لا يوجد شركاء مسجلون', 100, r.operatingProfit]);
      } else {
        for (const s of r.partnerShares) {
          rows.push([r.plateNumber, r.deliveredTripsCount, r.deliveredRevenue, r.deliveredTripCosts, r.independentExpenses, r.operatingProfit, s.partnerName, s.percentage, s.shareAmount]);
        }
      }
    }
    exportRowsToCsv(
      `madar-capital-profitability-${startDate}-${endDate}`,
      ['اللوحة', 'رحلات مسلّمة', 'الإيرادات', 'تكاليف الرحلات', 'مصروفات السيارة المستقلة', 'الربح التشغيلي', 'الشريك', 'النسبة %', 'النصيب بالجنيه'],
      rows
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F3D]">رأس المال والشركاء</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            تسجيل نسب ملكية سيارات الشركة وتقرير ربحية كل سيارة وتوزيع الأنصبة بدقة القرش
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('ownership')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === 'ownership' ? 'bg-white text-[#0F1F3D] shadow-sm' : 'text-slate-600'
            }`}
          >
            تسجيل الملكية والشركاء
          </button>
          <button
            type="button"
            onClick={() => setSubTab('profitability')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === 'profitability' ? 'bg-white text-[#0F1F3D] shadow-sm' : 'text-slate-600'
            }`}
          >
            تقرير ربحية السيارة والأنصبة
          </button>
        </div>
      </div>

      {subTab === 'ownership' ? (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
          <div className="max-w-md">
            <Field label="اختر سيارة من أسطول الشركة" hint="تظهر سيارات الشركة فقط (دون سيارات الموردين)">
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className={inputCls}
              >
                {companyVehicles.length === 0 && <option value="">لا توجد سيارات شركة مسجلة</option>}
                {companyVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber} — {v.vehicleType}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {selectedVehicleId && (
            <form onSubmit={handleSavePartners} className="space-y-4">
              {partnerError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {partnerError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <KpiCard label="عدد الشركاء" value={String(draftPartners.length)} />
                <KpiCard
                  label="إجمالي النسب الموزعة"
                  value={formatPercent(totalDraftPct)}
                  tone={totalDraftPct > 100 ? 'red' : totalDraftPct === 100 ? 'green' : 'orange'}
                />
                <KpiCard
                  label="الجزء غير الموزع"
                  value={formatPercent(undistributedDraftPct)}
                  tone={undistributedDraftPct > 0 ? 'orange' : 'green'}
                />
              </div>

              <div className="space-y-2.5">
                {draftPartners.map((p, idx) => (
                  <div key={idx} className="flex flex-wrap sm:flex-nowrap items-end gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="flex-1 min-w-[180px]">
                      <Field label={`اسم الشريك ${idx + 1}`} required>
                        <input
                          type="text"
                          value={p.partnerName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftPartners((prev) => prev.map((item, i) => (i === idx ? { ...item, partnerName: val } : item)));
                          }}
                          className={inputCls}
                          required
                        />
                      </Field>
                    </div>
                    <div className="w-36">
                      <Field label="نسبة الملكية %" required>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="100"
                          value={p.percentage}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftPartners((prev) => prev.map((item, i) => (i === idx ? { ...item, percentage: val } : item)));
                          }}
                          className={`${inputCls} font-mono tabular-nums`}
                          required
                        />
                      </Field>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDraftPartners((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`حذف الشريك ${p.partnerName}`}
                      className="p-2.5 rounded-lg text-red-700 hover:bg-red-50 border border-red-200 bg-white"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setDraftPartners((prev) => [...prev, { partnerName: '', percentage: '' }])}
                className={btnPetrolCls}
              >
                <Plus className="w-4 h-4" />
                <span>إضافة شريك</span>
              </button>

              <div className="pt-3 border-t border-slate-200 max-w-xl space-y-3">
                <Field label="سبب التسجيل أو التعديل" required hint="يُحتفظ بالتوزيع السابق والجديد في سجل التعديلات">
                  <input
                    type="text"
                    value={partnerReason}
                    onChange={(e) => setPartnerReason(e.target.value)}
                    className={inputCls}
                    placeholder="مثال: تحديث اتفاق الشراكة لشراء حصة جديدة"
                    required
                  />
                </Field>
                <button type="submit" disabled={totalDraftPct > 100} className={btnPrimaryCls}>
                  <Save className="w-4 h-4" />
                  <span>حفظ نسب الملكية</span>
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900">
            <strong>إيضاح محاسبي:</strong> هذا التقرير تقديري ويستخدم نسب الملكية المحفوظة حاليًا حتى للفترات السابقة. لا ينشئ احتساب الأنصبة حركة صرف أرباح، ويعرض الربح التشغيلي قبل الإهلاك والضرائب والمصروفات العامة غير الموزعة.
          </div>

          <Toolbar
            onExportCsv={handleExportReport}
            onPrint={() => window.print()}
            extra={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reportVehicleId}
                  onChange={(e) => setReportVehicleId(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
                  aria-label="اختيار السيارة"
                >
                  <option value="all">كل سيارات الشركة</option>
                  {companyVehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.plateNumber}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="تاريخ البداية"
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                />
                <span className="text-xs text-slate-500">إلى</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="تاريخ النهاية"
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
            }
          />

          {invalidRange ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm font-semibold text-red-700">
              تاريخ البداية لا يمكن أن يكون بعد تاريخ النهاية.
            </div>
          ) : (
            <div className="space-y-5 print-container">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <KpiCard label="إجمالي إيراد الرحلات المسلّمة" value={formatEGP(totalRevenue)} />
                <KpiCard
                  label="صافي نتيجة تشغيل السيارات"
                  value={formatEGP(totalOpProfit)}
                  tone={totalOpProfit >= 0 ? 'green' : 'red'}
                />
                <KpiCard label="عدد السيارات في التقرير" value={String(profitRows.length)} />
              </div>

              {profitRows.map((row) => (
                <div key={row.vehicleId} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#0F1F3D]">{row.plateNumber} — {row.vehicleType}</h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        رحلات مسلّمة: {row.deliveredTripsCount} · رحلات جارية: {row.activeTripsCount} · الفترة: {startDate} إلى {endDate}
                      </div>
                    </div>
                    <div className={`text-lg font-bold tabular-nums ${row.operatingProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                      {formatEGP(row.operatingProfit)}
                    </div>
                  </div>
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <div className="text-slate-500">إيرادات الرحلات المسلّمة</div>
                        <div className="tabular-nums font-bold text-[#0F1F3D] mt-1">{formatEGP(row.deliveredRevenue)}</div>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <div className="text-slate-500">تكاليف الرحلات</div>
                        <div className="tabular-nums font-bold text-[#0F1F3D] mt-1">{formatEGP(row.deliveredTripCosts)}</div>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <div className="text-slate-500">مصروفات السيارة المستقلة</div>
                        <div className="tabular-nums font-bold text-[#0F1F3D] mt-1">{formatEGP(row.independentExpenses)}</div>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <div className="text-slate-500">الربح / الخسارة التشغيلية</div>
                        <div className={`tabular-nums font-bold mt-1 ${row.operatingProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {formatEGP(row.operatingProfit)}
                        </div>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-xs font-bold text-[#0F1F3D] mb-2">توزيع نتيجة التشغيل على الشركاء (مع تسوية فروق التقريب لأقرب قرش)</h4>
                      {row.partnerShares.length === 0 ? (
                        <div className="text-xs text-slate-500">لم يتم تسجيل شركاء لهذه السيارة بعد.</div>
                      ) : (
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500 text-right">
                              <th className="py-2 px-2">الشريك</th>
                              <th className="py-2 px-2">نسبة الملكية</th>
                              <th className="py-2 px-2">النصيب بالجنيه</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {row.partnerShares.map((s) => (
                              <tr key={s.partnerId}>
                                <td className={`py-2 px-2 font-semibold ${s.isUndistributed ? 'text-amber-700' : 'text-[#0F1F3D]'}`}>
                                  {s.partnerName}
                                </td>
                                <td className="py-2 px-2 font-mono tabular-nums">{formatPercent(s.percentage)}</td>
                                <td className={`py-2 px-2 font-bold tabular-nums ${s.shareAmount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                  {formatEGP(s.shareAmount)}
                                </td>
                              </tr>
                            ))}
                            <tr className="bg-slate-50 font-bold">
                              <td className="py-2 px-2">الإجمالي</td>
                              <td className="py-2 px-2 font-mono tabular-nums">100.00%</td>
                              <td className="py-2 px-2 tabular-nums">{formatEGP(row.operatingProfit)}</td>
                            </tr>
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
