import React, { useMemo, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { useMadar } from '../../context/MadarContext';
import {
  checkCustomerCredit,
  computeCustomerBalance,
  getDriverComputedStatus,
  getVehicleComputedStatus,
} from '../../lib/finance';
import { formatEGP, formatPercent, OWNERSHIP_LABELS } from '../../lib/format';
import { btnPrimaryCls, btnSecondaryCls, Field, inputCls, Modal, StatusTag } from '../ui/Primitives';

export function TripFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, today, createTrip } = useMadar();
  const customers = useMemo(() => data.parties.filter((p) => p.type === 'customer'), [data.parties]);

  const [tripDate, setTripDate] = useState(today);
  const [customerId, setCustomerId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [cargoType, setCargoType] = useState('');
  const [weightTons, setWeightTons] = useState('25');
  const [loadedDistanceKm, setLoadedDistanceKm] = useState('200');
  const [emptyDistanceKm, setEmptyDistanceKm] = useState('20');
  const [agreedWaitingHours, setAgreedWaitingHours] = useState('3');
  const [agreementNotes, setAgreementNotes] = useState('');
  const [baseSellingPrice, setBaseSellingPrice] = useState('');
  const [customerDueDate, setCustomerDueDate] = useState(today);
  const [basePurchasePrice, setBasePurchasePrice] = useState('');
  const [supplierDueDate, setSupplierDueDate] = useState(today);
  const [creditApproved, setCreditApproved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedVehicle = data.vehicles.find((v) => v.id === vehicleId);
  const isSupplierVehicle = selectedVehicle?.ownershipType === 'supplier';
  const supplierName = isSupplierVehicle
    ? data.parties.find((p) => p.id === selectedVehicle?.supplierId)?.name ?? 'مورد غير محدد'
    : null;

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const sellNum = parseFloat(baseSellingPrice) || 0;
  const buyNum = isSupplierVehicle ? parseFloat(basePurchasePrice) || 0 : 0;
  const estimatedProfit = sellNum - buyNum;
  const estimatedMargin = sellNum > 0 ? (estimatedProfit / sellNum) * 100 : null;

  const currentBalance = useMemo(() => {
    if (!selectedCustomer) return 0;
    return computeCustomerBalance(selectedCustomer.id, data.trips, data.adjustments, data.payments);
  }, [selectedCustomer, data.trips, data.adjustments, data.payments]);

  const creditCheck = useMemo(() => {
    if (!selectedCustomer) return null;
    return checkCustomerCredit(selectedCustomer, sellNum, currentBalance);
  }, [selectedCustomer, sellNum, currentBalance]);

  const availableVehicles = useMemo(
    () =>
      data.vehicles.map((v) => ({
        vehicle: v,
        status: getVehicleComputedStatus(v.id, data.trips, data.maintenanceOrders),
      })),
    [data.vehicles, data.trips, data.maintenanceOrders]
  );

  const availableDrivers = useMemo(
    () =>
      data.drivers.map((d) => ({
        driver: d,
        status: getDriverComputedStatus(d.id, data.trips),
      })),
    [data.drivers, data.trips]
  );

  const handleReset = () => {
    setTripDate(today);
    setCustomerId('');
    setVehicleId('');
    setDriverId('');
    setOrigin('');
    setDestination('');
    setCargoType('');
    setBaseSellingPrice('');
    setBasePurchasePrice('');
    setCustomerDueDate(today);
    setSupplierDueDate(today);
    setAgreementNotes('');
    setCreditApproved(false);
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = createTrip({
      tripDate,
      customerId,
      vehicleId,
      driverId,
      source: selectedVehicle?.ownershipType ?? 'company',
      supplierId: isSupplierVehicle ? selectedVehicle?.supplierId ?? null : null,
      origin,
      destination,
      cargoType: cargoType.trim() || 'بضاعة عامة',
      weightTons: parseFloat(weightTons) || 0,
      loadedDistanceKm: parseFloat(loadedDistanceKm) || 0,
      emptyDistanceKm: parseFloat(emptyDistanceKm) || 0,
      agreedWaitingHours: parseFloat(agreedWaitingHours) || 0,
      agreementNotes,
      baseSellingPrice: sellNum,
      customerDueDate,
      basePurchasePrice: buyNum,
      supplierDueDate: isSupplierVehicle ? supplierDueDate : '',
      creditOverrideApproved: creditApproved,
      creditOverrideBalanceSnapshot: creditCheck?.exceeded ? currentBalance : null,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    handleReset();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title="إضافة رحلة جديدة"
      subtitle="يتحقق النظام تلقائيًا من إتاحة السيارة والسائق وسقف ائتمان العميل"
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {/* Section 1: Basic Info */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="تاريخ الرحلة" required>
            <input
              type="date"
              value={tripDate}
              onChange={(e) => {
                setTripDate(e.target.value);
                if (customerDueDate < e.target.value) setCustomerDueDate(e.target.value);
                if (supplierDueDate < e.target.value) setSupplierDueDate(e.target.value);
              }}
              className={inputCls}
              required
            />
          </Field>

          <Field label="العميل" required>
            <select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setCreditApproved(false);
              }}
              className={inputCls}
              required
            >
              <option value="">اختر العميل...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="السيارة" required>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className={inputCls}
              required
            >
              <option value="">اختر السيارة...</option>
              {availableVehicles.map(({ vehicle, status }) => (
                <option
                  key={vehicle.id}
                  value={vehicle.id}
                  disabled={status.status !== 'available'}
                >
                  {vehicle.plateNumber} — {OWNERSHIP_LABELS[vehicle.ownershipType]}
                  {status.status !== 'available' ? ` (${status.label})` : ''}
                </option>
              ))}
            </select>
          </Field>

          <Field label="السائق" required>
            <select
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
              className={inputCls}
              required
            >
              <option value="">اختر السائق...</option>
              {availableDrivers.map(({ driver, status }) => (
                <option
                  key={driver.id}
                  value={driver.id}
                  disabled={status.status !== 'available'}
                >
                  {driver.name}
                  {status.status !== 'available' ? ` (${status.label})` : ''}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {selectedVehicle && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <span>مصدر التنفيذ:</span>
            <StatusTag tone={isSupplierVehicle ? 'petrol' : 'blue'}>
              {OWNERSHIP_LABELS[selectedVehicle.ownershipType]}
            </StatusTag>
            {isSupplierVehicle && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#0F1F3D]">المورد: {supplierName}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>الحمولة: {selectedVehicle.capacityTons} طن</span>
          </div>
        )}

        {/* Section 2: Operations */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-200">
          <Field label="مكان التحميل" required>
            <input
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="مثال: العاشر من رمضان"
              className={inputCls}
              required
            />
          </Field>
          <Field label="مكان التفريغ" required>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="مثال: ميناء الإسكندرية"
              className={inputCls}
              required
            />
          </Field>
          <Field label="نوع البضاعة">
            <input
              type="text"
              value={cargoType}
              onChange={(e) => setCargoType(e.target.value)}
              placeholder="مثال: مواد غذائية"
              className={inputCls}
            />
          </Field>
          <Field label="الوزن (طن)">
            <input
              type="number"
              min="0"
              step="0.01"
              value={weightTons}
              onChange={(e) => setWeightTons(e.target.value)}
              className={`${inputCls} tabular-nums font-mono`}
            />
          </Field>
          <Field label="المسافة المحمّلة / الفارغة (كم)">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                value={loadedDistanceKm}
                onChange={(e) => setLoadedDistanceKm(e.target.value)}
                aria-label="المسافة المحملة بالكيلومتر"
                placeholder="محملة"
                className={`${inputCls} tabular-nums font-mono`}
              />
              <input
                type="number"
                min="0"
                value={emptyDistanceKm}
                onChange={(e) => setEmptyDistanceKm(e.target.value)}
                aria-label="المسافة الفارغة بالكيلومتر"
                placeholder="فارغة"
                className={`${inputCls} tabular-nums font-mono`}
              />
            </div>
          </Field>
          <Field label="ساعات الانتظار المتفق عليها">
            <input
              type="number"
              min="0"
              step="0.5"
              value={agreedWaitingHours}
              onChange={(e) => setAgreedWaitingHours(e.target.value)}
              className={`${inputCls} tabular-nums font-mono`}
            />
          </Field>
        </div>

        {/* Section 3: Pricing */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-200">
          <Field label="سعر البيع للعميل (ج.م)" required>
            <input
              type="number"
              min="0"
              step="0.01"
              value={baseSellingPrice}
              onChange={(e) => {
                setBaseSellingPrice(e.target.value);
                setCreditApproved(false);
              }}
              placeholder="15000"
              className={`${inputCls} tabular-nums font-mono`}
              required
            />
          </Field>
          <Field label="تاريخ استحقاق العميل" required hint="لا يمكن أن يسبق تاريخ الرحلة">
            <input
              type="date"
              min={tripDate}
              value={customerDueDate}
              onChange={(e) => setCustomerDueDate(e.target.value)}
              className={inputCls}
              required
            />
          </Field>

          {isSupplierVehicle && (
            <>
              <Field label="سعر شراء الرحلة من المورد (ج.م)" required>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={basePurchasePrice}
                  onChange={(e) => setBasePurchasePrice(e.target.value)}
                  placeholder="11000"
                  className={`${inputCls} tabular-nums font-mono`}
                  required
                />
              </Field>
              <Field label="تاريخ استحقاق المورد" required>
                <input
                  type="date"
                  min={tripDate}
                  value={supplierDueDate}
                  onChange={(e) => setSupplierDueDate(e.target.value)}
                  className={inputCls}
                  required
                />
              </Field>
            </>
          )}
        </div>

        {/* Live Credit Limit Check Box (Section 11) */}
        {creditCheck && selectedCustomer && (
          <div
            className={`rounded-xl border p-4 ${
              creditCheck.mode === 'block'
                ? 'bg-red-50 border-red-300'
                : creditCheck.mode === 'warn'
                ? 'bg-amber-50 border-amber-300'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-sm text-[#0F1F3D] mb-2">
              {creditCheck.mode === 'block' && <ShieldAlert className="w-4 h-4 text-red-700" />}
              {creditCheck.mode === 'warn' && <AlertTriangle className="w-4 h-4 text-amber-700" />}
              <span>
                فحص الحد الائتماني —{' '}
                {creditCheck.mode === 'block'
                  ? 'مرفوض (وضع المنع)'
                  : creditCheck.mode === 'warn'
                  ? 'تحذير تجاوز السقف'
                  : 'ضمن الحد المسموح'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-slate-500">الحد الائتماني</div>
                <div className="font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">
                  {creditCheck.creditLimit === null ? 'غير محدد' : formatEGP(creditCheck.creditLimit)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">المديونية الحالية</div>
                <div className="font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">
                  {formatEGP(creditCheck.currentBalance)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">المديونية بعد التسجيل</div>
                <div className="font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">
                  {formatEGP(creditCheck.projectedBalance)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">قيمة التجاوز</div>
                <div
                  className={`font-bold font-mono tabular-nums mt-0.5 ${
                    creditCheck.excessAmount > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {formatEGP(creditCheck.excessAmount)}
                </div>
              </div>
            </div>
            {creditCheck.mode === 'warn' && (
              <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={creditApproved}
                  onChange={(e) => setCreditApproved(e.target.checked)}
                  className="w-4 h-4 accent-[#0F1F3D]"
                />
                <span>أوافق صراحةً على تسجيل هذه الرحلة رغم تجاوز الحد الائتماني للعميل</span>
              </label>
            )}
            {creditCheck.mode === 'block' && (
              <p className="mt-2 text-xs font-semibold text-red-700">
                سياسة هذا العميل هي المنع. لا يمكن حفظ الرحلة حتى تنخفض المديونية أو يتغير الحد الائتماني من قسم العملاء.
              </p>
            )}
          </div>
        )}

        {/* Quick Estimated Profit Preview */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-slate-500">إيراد البيع الأساسي</div>
            <div className="font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">{formatEGP(sellNum)}</div>
          </div>
          <div>
            <div className="text-slate-500">تكلفة المورد المبدئية</div>
            <div className="font-bold font-mono tabular-nums text-[#0F1F3D] mt-0.5">{formatEGP(buyNum)}</div>
          </div>
          <div>
            <div className="text-slate-500">الربح المبدئي (قبل المصروفات)</div>
            <div
              className={`font-bold font-mono tabular-nums mt-0.5 ${
                estimatedProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatEGP(estimatedProfit)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">هامش الربح المبدئي</div>
            <div className="font-bold font-mono tabular-nums text-[#0F766E] mt-0.5">
              {formatPercent(estimatedMargin)}
            </div>
          </div>
        </div>

        <Field label="ملاحظات الاتفاق">
          <textarea
            rows={2}
            value={agreementNotes}
            onChange={(e) => setAgreementNotes(e.target.value)}
            className={inputCls}
            placeholder="أي شروط تحميل أو تفريغ أو انتظار إضافية..."
          />
        </Field>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
          <button type="button" onClick={onClose} className={btnSecondaryCls}>
            إلغاء
          </button>
          <button
            type="submit"
            disabled={creditCheck?.mode === 'block'}
            className={btnPrimaryCls}
          >
            حفظ الرحلة
          </button>
        </div>
      </form>
    </Modal>
  );
}
