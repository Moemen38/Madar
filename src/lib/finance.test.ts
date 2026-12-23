import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canTransitionTripStatus,
  checkCustomerCredit,
  computeCustomerBalance,
  computeDriverAdvanceBalance,
  computeTripFinancials,
  computeVehicleEffectiveOdometer,
  computeVehicleProfitability,
  distributeProfitToPartners,
  evaluateCustomerBehavior,
} from './finance';
import { createDefaultSettings, createSeedWorkspace } from './seedData';
import type { FinancialAdjustment, Invoice, Party, Payment, Trip, Vehicle, VehiclePartner } from '../types/madar';

test('Master Prompt Section 1: supplier trip profit & margin example (15k / 11k / 500)', () => {
  const trip: Trip = {
    id: 't1',
    tripNumber: 'TRP-2026-0001',
    tripDate: '2026-12-01',
    customerId: 'c1',
    vehicleId: 'v1',
    driverId: 'd1',
    source: 'supplier',
    supplierId: 's1',
    origin: 'السويس',
    destination: 'القاهرة',
    cargoType: 'حديد',
    weightTons: 30,
    loadedDistanceKm: 150,
    emptyDistanceKm: 20,
    agreedWaitingHours: 2,
    agreementNotes: '',
    baseSellingPrice: 15000,
    customerDueDate: '2026-12-15',
    basePurchasePrice: 11000,
    supplierDueDate: '2026-12-10',
    status: 'delivered',
    statusUpdatedAt: '2026-12-02T10:00:00Z',
    lastFollowUpAt: null,
    actualDeliveryDate: '2026-12-02',
    version: 1,
    createdAt: '2026-12-01T08:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
  };

  const fin = computeTripFinancials(
    trip,
    [],
    [],
    [
      {
        id: 'e1',
        date: '2026-12-01',
        category: 'loading_unloading',
        amount: 500,
        vehicleId: 'v1',
        tripId: 't1',
        driverId: 'd1',
        paidFromAdvance: false,
        fuelLiters: null,
        odometerKm: null,
        maintenanceOrderId: null,
        notes: 'مصروفات إضافية',
        isReversal: false,
        reversesId: null,
        createdAt: '2026-12-01T09:00:00Z',
      },
    ]
  );

  assert.equal(fin.tripRevenue, 15000);
  assert.equal(fin.supplierCost, 11000);
  assert.equal(fin.tripExpenses, 500);
  assert.equal(fin.tripCost, 11500);
  assert.equal(fin.tripProfit, 3500);
  assert.equal(fin.profitMarginPct, 23.33);
});

test('Zero revenue returns null profitMarginPct (غير قابل للحساب)', () => {
  const seed = createSeedWorkspace();
  const zeroTrip: Trip = { ...seed.trips[0], id: 'z1', baseSellingPrice: 0, source: 'company' };
  const fin = computeTripFinancials(zeroTrip, [], [], []);
  assert.equal(fin.profitMarginPct, null);
});

