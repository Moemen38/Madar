import React, { useState } from 'react';
import {
  LayoutDashboard,
  Route,
  Truck,
  PieChart,
  Users,
  Building2,
  Handshake,
  Wrench,
  Fuel,
  FileSpreadsheet,
  History,
  BarChart3,
  Bell,
  Settings,
  Menu,
  X,
  LogOut,
  RotateCcw,
} from 'lucide-react';
import { TabId } from '../../types/madar';
import { useMadar } from '../../context/MadarContext';
import { getCairoDateLabel } from '../../lib/format';

export const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'لوحة التشغيل', icon: LayoutDashboard },
  { id: 'trips', label: 'الرحلات', icon: Route },
  { id: 'fleet', label: 'الأسطول', icon: Truck },
  { id: 'capital', label: 'رأس المال', icon: PieChart },
  { id: 'drivers', label: 'السائقون والعهد', icon: Users },
  { id: 'customers', label: 'العملاء والتحصيل', icon: Building2 },
  { id: 'suppliers', label: 'الموردون والمدفوعات', icon: Handshake },
  { id: 'maintenance', label: 'الصيانة', icon: Wrench },
  { id: 'fuel_expenses', label: 'الوقود والمصروفات', icon: Fuel },
  { id: 'invoices', label: 'الفواتير والتسويات', icon: FileSpreadsheet },
  { id: 'audit_log', label: 'سجل التعديلات', icon: History },
  { id: 'reports', label: 'التقارير', icon: BarChart3 },
  { id: 'notifications', label: 'مركز التنبيهات', icon: Bell },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeTab,
    setActiveTab,
    data,
    notifications,
    actorName,
    mode,
    handleSignOut,
    resetDemoWorkspace,
    toast,
  } = useMadar();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const urgentCount = notifications.filter((n) => n.severity === 'urgent').length;
  const activeNav = NAV_ITEMS.find((i) => i.id === activeTab);

  const handleSelectTab = (id: TabId) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F1F3D] text-white">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#0F766E] flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-base truncate leading-tight">مدار</div>
            <div className="text-[11px] text-slate-300 truncate">إدارة أسطول النقل البري</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="إغلاق القائمة"
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="القائمة الرئيسية" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && notifications.length > 0 && (
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded font-mono tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : urgentCount > 0
                      ? 'bg-red-600 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {notifications.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1 shrink-0">
        {mode === 'demo' && (
          <button
            type="button"
            onClick={resetDemoWorkspace}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>إعادة ضبط البيانات التجريبية</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{mode === 'demo' ? 'تسجيل الدخول بحساب Google' : 'تسجيل الخروج'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6F9]" dir="rtl">
      {/* Desktop Right Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="القائمة الجانبية"
        >
          <div className="w-[270px] max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-[#091326]/55"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة"
              className="lg:hidden p-2 rounded-lg text-[#0F1F3D] hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm lg:text-base font-bold text-[#0F1F3D] truncate whitespace-nowrap">
                {data.settings.companyName}
              </div>
              <div className="hidden sm:block text-xs text-slate-500 truncate whitespace-nowrap">
                {activeNav?.label} · {getCairoDateLabel()}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline-block text-xs text-slate-600 whitespace-nowrap">
              {actorName}
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label={`مركز التنبيهات (${notifications.length} تنبيه)`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0F1F3D] transition-colors whitespace-nowrap shrink-0"
            >
              <Bell className="w-4 h-4 text-[#0F766E]" />
              <span>التنبيهات</span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono tabular-nums text-[11px] font-bold ${
                  urgentCount > 0
                    ? 'bg-red-100 text-red-700'
                    : notifications.length > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {notifications.length}
              </span>
            </button>
          </div>
        </header>

        {/* Main View */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Live Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-semibold max-w-sm no-print ${
            toast.type === 'success'
              ? 'bg-[#0F1F3D] text-white border-[#0F766E]'
              : 'bg-red-700 text-white border-red-800'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
