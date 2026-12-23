import React, { useState } from 'react';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { MadarProvider, useMadar } from './context/MadarContext';
import { SignInGate } from './components/auth/SignInGate';
import { AppShell } from './components/layout/AppShell';
import { DashboardView } from './components/views/DashboardView';
import { TripsView } from './components/views/TripsView';
import { FleetView } from './components/views/FleetView';
import { CapitalView } from './components/views/CapitalView';
import { DriversView } from './components/views/DriversView';
import { CustomersView } from './components/views/CustomersView';
import { SuppliersView } from './components/views/SuppliersView';
import { MaintenanceView } from './components/views/MaintenanceView';
import { FuelExpensesView } from './components/views/FuelExpensesView';
import { InvoicesView } from './components/views/InvoicesView';
import { AuditLogView } from './components/views/AuditLogView';
import { ReportsView } from './components/views/ReportsView';
import { NotificationsView } from './components/views/NotificationsView';
import { SettingsView } from './components/views/SettingsView';
import { TripFormModal } from './components/modals/TripFormModal';
import { TripDetailModal } from './components/modals/TripDetailModal';

function MadarApp() {
  const {
    mode,
    authLoading,
    dataLoading,
    authError,
    activeTab,
    handleGoogleSignIn,
    handleEnterDemoMode,
  } = useMadar();

  const [newTripOpen, setNewTripOpen] = useState(false);
  const [detailTripId, setDetailTripId] = useState<string | null>(null);

  if (authLoading || dataLoading) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6" dir="rtl">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-3 border-[#0F1F3D] border-t-[#0F766E] rounded-full animate-spin mx-auto" />
          <div className="text-sm font-semibold text-[#0F1F3D]">جاري تحميل نظام مدار...</div>
        </div>
      </div>
    );
  }

  if (mode === 'auth') {
    return (
      <SignInGate
        onGoogleSignIn={handleGoogleSignIn}
        onEnterDemoMode={handleEnterDemoMode}
        loading={authLoading}
        error={authError}
      />
    );
  }

  const renderActiveView = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <DashboardView
            onOpenNewTrip={() => setNewTripOpen(true)}
            onOpenTripDetail={(id) => setDetailTripId(id)}
          />
        );
      case 'trips':
        return (
          <TripsView
            onOpenNewTrip={() => setNewTripOpen(true)}
            onOpenTripDetail={(id) => setDetailTripId(id)}
          />
        );
      case 'fleet':
        return <FleetView />;
      case 'capital':
        return <CapitalView />;
      case 'drivers':
        return <DriversView />;
      case 'customers':
        return <CustomersView />;
      case 'suppliers':
        return <SuppliersView />;
      case 'maintenance':
        return <MaintenanceView />;
      case 'fuel_expenses':
        return <FuelExpensesView />;
      case 'invoices':
        return <InvoicesView />;
      case 'audit_log':
        return <AuditLogView />;
      case 'reports':
        return <ReportsView onOpenTripDetail={(id) => setDetailTripId(id)} />;
      case 'notifications':
        return <NotificationsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return (
          <DashboardView
            onOpenNewTrip={() => setNewTripOpen(true)}
            onOpenTripDetail={(id) => setDetailTripId(id)}
          />
        );
    }
  };

  return (
    <AppShell>
      {renderActiveView()}
      <TripFormModal open={newTripOpen} onClose={() => setNewTripOpen(false)} />
      <TripDetailModal tripId={detailTripId} onClose={() => setDetailTripId(null)} />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MadarProvider>
        <MadarApp />
      </MadarProvider>
    </ErrorBoundary>
  );
}