test('Master Prompt Section 8.3: partner share distribution 50/30/20 on 100,000 EGP + piaster rounding', () => {
  const partners: VehiclePartner[] = [
    { id: 'p1', vehicleId: 'v1', partnerName: 'أحمد', percentage: 50, version: 1, createdAt: '', updatedAt: '' },
    { id: 'p2', vehicleId: 'v1', partnerName: 'محمد', percentage: 30, version: 1, createdAt: '', updatedAt: '' },
    { id: 'p3', vehicleId: 'v1', partnerName: 'محمود', percentage: 20, version: 1, createdAt: '', updatedAt: '' },
  ];
  const dist = distributeProfitToPartners(100000, partners);
  assert.equal(dist.shares[0].shareAmount, 50000);
  assert.equal(dist.shares[1].shareAmount, 30000);
  assert.equal(dist.shares[2].shareAmount, 20000);
  assert.equal(dist.undistributedPct, 0);

  // Piaster rounding test on 100.00 split 33.33 / 33.33 / 33.34
  const oddPartners: VehiclePartner[] = [
    { id: 'p1', vehicleId: 'v1', partnerName: 'أ', percentage: 33.33, version: 1, createdAt: '', updatedAt: '' },
    { id: 'p2', vehicleId: 'v1', partnerName: 'ب', percentage: 33.33, version: 1, createdAt: '', updatedAt: '' },
    { id: 'p3', vehicleId: 'v1', partnerName: 'ج', percentage: 33.34, version: 1, createdAt: '', updatedAt: '' },
  ];
  const oddDist = distributeProfitToPartners(100.01, oddPartners);
  const sum = Math.round(oddDist.shares.reduce((s, x) => s + x.shareAmount, 0) * 100);
  assert.equal(sum, 10001);

  // Loss distribution & undistributed slice
  const partial: VehiclePartner[] = [
    { id: 'p1', vehicleId: 'v1', partnerName: 'أحمد', percentage: 60, version: 1, createdAt: '', updatedAt: '' },
  ];
  const lossDist = distributeProfitToPartners(-10000, partial);
  assert.equal(lossDist.shares.length, 2);
  assert.equal(lossDist.shares[0].shareAmount, -6000);
  assert.equal(lossDist.shares[1].shareAmount, -4000);
  assert.equal(lossDist.shares[1].isUndistributed, true);
});

