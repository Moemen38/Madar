import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let msg = error.message || 'حدث خطأ غير متوقع أثناء عرض الشاشة.';
    try {
      const parsed = JSON.parse(msg);
      if (parsed && parsed.error && parsed.operationType) {
        msg = `خطأ في قاعدة البيانات (${parsed.operationType}): ${parsed.error}`;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message: msg };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6" dir="rtl">
          <div className="max-w-lg w-full bg-white rounded-xl border border-red-200 p-6 text-right shadow-sm">
            <h1 className="text-lg font-bold text-red-700">تعذّر عرض هذه الصفحة</h1>
            <p className="text-sm text-slate-600 mt-2">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-4 px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F1F3D] text-white hover:bg-[#172E59]"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
