import React, { useState } from 'react';
import { Truck, ShieldCheck, ArrowLeft, Layers, Calculator, FileText } from 'lucide-react';

export function SignInGate({
  onGoogleSignIn,
  onEnterDemoMode,
  loading,
  error,
}: {
  onGoogleSignIn: () => Promise<void>;
  onEnterDemoMode: () => void;
  loading: boolean;
  error: string | null;
}) {
  const [signingIn, setSigningIn] = useState(false);

  const handleGoogle = async () => {
    setSigningIn(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col lg:flex-row" dir="rtl">
      {/* Right Identity Column (Navy) */}
      <div className="lg:w-[46%] bg-[#0F1F3D] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0F766E] flex items-center justify-center">
              <Truck className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight">مدار</div>
              <div className="text-xs text-slate-300">إدارة أسطول النقل البري</div>
            </div>
          </div>

          <h1 className="text-3xl lg:text-4xl font-bold mt-12 leading-snug text-balance">
            منصة موحدة لتشغيل الرحلات وحسابات الأسطول والشركاء
          </h1>
          <p className="text-sm lg:text-base text-slate-300 mt-4 leading-relaxed max-w-md">
            أدر سيارات الشركة وسيارات الموردين في نظام واحد: من تسجيل الرحلة وضبط الائتمان،
            مرورًا بالفواتير والتسويات والعهد والصيانة، وحتى احتساب نصيب كل شريك بدقة القرش.
          </p>

          <div className="mt-10 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-white/10 shrink-0">
                <Layers className="w-4 h-4 text-teal-300" />
              </div>
              <div>
                <div className="text-sm font-semibold">١٤ تبويبًا تشغيليًا وماليًا مترابطًا</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  كل حركة تظهر فورًا في الحسابات والأرصدة والتنبيهات وسجل التعديلات.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-white/10 shrink-0">
                <Calculator className="w-4 h-4 text-teal-300" />
              </div>
              <div>
                <div className="text-sm font-semibold">معادلات مالية دقيقة وموحّدة</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  فصل كامل بين حساب العميل والمورد، قيود عكسية آمنة، وتوزيع أنصبة الشركاء.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-white/10 shrink-0">
                <FileText className="w-4 h-4 text-teal-300" />
              </div>
              <div>
                <div className="text-sm font-semibold">١٢ تقريرًا مركزيًا وتقريران متخصصان</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  تصدير Excel CSV وطباعة وحفظ PDF مباشرة بالعملة المصرية وتوقيت القاهرة.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 text-xs text-slate-400">
          العملة الأساسية: الجنيه المصري (EGP) · المنطقة الزمنية: القاهرة (Africa/Cairo)
        </div>
      </div>

      {/* Left Sign-In Card */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
          <h2 className="text-2xl font-bold text-[#0F1F3D]">تسجيل الدخول لمساحة العمل</h2>
          <p className="text-sm text-slate-600 mt-2">
            ترتبط مساحة العمل بقاعدة بيانات سحابية خاصة بك لحفظ كافة السجلات بشكل دائم وآمن.
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={loading || signingIn}
              onClick={handleGoogle}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-bold rounded-xl bg-[#0F1F3D] text-white hover:bg-[#172E59] transition-colors disabled:opacity-60"
            >
              <ShieldCheck className="w-5 h-5" />
              <span>{signingIn ? 'جاري تسجيل الدخول...' : 'الدخول بحساب Google (حفظ سحابي)'}</span>
            </button>

            <div className="flex items-center gap-3 py-1">
              <div className="flex-1 h-px bg-slate-200" />
              <span className="text-xs text-slate-400">أو</span>
              <div className="flex-1 h-px bg-slate-200" />
            </div>

            <button
              type="button"
              disabled={loading || signingIn}
              onClick={onEnterDemoMode}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl bg-teal-50 text-[#0F766E] border border-teal-200 hover:bg-teal-100 transition-colors"
            >
              <span>استكشاف النسخة التجريبية ببيانات كاملة</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>

          <p className="text-[11px] text-slate-500 mt-5 leading-relaxed">
            في الوضع التجريبي تُحفظ جميع تعديلاتك محليًا داخل المتصفح لتجربة كافة الشاشات والمعادلات والتقارير. يمكنك تسجيل الدخول بحساب Google في أي وقت لاستخدام القاعدة السحابية الدائمة.
          </p>
        </div>
      </div>
    </div>
  );
}