test('Master Prompt Section 8.2: expense linked to both trip and vehicle counted ONCE', () => {
  const vehicle: Vehicle = {
    id: 'v1',
    plateNumber: 'ق ن ب 4582',
    vehicleType: 'تريلا',
    capacityTons: 40,
    ownershipType: 'company',
    supplierId: null,
    odometerKm: 100000,
    licenseExpiry: '',
    insuranceExpiry: '',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
  const trip: Trip = {
    id: 't1',
    tripNumber: 'TRP-1',
    tripDate: '2026-12-10',
    customerId: 'c1',
    vehicleId: 'v1',
    driverId: 'd1',
    source: 'company',
    supplierId: null,
    origin: 'القاهرة',
    destination: 'الإسكندرية',
    cargoType: 'غذائي',
    weightTons: 30,
    loadedDistanceKm: 200,
    emptyDistanceKm: 20,
    agreedWaitingHours: 2,
    agreementNotes: '',
    baseSellingPrice: 200000,
    customerDueDate: '2026-12-20',
    basePurchasePrice: 0,
    supplierDueDate: '',
    status: 'delivered',
    statusUpdatedAt: '',
    lastFollowUpAt: null,
    actualDeliveryDate: '2026-12-11',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
  const rows = computeVehicleProfitability(
    [vehicle],
    [
      { id: 'vp1', vehicleId: 'v1', partnerName: 'أحمد', percentage: 50, version: 1, createdAt: '', updatedAt: '' },
      { id: 'vp2', vehicleId: 'v1', partnerName: 'محمد', percentage: 30, version: 1, createdAt: '', updatedAt: '' },
      { id: 'vp3', vehicleId: 'v1', partnerName: 'محمود', percentage: 20, version: 1, createdAt: '', updatedAt: '' },
    ],
    [trip],
    [],
    [],
    [
      {
        id: 'e1',
        date: '2026-12-10',
        category: 'fuel',
        amount: 70000,
        vehicleId: 'v1',
        tripId: 't1', // linked to BOTH trip & vehicle
        driverId: 'd1',
        paidFromAdvance: false,
        fuelLiters: 1000,
        odometerKm: null,
        maintenanceOrderId: null,
        notes: 'تكلفة تشغيل الرحلة',
        isReversal: false,
        reversesId: null,
        createdAt: '',
      },
      {
        id: 'e2',
        date: '2026-12-12',
        category: 'oils',
        amount: 30000,
        vehicleId: 'v1',
        tripId: null, // independent vehicle expense
        driverId: null,
        paidFromAdvance: false,
        fuelLiters: null,
        odometerKm: null,
        maintenanceOrderId: null,
        notes: 'صيانة مستقلة',
        isReversal: false,
        reversesId: null,
        createdAt: '',
      },
    ],
    '2026-12-01',
    '2026-12-31',
    'all'
  );
  assert.equal(rows[0].deliveredRevenue, 200000);
  assert.equal(rows[0].deliveredTripCosts, 70000);
  assert.equal(rows[0].independentExpenses, 30000);
  assert.equal(rows[0].operatingProfit, 100000);
});

test('Master Prompt Section 9: driver advance balance (10k - 4k - 1k - 1.5k = 3.5k)', () => {
  const balance = computeDriverAdvanceBalance('d1', [
    { id: 'a1', driverId: 'd1', type: 'issue', amount: 10000, date: '2026-12-01', linkedExpenseId: null, notes: '', isReversal: false, reversesId: null, createdAt: '' },
    { id: 'a2', driverId: 'd1', type: 'expense', amount: 4000, date: '2026-12-01', linkedExpenseId: 'e1', notes: '', isReversal: false, reversesId: null, createdAt: '' },
    { id: 'a3', driverId: 'd1', type: 'expense', amount: 1000, date: '2026-12-01', linkedExpenseId: 'e2', notes: '', isReversal: false, reversesId: null, createdAt: '' },
    { id: 'a4', driverId: 'd1', type: 'expense', amount: 1500, date: '2026-12-01', linkedExpenseId: 'e3', notes: '', isReversal: false, reversesId: null, createdAt: '' },
  ]);
  assert.equal(balance, 3500);
});

test('Master Prompt Section 11: credit limit check (100k limit, 85k current, 25k new = 110k, excess 10k)', () => {
  const customer: Party = {
    id: 'c1',
    type: 'customer',
    name: 'عميل أ',
    phone: '',
    address: '',
    taxNumber: '',
    creditLimit: 100000,
    creditPolicy: 'warn',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
  const check = checkCustomerCredit(customer, 25000, 85000);
  assert.equal(check.projectedBalance, 110000);
  assert.equal(check.excessAmount, 10000);
  assert.equal(check.exceeded, true);
  assert.equal(check.mode, 'warn');

  const blocked = checkCustomerCredit({ ...customer, creditLimit: 0, creditPolicy: 'block' }, 100, 0);
  assert.equal(blocked.exceeded, true);
  assert.equal(blocked.mode, 'block');
});

test('Master Prompt Section 19: reversal entry cancels collection cleanly (10k + -10k = 0)', () => {
  const payments: Payment[] = [
    { id: 'p1', direction: 'collection', partyId: 'c1', tripId: 't1', invoiceId: null, bulkSettlementId: null, amount: 10000, date: '2026-12-01', method: 'نقدي', reference: '', notes: '', isReversal: false, reversesId: null, createdAt: '' },
    { id: 'p2', direction: 'collection', partyId: 'c1', tripId: 't1', invoiceId: null, bulkSettlementId: null, amount: -10000, date: '2026-12-02', method: 'نقدي', reference: '', notes: '', isReversal: true, reversesId: 'p1', createdAt: '' },
  ];
  const trips: Trip[] = [
    {
      id: 't1',
      tripNumber: 'TRP-1',
      tripDate: '2026-12-01',
      customerId: 'c1',
      vehicleId: 'v1',
      driverId: 'd1',
      source: 'company',
      supplierId: null,
      origin: 'أ',
      destination: 'ب',
      cargoType: 'بضاعة',
      weightTons: 10,
      loadedDistanceKm: 100,
      emptyDistanceKm: 10,
      agreedWaitingHours: 1,
      agreementNotes: '',
      baseSellingPrice: 15000,
      customerDueDate: '2026-12-15',
      basePurchasePrice: 0,
      supplierDueDate: '',
      status: 'delivered',
      statusUpdatedAt: '',
      lastFollowUpAt: null,
      actualDeliveryDate: '2026-12-01',
      version: 1,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const bal = computeCustomerBalance('c1', trips, [] as FinancialAdjustment[], payments);
  assert.equal(bal, 15000);
});

test('Trip lifecycle enforces allowed transitions', () => {
  assert.equal(canTransitionTripStatus('planned', 'loading'), true);
  assert.equal(canTransitionTripStatus('planned', 'delivered'), false);
  assert.equal(canTransitionTripStatus('in_transit', 'cancelled'), false);
  assert.equal(canTransitionTripStatus('in_transit', 'delivered'), true);
  assert.equal(canTransitionTripStatus('delivered', 'planned'), false);
});

test('Odometer calculation excludes reversed expenses and reversals', () => {
  const veh: Vehicle = {
    id: 'v1',
    plateNumber: 'أ ب ج 1',
    vehicleType: 'تريلا',
    capacityTons: 40,
    ownershipType: 'company',
    supplierId: null,
    odometerKm: 100000,
    licenseExpiry: '',
    insuranceExpiry: '',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
  const odo = computeVehicleEffectiveOdometer(veh, [
    { id: 'e1', date: '2026-12-01', category: 'fuel', amount: 1000, vehicleId: 'v1', tripId: null, driverId: null, paidFromAdvance: false, fuelLiters: 100, odometerKm: 120000, maintenanceOrderId: null, notes: '', isReversal: false, reversesId: null, createdAt: '' },
    { id: 'e2', date: '2026-12-02', category: 'fuel', amount: -1000, vehicleId: 'v1', tripId: null, driverId: null, paidFromAdvance: false, fuelLiters: -100, odometerKm: 120000, maintenanceOrderId: null, notes: '', isReversal: true, reversesId: 'e1', createdAt: '' },
    { id: 'e3', date: '2026-12-03', category: 'fuel', amount: 900, vehicleId: 'v1', tripId: null, driverId: null, paidFromAdvance: false, fuelLiters: 90, odometerKm: 105000, maintenanceOrderId: null, notes: '', isReversal: false, reversesId: null, createdAt: '' },
  ]);
  assert.equal(odo, 105000);
});

test('Customer behavior classification handles insufficient, disciplined, and defaulted', () => {
  const settings = createDefaultSettings();
  const customer: Party = { id: 'c1', type: 'customer', name: 'عميل', phone: '', address: '', taxNumber: '', creditLimit: null, creditPolicy: 'warn', version: 1, createdAt: '', updatedAt: '' };

  const makeInv = (id: string, dueDate: string): Invoice => ({
    id,
    invoiceNumber: id,
    type: 'sales',
    partyId: 'c1',
    partyNameSnapshot: 'عميل',
    partyTaxNumberSnapshot: '',
    partyAddressSnapshot: '',
    issueDate: '2026-11-01',
    dueDate,
    tripIds: [],
    lineItems: [],
    totalAmount: 1000,
    status: 'active',
    notes: '',
    createdAt: '',
  });

  // Only 2 invoices -> insufficient
  const insuff = evaluateCustomerBehavior(customer, [makeInv('i1', '2026-11-10'), makeInv('i2', '2026-11-15')], [], settings, '2026-12-20');
  assert.equal(insuff.rating, 'insufficient');

  // 3 overdue invoices by 35 days -> defaulted
  const def = evaluateCustomerBehavior(
    customer,
    [makeInv('i1', '2026-11-10'), makeInv('i2', '2026-11-15'), makeInv('i3', '2026-11-20')],
    [],
    settings,
    '2026-12-20'
  );
  assert.equal(def.rating, 'defaulted');

  // 3 paid on time -> disciplined
  const paidOnTime: Payment[] = ['i1', 'i2', 'i3'].map((id) => ({
    id: `p-${id}`,
    direction: 'collection',
    partyId: 'c1',
    tripId: null,
    invoiceId: id,
    bulkSettlementId: null,
    amount: 1000,
    date: '2026-11-09',
    method: 'نقدي',
    reference: '',
    notes: '',
    isReversal: false,
    reversesId: null,
    createdAt: '',
  }));
  const disc = evaluateCustomerBehavior(
    customer,
    [makeInv('i1', '2026-11-10'), makeInv('i2', '2026-11-15'), makeInv('i3', '2026-11-20')],
    paidOnTime,
    settings,
    '2026-12-20'
  );
  assert.equal(disc.rating, 'disciplined');
});
