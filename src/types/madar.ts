export type TabId =
  | 'dashboard'
  | 'trips'
  | 'fleet'
  | 'capital'
  | 'drivers'
  | 'customers'
  | 'suppliers'
  | 'maintenance'
  | 'fuel_expenses'
  | 'invoices'
  | 'audit_log'
  | 'reports'
  | 'notifications'
  | 'settings';

export type PartyType = 'customer' | 'supplier';
export type CreditPolicy = 'warn' | 'block';
export type OwnershipType = 'company' | 'supplier';
export type TripStatus = 'planned' | 'loading' | 'in_transit' | 'delivered' | 'cancelled';
export type PaymentDirection = 'collection' | 'supplier_payment';
export type AdjustmentTarget = 'customer' | 'supplier';
export type AdjustmentDirection = 'addition' | 'discount';
export type ExpenseCategory =
  | 'fuel'
  | 'maintenance'
  | 'oils'
  | 'tires'
  | 'tolls'
  | 'road_fees'
  | 'loading_unloading'
  | 'driver_expenses'
  | 'other';

export type AdvanceEntryType = 'issue' | 'expense' | 'return';
export type MaintenanceStatus = 'open' | 'completed';
export type InvoiceType = 'sales' | 'purchase';
export type InvoiceStatus = 'active' | 'cancelled';
export type BehaviorRating = 'insufficient' | 'disciplined' | 'occasional_late' | 'defaulted';

export type AlertType =
  | 'customer_due'
  | 'license_expiry'
  | 'insurance_expiry'
  | 'delayed_trip'
  | 'credit_exceeded'
  | 'missing_docs'
  | 'open_maintenance';

export type AlertSeverity = 'urgent' | 'warning' | 'info';

