import {
  AppNotification,
  BehaviorRating,
  CreditCheckResult,
  CustomerBehaviorEvaluation,
  DriverAdvanceEntry,
  Expense,
  FinancialAdjustment,
  Invoice,
  Party,
  Payment,
  SystemSettings,
  Trip,
  TripDocument,
  TripFinancials,
  TripStatus,
  Vehicle,
  VehiclePartner,
  VehicleProfitabilityRow,
  WorkspaceData,
} from '../types/madar';
import {
  BEHAVIOR_RATING_LABELS,
  daysBetween,
  EXPENSE_CATEGORY_LABELS,
  formatEGP,
  hoursSince,
  round2,
  TRIP_STATUS_LABELS,
} from './format';

export const ALLOWED_TRIP_TRANSITIONS: Record<TripStatus, TripStatus[]> = {
  planned: ['loading', 'cancelled'],
  loading: ['in_transit', 'cancelled'],
  in_transit: ['delivered'],
  delivered: [],
  cancelled: [],
};

export function canTransitionTripStatus(from: TripStatus, to: TripStatus): boolean {
  return ALLOWED_TRIP_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isActiveTrip(status: TripStatus): boolean {
  return status === 'planned' || status === 'loading' || status === 'in_transit';
}

/**
 * Pure financial formulas per Section 24 of Madar Master Prompt.
 * Reversal entries are stored as negative amounts referencing their original entry.
 * Summing all non-reversing + reversing entries gives the exact net amount.
 */
export function computeTripFinancials(
  trip: Trip,
  adjustments: FinancialAdjustment[],
  payments: Payment[],
  expenses: Expense[]
): TripFinancials {
  const tripAdj = adjustments.filter((a) => a.tripId === trip.id);
  const customerAdditions = round2(
    tripAdj
      .filter((a) => a.target === 'customer' && a.direction === 'addition')
      .reduce((sum, a) => sum + a.amount, 0)
  );
  const customerDiscounts = round2(
    tripAdj
      .filter((a) => a.target === 'customer' && a.direction === 'discount')
      .reduce((sum, a) => sum + a.amount, 0)
  );
  const supplierAdditions = round2(
    tripAdj
      .filter((a) => a.target === 'supplier' && a.direction === 'addition')
      .reduce((sum, a) => sum + a.amount, 0)
  );
  const supplierDiscounts = round2(
    tripAdj
      .filter((a) => a.target === 'supplier' && a.direction === 'discount')
      .reduce((sum, a) => sum + a.amount, 0)
  );

  const tripRevenue = round2(trip.baseSellingPrice + customerAdditions - customerDiscounts);
  const supplierCost =
    trip.source === 'supplier'
      ? round2(trip.basePurchasePrice + supplierAdditions - supplierDiscounts)
      : 0;

  const tripExpenses = round2(
    expenses.filter((e) => e.tripId === trip.id).reduce((sum, e) => sum + e.amount, 0)
  );
  const tripCost = round2(supplierCost + tripExpenses);
  const tripProfit = round2(tripRevenue - tripCost);
  const profitMarginPct = tripRevenue > 0 ? round2((tripProfit / tripRevenue) * 100) : null;

  const tripPayments = payments.filter((p) => p.tripId === trip.id);
  const netCollections = round2(
    tripPayments
      .filter((p) => p.direction === 'collection')
      .reduce((sum, p) => sum + p.amount, 0)
  );
  const netSupplierPayments = round2(
    tripPayments
      .filter((p) => p.direction === 'supplier_payment')
      .reduce((sum, p) => sum + p.amount, 0)
  );

  return {
    baseSellingPrice: trip.baseSellingPrice,
    customerAdditions,
    customerDiscounts,
    tripRevenue,
    basePurchasePrice: trip.basePurchasePrice,
    supplierAdditions,
    supplierDiscounts,
    supplierCost,
    tripExpenses,
    tripCost,
    tripProfit,
    profitMarginPct,
    netCollections,
    customerReceivable: round2(tripRevenue - netCollections),
    netSupplierPayments,
    supplierPayable: round2(supplierCost - netSupplierPayments),
  };
}

export function tripHasFinancialMovements(
  tripId: string,
  payments: Payment[],
  expenses: Expense[],
  adjustments: FinancialAdjustment[],
  invoices: Invoice[]
): boolean {
  const hasNetPayments = payments.some((p) => p.tripId === tripId);
  const hasExpenses = expenses.some((e) => e.tripId === tripId);
  const hasAdjustments = adjustments.some((a) => a.tripId === tripId);
  const hasActiveInvoice = invoices.some((inv) => inv.status === 'active' && inv.tripIds.includes(tripId));
  return hasNetPayments || hasExpenses || hasAdjustments || hasActiveInvoice;
}

export function computeDriverAdvanceBalance(driverId: string, advances: DriverAdvanceEntry[]): number {
  const entries = advances.filter((a) => a.driverId === driverId);
  const issued = entries.filter((a) => a.type === 'issue').reduce((s, a) => s + a.amount, 0);
  const returned = entries.filter((a) => a.type === 'return').reduce((s, a) => s + a.amount, 0);
  const spent = entries.filter((a) => a.type === 'expense').reduce((s, a) => s + a.amount, 0);
  return round2(issued - returned - spent);
}

/**
 * Compute customer balance from non-cancelled trips after adjustments minus net collections.
 * Never double-counts invoice values on top of trips.
 * Also counts unlinked customer payments (e.g. bulk settlements not tied to a single tripId).
 */
export function computeCustomerBalance(
  customerId: string,
  trips: Trip[],
  adjustments: FinancialAdjustment[],
  payments: Payment[]
): number {
  const customerTrips = trips.filter((t) => t.customerId === customerId && t.status !== 'cancelled');
  const totalRevenue = customerTrips.reduce((sum, trip) => {
    const fin = computeTripFinancials(trip, adjustments, payments, []);
    return sum + fin.tripRevenue;
  }, 0);
  const totalNetCollections = payments
    .filter((p) => p.direction === 'collection' && p.partyId === customerId)
    .reduce((sum, p) => sum + p.amount, 0);
  return round2(totalRevenue - totalNetCollections);
}

export function computeSupplierBalance(
  supplierId: string,
  trips: Trip[],
  adjustments: FinancialAdjustment[],
  payments: Payment[]
): number {
  const supplierTrips = trips.filter(
    (t) => t.source === 'supplier' && t.supplierId === supplierId && t.status !== 'cancelled'
  );
  const totalPurchase = supplierTrips.reduce((sum, trip) => {
    const fin = computeTripFinancials(trip, adjustments, payments, []);
    return sum + fin.supplierCost;
  }, 0);
  const totalNetPaid = payments
    .filter((p) => p.direction === 'supplier_payment' && p.partyId === supplierId)
    .reduce((sum, p) => sum + p.amount, 0);
  return round2(totalPurchase - totalNetPaid);
}

export function computeInvoicePaidAmount(invoice: Invoice, payments: Payment[]): number {
  const direct = payments
    .filter((p) => p.invoiceId === invoice.id)
    .reduce((s, p) => s + p.amount, 0);
  return round2(direct);
}

export function computeInvoiceRemaining(invoice: Invoice, payments: Payment[]): number {
  if (invoice.status === 'cancelled') return 0;
  return round2(Math.max(0, invoice.totalAmount - computeInvoicePaidAmount(invoice, payments)));
}

export function checkCustomerCredit(
  customer: Party,
  newTripAmount: number,
  currentBalance: number
): CreditCheckResult {
  const safeAmount = Math.max(0, round2(newTripAmount));
  const projectedBalance = round2(currentBalance + safeAmount);

  if (customer.creditLimit === null || customer.creditLimit === undefined) {
    return {
      creditLimit: null,
      currentBalance: round2(currentBalance),
      newTripAmount: safeAmount,
      projectedBalance,
      excessAmount: 0,
      exceeded: false,
      policy: customer.creditPolicy,
      mode: 'ok',
    };
  }

  const limit = customer.creditLimit;
  const excessAmount = round2(Math.max(0, projectedBalance - limit));
  // If limit is 0 and policy is block, any positive new debt is blocked
  const exceeded = limit === 0 ? safeAmount > 0 || projectedBalance > 0 : projectedBalance > limit;

  return {
    creditLimit: limit,
    currentBalance: round2(currentBalance),
    newTripAmount: safeAmount,
    projectedBalance,
    excessAmount,
    exceeded,
    policy: customer.creditPolicy,
    mode: exceeded ? customer.creditPolicy : 'ok',
  };
}

/**
 * Recompute vehicle odometer reading from valid (non-reversed, non-reversal) expense records.
 * Baseline is the minimum of current manual odometer or max valid recorded odometer.
 */
export function computeVehicleEffectiveOdometer(
  vehicle: Vehicle,
  expenses: Expense[]
): number {
  const reversedIds = new Set(expenses.filter((e) => e.isReversal && e.reversesId).map((e) => e.reversesId as string));
  const validReadings = expenses
    .filter(
      (e) =>
        e.vehicleId === vehicle.id &&
        !e.isReversal &&
        !reversedIds.has(e.id) &&
        e.odometerKm !== null &&
        e.odometerKm > 0
    )
    .map((e) => e.odometerKm as number);
  if (validReadings.length === 0) return vehicle.odometerKm;
  return Math.max(vehicle.odometerKm, ...validReadings);
}

/**
 * Exact partner share distribution with piaster (0.01 EGP) rounding adjustment
 * so the sum of partner shares + undistributed share ALWAYS matches operating profit exactly.
 */
export function distributeProfitToPartners(
  operatingProfit: number,
  partners: VehiclePartner[]
): {
  shares: {
    partnerId: string;
    partnerName: string;
    percentage: number;
    shareAmount: number;
    isUndistributed?: boolean;
  }[];
  totalPartnerPct: number;
  undistributedPct: number;
} {
  const totalPartnerPct = round2(partners.reduce((s, p) => s + p.percentage, 0));
  const undistributedPct = round2(Math.max(0, 100 - totalPartnerPct));
  const targetPiasters = Math.round(round2(operatingProfit) * 100);

  const items = [
    ...partners.map((p) => ({
      partnerId: p.id,
      partnerName: p.partnerName,
      percentage: p.percentage,
      isUndistributed: false,
      rawPiasters: (targetPiasters * p.percentage) / 100,
    })),
  ];

  if (undistributedPct > 0) {
    items.push({
      partnerId: 'undistributed',
      partnerName: 'جزء غير موزع',
      percentage: undistributedPct,
      isUndistributed: true,
      rawPiasters: (targetPiasters * undistributedPct) / 100,
    });
  }

  if (items.length === 0) {
    return { shares: [], totalPartnerPct: 0, undistributedPct: 100 };
  }

  // Largest remainder method for exact piaster sum (handles positive & negative profits)
  const floored = items.map((item) => {
    const base = Math.trunc(item.rawPiasters);
    return { ...item, base, remainder: Math.abs(item.rawPiasters - base) };
  });
  let diff = targetPiasters - floored.reduce((s, i) => s + i.base, 0);
  const sign = diff >= 0 ? 1 : -1;
  const order = [...floored].sort((a, b) => b.remainder - a.remainder);

  let idx = 0;
  while (diff !== 0 && order.length > 0) {
    order[idx % order.length].base += sign;
    diff -= sign;
    idx++;
  }

  const shares = floored.map((item) => ({
    partnerId: item.partnerId,
    partnerName: item.partnerName,
    percentage: item.percentage,
    shareAmount: round2(item.base / 100),
    isUndistributed: item.isUndistributed,
  }));

  return { shares, totalPartnerPct, undistributedPct };
}

/**
 * Vehicle Profitability Report (Section 8.2):
 * - Delivered trips revenue by tripDate (inclusive range)
 * - Subtract all costs of those delivered trips recorded so far
 * - Subtract independent vehicle expenses (tripId === null) by expense date (inclusive range)
 * - If an expense is linked to BOTH trip & vehicle, count it ONCE inside trip costs
 */
export function computeVehicleProfitability(
  vehicles: Vehicle[],
  vehiclePartners: VehiclePartner[],
  trips: Trip[],
  adjustments: FinancialAdjustment[],
  payments: Payment[],
  expenses: Expense[],
  startDate: string,
  endDate: string,
  selectedVehicleId: string | 'all'
): VehicleProfitabilityRow[] {
  const companyVehicles = vehicles.filter(
    (v) => v.ownershipType === 'company' && (selectedVehicleId === 'all' || v.id === selectedVehicleId)
  );

  return companyVehicles.map((vehicle) => {
    const deliveredTrips = trips.filter(
      (t) =>
        t.vehicleId === vehicle.id &&
        t.status === 'delivered' &&
        t.tripDate >= startDate &&
        t.tripDate <= endDate
    );
    const activeTrips = trips.filter(
      (t) => t.vehicleId === vehicle.id && isActiveTrip(t.status)
    );

    let deliveredRevenue = 0;
    let deliveredTripCosts = 0;
    for (const trip of deliveredTrips) {
      const fin = computeTripFinancials(trip, adjustments, payments, expenses);
      deliveredRevenue += fin.tripRevenue;
      deliveredTripCosts += fin.tripCost;
    }

    const independentExpensesList = expenses.filter(
      (e) =>
        e.vehicleId === vehicle.id &&
        !e.tripId &&
        e.date >= startDate &&
        e.date <= endDate
    );
    const independentExpenses = round2(
      independentExpensesList.reduce((sum, e) => sum + e.amount, 0)
    );

    deliveredRevenue = round2(deliveredRevenue);
    deliveredTripCosts = round2(deliveredTripCosts);
    const operatingProfit = round2(deliveredRevenue - deliveredTripCosts - independentExpenses);

    const partners = vehiclePartners.filter((vp) => vp.vehicleId === vehicle.id);
    const { shares, totalPartnerPct, undistributedPct } = distributeProfitToPartners(
      operatingProfit,
      partners
    );

    const expenseItems = independentExpensesList.map((e) => ({
      label: e.notes || EXPENSE_CATEGORY_LABELS[e.category],
      amount: e.amount,
      date: e.date,
      category: e.category,
    }));

    return {
      vehicleId: vehicle.id,
      plateNumber: vehicle.plateNumber,
      vehicleType: vehicle.vehicleType,
      deliveredTripsCount: deliveredTrips.length,
      activeTripsCount: activeTrips.length,
      deliveredRevenue,
      deliveredTripCosts,
      independentExpenses,
      operatingProfit,
      expenseItems,
      partnerShares: shares,
      totalPartnerPct,
      undistributedPct,
    };
  });
}

/**
 * Customer Payment Behavior Classification (Section 12):
 * Evaluates the last N active sales invoices per customer (default 10).
 * Excludes cancelled invoices and unpaid invoices not yet overdue.
 * Accounts for reversals by recalculating actual completion date from net cumulative payments.
 */
export function evaluateCustomerBehavior(
  customer: Party,
  invoices: Invoice[],
  payments: Payment[],
  settings: SystemSettings,
  today: string
): CustomerBehaviorEvaluation {
  const salesInvoices = invoices
    .filter((inv) => inv.type === 'sales' && inv.partyId === customer.id && inv.status === 'active')
    .sort((a, b) => (b.issueDate > a.issueDate ? 1 : -1))
    .slice(0, settings.behaviorInvoiceWindow);

  const considered: CustomerBehaviorEvaluation['details'] = [];

  for (const inv of salesInvoices) {
    const invPayments = payments
      .filter((p) => p.invoiceId === inv.id && p.direction === 'collection')
      .sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : a.createdAt.localeCompare(b.createdAt)));

    // Exclude reversed payment pairs to determine true final settlement date
    const reversedIds = new Set(
      invPayments.filter((p) => p.isReversal && p.reversesId).map((p) => p.reversesId as string)
    );
    const activePositivePayments = invPayments.filter((p) => !p.isReversal && !reversedIds.has(p.id));

    const netPaid = round2(invPayments.reduce((s, p) => s + p.amount, 0));
    const remaining = round2(Math.max(0, inv.totalAmount - netPaid));

    let completedDate: string | null = null;
    if (remaining <= 0.01 && activePositivePayments.length > 0) {
      // Chronologically accumulate active payments to find date invoice reached full payment
      let running = 0;
      for (const p of activePositivePayments) {
        running = round2(running + p.amount);
        if (running >= inv.totalAmount - 0.01) {
          completedDate = p.date;
          break;
        }
      }
      if (!completedDate) {
        completedDate = activePositivePayments[activePositivePayments.length - 1].date;
      }
    }

    // Exclude unpaid invoices that are NOT yet overdue
    if (remaining > 0.01 && inv.dueDate >= today) {
      continue;
    }

    const referenceDate = completedDate ?? today;
    const delayDays = Math.max(0, daysBetween(inv.dueDate, referenceDate));
    considered.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      dueDate: inv.dueDate,
      completedDate,
      totalAmount: inv.totalAmount,
      paidAmount: netPaid,
      remainingAmount: remaining,
      delayDays,
      isLate: delayDays > 0,
    });
  }

  const totalConsidered = considered.length;
  const lateInvoicesCount = considered.filter((c) => c.isLate).length;
  const latePercentage = totalConsidered > 0 ? round2((lateInvoicesCount / totalConsidered) * 100) : 0;
  const maxDelayDays = considered.reduce((max, c) => Math.max(max, c.delayDays), 0);

  let rating: BehaviorRating = 'insufficient';
  if (totalConsidered < settings.behaviorMinInvoices) {
    rating = 'insufficient';
  } else if (
    maxDelayDays >= settings.behaviorDefaultMaxDelayDays ||
    latePercentage >= settings.behaviorDefaultLatePercent
  ) {
    rating = 'defaulted';
  } else if (lateInvoicesCount === 0) {
    rating = 'disciplined';
  } else {
    rating = 'occasional_late';
  }

  return {
    customerId: customer.id,
    customerName: customer.name,
    rating,
    ratingLabel: BEHAVIOR_RATING_LABELS[rating],
    totalInvoicesConsidered: totalConsidered,
    lateInvoicesCount,
    latePercentage,
    maxDelayDays,
    details: considered,
  };
}

