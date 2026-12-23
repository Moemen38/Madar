import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AdjustmentDirection,
  AdjustmentTarget,
  AppNotification,
  AuditLog,
  BulkSettlement,
  BulkSettlementAllocation,
  Driver,
  DriverAdvanceEntry,
  Expense,
  ExpenseCategory,
  FinancialAdjustment,
  Invoice,
  InvoiceType,
  MaintenanceOrder,
  Party,
  Payment,
  PaymentDirection,
  SystemSettings,
  TabId,
  Trip,
  TripDocument,
  TripFollowUp,
  TripStatus,
  Vehicle,
  VehiclePartner,
  WorkspaceData,
} from '../types/madar';
import {
  buildNotifications,
  canTransitionTripStatus,
  checkCustomerCredit,
  computeCustomerBalance,
  computeDriverAdvanceBalance,
  computeInvoiceRemaining,
  computeTripFinancials,
  computeVehicleEffectiveOdometer,
  getVehicleComputedStatus,
  isActiveTrip,
  tripHasFinancialMovements,
} from '../lib/finance';
import {
  auth,
  batchSeedWorkspaceToFirestore,
  CollectionKey,
  deleteFirestoreRecord,
  loadWorkspaceFromFirestore,
  signInWithGoogle,
  signOutUser,
  testConnection,
  upsertFirestoreRecord,
} from '../lib/firebase';
import { getCairoToday, round2 } from '../lib/format';
import { createEmptyWorkspace, createSeedWorkspace } from '../lib/seedData';

const DEMO_STORAGE_KEY = 'madar_demo_workspace_v1';

export type ActionResult<T = void> = { ok: true; data?: T } | { ok: false; error: string };

interface MadarContextValue {
  mode: 'auth' | 'demo' | 'cloud';
  user: User | null;
  actorName: string;
  authLoading: boolean;
  authError: string | null;
  dataLoading: boolean;
  isCloudEmpty: boolean;
  data: WorkspaceData;
  today: string;
  notifications: AppNotification[];
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  navFocusSearch: string;
  navigateTo: (tab: TabId, searchHint?: string) => void;
  clearNavFocusSearch: () => void;
  toast: { id: number; type: 'success' | 'error'; message: string } | null;
  showToast: (type: 'success' | 'error', message: string) => void;
  // Auth / Mode actions
  handleGoogleSignIn: () => Promise<void>;
  handleEnterDemoMode: () => void;
  handleSignOut: () => Promise<void>;
  seedCurrentWorkspace: () => Promise<ActionResult>;
  resetDemoWorkspace: () => void;
  // CRUD Mutations
  saveParty: (input: Omit<Party, 'id' | 'version' | 'createdAt' | 'updatedAt'> & { id?: string; expectedVersion?: number; reason?: string }) => ActionResult<Party>;
  saveDriver: (input: Omit<Driver, 'id' | 'version' | 'createdAt' | 'updatedAt'> & { id?: string; expectedVersion?: number; reason?: string }) => ActionResult<Driver>;
  saveVehicle: (input: Omit<Vehicle, 'id' | 'version' | 'createdAt' | 'updatedAt'> & { id?: string; expectedVersion?: number; reason?: string }) => ActionResult<Vehicle>;
  saveVehiclePartners: (vehicleId: string, partners: { id?: string; partnerName: string; percentage: number }[], reason: string) => ActionResult;
  createTrip: (input: Omit<Trip, 'id' | 'tripNumber' | 'status' | 'statusUpdatedAt' | 'lastFollowUpAt' | 'actualDeliveryDate' | 'version' | 'createdAt' | 'updatedAt'>) => ActionResult<Trip>;
  updateTrip: (tripId: string, expectedVersion: number, patch: Partial<Pick<Trip, 'origin' | 'destination' | 'cargoType' | 'weightTons' | 'loadedDistanceKm' | 'emptyDistanceKm' | 'agreedWaitingHours' | 'agreementNotes' | 'customerDueDate' | 'supplierDueDate'>>, reason: string) => ActionResult;
  transitionTripStatus: (tripId: string, expectedVersion: number, nextStatus: TripStatus, actualDeliveryDate?: string, reason?: string) => ActionResult;
  addTripFollowUp: (tripId: string, note: string) => ActionResult;
  addAdjustment: (input: { tripId: string; target: AdjustmentTarget; direction: AdjustmentDirection; label: string; amount: number; date: string; reason: string }) => ActionResult;
  reverseAdjustment: (adjustmentId: string, reason: string) => ActionResult;
  recordPayment: (input: { direction: PaymentDirection; partyId: string; tripId: string | null; invoiceId: string | null; amount: number; date: string; method: string; reference: string; notes: string }) => ActionResult;
  reversePayment: (paymentId: string, reason: string) => ActionResult;
  recordExpense: (input: { date: string; category: ExpenseCategory; amount: number; vehicleId: string | null; tripId: string | null; driverId: string | null; paidFromAdvance: boolean; fuelLiters: number | null; odometerKm: number | null; maintenanceOrderId?: string | null; notes: string }) => ActionResult;
  reverseExpense: (expenseId: string, reason: string) => ActionResult;
  recordAdvanceEntry: (input: { driverId: string; type: 'issue' | 'return'; amount: number; date: string; notes: string }) => ActionResult;
  reverseAdvanceEntry: (advanceId: string, reason: string) => ActionResult;
  createMaintenanceOrder: (input: { vehicleId: string; maintenanceType: string; dueDate: string; targetOdometerKm: number; workshopName: string; estimatedCost: number; notes: string }) => ActionResult;
  completeMaintenanceOrder: (orderId: string, expectedVersion: number, actualCost: number, completionDate: string, odometerKm: number | null, notes: string) => ActionResult;
  issueInvoice: (input: { type: InvoiceType; partyId: string; tripIds: string[]; issueDate: string; dueDate: string; notes: string }) => ActionResult<Invoice>;
  cancelInvoice: (invoiceId: string, reason: string) => ActionResult;
  recordBulkSettlement: (input: { direction: PaymentDirection; partyId: string; date: string; method: string; reference: string; notes: string; allocations: BulkSettlementAllocation[] }) => ActionResult;
  addTripDocument: (input: { tripId: string; docType: TripDocument['docType']; fileName: string; mimeType: string; sizeBytes: number; referenceNote: string; dataUrl?: string }) => ActionResult;
  saveSettings: (next: Omit<SystemSettings, 'currency' | 'timezone' | 'version' | 'updatedAt'>, expectedVersion: number, reason: string) => ActionResult;
}