export interface Party {
  id: string;
  type: PartyType;
  name: string;
  phone: string;
  address: string;
  taxNumber: string;
  creditLimit: number | null; // null = unlimited, 0 = no new debt allowed in block mode
  creditPolicy: CreditPolicy;
  notes?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Driver {
  id: string;
  name: string;
  phone: string;
  licenseExpiry: string; // YYYY-MM-DD or '' if unset
  nationalId?: string;
  notes?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Vehicle {
  id: string;
  plateNumber: string;
  vehicleType: string;
  capacityTons: number;
  ownershipType: OwnershipType;
  supplierId: string | null;
  odometerKm: number;
  licenseExpiry: string; // YYYY-MM-DD or '' if unset
  insuranceExpiry: string; // YYYY-MM-DD or '' if unset
  notes?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface VehiclePartner {
  id: string;
  vehicleId: string;
  partnerName: string;
  percentage: number; // up to 2 decimals, > 0, sum per vehicle <= 100
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Trip {
  id: string;
  tripNumber: string; // Unique auto-generated e.g. TRP-2026-0001
  tripDate: string; // YYYY-MM-DD
  customerId: string;
  vehicleId: string;
  driverId: string;
  source: OwnershipType;
  supplierId: string | null;
  origin: string;
  destination: string;
  cargoType: string;
  weightTons: number;
  loadedDistanceKm: number;
  emptyDistanceKm: number;
  agreedWaitingHours: number;
  agreementNotes: string;
  baseSellingPrice: number;
  customerDueDate: string; // YYYY-MM-DD (>= tripDate)
  basePurchasePrice: number; // 0 for company fleet
  supplierDueDate: string; // '' for company fleet
  status: TripStatus;
  statusUpdatedAt: string; // ISO datetime
  lastFollowUpAt: string | null; // ISO datetime for delayed-trip clock reset
  actualDeliveryDate: string | null; // YYYY-MM-DD
  creditOverrideApproved?: boolean;
  creditOverrideBalanceSnapshot?: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialAdjustment {
  id: string;
  tripId: string;
  target: AdjustmentTarget;
  direction: AdjustmentDirection;
  label: string;
  amount: number; // always positive
  date: string; // YYYY-MM-DD
  reason: string;
  isReversal: boolean;
  reversesId: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  direction: PaymentDirection;
  partyId: string;
  tripId: string | null; // optional if settled via bulk invoice allocation
  invoiceId: string | null;
  bulkSettlementId: string | null;
  amount: number; // positive for normal, negative for reversal
  date: string; // YYYY-MM-DD
  method: string;
  reference: string;
  notes: string;
  isReversal: boolean;
  reversesId: string | null;
  createdAt: string;
}

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  amount: number; // positive normal, negative reversal
  vehicleId: string | null;
  tripId: string | null;
  driverId: string | null;
  paidFromAdvance: boolean;
  fuelLiters: number | null; // negative on reversal
  odometerKm: number | null;
  maintenanceOrderId: string | null;
  notes: string;
  isReversal: boolean;
  reversesId: string | null;
  createdAt: string;
}

export interface DriverAdvanceEntry {
  id: string;
  driverId: string;
  type: AdvanceEntryType;
  amount: number; // positive normal, negative reversal
  date: string; // YYYY-MM-DD
  linkedExpenseId: string | null;
  notes: string;
  isReversal: boolean;
  reversesId: string | null;
  createdAt: string;
}

export interface MaintenanceOrder {
  id: string;
  orderNumber: string;
  vehicleId: string;
  maintenanceType: string;
  dueDate: string; // YYYY-MM-DD
  targetOdometerKm: number;
  workshopName: string;
  status: MaintenanceStatus;
  estimatedCost: number;
  actualCost: number | null;
  linkedExpenseId: string | null;
  notes: string;
  completedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLineItem {
  tripId: string;
  tripNumber: string;
  tripDate: string;
  route: string;
  cargoType: string;
  amount: number; // locked snapshot at issue time
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  type: InvoiceType;
  partyId: string;
  partyNameSnapshot: string;
  partyTaxNumberSnapshot: string;
  partyAddressSnapshot: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  tripIds: string[];
  lineItems: InvoiceLineItem[];
  totalAmount: number;
  status: InvoiceStatus;
  cancelReason?: string;
  cancelledAt?: string;
  notes: string;
  createdAt: string;
}

export interface BulkSettlementAllocation {
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
}

export interface BulkSettlement {
  id: string;
  settlementNumber: string;
  direction: PaymentDirection;
  partyId: string;
  date: string; // YYYY-MM-DD
  totalAmount: number;
  method: string;
  reference: string;
  notes: string;
  allocations: BulkSettlementAllocation[];
  createdAt: string;
}

export interface TripDocument {
  id: string;
  tripId: string;
  docType: 'pod' | 'trip_doc' | 'invoice' | 'supporting';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  referenceNote: string;
  dataUrl?: string; // small previewable attachment (<= 200KB for firestore/local safety)
}

export interface TripFollowUp {
  id: string;
  tripId: string;
  note: string;
  authorName: string;
  createdAt: string; // ISO datetime
}

export interface AuditLog {
  id: string;
  timestamp: string; // ISO datetime
  action: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  actorName: string;
  reason: string;
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
}

export interface SystemSettings {
  companyName: string;
  currency: 'EGP';
  timezone: 'Africa/Cairo';
  customerDueAlertDays: number; // default 3
  licenseExpiryAlertDays: number; // default 30
  insuranceExpiryAlertDays: number; // default 30
  maxHoursPlannedNoUpdate: number; // default 24
  maxHoursLoadingNoUpdate: number; // default 6
  maxHoursInTransitNoUpdate: number; // default 24
  behaviorInvoiceWindow: number; // default 10
  behaviorMinInvoices: number; // default 3
  behaviorDefaultMaxDelayDays: number; // default 30
  behaviorDefaultLatePercent: number; // default 50
  version: number;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  description: string;
  targetTab: TabId;
  entityId: string;
  searchHint: string;
  amount?: number;
  daysOverdue?: number;
  timestamp: string;
}

export interface WorkspaceData {
  parties: Party[];
  drivers: Driver[];
  vehicles: Vehicle[];
  vehiclePartners: VehiclePartner[];
  trips: Trip[];
  adjustments: FinancialAdjustment[];
  payments: Payment[];
  expenses: Expense[];
  advances: DriverAdvanceEntry[];
  maintenanceOrders: MaintenanceOrder[];
  invoices: Invoice[];
  bulkSettlements: BulkSettlement[];
  documents: TripDocument[];
  followUps: TripFollowUp[];
  auditLogs: AuditLog[];
  settings: SystemSettings;
}

export interface TripFinancials {
  baseSellingPrice: number;
  customerAdditions: number;
  customerDiscounts: number;
  tripRevenue: number;
  basePurchasePrice: number;
  supplierAdditions: number;
  supplierDiscounts: number;
  supplierCost: number;
  tripExpenses: number;
  tripCost: number;
  tripProfit: number;
  profitMarginPct: number | null; // null if tripRevenue === 0
  netCollections: number;
  customerReceivable: number;
  netSupplierPayments: number;
  supplierPayable: number;
}

export interface VehicleProfitabilityRow {
  vehicleId: string;
  plateNumber: string;
  vehicleType: string;
  deliveredTripsCount: number;
  activeTripsCount: number;
  deliveredRevenue: number;
  deliveredTripCosts: number;
  independentExpenses: number;
  operatingProfit: number;
  expenseItems: { label: string; amount: number; date: string; category: ExpenseCategory }[];
  partnerShares: {
    partnerId: string;
    partnerName: string;
    percentage: number;
    shareAmount: number;
    isUndistributed?: boolean;
  }[];
  totalPartnerPct: number;
  undistributedPct: number;
}

export interface CreditCheckResult {
  creditLimit: number | null;
  currentBalance: number;
  newTripAmount: number;
  projectedBalance: number;
  excessAmount: number;
  exceeded: boolean;
  policy: CreditPolicy;
  mode: 'ok' | 'warn' | 'block';
}

export interface CustomerBehaviorEvaluation {
  customerId: string;
  customerName: string;
  rating: BehaviorRating;
  ratingLabel: string;
  totalInvoicesConsidered: number;
  lateInvoicesCount: number;
  latePercentage: number;
  maxDelayDays: number;
  details: {
    invoiceId: string;
    invoiceNumber: string;
    dueDate: string;
    completedDate: string | null;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
    delayDays: number;
    isLate: boolean;
  }[];
}