export function getDeliveredTripsMissingDocs(
  trips: Trip[],
  invoices: Invoice[],
  documents: TripDocument[]
): { trip: Trip; missingInvoice: boolean; missingPod: boolean }[] {
  return trips
    .filter((t) => t.status === 'delivered')
    .map((trip) => {
      const hasActiveSalesInvoice = invoices.some(
        (inv) => inv.type === 'sales' && inv.status === 'active' && inv.tripIds.includes(trip.id)
      );
      const hasPod = documents.some((d) => d.tripId === trip.id && d.docType === 'pod');
      return {
        trip,
        missingInvoice: !hasActiveSalesInvoice,
        missingPod: !hasPod,
      };
    })
    .filter((x) => x.missingInvoice || x.missingPod);
}

export function getVehicleComputedStatus(
  vehicleId: string,
  trips: Trip[],
  maintenanceOrders: WorkspaceData['maintenanceOrders']
): { status: 'available' | 'busy' | 'maintenance'; label: string; activeTripNumber?: string } {
  const hasOpenMaint = maintenanceOrders.some((m) => m.vehicleId === vehicleId && m.status === 'open');
  if (hasOpenMaint) return { status: 'maintenance', label: 'تحت الصيانة' };

  const activeTrip = trips.find((t) => t.vehicleId === vehicleId && isActiveTrip(t.status));
  if (activeTrip) {
    return {
      status: 'busy',
      label: `مخصصة لرحلة (${activeTrip.tripNumber})`,
      activeTripNumber: activeTrip.tripNumber,
    };
  }
  return { status: 'available', label: 'متاحة' };
}

