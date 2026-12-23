import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { btnPrimaryCls, Field, inputCls } from '../ui/Primitives';

export function SettingsView() {
  const { data, saveSettings } = useMadar();
  const s = data.settings;

  const [companyName, setCompanyName] = useState(s.companyName);
  const [customerDueAlertDays, setCustomerDueAlertDays] = useState(String(s.customerDueAlertDays));
  const [licenseExpiryAlertDays, setLicenseExpiryAlertDays] = useState(String(s.licenseExpiryAlertDays));
  const [insuranceExpiryAlertDays, setInsuranceExpiryAlertDays] = useState(String(s.insuranceExpiryAlertDays));
  const [maxHoursPlannedNoUpdate, setMaxHoursPlannedNoUpdate] = useState(String(s.maxHoursPlannedNoUpdate));
  const [maxHoursLoadingNoUpdate, setMaxHoursLoadingNoUpdate] = useState(String(s.maxHoursLoadingNoUpdate));
  const [maxHoursInTransitNoUpdate, setMaxHoursInTransitNoUpdate] = useState(String(s.maxHoursInTransitNoUpdate));
  const [behaviorInvoiceWindow, setBehaviorInvoiceWindow] = useState(String(s.behaviorInvoiceWindow));
  const [behaviorMinInvoices, setBehaviorMinInvoices] = useState(String(s.behaviorMinInvoices));
  const [behaviorDefaultMaxDelayDays, setBehaviorDefaultMaxDelayDays] = useState(String(s.behaviorDefaultMaxDelayDays));
  const [behaviorDefaultLatePercent, setBehaviorDefaultLatePercent] = useState(String(s.behaviorDefaultLatePercent));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = saveSettings(
      {
        companyName,
        customerDueAlertDays: parseInt(customerDueAlertDays, 10) || 0,
        licenseExpiryAlertDays: parseInt(licenseExpiryAlertDays, 10) || 0,
        insuranceExpiryAlertDays: parseInt(insuranceExpiryAlertDays, 10) || 0,
        maxHoursPlannedNoUpdate: parseInt(maxHoursPlannedNoUpdate, 10) || 0,
        maxHoursLoadingNoUpdate: parseInt(maxHoursLoadingNoUpdate, 10) || 0,
        maxHoursInTransitNoUpdate: parseInt(maxHoursInTransitNoUpdate, 10) || 0,
        behaviorInvoiceWindow: parseInt(behaviorInvoiceWindow, 10) || 0,
        behaviorMinInvoices: parseInt(behaviorMinInvoices, 10) || 0,
        behaviorDefaultMaxDelayDays: parseInt(behaviorDefaultMaxDelayDays, 10) || 0,
        behaviorDefaultLatePercent: parseInt(behaviorDefaultLatePercent, 10) || 0,
      },
      s.version,
      reason
    );
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReason('');
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#0F1F3D]">الإعدادات</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          إدارة بيانات الشركة وقواعد التنبيهات ومعايير تصنيف العملاء حسب سلوك السداد
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-slate-200">
          <Field label="اسم الشركة" required>
            <input type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputCls} required />
          </Field>
          <Field label="العملة الأساسية">
            <input type="text" value="الجنيه المصري (EGP)" disabled className={inputCls} />
          </Field>
          <Field label="المنطقة الزمنية">
            <input type="text" value="توقيت القاهرة (Africa/Cairo)" disabled className={inputCls} />
          </Field>
        </div>

        <div className="space-y-3 pb-5 border-b border-slate-200">
          <h2 className="text-sm font-bold text-[#0F1F3D]">قواعد التنبيهات</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="التنبيه قبل استحقاق العميل (أيام)">
              <input type="number" min="0" value={customerDueAlertDays} onChange={(e) => setCustomerDueAlertDays(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="التنبيه قبل انتهاء رخصة السيارة (أيام)">
              <input type="number" min="0" value={licenseExpiryAlertDays} onChange={(e) => setLicenseExpiryAlertDays(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="التنبيه قبل انتهاء التأمين (أيام)">
              <input type="number" min="0" value={insuranceExpiryAlertDays} onChange={(e) => setInsuranceExpiryAlertDays(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="أقصى مدة دون تحديث للمخططة (ساعات)">
              <input type="number" min="1" value={maxHoursPlannedNoUpdate} onChange={(e) => setMaxHoursPlannedNoUpdate(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="أقصى مدة دون تحديث في التحميل (ساعات)">
              <input type="number" min="1" value={maxHoursLoadingNoUpdate} onChange={(e) => setMaxHoursLoadingNoUpdate(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="أقصى مدة دون تحديث في الطريق (ساعات)">
              <input type="number" min="1" value={maxHoursInTransitNoUpdate} onChange={(e) => setMaxHoursInTransitNoUpdate(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
          </div>
        </div>

        <div className="space-y-3 pb-5 border-b border-slate-200">
          <h2 className="text-sm font-bold text-[#0F1F3D]">قواعد تصنيف سلوك السداد للعملاء</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="عدد الفواتير المستخدمة للتقييم">
              <input type="number" min="1" value={behaviorInvoiceWindow} onChange={(e) => setBehaviorInvoiceWindow(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="الحد الأدنى للتصنيف">
              <input type="number" min="1" value={behaviorMinInvoices} onChange={(e) => setBehaviorMinInvoices(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="حد التعثر بمدة التأخير (يوم)">
              <input type="number" min="1" value={behaviorDefaultMaxDelayDays} onChange={(e) => setBehaviorDefaultMaxDelayDays(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
            <Field label="حد التعثر بنسبة المتأخرات (%)">
              <input type="number" min="1" max="100" value={behaviorDefaultLatePercent} onChange={(e) => setBehaviorDefaultLatePercent(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex-1 max-w-md">
            <Field label="سبب التعديل (اختياري)">
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder="مثال: تحديث سياسة متابعة السداد" />
            </Field>
          </div>
          <button type="submit" className={btnPrimaryCls}>
            <Save className="w-4 h-4" />
            <span>حفظ الإعدادات</span>
          </button>
        </div>
      </form>
    </div>
  );
}
