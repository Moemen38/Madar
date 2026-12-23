import React, { useMemo, useState } from 'react';
import { ArrowLeft, MessageSquarePlus } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import { AlertType } from '../../types/madar';
import { btnPetrolCls, btnSecondaryCls, EmptyState, KpiCard, StatusTag, Toolbar } from '../ui/Primitives';

const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  customer_due: 'استحقاقات العملاء',
  license_expiry: 'انتهاء الرخص',
  insurance_expiry: 'انتهاء التأمين',
  delayed_trip: 'الرحلات المتأخرة',
  credit_exceeded: 'تجاوز الائتمان',
  missing_docs: 'نواقص المستندات',
  open_maintenance: 'أوامر الصيانة',
};

export function NotificationsView() {
  const { notifications, navigateTo, addTripFollowUp } = useMadar();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | AlertType>('all');
  const [followUpTripId, setFollowUpTripId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (typeFilter !== 'all' && n.type !== typeFilter) return false;
      if (search.trim()) {
        const text = `${n.title} ${n.description} ${n.searchHint}`.toLowerCase();
        if (!text.includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [notifications, typeFilter, search]);

  const urgentCount = notifications.filter((n) => n.severity === 'urgent').length;
  const warningCount = notifications.filter((n) => n.severity === 'warning').length;
  const infoCount = notifications.filter((n) => n.severity === 'info').length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0F1F3D]">مركز التنبيهات</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          تعمل التنبيهات داخل النظام فقط وتُحدَّث تلقائيًا كل دقيقة، وتختفي تلقائيًا فور معالجة سببها
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard label="تنبيهات عاجلة" value={String(urgentCount)} tone={urgentCount > 0 ? 'red' : 'green'} />
        <KpiCard label="تحذيرات قريبة" value={String(warningCount)} tone={warningCount > 0 ? 'orange' : 'green'} />
        <KpiCard label="متابعات ونواقص" value={String(infoCount)} tone="blue" />
      </div>

      <Toolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحث باسم العميل أو رقم اللوحة أو رقم الرحلة..."
        extra={
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | AlertType)} className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg">
            <option value="all">كل أنواع التنبيهات</option>
            {Object.entries(ALERT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState title="لا توجد تنبيهات نشطة" description="جميع الاستحقاقات والرخص والرحلات والمستندات في حالة مستقرة." />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((n) => (
            <div key={n.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusTag tone={n.severity === 'urgent' ? 'red' : n.severity === 'warning' ? 'orange' : 'blue'}>
                      {n.severity === 'urgent' ? 'عاجل' : n.severity === 'warning' ? 'تحذير' : 'متابعة'}
                    </StatusTag>
                    <span className="text-xs text-slate-500">{ALERT_TYPE_LABELS[n.type]}</span>
                  </div>
                  <h3 className="text-sm font-bold text-[#0F1F3D] mt-1.5">{n.title}</h3>
                  <p className="text-xs text-slate-600 mt-0.5">{n.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {n.type === 'delayed_trip' && (
                    <button
                      type="button"
                      onClick={() => {
                        setFollowUpTripId(followUpTripId === n.entityId ? null : n.entityId);
                        setNote('');
                      }}
                      className={btnSecondaryCls}
                    >
                      <MessageSquarePlus className="w-4 h-4" />
                      <span>تسجيل متابعة</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigateTo(n.targetTab, n.searchHint)}
                    className={btnPetrolCls}
                  >
                    <span>الانتقال للقسم</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {followUpTripId === n.entityId && (
                <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-slate-100">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="اكتب ملاحظة المتابعة لإعادة بدء حساب المهلة دون تغيير حالة الرحلة..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const res = addTripFollowUp(n.entityId, note);
                      if (res.ok) {
                        setFollowUpTripId(null);
                        setNote('');
                      }
                    }}
                    className={btnPetrolCls}
                  >
                    حفظ المتابعة
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