export function getDriverComputedStatus(
  driverId: string,
  trips: Trip[]
): { status: 'available' | 'busy'; label: string; activeTripNumber?: string } {
  const activeTrip = trips.find((t) => t.driverId === driverId && isActiveTrip(t.status));
  if (activeTrip) {
    return {
      status: 'busy',
      label: `في رحلة (${activeTrip.tripNumber})`,
      activeTripNumber: activeTrip.tripNumber,
    };
  }
  return { status: 'available', label: 'متاح' };
}

/**
 * Generates all live in-system notifications ordered urgent-first (Section 22).
 */
export function buildNotifications(
  data: WorkspaceData,
  today: string,
  nowMs = Date.now()
): AppNotification[] {
  const notifications: AppNotification[] = [];
  const { settings } = data;
  const partyById = new Map(data.parties.map((p) => [p.id, p]));

  // 1. Customer Dues (avoid double-counting trips covered by active sales invoice)
  const invoicedTripIds = new Set<string>();
  for (const inv of data.invoices) {
    if (inv.type === 'sales' && inv.status === 'active') {
      inv.tripIds.forEach((tid) => invoicedTripIds.add(tid));
      const remaining = computeInvoiceRemaining(inv, data.payments);
      if (remaining > 0.01) {
        const daysToDue = daysBetween(today, inv.dueDate);
        if (daysToDue <= settings.customerDueAlertDays) {
          const isOverdue = daysToDue < 0;
          const isToday = daysToDue === 0;
          notifications.push({
            id: `due-inv-${inv.id}`,
            type: 'customer_due',
            severity: isOverdue ? 'urgent' : isToday ? 'urgent' : 'warning',
            title: isOverdue
              ? `فاتورة متأخرة: ${inv.invoiceNumber}`
              : isToday
              ? `فاتورة مستحقة اليوم: ${inv.invoiceNumber}`
              : `اقتراب استحقاق فاتورة: ${inv.invoiceNumber}`,
            description: `${inv.partyNameSnapshot} · المتبقي ${formatEGP(remaining)} · الاستحقاق ${inv.dueDate}`,
            targetTab: 'invoices',
            entityId: inv.id,
            searchHint: inv.invoiceNumber,
            amount: remaining,
            daysOverdue: isOverdue ? Math.abs(daysToDue) : 0,
            timestamp: inv.dueDate,
          });
        }
      }
    }
  }

  for (const trip of data.trips) {
    if (trip.status === 'cancelled' || invoicedTripIds.has(trip.id)) continue;
    const fin = computeTripFinancials(trip, data.adjustments, data.payments, data.expenses);
    if (fin.customerReceivable > 0.01 && trip.customerDueDate) {
      const daysToDue = daysBetween(today, trip.customerDueDate);
      if (daysToDue <= settings.customerDueAlertDays) {
        const customerName = partyById.get(trip.customerId)?.name ?? 'عميل';
        const isOverdue = daysToDue < 0;
        notifications.push({
          id: `due-trip-${trip.id}`,
          type: 'customer_due',
          severity: isOverdue || daysToDue === 0 ? 'urgent' : 'warning',
          title: isOverdue
            ? `استحقاق متأخر للرحلة ${trip.tripNumber}`
            : daysToDue === 0
            ? `استحقاق اليوم للرحلة ${trip.tripNumber}`
            : `اقتراب استحقاق الرحلة ${trip.tripNumber}`,
          description: `${customerName} · المتبقي ${formatEGP(fin.customerReceivable)} · الاستحقاق ${trip.customerDueDate}`,
          targetTab: 'customers',
          entityId: trip.customerId,
          searchHint: customerName,
          amount: fin.customerReceivable,
          daysOverdue: isOverdue ? Math.abs(daysToDue) : 0,
          timestamp: trip.customerDueDate,
        });
      }
    }
  }

  // 2. License & Insurance Expiry (Vehicles & Drivers)
  for (const v of data.vehicles) {
    if (v.licenseExpiry) {
      const d = daysBetween(today, v.licenseExpiry);
      if (d <= settings.licenseExpiryAlertDays) {
        notifications.push({
          id: `v-lic-${v.id}`,
          type: 'license_expiry',
          severity: d < 0 ? 'urgent' : 'warning',
          title: d < 0 ? `رخصة سيارة منتهية: ${v.plateNumber}` : `اقتراب انتهاء رخصة: ${v.plateNumber}`,
          description:
            d < 0
              ? `انتهت بتاريخ ${v.licenseExpiry} (منذ ${Math.abs(d)} يوم)`
              : `تنتهي بتاريخ ${v.licenseExpiry} (متبقي ${d} يوم)`,
          targetTab: 'fleet',
          entityId: v.id,
          searchHint: v.plateNumber,
          daysOverdue: d < 0 ? Math.abs(d) : 0,
          timestamp: v.licenseExpiry,
        });
      }
    }
    if (v.insuranceExpiry) {
      const d = daysBetween(today, v.insuranceExpiry);
      if (d <= settings.insuranceExpiryAlertDays) {
        notifications.push({
          id: `v-ins-${v.id}`,
          type: 'insurance_expiry',
          severity: d < 0 ? 'urgent' : 'warning',
          title: d < 0 ? `تأمين سيارة منتهٍ: ${v.plateNumber}` : `اقتراب انتهاء تأمين: ${v.plateNumber}`,
          description:
            d < 0
              ? `انتهى بتاريخ ${v.insuranceExpiry} (منذ ${Math.abs(d)} يوم)`
              : `ينتهي بتاريخ ${v.insuranceExpiry} (متبقي ${d} يوم)`,
          targetTab: 'fleet',
          entityId: v.id,
          searchHint: v.plateNumber,
          daysOverdue: d < 0 ? Math.abs(d) : 0,
          timestamp: v.insuranceExpiry,
        });
      }
    }
  }

  for (const dr of data.drivers) {
    if (dr.licenseExpiry) {
      const d = daysBetween(today, dr.licenseExpiry);
      if (d <= settings.licenseExpiryAlertDays) {
        notifications.push({
          id: `d-lic-${dr.id}`,
          type: 'license_expiry',
          severity: d < 0 ? 'urgent' : 'warning',
          title: d < 0 ? `رخصة سائق منتهية: ${dr.name}` : `اقتراب انتهاء رخصة سائق: ${dr.name}`,
          description:
            d < 0
              ? `انتهت بتاريخ ${dr.licenseExpiry} (منذ ${Math.abs(d)} يوم)`
              : `تنتهي بتاريخ ${dr.licenseExpiry} (متبقي ${d} يوم)`,
          targetTab: 'drivers',
          entityId: dr.id,
          searchHint: dr.name,
          daysOverdue: d < 0 ? Math.abs(d) : 0,
          timestamp: dr.licenseExpiry,
        });
      }
    }
  }

  // 3. Delayed Active Trips
  for (const trip of data.trips) {
    if (!isActiveTrip(trip.status)) continue;
    const refTime = trip.lastFollowUpAt || trip.statusUpdatedAt;
    const elapsed = hoursSince(refTime, nowMs);
    if (elapsed === null) {
      notifications.push({
        id: `delay-${trip.id}`,
        type: 'delayed_trip',
        severity: 'warning',
        title: `تحتاج متابعة تشغيلية: ${trip.tripNumber}`,
        description: `الحالة: ${TRIP_STATUS_LABELS[trip.status]} · لا يوجد توقيت آخر متابعة مسجل`,
        targetTab: 'trips',
        entityId: trip.id,
        searchHint: trip.tripNumber,
        timestamp: trip.tripDate,
      });
      continue;
    }

    const limitHours =
      trip.status === 'planned'
        ? settings.maxHoursPlannedNoUpdate
        : trip.status === 'loading'
        ? settings.maxHoursLoadingNoUpdate
        : settings.maxHoursInTransitNoUpdate;

    if (elapsed >= limitHours) {
      notifications.push({
        id: `delay-${trip.id}`,
        type: 'delayed_trip',
        severity: elapsed >= limitHours * 2 ? 'urgent' : 'warning',
        title: `تأخر تحديث الرحلة ${trip.tripNumber}`,
        description: `الحالة: ${TRIP_STATUS_LABELS[trip.status]} · مضى ${Math.floor(elapsed)} ساعة (الحد ${limitHours} ساعة)`,
        targetTab: 'trips',
        entityId: trip.id,
        searchHint: trip.tripNumber,
        timestamp: refTime,
      });
    }
  }

  // 4. Credit Limit Exceeded
  for (const customer of data.parties.filter((p) => p.type === 'customer')) {
    if (customer.creditLimit === null) continue;
    const bal = computeCustomerBalance(customer.id, data.trips, data.adjustments, data.payments);
    if (bal > customer.creditLimit) {
      const excess = round2(bal - customer.creditLimit);
      notifications.push({
        id: `credit-${customer.id}`,
        type: 'credit_exceeded',
        severity: 'urgent',
        title: `تجاوز الحد الائتماني: ${customer.name}`,
        description: `المديونية ${formatEGP(bal)} · الحد ${formatEGP(customer.creditLimit)} · التجاوز ${formatEGP(excess)}`,
        targetTab: 'customers',
        entityId: customer.id,
        searchHint: customer.name,
        amount: excess,
        timestamp: today,
      });
    }
  }

  // 5. Missing Documents on Delivered Trips
  const missingDocs = getDeliveredTripsMissingDocs(data.trips, data.invoices, data.documents);
  for (const item of missingDocs) {
    const parts: string[] = [];
    if (item.missingInvoice) parts.push('فاتورة بيع');
    if (item.missingPod) parts.push('إثبات تسليم (POD)');
    notifications.push({
      id: `docs-${item.trip.id}`,
      type: 'missing_docs',
      severity: 'info',
      title: `نواقص مستندات للرحلة ${item.trip.tripNumber}`,
      description: `الرحلة مسلّمة وتنقصها: ${parts.join('، ')}`,
      targetTab: 'trips',
      entityId: item.trip.id,
      searchHint: item.trip.tripNumber,
      timestamp: item.trip.actualDeliveryDate || item.trip.tripDate,
    });
  }

  // 6. Open Maintenance Orders
  for (const m of data.maintenanceOrders.filter((o) => o.status === 'open')) {
    const v = data.vehicles.find((veh) => veh.id === m.vehicleId);
    notifications.push({
      id: `maint-${m.id}`,
      type: 'open_maintenance',
      severity: m.dueDate < today ? 'urgent' : 'warning',
      title: `أمر صيانة مفتوح: ${v?.plateNumber ?? 'سيارة'}`,
      description: `${m.maintenanceType} · الورشة: ${m.workshopName} · الاستحقاق ${m.dueDate}`,
      targetTab: 'maintenance',
      entityId: m.id,
      searchHint: m.orderNumber,
      timestamp: m.dueDate,
    });
  }

  const severityWeight = { urgent: 0, warning: 1, info: 2 };
  return notifications.sort((a, b) => severityWeight[a.severity] - severityWeight[b.severity]);
}