const MadarContext = createContext<MadarContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function nextSequentialCode(prefix: string, existingCodes: string[]): string {
  const year = getCairoToday().slice(0, 4);
  const fullPrefix = `${prefix}-${year}-`;
  let max = 0;
  for (const code of existingCodes) {
    if (code.startsWith(fullPrefix)) {
      const n = parseInt(code.slice(fullPrefix.length), 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${fullPrefix}${String(max + 1).padStart(4, '0')}`;
}

export function MadarProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<'auth' | 'demo' | 'cloud'>('auth');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [isCloudEmpty, setIsCloudEmpty] = useState(false);
  const [data, setData] = useState<WorkspaceData>(() => createEmptyWorkspace());
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [navFocusSearch, setNavFocusSearch] = useState('');
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState<{ id: number; type: 'success' | 'error'; message: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const actorName = mode === 'cloud' ? user?.displayName || user?.email || 'مالك البرنامج' : 'مدير التشغيل (تجريبي)';

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), type, message });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const persistItem = useCallback(
    (col: CollectionKey, id: string, payload: object, isNew: boolean) => {
      if (mode === 'cloud' && user) {
        void upsertFirestoreRecord(user.uid, col, id, payload, isNew).catch((err) => {
          showToast('error', `تعذّر الحفظ في السحابة: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`);
        });
      }
    },
    [mode, user, showToast]
  );

  const deleteItem = useCallback(
    (col: CollectionKey, id: string) => {
      if (mode === 'cloud' && user) {
        void deleteFirestoreRecord(user.uid, col, id).catch((err) => {
          showToast('error', `تعذّر الحذف من السحابة: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`);
        });
      }
    },
    [mode, user, showToast]
  );

  // Save demo workspace to localStorage whenever data changes in demo mode
  useEffect(() => {
    if (mode === 'demo') {
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [data, mode]);

  // Refresh Cairo clock & alert elapsed timers every minute (Section 22)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  // Test connection on boot & subscribe to Firebase Auth
  useEffect(() => {
    void testConnection();
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1' || params.get('autostart') === '1') {
      try {
        const saved = localStorage.getItem(DEMO_STORAGE_KEY);
        if (saved) {
          setData(JSON.parse(saved) as WorkspaceData);
        } else {
          setData(createSeedWorkspace());
        }
      } catch {
        setData(createSeedWorkspace());
      }
      setMode('demo');
      setAuthLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (fbUser) {
        setDataLoading(true);
        setAuthError(null);
        try {
          const result = await loadWorkspaceFromFirestore(fbUser.uid);
          setData(result.data);
          setIsCloudEmpty(result.isEmpty);
          setMode('cloud');
        } catch (err) {
          setAuthError('تعذّر تحميل بيانات مساحة العمل من السحابة.');
          console.error(err);
        } finally {
          setDataLoading(false);
          setAuthLoading(false);
        }
      } else {
        setMode((prev) => (prev === 'demo' ? 'demo' : 'auth'));
        setAuthLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError('تم إلغاء تسجيل الدخول أو تعذّر الاتصال بحساب Google. يمكنك تجربة النسخة التجريبية مؤقتًا.');
      console.error(err);
    }
  }, []);

  const handleEnterDemoMode = useCallback(() => {
    try {
      const saved = localStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) {
        setData(JSON.parse(saved) as WorkspaceData);
      } else {
        setData(createSeedWorkspace());
      }
    } catch {
      setData(createSeedWorkspace());
    }
    setMode('demo');
    setActiveTab('dashboard');
  }, []);

  const handleSignOut = useCallback(async () => {
    if (mode === 'cloud') {
      await signOutUser();
    }
    setMode('auth');
    setData(createEmptyWorkspace());
    setActiveTab('dashboard');
  }, [mode]);

  const seedCurrentWorkspace = useCallback(async (): Promise<ActionResult> => {
    const seeded = createSeedWorkspace();
    if (mode === 'cloud' && user) {
      setDataLoading(true);
      try {
        await batchSeedWorkspaceToFirestore(user.uid, seeded);
        setData(seeded);
        setIsCloudEmpty(false);
        showToast('success', 'تم تحميل البيانات التجريبية في قاعدة البيانات الدائمة.');
        return { ok: true };
      } catch (err) {
        showToast('error', 'فشل تحميل البيانات التجريبية في السحابة.');
        return { ok: false, error: err instanceof Error ? err.message : 'فشل التحميل' };
      } finally {
        setDataLoading(false);
      }
    }
    setData(seeded);
    showToast('success', 'تم تحميل البيانات التجريبية بنجاح.');
    return { ok: true };
  }, [mode, user, showToast]);

  const resetDemoWorkspace = useCallback(() => {
    if (mode !== 'demo') return;
    const seeded = createSeedWorkspace();
    setData(seeded);
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seeded));
    showToast('success', 'تمت إعادة ضبط النسخة التجريبية للبيانات الافتراضية.');
  }, [mode, showToast]);

  const navigateTo = useCallback((tab: TabId, searchHint = '') => {
    setNavFocusSearch(searchHint);
    setActiveTab(tab);
  }, []);

  const clearNavFocusSearch = useCallback(() => setNavFocusSearch(''), []);

  const createAudit = useCallback(
    (
      action: string,
      entityType: string,
      entityId: string,
      entityLabel: string,
      reason: string,
      previousValue: Record<string, unknown> | null,
      newValue: Record<string, unknown> | null
    ): AuditLog => {
      const log: AuditLog = {
        id: makeId('aud'),
        timestamp: new Date().toISOString(),
        action,
        entityType,
        entityId,
        entityLabel,
        actorName,
        reason: reason.trim() || action,
        previousValue,
        newValue,
      };
      persistItem('auditLogs', log.id, log, true);
      return log;
    },
    [actorName, persistItem]
  );

  // Sync odometer from valid expenses helper
  const syncVehicleOdometer = useCallback(
    (vehicles: Vehicle[], expenses: Expense[], vehicleId: string | null): Vehicle[] => {
      if (!vehicleId) return vehicles;
      return vehicles.map((v) => {
        if (v.id !== vehicleId) return v;
        const effective = computeVehicleEffectiveOdometer({ ...v, odometerKm: 0 }, expenses);
        // Only update upward from recorded expenses unless reversed lowered max
        const updatedOdo = effective > 0 ? effective : v.odometerKm;
        if (updatedOdo === v.odometerKm) return v;
        const nextV = { ...v, odometerKm: updatedOdo, updatedAt: new Date().toISOString() };
        persistItem('vehicles', nextV.id, nextV, false);
        return nextV;
      });
    },
    [persistItem]
  );

  // ==================== PARTIES ====================
  const saveParty: MadarContextValue['saveParty'] = useCallback(
    (input) => {
      const name = input.name.trim();
      if (!name) return { ok: false, error: 'اسم الطرف مطلوب.' };
      if (input.creditLimit !== null && input.creditLimit < 0) {
        return { ok: false, error: 'الحد الائتماني لا يمكن أن يكون سالبًا.' };
      }

      const duplicate = data.parties.find(
        (p) =>
          p.type === input.type &&
          p.name.trim().toLowerCase() === name.toLowerCase() &&
          p.id !== input.id
      );
      if (duplicate) return { ok: false, error: 'يوجد سجل بنفس الاسم بالفعل ضمن هذه الفئة.' };

      const now = new Date().toISOString();
      if (input.id) {
        const existing = data.parties.find((p) => p.id === input.id);
        if (!existing) return { ok: false, error: 'السجل غير موجود.' };
        if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
          return { ok: false, error: 'تم تعديل هذا السجل بواسطة جلسة أحدث. أعد فتح النافذة للمحاولة.' };
        }
        if (!input.reason?.trim()) {
          return { ok: false, error: 'يجب كتابة سبب التعديل لحفظه في سجل التعديلات.' };
        }
        const updated: Party = {
          ...existing,
          name,
          phone: input.phone.trim(),
          address: input.address.trim(),
          taxNumber: input.taxNumber.trim(),
          creditLimit: input.type === 'customer' ? input.creditLimit : null,
          creditPolicy: input.type === 'customer' ? input.creditPolicy : 'warn',
          notes: input.notes?.trim() ?? '',
          version: existing.version + 1,
          updatedAt: now,
        };
        const audit = createAudit(
          existing.type === 'customer' ? 'تعديل بيانات عميل' : 'تعديل بيانات مورد',
          'party',
          updated.id,
          updated.name,
          input.reason,
          {
            name: existing.name,
            phone: existing.phone,
            creditLimit: existing.creditLimit,
            creditPolicy: existing.creditPolicy,
          },
          {
            name: updated.name,
            phone: updated.phone,
            creditLimit: updated.creditLimit,
            creditPolicy: updated.creditPolicy,
          }
        );
        setData((prev) => ({
          ...prev,
          parties: prev.parties.map((p) => (p.id === updated.id ? updated : p)),
          auditLogs: [audit, ...prev.auditLogs],
        }));
        persistItem('parties', updated.id, updated, false);
        showToast('success', 'تم تحديث البيانات وحفظ سبب التعديل.');
        return { ok: true, data: updated };
      }

      const created: Party = {
        id: makeId(input.type === 'customer' ? 'cust' : 'sup'),
        type: input.type,
        name,
        phone: input.phone.trim(),
        address: input.address.trim(),
        taxNumber: input.taxNumber.trim(),
        creditLimit: input.type === 'customer' ? input.creditLimit : null,
        creditPolicy: input.type === 'customer' ? input.creditPolicy : 'warn',
        notes: input.notes?.trim() ?? '',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const audit = createAudit(
        created.type === 'customer' ? 'إضافة عميل جديد' : 'إضافة مورد جديد',
        'party',
        created.id,
        created.name,
        'تسجيل طرف جديد',
        null,
        { name: created.name, creditLimit: created.creditLimit, creditPolicy: created.creditPolicy }
      );
      setData((prev) => ({
        ...prev,
        parties: [created, ...prev.parties],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('parties', created.id, created, true);
      showToast('success', created.type === 'customer' ? 'تمت إضافة العميل بنجاح.' : 'تمت إضافة المورد بنجاح.');
      return { ok: true, data: created };
    },
    [data.parties, createAudit, persistItem, showToast]
  );

  // ==================== DRIVERS ====================
  const saveDriver: MadarContextValue['saveDriver'] = useCallback(
    (input) => {
      const name = input.name.trim();
      if (!name) return { ok: false, error: 'اسم السائق مطلوب.' };
      if (!input.phone.trim()) return { ok: false, error: 'رقم هاتف السائق مطلوب.' };
      const now = new Date().toISOString();

      if (input.id) {
        const existing = data.drivers.find((d) => d.id === input.id);
        if (!existing) return { ok: false, error: 'السائق غير موجود.' };
        if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
          return { ok: false, error: 'تم تعديل سجل السائق من نسخة أحدث.' };
        }
        if (!input.reason?.trim()) return { ok: false, error: 'يرجى كتابة سبب تعديل بيانات السائق.' };
        const updated: Driver = {
          ...existing,
          name,
          phone: input.phone.trim(),
          licenseExpiry: input.licenseExpiry,
          nationalId: input.nationalId?.trim() ?? '',
          notes: input.notes?.trim() ?? '',
          version: existing.version + 1,
          updatedAt: now,
        };
        const audit = createAudit(
          'تعديل بيانات سائق',
          'driver',
          updated.id,
          updated.name,
          input.reason,
          { name: existing.name, phone: existing.phone, licenseExpiry: existing.licenseExpiry },
          { name: updated.name, phone: updated.phone, licenseExpiry: updated.licenseExpiry }
        );
        setData((prev) => ({
          ...prev,
          drivers: prev.drivers.map((d) => (d.id === updated.id ? updated : d)),
          auditLogs: [audit, ...prev.auditLogs],
        }));
        persistItem('drivers', updated.id, updated, false);
        showToast('success', 'تم تحديث بيانات السائق.');
        return { ok: true, data: updated };
      }

      const created: Driver = {
        id: makeId('drv'),
        name,
        phone: input.phone.trim(),
        licenseExpiry: input.licenseExpiry,
        nationalId: input.nationalId?.trim() ?? '',
        notes: input.notes?.trim() ?? '',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const audit = createAudit('إضافة سائق جديد', 'driver', created.id, created.name, 'تسجيل سائق جديد', null, {
        name: created.name,
        licenseExpiry: created.licenseExpiry,
      });
      setData((prev) => ({
        ...prev,
        drivers: [created, ...prev.drivers],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('drivers', created.id, created, true);
      showToast('success', 'تمت إضافة السائق بنجاح.');
      return { ok: true, data: created };
    },
    [data.drivers, createAudit, persistItem, showToast]
  );

  // ==================== VEHICLES ====================
  const saveVehicle: MadarContextValue['saveVehicle'] = useCallback(
    (input) => {
      const plateNumber = input.plateNumber.trim();
      if (!plateNumber) return { ok: false, error: 'رقم اللوحة مطلوب.' };
      if (!input.vehicleType.trim()) return { ok: false, error: 'نوع السيارة مطلوب.' };
      if (input.capacityTons <= 0) return { ok: false, error: 'الحمولة يجب أن تكون أكبر من صفر.' };
      if (input.odometerKm < 0) return { ok: false, error: 'قراءة العداد لا يمكن أن تكون سالبة.' };
      if (input.ownershipType === 'supplier' && !input.supplierId) {
        return { ok: false, error: 'يجب اختيار المورد للسيارة الخارجية.' };
      }

      const dup = data.vehicles.find(
        (v) => v.plateNumber.replace(/\s+/g, '') === plateNumber.replace(/\s+/g, '') && v.id !== input.id
      );
      if (dup) return { ok: false, error: 'رقم اللوحة مسجل بالفعل لسيارة أخرى.' };

      const now = new Date().toISOString();
      if (input.id) {
        const existing = data.vehicles.find((v) => v.id === input.id);
        if (!existing) return { ok: false, error: 'السيارة غير موجودة.' };
        if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
          return { ok: false, error: 'تم تعديل بيانات السيارة بواسطة جلسة أحدث.' };
        }
        if (!input.reason?.trim()) return { ok: false, error: 'سبب تعديل بيانات السيارة مطلوب.' };

        const updated: Vehicle = {
          ...existing,
          plateNumber,
          vehicleType: input.vehicleType.trim(),
          capacityTons: input.capacityTons,
          ownershipType: input.ownershipType,
          supplierId: input.ownershipType === 'supplier' ? input.supplierId : null,
          odometerKm: input.odometerKm,
          licenseExpiry: input.licenseExpiry,
          insuranceExpiry: input.insuranceExpiry,
          notes: input.notes?.trim() ?? '',
          version: existing.version + 1,
          updatedAt: now,
        };
        const audit = createAudit(
          'تعديل بيانات سيارة',
          'vehicle',
          updated.id,
          updated.plateNumber,
          input.reason,
          {
            plateNumber: existing.plateNumber,
            odometerKm: existing.odometerKm,
            licenseExpiry: existing.licenseExpiry,
            insuranceExpiry: existing.insuranceExpiry,
          },
          {
            plateNumber: updated.plateNumber,
            odometerKm: updated.odometerKm,
            licenseExpiry: updated.licenseExpiry,
            insuranceExpiry: updated.insuranceExpiry,
          }
        );
        setData((prev) => ({
          ...prev,
          vehicles: prev.vehicles.map((v) => (v.id === updated.id ? updated : v)),
          auditLogs: [audit, ...prev.auditLogs],
        }));
        persistItem('vehicles', updated.id, updated, false);
        showToast('success', 'تم تعديل بيانات السيارة بنجاح.');
        return { ok: true, data: updated };
      }

      const created: Vehicle = {
        id: makeId('veh'),
        plateNumber,
        vehicleType: input.vehicleType.trim(),
        capacityTons: input.capacityTons,
        ownershipType: input.ownershipType,
        supplierId: input.ownershipType === 'supplier' ? input.supplierId : null,
        odometerKm: input.odometerKm,
        licenseExpiry: input.licenseExpiry,
        insuranceExpiry: input.insuranceExpiry,
        notes: input.notes?.trim() ?? '',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const audit = createAudit('إضافة سيارة جديدة', 'vehicle', created.id, created.plateNumber, 'تسجيل سيارة في الأسطول', null, {
        plateNumber: created.plateNumber,
        ownershipType: created.ownershipType,
      });
      setData((prev) => ({
        ...prev,
        vehicles: [created, ...prev.vehicles],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('vehicles', created.id, created, true);
      showToast('success', 'تمت إضافة السيارة بنجاح.');
      return { ok: true, data: created };
    },
    [data.vehicles, createAudit, persistItem, showToast]
  );

  // ==================== VEHICLE PARTNERS ====================
  const saveVehiclePartners: MadarContextValue['saveVehiclePartners'] = useCallback(
    (vehicleId, partners, reason) => {
      const vehicle = data.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle || vehicle.ownershipType !== 'company') {
        return { ok: false, error: 'تسجيل الملكية متاح لسيارات الشركة فقط.' };
      }
      if (!reason.trim()) return { ok: false, error: 'يجب إدخال سبب تسجيل أو تعديل نسب الملكية.' };

      const seenNames = new Set<string>();
      let sum = 0;
      for (const p of partners) {
        const cleanName = p.partnerName.trim();
        if (!cleanName) return { ok: false, error: 'اسم الشريك لا يمكن أن يكون فارغًا.' };
        const key = cleanName.toLowerCase();
        if (seenNames.has(key)) return { ok: false, error: `اسم الشريك "${cleanName}" مكرر داخل نفس السيارة.` };
        seenNames.add(key);
        if (!Number.isFinite(p.percentage) || p.percentage <= 0) {
          return { ok: false, error: `نسبة الشريك "${cleanName}" يجب أن تكون أكبر من صفر.` };
        }
        const decimals = (String(p.percentage).split('.')[1] ?? '').length;
        if (decimals > 2) {
          return { ok: false, error: 'يُسمح بمنزلتين عشريتين بحد أقصى للنسبة.' };
        }
        sum = round2(sum + p.percentage);
      }
      if (sum > 100) {
        return { ok: false, error: `إجمالي نسب الملكية (${sum}%) يتجاوز ١٠٠٪.` };
      }

      const now = new Date().toISOString();
      const oldList = data.vehiclePartners.filter((vp) => vp.vehicleId === vehicleId);
      const nextList: VehiclePartner[] = partners.map((p) => {
        const existing = oldList.find((o) => o.id === p.id);
        return {
          id: existing?.id ?? makeId('vp'),
          vehicleId,
          partnerName: p.partnerName.trim(),
          percentage: round2(p.percentage),
          version: (existing?.version ?? 0) + 1,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
      });

      const audit = createAudit(
        'تعديل نسب ملكية سيارة',
        'vehiclePartners',
        vehicleId,
        vehicle.plateNumber,
        reason,
        { partners: oldList.map((o) => ({ name: o.partnerName, percentage: o.percentage })) },
        { partners: nextList.map((n) => ({ name: n.partnerName, percentage: n.percentage })) }
      );

      setData((prev) => ({
        ...prev,
        vehiclePartners: [...prev.vehiclePartners.filter((vp) => vp.vehicleId !== vehicleId), ...nextList],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      // Sync deletions & upserts
      for (const oldItem of oldList) {
        if (!nextList.some((n) => n.id === oldItem.id)) deleteItem('vehiclePartners', oldItem.id);
      }
      for (const item of nextList) {
        const isNew = !oldList.some((o) => o.id === item.id);
        persistItem('vehiclePartners', item.id, item, isNew);
      }
      showToast('success', 'تم حفظ توزيع نسب الملكية بنجاح.');
      return { ok: true };
    },
    [data.vehicles, data.vehiclePartners, createAudit, persistItem, deleteItem, showToast]
  );

  // ==================== TRIPS ====================
  const createTrip: MadarContextValue['createTrip'] = useCallback(
    (input) => {
      const customer = data.parties.find((p) => p.id === input.customerId && p.type === 'customer');
      if (!customer) return { ok: false, error: 'يجب اختيار عميل صحيح.' };
      const vehicle = data.vehicles.find((v) => v.id === input.vehicleId);
      if (!vehicle) return { ok: false, error: 'يجب اختيار سيارة.' };
      const driver = data.drivers.find((d) => d.id === input.driverId);
      if (!driver) return { ok: false, error: 'يجب اختيار سائق.' };

      if (!input.origin.trim() || !input.destination.trim()) {
        return { ok: false, error: 'مكان التحميل والتفريغ مطلوبان.' };
      }
      if (input.baseSellingPrice < 0) return { ok: false, error: 'سعر البيع لا يمكن أن يكون سالبًا.' };
      if (input.customerDueDate < input.tripDate) {
        return { ok: false, error: 'تاريخ استحقاق العميل لا يمكن أن يسبق تاريخ الرحلة.' };
      }
      if (vehicle.ownershipType === 'supplier') {
        if (input.basePurchasePrice < 0) return { ok: false, error: 'سعر الشراء لا يمكن أن يكون سالبًا.' };
        if (input.supplierDueDate && input.supplierDueDate < input.tripDate) {
          return { ok: false, error: 'تاريخ استحقاق المورد لا يمكن أن يسبق تاريخ الرحلة.' };
        }
      }

      // Check maintenance lock
      const vStatus = getVehicleComputedStatus(vehicle.id, data.trips, data.maintenanceOrders);
      if (vStatus.status === 'maintenance') {
        return { ok: false, error: 'السيارة تحت الصيانة حاليًا ولا يمكن تخصيصها لرحلة.' };
      }
      if (vStatus.status === 'busy') {
        return { ok: false, error: `السيارة مشغولة بالفعل في رحلة نشطة (${vStatus.activeTripNumber}).` };
      }
      const activeDriverTrip = data.trips.find((t) => t.driverId === driver.id && isActiveTrip(t.status));
      if (activeDriverTrip) {
        return { ok: false, error: `السائق مرتبط حاليًا برحلة نشطة (${activeDriverTrip.tripNumber}).` };
      }

      // Re-verify credit limit at save time (Section 11)
      const currentBal = computeCustomerBalance(customer.id, data.trips, data.adjustments, data.payments);
      const creditCheck = checkCustomerCredit(customer, input.baseSellingPrice, currentBal);
      if (creditCheck.exceeded) {
        if (creditCheck.policy === 'block') {
          return {
            ok: false,
            error: `تم منع تسجيل الرحلة: تتجاوز الحد الائتماني للعميل بمقدار ${creditCheck.excessAmount.toLocaleString()} ج.م.`,
          };
        }
        if (
          !input.creditOverrideApproved ||
          input.creditOverrideBalanceSnapshot !== currentBal
        ) {
          return {
            ok: false,
            error: 'تغيّرت مديونية العميل أو لم تتم الموافقة على تجاوز الحد الائتماني. يرجى التأكيد والمحاولة مجددًا.',
          };
        }
      }

      const now = new Date().toISOString();
      const tripNumber = nextSequentialCode('TRP', data.trips.map((t) => t.tripNumber));
      const created: Trip = {
        ...input,
        id: makeId('trp'),
        tripNumber,
        source: vehicle.ownershipType,
        supplierId: vehicle.ownershipType === 'supplier' ? vehicle.supplierId : null,
        basePurchasePrice: vehicle.ownershipType === 'supplier' ? round2(input.basePurchasePrice) : 0,
        supplierDueDate: vehicle.ownershipType === 'supplier' ? input.supplierDueDate : '',
        baseSellingPrice: round2(input.baseSellingPrice),
        status: 'planned',
        statusUpdatedAt: now,
        lastFollowUpAt: now,
        actualDeliveryDate: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const audit = createAudit(
        'إنشاء رحلة جديدة',
        'trip',
        created.id,
        created.tripNumber,
        creditCheck.exceeded ? 'تسجيل رحلة بموافقة تجاوز ائتماني' : 'إنشاء رحلة',
        null,
        {
          tripNumber: created.tripNumber,
          customer: customer.name,
          route: `${created.origin} ← ${created.destination}`,
          sellingPrice: created.baseSellingPrice,
          source: created.source,
        }
      );
      setData((prev) => ({
        ...prev,
        trips: [created, ...prev.trips],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('trips', created.id, created, true);
      showToast('success', `تم إنشاء الرحلة ${created.tripNumber} بنجاح.`);
      return { ok: true, data: created };
    },
    [data, createAudit, persistItem, showToast]
  );

  const updateTrip: MadarContextValue['updateTrip'] = useCallback(
    (tripId, expectedVersion, patch, reason) => {
      const existing = data.trips.find((t) => t.id === tripId);
      if (!existing) return { ok: false, error: 'الرحلة غير موجودة.' };
      if (existing.version !== expectedVersion) return { ok: false, error: 'تم تعديل الرحلة بواسطة جلسة أحدث.' };
      if (!reason.trim()) return { ok: false, error: 'يجب إدخال سبب التعديل.' };
      if (patch.customerDueDate && patch.customerDueDate < existing.tripDate) {
        return { ok: false, error: 'تاريخ استحقاق العميل لا يمكن أن يسبق تاريخ الرحلة.' };
      }
      if (existing.source === 'supplier' && patch.supplierDueDate && patch.supplierDueDate < existing.tripDate) {
        return { ok: false, error: 'تاريخ استحقاق المورد لا يمكن أن يسبق تاريخ الرحلة.' };
      }
      const updated: Trip = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      const audit = createAudit(
        'تعديل بيانات رحلة',
        'trip',
        updated.id,
        updated.tripNumber,
        reason,
        {
          origin: existing.origin,
          destination: existing.destination,
          customerDueDate: existing.customerDueDate,
        },
        {
          origin: updated.origin,
          destination: updated.destination,
          customerDueDate: updated.customerDueDate,
        }
      );
      setData((prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === tripId ? updated : t)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('trips', updated.id, updated, false);
      showToast('success', 'تم تحديث بيانات الرحلة.');
      return { ok: true };
    },
    [data.trips, createAudit, persistItem, showToast]
  );

  const transitionTripStatus: MadarContextValue['transitionTripStatus'] = useCallback(
    (tripId, expectedVersion, nextStatus, actualDeliveryDate, reason) => {
      const existing = data.trips.find((t) => t.id === tripId);
      if (!existing) return { ok: false, error: 'الرحلة غير موجودة.' };
      if (existing.version !== expectedVersion) {
        return { ok: false, error: 'تم تعديل حالة الرحلة بواسطة جلسة أحدث.' };
      }
      if (!canTransitionTripStatus(existing.status, nextStatus)) {
        return { ok: false, error: 'الانتقال إلى هذه الحالة غير مسموح وفق دورة حياة الرحلة.' };
      }
      if (nextStatus === 'cancelled') {
        if (tripHasFinancialMovements(tripId, data.payments, data.expenses, data.adjustments, data.invoices)) {
          return { ok: false, error: 'لا يمكن إلغاء رحلة مرتبطة بحركات مالية أو مصروفات أو فواتير نشطة.' };
        }
      }
      const today = getCairoToday();
      let deliveryDate = existing.actualDeliveryDate;
      if (nextStatus === 'delivered') {
        if (!actualDeliveryDate) {
          return { ok: false, error: 'يجب تحديد تاريخ التسليم الفعلي.' };
        }
        if (actualDeliveryDate < existing.tripDate || actualDeliveryDate > today) {
          return { ok: false, error: 'تاريخ التسليم الفعلي يجب أن يقع بين تاريخ الرحلة واليوم.' };
        }
        deliveryDate = actualDeliveryDate;
      }

      const now = new Date().toISOString();
      const updated: Trip = {
        ...existing,
        status: nextStatus,
        statusUpdatedAt: now,
        lastFollowUpAt: now,
        actualDeliveryDate: deliveryDate,
        version: existing.version + 1,
        updatedAt: now,
      };
      const audit = createAudit(
        'تغيير حالة رحلة',
        'trip',
        updated.id,
        updated.tripNumber,
        reason?.trim() || `تغيير الحالة إلى ${nextStatus}`,
        { status: existing.status },
        { status: nextStatus, actualDeliveryDate: deliveryDate }
      );
      setData((prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === tripId ? updated : t)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('trips', updated.id, updated, false);
      showToast('success', 'تم تحديث حالة الرحلة بنجاح.');
      return { ok: true };
    },
    [data, createAudit, persistItem, showToast]
  );

  const addTripFollowUp: MadarContextValue['addTripFollowUp'] = useCallback(
    (tripId, note) => {
      const trip = data.trips.find((t) => t.id === tripId);
      if (!trip) return { ok: false, error: 'الرحلة غير موجودة.' };
      if (!note.trim()) return { ok: false, error: 'يرجى كتابة ملاحظة المتابعة.' };
      const now = new Date().toISOString();
      const entry: TripFollowUp = {
        id: makeId('fu'),
        tripId,
        note: note.trim(),
        authorName: actorName,
        createdAt: now,
      };
      const updatedTrip: Trip = {
        ...trip,
        lastFollowUpAt: now,
        version: trip.version + 1,
        updatedAt: now,
      };
      const audit = createAudit('متابعة تشغيلية لرحلة', 'trip', trip.id, trip.tripNumber, note.trim(), null, {
        lastFollowUpAt: now,
      });
      setData((prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === tripId ? updatedTrip : t)),
        followUps: [entry, ...prev.followUps],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('followUps', entry.id, entry, true);
      persistItem('trips', updatedTrip.id, updatedTrip, false);
      showToast('success', 'تم تسجيل المتابعة وإعادة احتساب مهلة التأخر.');
      return { ok: true };
    },
    [data.trips, actorName, createAudit, persistItem, showToast]
  );

  // ==================== FINANCIAL ADJUSTMENTS ====================
  const addAdjustment: MadarContextValue['addAdjustment'] = useCallback(
    (input) => {
      const trip = data.trips.find((t) => t.id === input.tripId);
      if (!trip) return { ok: false, error: 'الرحلة غير موجودة.' };
      if (trip.status === 'cancelled') return { ok: false, error: 'لا يمكن إضافة بند مالي لرحلة ملغاة.' };
      if (input.target === 'supplier' && trip.source !== 'supplier') {
        return { ok: false, error: 'هذه الرحلة نفذتها سيارة الشركة ولا يوجد بها مورد.' };
      }
      if (!input.label.trim()) return { ok: false, error: 'اسم البند المالي مطلوب.' };
      if (!input.reason.trim()) return { ok: false, error: 'سبب البند المالي مطلوب.' };
      if (input.amount <= 0) return { ok: false, error: 'قيمة البند يجب أن تكون أكبر من صفر.' };

      // Check active invoice lock (Section 16)
      const invType: InvoiceType = input.target === 'customer' ? 'sales' : 'purchase';
      const lockedInInvoice = data.invoices.some(
        (inv) => inv.type === invType && inv.status === 'active' && inv.tripIds.includes(trip.id)
      );
      if (lockedInInvoice) {
        return { ok: false, error: 'الرحلة مدرجة في فاتورة نشطة؛ ألغِ الفاتورة أولًا قبل تعديل قيمتها.' };
      }

      // Prevent discount lowering value below net collected/paid
      const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
      if (input.target === 'customer' && input.direction === 'discount') {
        if (round2(fin.tripRevenue - input.amount) < fin.netCollections) {
          return { ok: false, error: 'لا يمكن خصم مبلغ يخفض إيراد الرحلة لأقل من صافي ما تم تحصيله من العميل.' };
        }
      }
      if (input.target === 'supplier' && input.direction === 'discount') {
        if (round2(fin.supplierCost - input.amount) < fin.netSupplierPayments) {
          return { ok: false, error: 'لا يمكن خصم مبلغ يخفض تكلفة المورد لأقل من صافي ما تم سداده له.' };
        }
      }

      const adj: FinancialAdjustment = {
        id: makeId('adj'),
        tripId: trip.id,
        target: input.target,
        direction: input.direction,
        label: input.label.trim(),
        amount: round2(input.amount),
        date: input.date,
        reason: input.reason.trim(),
        isReversal: false,
        reversesId: null,
        createdAt: new Date().toISOString(),
      };
      const audit = createAudit(
        `بند مالي (${input.direction === 'addition' ? 'إضافة' : 'خصم'})`,
        'adjustment',
        adj.id,
        `${trip.tripNumber} · ${adj.label}`,
        adj.reason,
        null,
        { target: adj.target, direction: adj.direction, amount: adj.amount }
      );
      setData((prev) => ({
        ...prev,
        adjustments: [adj, ...prev.adjustments],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('adjustments', adj.id, adj, true);
      showToast('success', 'تم تسجيل البند المالي وتحديث صافي الرحلة.');
      return { ok: true };
    },
    [data, createAudit, persistItem, showToast]
  );

  const reverseAdjustment: MadarContextValue['reverseAdjustment'] = useCallback(
    (adjustmentId, reason) => {
      const orig = data.adjustments.find((a) => a.id === adjustmentId);
      if (!orig) return { ok: false, error: 'البند غير موجود.' };
      if (orig.isReversal) return { ok: false, error: 'لا يمكن عكس قيد عكسي.' };
      if (data.adjustments.some((a) => a.reversesId === orig.id)) {
        return { ok: false, error: 'تم عكس هذا البند مسبقًا.' };
      }
      if (!reason.trim()) return { ok: false, error: 'سبب العكس مطلوب.' };

      const trip = data.trips.find((t) => t.id === orig.tripId);
      if (trip) {
        const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
        if (orig.target === 'customer' && orig.direction === 'addition') {
          if (round2(fin.tripRevenue - orig.amount) < fin.netCollections) {
            return { ok: false, error: 'عكس هذه الإضافة سيجعل إيراد الرحلة أقل من صافي التحصيل.' };
          }
        }
        if (orig.target === 'supplier' && orig.direction === 'addition') {
          if (round2(fin.supplierCost - orig.amount) < fin.netSupplierPayments) {
            return { ok: false, error: 'عكس هذه الإضافة سيجعل تكلفة المورد أقل من صافي المدفوع له.' };
          }
        }
      }

      const rev: FinancialAdjustment = {
        id: makeId('adj'),
        tripId: orig.tripId,
        target: orig.target,
        direction: orig.direction,
        label: `عكس: ${orig.label}`,
        amount: -orig.amount,
        date: getCairoToday(),
        reason: reason.trim(),
        isReversal: true,
        reversesId: orig.id,
        createdAt: new Date().toISOString(),
      };
      const audit = createAudit('عكس بند مالي', 'adjustment', rev.id, rev.label, reason, { amount: orig.amount }, { reversalAmount: rev.amount });
      setData((prev) => ({
        ...prev,
        adjustments: [rev, ...prev.adjustments],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('adjustments', rev.id, rev, true);
      showToast('success', 'تم إنشاء القيد العكسي للبند المالي.');
      return { ok: true };
    },
    [data, createAudit, persistItem, showToast]
  );

  // ==================== PAYMENTS ====================
  const recordPayment: MadarContextValue['recordPayment'] = useCallback(
    (input) => {
      if (input.amount <= 0) return { ok: false, error: 'المبلغ يجب أن يكون أكبر من صفر.' };
      const party = data.parties.find((p) => p.id === input.partyId);
      if (!party) return { ok: false, error: 'الطرف غير موجود.' };

      let linkedInvoiceId = input.invoiceId;
      if (input.tripId) {
        const trip = data.trips.find((t) => t.id === input.tripId);
        if (!trip) return { ok: false, error: 'الرحلة غير موجودة.' };
        if (trip.status === 'cancelled') return { ok: false, error: 'لا يمكن تسجيل حركة مالية لرحلة ملغاة.' };
        if (input.direction === 'supplier_payment' && trip.source !== 'supplier') {
          return { ok: false, error: 'لا يمكن تسجيل دفعة مورد لرحلة نفذتها سيارة الشركة.' };
        }
        const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
        const maxAllowed = input.direction === 'collection' ? fin.customerReceivable : fin.supplierPayable;
        if (round2(input.amount) > round2(maxAllowed) + 0.01) {
          return { ok: false, error: `المبلغ يتجاوز المستحق المتبقي للرحلة (${maxAllowed.toLocaleString()} ج.م).` };
        }
        if (!linkedInvoiceId) {
          const invType: InvoiceType = input.direction === 'collection' ? 'sales' : 'purchase';
          const activeInv = data.invoices.find(
            (i) => i.type === invType && i.status === 'active' && i.tripIds.includes(trip.id)
          );
          if (activeInv) linkedInvoiceId = activeInv.id;
        }
      }

      if (linkedInvoiceId && !input.tripId) {
        const inv = data.invoices.find((i) => i.id === linkedInvoiceId);
        if (!inv || inv.status !== 'active') return { ok: false, error: 'الفاتورة غير نشطة.' };
        const rem = computeInvoiceRemaining(inv, data.payments);
        if (round2(input.amount) > round2(rem) + 0.01) {
          return { ok: false, error: `المبلغ يتجاوز رصيد الفاتورة المتبقي (${rem.toLocaleString()} ج.م).` };
        }
      }

      const payment: Payment = {
        id: makeId('pay'),
        direction: input.direction,
        partyId: input.partyId,
        tripId: input.tripId,
        invoiceId: linkedInvoiceId,
        bulkSettlementId: null,
        amount: round2(input.amount),
        date: input.date,
        method: input.method,
        reference: input.reference.trim(),
        notes: input.notes.trim(),
        isReversal: false,
        reversesId: null,
        createdAt: new Date().toISOString(),
      };
      const audit = createAudit(
        input.direction === 'collection' ? 'تسجيل تحصيل عميل' : 'تسجيل دفعة لمورد',
        'payment',
        payment.id,
        `${party.name} · ${payment.amount.toLocaleString()} ج.م`,
        payment.notes || 'حركة سداد',
        null,
        { amount: payment.amount, date: payment.date, method: payment.method, tripId: payment.tripId }
      );
      setData((prev) => ({
        ...prev,
        payments: [payment, ...prev.payments],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('payments', payment.id, payment, true);
      showToast('success', input.direction === 'collection' ? 'تم تسجيل التحصيل وتحديث الأرصدة.' : 'تم تسجيل الدفعة للمورد.');
      return { ok: true };
    },
    [data, createAudit, persistItem, showToast]
  );

  const reversePayment: MadarContextValue['reversePayment'] = useCallback(
    (paymentId, reason) => {
      const orig = data.payments.find((p) => p.id === paymentId);
      if (!orig) return { ok: false, error: 'الحركة غير موجودة.' };
      if (orig.isReversal) return { ok: false, error: 'لا يمكن عكس قيد عكسي.' };
      if (data.payments.some((p) => p.reversesId === orig.id)) {
        return { ok: false, error: 'تم عكس هذه الحركة مسبقًا.' };
      }
      if (!reason.trim()) return { ok: false, error: 'سبب العكس مطلوب.' };

      const rev: Payment = {
        id: makeId('pay'),
        direction: orig.direction,
        partyId: orig.partyId,
        tripId: orig.tripId,
        invoiceId: orig.invoiceId,
        bulkSettlementId: orig.bulkSettlementId,
        amount: -orig.amount,
        date: getCairoToday(),
        method: orig.method,
        reference: `REV-${orig.reference || orig.id.slice(-5)}`,
        notes: `قيد عكسي: ${reason.trim()}`,
        isReversal: true,
        reversesId: orig.id,
        createdAt: new Date().toISOString(),
      };
      const audit = createAudit(
        orig.direction === 'collection' ? 'عكس تحصيل عميل' : 'عكس دفعة مورد',
        'payment',
        rev.id,
        rev.reference,
        reason.trim(),
        { originalAmount: orig.amount, date: orig.date },
        { reversalAmount: rev.amount, date: rev.date }
      );
      setData((prev) => ({
        ...prev,
        payments: [rev, ...prev.payments],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('payments', rev.id, rev, true);
      showToast('success', 'تم تسجيل القيد العكسي وتصحيح الرصيد الصافي.');
      return { ok: true };
    },
    [data.payments, createAudit, persistItem, showToast]
  );

  // ==================== EXPENSES & ADVANCES ====================
  const recordExpense: MadarContextValue['recordExpense'] = useCallback(
    (input) => {
      if (input.amount <= 0) return { ok: false, error: 'قيمة المصروف يجب أن تكون أكبر من صفر.' };
      if (input.paidFromAdvance) {
        if (!input.driverId) return { ok: false, error: 'يجب اختيار السائق عند السداد من العهدة.' };
        const bal = computeDriverAdvanceBalance(input.driverId, data.advances);
        if (round2(input.amount) > round2(bal) + 0.01) {
          return { ok: false, error: `المصروف يتجاوز رصيد العهدة المتاح مع السائق (${bal.toLocaleString()} ج.م).` };
        }
      }

      const exp: Expense = {
        id: makeId('exp'),
        date: input.date,
        category: input.category,
        amount: round2(input.amount),
        vehicleId: input.vehicleId,
        tripId: input.tripId,
        driverId: input.driverId,
        paidFromAdvance: input.paidFromAdvance,
        fuelLiters: input.category === 'fuel' && input.fuelLiters && input.fuelLiters > 0 ? round2(input.fuelLiters) : null,
        odometerKm: input.odometerKm && input.odometerKm > 0 ? Math.round(input.odometerKm) : null,
        maintenanceOrderId: input.maintenanceOrderId ?? null,
        notes: input.notes.trim(),
        isReversal: false,
        reversesId: null,
        createdAt: new Date().toISOString(),
      };

      const advEntry: DriverAdvanceEntry | null = input.paidFromAdvance && input.driverId
        ? {
            id: makeId('adv'),
            driverId: input.driverId,
            type: 'expense',
            amount: exp.amount,
            date: exp.date,
            linkedExpenseId: exp.id,
            notes: exp.notes || 'مصروف مسدد من العهدة',
            isReversal: false,
            reversesId: null,
            createdAt: exp.createdAt,
          }
        : null;

      const audit = createAudit(
        'تسجيل مصروف',
        'expense',
        exp.id,
        `${exp.amount.toLocaleString()} ج.م · ${exp.notes || exp.category}`,
        exp.notes || 'مصروف تشغيل',
        null,
        { category: exp.category, amount: exp.amount, paidFromAdvance: exp.paidFromAdvance, tripId: exp.tripId, vehicleId: exp.vehicleId }
      );

      setData((prev) => {
        const nextExpenses = [exp, ...prev.expenses];
        const nextVehicles = syncVehicleOdometer(prev.vehicles, nextExpenses, exp.vehicleId);
        return {
          ...prev,
          expenses: nextExpenses,
          vehicles: nextVehicles,
          advances: advEntry ? [advEntry, ...prev.advances] : prev.advances,
          auditLogs: [audit, ...prev.auditLogs],
        };
      });
      persistItem('expenses', exp.id, exp, true);
      if (advEntry) persistItem('advances', advEntry.id, advEntry, true);
      showToast('success', 'تم تسجيل المصروف وتحديث التكاليف والأرصدة.');
      return { ok: true };
    },
    [data.advances, createAudit, persistItem, syncVehicleOdometer, showToast]
  );

  const reverseExpense: MadarContextValue['reverseExpense'] = useCallback(
    (expenseId, reason) => {
      const orig = data.expenses.find((e) => e.id === expenseId);
      if (!orig) return { ok: false, error: 'المصروف غير موجود.' };
      if (orig.isReversal) return { ok: false, error: 'لا يمكن عكس قيد عكسي.' };
      if (data.expenses.some((e) => e.reversesId === orig.id)) {
        return { ok: false, error: 'تم عكس هذا المصروف مسبقًا.' };
      }
      if (!reason.trim()) return { ok: false, error: 'سبب عكس المصروف مطلوب.' };

      const now = new Date().toISOString();
      const revExp: Expense = {
        id: makeId('exp'),
        date: getCairoToday(),
        category: orig.category,
        amount: -orig.amount,
        vehicleId: orig.vehicleId,
        tripId: orig.tripId,
        driverId: orig.driverId,
        paidFromAdvance: orig.paidFromAdvance,
        fuelLiters: orig.fuelLiters ? -orig.fuelLiters : null,
        odometerKm: orig.odometerKm,
        maintenanceOrderId: orig.maintenanceOrderId,
        notes: `قيد عكسي: ${reason.trim()}`,
        isReversal: true,
        reversesId: orig.id,
        createdAt: now,
      };

      const linkedAdv = data.advances.find((a) => a.linkedExpenseId === orig.id && !a.isReversal);
      const revAdv: DriverAdvanceEntry | null = linkedAdv
        ? {
            id: makeId('adv'),
            driverId: linkedAdv.driverId,
            type: 'expense',
            amount: -linkedAdv.amount,
            date: revExp.date,
            linkedExpenseId: revExp.id,
            notes: `عكس مصروف عهدة: ${reason.trim()}`,
            isReversal: true,
            reversesId: linkedAdv.id,
            createdAt: now,
          }
        : null;

      const audit = createAudit(
        'عكس مصروف',
        'expense',
        revExp.id,
        revExp.notes,
        reason.trim(),
        { amount: orig.amount, fuelLiters: orig.fuelLiters },
        { amount: revExp.amount, fuelLiters: revExp.fuelLiters }
      );

      setData((prev) => {
        const nextExpenses = [revExp, ...prev.expenses];
        const nextVehicles = syncVehicleOdometer(prev.vehicles, nextExpenses, orig.vehicleId);
        return {
          ...prev,
          expenses: nextExpenses,
          vehicles: nextVehicles,
          advances: revAdv ? [revAdv, ...prev.advances] : prev.advances,
          auditLogs: [audit, ...prev.auditLogs],
        };
      });
      persistItem('expenses', revExp.id, revExp, true);
      if (revAdv) persistItem('advances', revAdv.id, revAdv, true);
      showToast('success', 'تم عكس المصروف وتصحيح الوقود والعداد والعهدة.');
      return { ok: true };
    },
    [data.expenses, data.advances, createAudit, persistItem, syncVehicleOdometer, showToast]
  );

  const recordAdvanceEntry: MadarContextValue['recordAdvanceEntry'] = useCallback(
    (input) => {
      if (input.amount <= 0) return { ok: false, error: 'المبلغ يجب أن يكون أكبر من صفر.' };
      const driver = data.drivers.find((d) => d.id === input.driverId);
      if (!driver) return { ok: false, error: 'السائق غير موجود.' };
      if (input.type === 'return') {
        const bal = computeDriverAdvanceBalance(input.driverId, data.advances);
        if (round2(input.amount) > round2(bal) + 0.01) {
          return { ok: false, error: `المبلغ المسترد يتجاوز رصيد العهدة المتاح (${bal.toLocaleString()} ج.م).` };
        }
      }
      const entry: DriverAdvanceEntry = {
        id: makeId('adv'),
        driverId: input.driverId,
        type: input.type,
        amount: round2(input.amount),
        date: input.date,
        linkedExpenseId: null,
        notes: input.notes.trim(),
        isReversal: false,
        reversesId: null,
        createdAt: new Date().toISOString(),
      };
      const audit = createAudit(
        input.type === 'issue' ? 'صرف عهدة لسائق' : 'استرداد عهدة من سائق',
        'advance',
        entry.id,
        `${driver.name} · ${entry.amount.toLocaleString()} ج.م`,
        entry.notes || 'حركة عهدة',
        null,
        { type: entry.type, amount: entry.amount }
      );
      setData((prev) => ({
        ...prev,
        advances: [entry, ...prev.advances],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('advances', entry.id, entry, true);
      showToast('success', input.type === 'issue' ? 'تم صرف العهدة بنجاح.' : 'تم تسجيل استرداد العهدة.');
      return { ok: true };
    },
    [data.drivers, data.advances, createAudit, persistItem, showToast]
  );

  const reverseAdvanceEntry: MadarContextValue['reverseAdvanceEntry'] = useCallback(
    (advanceId, reason) => {
      const orig = data.advances.find((a) => a.id === advanceId);
      if (!orig) return { ok: false, error: 'الحركة غير موجودة.' };
      if (orig.isReversal) return { ok: false, error: 'لا يمكن عكس قيد عكسي.' };
      if (orig.linkedExpenseId) {
        return { ok: false, error: 'هذه الحركة مرتبطة بمصروف؛ قم بعكس المصروف من قسم الوقود والمصروفات.' };
      }
      if (data.advances.some((a) => a.reversesId === orig.id)) {
        return { ok: false, error: 'تم عكس هذه الحركة مسبقًا.' };
      }
      if (!reason.trim()) return { ok: false, error: 'سبب العكس مطلوب.' };

      if (orig.type === 'issue') {
        const bal = computeDriverAdvanceBalance(orig.driverId, data.advances);
        if (bal - orig.amount < -0.01) {
          return { ok: false, error: 'لا يمكن عكس صرف العهدة لأن السائق أنفق جزءًا منها بالفعل.' };
        }
      }

      const rev: DriverAdvanceEntry = {
        id: makeId('adv'),
        driverId: orig.driverId,
        type: orig.type,
        amount: -orig.amount,
        date: getCairoToday(),
        linkedExpenseId: null,
        notes: `قيد عكسي: ${reason.trim()}`,
        isReversal: true,
        reversesId: orig.id,
        createdAt: new Date().toISOString(),
      };
      const audit = createAudit('عكس حركة عهدة', 'advance', rev.id, rev.notes, reason, { amount: orig.amount }, { reversalAmount: rev.amount });
      setData((prev) => ({
        ...prev,
        advances: [rev, ...prev.advances],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('advances', rev.id, rev, true);
      showToast('success', 'تم عكس حركة العهدة وتحديث رصيد السائق.');
      return { ok: true };
    },
    [data.advances, createAudit, persistItem, showToast]
  );

  // ==================== MAINTENANCE ====================
  const createMaintenanceOrder: MadarContextValue['createMaintenanceOrder'] = useCallback(
    (input) => {
      const vehicle = data.vehicles.find((v) => v.id === input.vehicleId);
      if (!vehicle) return { ok: false, error: 'السيارة غير موجودة.' };
      if (!input.maintenanceType.trim() || !input.workshopName.trim()) {
        return { ok: false, error: 'نوع الصيانة واسم الورشة مطلوبان.' };
      }
      const now = new Date().toISOString();
      const order: MaintenanceOrder = {
        id: makeId('mnt'),
        orderNumber: nextSequentialCode('MNT', data.maintenanceOrders.map((m) => m.orderNumber)),
        vehicleId: input.vehicleId,
        maintenanceType: input.maintenanceType.trim(),
        dueDate: input.dueDate,
        targetOdometerKm: input.targetOdometerKm,
        workshopName: input.workshopName.trim(),
        status: 'open',
        estimatedCost: round2(Math.max(0, input.estimatedCost)),
        actualCost: null,
        linkedExpenseId: null,
        notes: input.notes.trim(),
        completedAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const audit = createAudit('فتح أمر صيانة', 'maintenance', order.id, `${order.orderNumber} · ${vehicle.plateNumber}`, order.maintenanceType, null, {
        status: 'open',
        estimatedCost: order.estimatedCost,
      });
      setData((prev) => ({
        ...prev,
        maintenanceOrders: [order, ...prev.maintenanceOrders],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('maintenanceOrders', order.id, order, true);
      showToast('success', `تم فتح أمر الصيانة ${order.orderNumber}.`);
      return { ok: true };
    },
    [data.vehicles, data.maintenanceOrders, createAudit, persistItem, showToast]
  );

  const completeMaintenanceOrder: MadarContextValue['completeMaintenanceOrder'] = useCallback(
    (orderId, expectedVersion, actualCost, completionDate, odometerKm, notes) => {
      const existing = data.maintenanceOrders.find((m) => m.id === orderId);
      if (!existing) return { ok: false, error: 'أمر الصيانة غير موجود.' };
      if (existing.version !== expectedVersion) return { ok: false, error: 'تم تعديل أمر الصيانة بواسطة جلسة أحدث.' };
      if (existing.status === 'completed') return { ok: false, error: 'أمر الصيانة مكتمل بالفعل.' };
      if (actualCost < 0) return { ok: false, error: 'التكلفة الفعلية لا يمكن أن تكون سالبة.' };

      const now = new Date().toISOString();
      const linkedExpenseId = actualCost > 0 ? makeId('exp') : null;
      const expense: Expense | null =
        linkedExpenseId && actualCost > 0
          ? {
              id: linkedExpenseId,
              date: completionDate,
              category: 'maintenance',
              amount: round2(actualCost),
              vehicleId: existing.vehicleId,
              tripId: null,
              driverId: null,
              paidFromAdvance: false,
              fuelLiters: null,
              odometerKm: odometerKm && odometerKm > 0 ? Math.round(odometerKm) : null,
              maintenanceOrderId: existing.id,
              notes: `صيانة (${existing.orderNumber}): ${existing.maintenanceType}${notes ? ` - ${notes.trim()}` : ''}`,
              isReversal: false,
              reversesId: null,
              createdAt: now,
            }
          : null;

      const updated: MaintenanceOrder = {
        ...existing,
        status: 'completed',
        actualCost: round2(actualCost),
        linkedExpenseId,
        completedAt: `${completionDate}T12:00:00Z`,
        notes: notes.trim() || existing.notes,
        version: existing.version + 1,
        updatedAt: now,
      };
      const audit = createAudit(
        'إغلاق أمر صيانة',
        'maintenance',
        updated.id,
        updated.orderNumber,
        notes.trim() || 'إتمام الصيانة وتسجيل المصروف',
        { status: 'open' },
        { status: 'completed', actualCost: updated.actualCost, linkedExpenseId }
      );

      setData((prev) => {
        const nextExpenses = expense ? [expense, ...prev.expenses] : prev.expenses;
        const nextVehicles = expense ? syncVehicleOdometer(prev.vehicles, nextExpenses, existing.vehicleId) : prev.vehicles;
        return {
          ...prev,
          maintenanceOrders: prev.maintenanceOrders.map((m) => (m.id === orderId ? updated : m)),
          expenses: nextExpenses,
          vehicles: nextVehicles,
          auditLogs: [audit, ...prev.auditLogs],
        };
      });
      persistItem('maintenanceOrders', updated.id, updated, false);
      if (expense) persistItem('expenses', expense.id, expense, true);
      showToast('success', 'تم إغلاق أمر الصيانة وتسجيل التكلفة كمصروف للسيارة.');
      return { ok: true };
    },
    [data.maintenanceOrders, createAudit, persistItem, syncVehicleOdometer, showToast]
  );

  // ==================== INVOICES & BULK SETTLEMENTS ====================
  const issueInvoice: MadarContextValue['issueInvoice'] = useCallback(
    (input) => {
      const party = data.parties.find((p) => p.id === input.partyId);
      if (!party) return { ok: false, error: 'الطرف غير موجود.' };
      if (input.type === 'sales' && party.type !== 'customer') return { ok: false, error: 'يجب اختيار عميل لفاتورة البيع.' };
      if (input.type === 'purchase' && party.type !== 'supplier') return { ok: false, error: 'يجب اختيار مورد لفاتورة الشراء.' };
      if (input.tripIds.length === 0) return { ok: false, error: 'يجب اختيار رحلة مسلّمة واحدة على الأقل.' };
      if (input.dueDate < input.issueDate) return { ok: false, error: 'تاريخ الاستحقاق لا يمكن أن يسبق تاريخ الإصدار.' };

      const uniqueIds = Array.from(new Set(input.tripIds));
      const alreadyInvoiced = new Set(
        data.invoices
          .filter((inv) => inv.type === input.type && inv.status === 'active')
          .flatMap((inv) => inv.tripIds)
      );

      const lineItems: Invoice['lineItems'] = [];
      let total = 0;
      for (const tid of uniqueIds) {
        const trip = data.trips.find((t) => t.id === tid);
        if (!trip || trip.status !== 'delivered') {
          return { ok: false, error: 'يمكن فوترة الرحلات المسلّمة فقط.' };
        }
        if (input.type === 'sales' && trip.customerId !== party.id) {
          return { ok: false, error: 'لا يمكن جمع رحلات لأكثر من عميل في فاتورة واحدة.' };
        }
        if (input.type === 'purchase' && (trip.source !== 'supplier' || trip.supplierId !== party.id)) {
          return { ok: false, error: 'لا يمكن جمع رحلات لأكثر من مورد في فاتورة شراء واحدة.' };
        }
        if (alreadyInvoiced.has(trip.id)) {
          return { ok: false, error: `الرحلة ${trip.tripNumber} مدرجة بالفعل في فاتورة نشطة من نفس النوع.` };
        }
        const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
        const amount = input.type === 'sales' ? fin.tripRevenue : fin.supplierCost;
        lineItems.push({
          tripId: trip.id,
          tripNumber: trip.tripNumber,
          tripDate: trip.tripDate,
          route: `${trip.origin} ← ${trip.destination}`,
          cargoType: trip.cargoType,
          amount,
        });
        total = round2(total + amount);
      }

      const invoiceNumber = nextSequentialCode(
        input.type === 'sales' ? 'INV' : 'PINV',
        data.invoices.map((i) => i.invoiceNumber)
      );
      const created: Invoice = {
        id: makeId(input.type === 'sales' ? 'inv' : 'pinv'),
        invoiceNumber,
        type: input.type,
        partyId: party.id,
        partyNameSnapshot: party.name,
        partyTaxNumberSnapshot: party.taxNumber,
        partyAddressSnapshot: party.address,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        tripIds: uniqueIds,
        lineItems,
        totalAmount: total,
        status: 'active',
        notes: input.notes.trim(),
        createdAt: new Date().toISOString(),
      };
      const audit = createAudit(
        input.type === 'sales' ? 'إصدار فاتورة بيع' : 'إصدار فاتورة شراء',
        'invoice',
        created.id,
        created.invoiceNumber,
        created.notes || 'إصدار فاتورة مجمعة',
        null,
        { party: created.partyNameSnapshot, totalAmount: created.totalAmount, trips: uniqueIds.length }
      );
      setData((prev) => ({
        ...prev,
        invoices: [created, ...prev.invoices],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('invoices', created.id, created, true);
      showToast('success', `تم إصدار الفاتورة ${created.invoiceNumber}.`);
      return { ok: true, data: created };
    },
    [data, createAudit, persistItem, showToast]
  );

  const cancelInvoice: MadarContextValue['cancelInvoice'] = useCallback(
    (invoiceId, reason) => {
      const inv = data.invoices.find((i) => i.id === invoiceId);
      if (!inv) return { ok: false, error: 'الفاتورة غير موجودة.' };
      if (inv.status === 'cancelled') return { ok: false, error: 'الفاتورة ملغاة بالفعل.' };
      if (!reason.trim()) return { ok: false, error: 'سبب إلغاء الفاتورة مطلوب.' };

      const netPaid = round2(
        data.payments.filter((p) => p.invoiceId === inv.id).reduce((s, p) => s + p.amount, 0)
      );
      if (Math.abs(netPaid) > 0.01) {
        return { ok: false, error: 'لا يمكن إلغاء فاتورة عليها مدفوعات قائمة؛ اعكس المدفوعات أولًا حتى يصبح الصافي صفرًا.' };
      }

      const updated: Invoice = {
        ...inv,
        status: 'cancelled',
        cancelReason: reason.trim(),
        cancelledAt: new Date().toISOString(),
      };
      const audit = createAudit('إلغاء فاتورة', 'invoice', updated.id, updated.invoiceNumber, reason.trim(), { status: 'active' }, { status: 'cancelled' });
      setData((prev) => ({
        ...prev,
        invoices: prev.invoices.map((i) => (i.id === invoiceId ? updated : i)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('invoices', updated.id, updated, false);
      showToast('success', 'تم إلغاء الفاتورة وتحرير الرحلات لإعادة الفوترة.');
      return { ok: true };
    },
    [data.invoices, data.payments, createAudit, persistItem, showToast]
  );

  const recordBulkSettlement: MadarContextValue['recordBulkSettlement'] = useCallback(
    (input) => {
      const party = data.parties.find((p) => p.id === input.partyId);
      if (!party) return { ok: false, error: 'الطرف غير موجود.' };
      const validAllocs = input.allocations.filter((a) => a.amount > 0);
      if (validAllocs.length === 0) return { ok: false, error: 'يرجى تخصيص مبلغ لفاتورة واحدة على الأقل.' };

      let total = 0;
      for (const alloc of validAllocs) {
        const inv = data.invoices.find((i) => i.id === alloc.invoiceId);
        if (!inv || inv.status !== 'active' || inv.partyId !== input.partyId) {
          return { ok: false, error: 'إحدى الفواتير غير صالحة لهذا الطرف.' };
        }
        const rem = computeInvoiceRemaining(inv, data.payments);
        if (round2(alloc.amount) > round2(rem) + 0.01) {
          return { ok: false, error: `المبلغ المخصص للفاتورة ${inv.invoiceNumber} يتجاوز رصيدها المتبقي.` };
        }
        total = round2(total + alloc.amount);
      }

      const now = new Date().toISOString();
      const settlement: BulkSettlement = {
        id: makeId('stl'),
        settlementNumber: nextSequentialCode('STL', data.bulkSettlements.map((s) => s.settlementNumber)),
        direction: input.direction,
        partyId: input.partyId,
        date: input.date,
        totalAmount: total,
        method: input.method,
        reference: input.reference.trim(),
        notes: input.notes.trim(),
        allocations: validAllocs,
        createdAt: now,
      };

      const newPayments: Payment[] = validAllocs.map((alloc) => ({
        id: makeId('pay'),
        direction: input.direction,
        partyId: input.partyId,
        tripId: null,
        invoiceId: alloc.invoiceId,
        bulkSettlementId: settlement.id,
        amount: round2(alloc.amount),
        date: input.date,
        method: input.method,
        reference: `${settlement.settlementNumber} / ${alloc.invoiceNumber}`,
        notes: input.notes.trim() || `تسوية جماعية ${settlement.settlementNumber}`,
        isReversal: false,
        reversesId: null,
        createdAt: now,
      }));

      const audit = createAudit(
        'تسوية جماعية للفواتير',
        'bulkSettlement',
        settlement.id,
        `${settlement.settlementNumber} · ${party.name}`,
        input.notes.trim() || 'توزيع حركة سداد على عدة فواتير',
        null,
        { totalAmount: total, count: validAllocs.length }
      );

      setData((prev) => ({
        ...prev,
        bulkSettlements: [settlement, ...prev.bulkSettlements],
        payments: [...newPayments, ...prev.payments],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('bulkSettlements', settlement.id, settlement, true);
      newPayments.forEach((p) => persistItem('payments', p.id, p, true));
      showToast('success', `تم تنفيذ التسوية الجماعية ${settlement.settlementNumber} بإجمالي ${total.toLocaleString()} ج.م.`);
      return { ok: true };
    },
    [data, createAudit, persistItem, showToast]
  );

  // ==================== DOCUMENTS ====================
  const addTripDocument: MadarContextValue['addTripDocument'] = useCallback(
    (input) => {
      const trip = data.trips.find((t) => t.id === input.tripId);
      if (!trip) return { ok: false, error: 'الرحلة غير موجودة.' };
      const allowedMimes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
      if (!allowedMimes.includes(input.mimeType)) {
        return { ok: false, error: 'نوع الملف غير مدعوم. يُقبل فقط PDF أو صور JPG/PNG/WEBP.' };
      }
      const docRec: TripDocument = {
        id: makeId('doc'),
        tripId: input.tripId,
        docType: input.docType,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        uploadedAt: new Date().toISOString(),
        referenceNote: input.referenceNote.trim(),
        dataUrl: input.dataUrl,
      };
      const audit = createAudit('رفع مستند رحلة', 'document', docRec.id, `${trip.tripNumber} · ${docRec.fileName}`, docRec.referenceNote || 'رفع مستند', null, {
        fileName: docRec.fileName,
        docType: docRec.docType,
        sizeBytes: docRec.sizeBytes,
      });
      setData((prev) => ({
        ...prev,
        documents: [docRec, ...prev.documents],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('documents', docRec.id, docRec, true);
      showToast('success', 'تم رفع المستند وربطه بالرحلة.');
      return { ok: true };
    },
    [data.trips, createAudit, persistItem, showToast]
  );

  // ==================== SETTINGS ====================
  const saveSettings: MadarContextValue['saveSettings'] = useCallback(
    (next, expectedVersion, reason) => {
      if (data.settings.version !== expectedVersion) {
        return { ok: false, error: 'تم تعديل الإعدادات في جلسة أحدث.' };
      }
      if (!next.companyName.trim()) return { ok: false, error: 'اسم الشركة مطلوب.' };
      if (next.behaviorMinInvoices < 1) return { ok: false, error: 'الحد الأدنى للتصنيف يجب أن يكون 1 على الأقل.' };
      if (next.behaviorInvoiceWindow < next.behaviorMinInvoices) {
        return { ok: false, error: 'الحد الأدنى للفواتير لا يمكن أن يتجاوز حجم نافذة التقييم.' };
      }
      if (next.behaviorDefaultLatePercent <= 0 || next.behaviorDefaultLatePercent > 100) {
        return { ok: false, error: 'نسبة الفواتير المتأخرة يجب أن تكون بين 1٪ و100٪.' };
      }
      if (
        next.customerDueAlertDays < 0 ||
        next.licenseExpiryAlertDays < 0 ||
        next.insuranceExpiryAlertDays < 0 ||
        next.maxHoursPlannedNoUpdate < 1 ||
        next.maxHoursLoadingNoUpdate < 1 ||
        next.maxHoursInTransitNoUpdate < 1 ||
        next.behaviorDefaultMaxDelayDays < 1
      ) {
        return { ok: false, error: 'تأكد من صحة جميع القيم العددية وعدم إدخال قيم سالبة أو صفرية للمهل.' };
      }

      const updated: SystemSettings = {
        ...next,
        companyName: next.companyName.trim(),
        currency: 'EGP',
        timezone: 'Africa/Cairo',
        version: data.settings.version + 1,
        updatedAt: new Date().toISOString(),
      };
      const audit = createAudit(
        'تعديل إعدادات وقواعد النظام',
        'settings',
        'main',
        updated.companyName,
        reason.trim() || 'تحديث قواعد التنبيهات والتصنيف',
        data.settings as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      );
      setData((prev) => ({
        ...prev,
        settings: updated,
        auditLogs: [audit, ...prev.auditLogs],
      }));
      persistItem('settings', 'main', updated, false);
      showToast('success', 'تم حفظ الإعدادات وتحديث قواعد التنبيهات والتقييم.');
      return { ok: true };
    },
    [data.settings, createAudit, persistItem, showToast]
  );

  const today = useMemo(() => {
    void tick;
    return getCairoToday();
  }, [tick]);

  const notifications = useMemo(() => {
    void tick;
    return buildNotifications(data, today, Date.now());
  }, [data, today, tick]);

  const value: MadarContextValue = {
    mode,
    user,
    actorName,
    authLoading,
    authError,
    dataLoading,
    isCloudEmpty,
    data,
    today,
    notifications,
    activeTab,
    setActiveTab,
    navFocusSearch,
    navigateTo,
    clearNavFocusSearch,
    toast,
    showToast,
    handleGoogleSignIn,
    handleEnterDemoMode,
    handleSignOut,
    seedCurrentWorkspace,
    resetDemoWorkspace,
    saveParty,
    saveDriver,
    saveVehicle,
    saveVehiclePartners,
    createTrip,
    updateTrip,
    transitionTripStatus,
    addTripFollowUp,
    addAdjustment,
    reverseAdjustment,
    recordPayment,
    reversePayment,
    recordExpense,
    reverseExpense,
    recordAdvanceEntry,
    reverseAdvanceEntry,
    createMaintenanceOrder,
    completeMaintenanceOrder,
    issueInvoice,
    cancelInvoice,
    recordBulkSettlement,
    addTripDocument,
    saveSettings,
  };

  return <MadarContext.Provider value={value}>{children}</MadarContext.Provider>;
}

export function useMadar(): MadarContextValue {
  const ctx = useContext(MadarContext);
  if (!ctx) throw new Error('useMadar must be used within MadarProvider');
  return ctx;
}
