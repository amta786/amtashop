/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { AdvancedIndianShippingEngine, ServiceabilityStatus } from './indianShipping.service';

export interface ShippingZoneConfig {
  id: string;
  zoneCode: string;
  zoneName: string;
  zoneType: 'LOCAL' | 'REGIONAL' | 'METRO' | 'NATIONAL' | 'SPECIAL_NE';
  description?: string;
  active: boolean;
}

export interface ShippingPincodeRecord {
  pincode: string;
  city: string;
  district: string;
  state: string;
  region: string;
  zoneCode: string;
  serviceable: boolean;
  prepaidAvailable: boolean;
  codAvailable: boolean;
  reversePickupAvailable: boolean;
  serviceStatus: ServiceabilityStatus;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  isRemoteArea: boolean;
  disruptionReason?: string | null;
}

export interface ShippingRateRecord {
  id: string;
  rateName: string;
  zoneCode: string;
  methodCode: 'STANDARD' | 'EXPRESS' | 'SAME_DAY' | 'NEXT_DAY' | 'LOCAL' | 'SELLER_MANAGED';
  pincodePrefix?: string | null;
  stateName?: string | null;
  baseRate: number;
  minShippingCharge: number;
  perAdditionalKgRate: number;
  codHandlingCharge: number;
  reversePickupCharge: number;
  fuelSurchargePercent: number;
  remoteAreaSurcharge: number;
  handlingFee: number;
  freeShippingThreshold: number;
  gstPercent: number;
  gstInclusive: boolean;
  volumetricDivisor: number;
  isActive: boolean;
}

export interface WeightSlabRecord {
  id: string;
  rateId?: string | null;
  slabLabel: string;
  minWeightKg: number;
  maxWeightKg: number;
  slabRate: number;
  roundingStepKg: number;
  isActive: boolean;
}

export interface FreeShippingRuleRecord {
  id: string;
  ruleName: string;
  ruleType:
    | 'CART_THRESHOLD'
    | 'PREPAID_ONLY'
    | 'PROMOTIONAL'
    | 'MEMBERSHIP'
    | 'PINCODE_ZONE'
    | 'SELECTED_PRODUCTS'
    | 'SELECTED_CATEGORIES';
  discountType: 'FREE_SHIPPING' | 'PERCENTAGE' | 'FLAT';
  discountValue: number;
  minCartValue: number;
  appliesAfterDiscounts: boolean;
  prepaidOnly: boolean;
  targetProducts: string[];
  targetCategories: string[];
  targetPincodes: string[];
  targetZones: string[];
  membershipTiers: string[];
  promoCode?: string | null;
  isActive: boolean;
  priority: number;
}

export interface WarehouseRecord {
  warehouseId: string;
  warehouseName: string;
  pickupPincode: string;
  city: string;
  state: string;
  address: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  active: boolean;
  isDefault: boolean;
}

export interface CourierPartnerConfig {
  id: string;
  courierCode: string;
  courierName: string;
  apiBaseUrl: string;
  volumetricDivisor: number;
  isEnabled: boolean;
  isLiveApiConfigured: boolean;
  priorityRank: number;
  supportsCod: boolean;
  supportsReversePickup: boolean;
  encryptedApiKey?: string | null;
  encryptedApiSecret?: string | null;
  webhookSecretEncrypted?: string | null;
}

export interface ShipmentRecord {
  shipmentId: string;
  orderId: string;
  warehouseId: string;
  courierPartner: string;
  serviceType: string;
  shipmentStatus: string;
  pickupPincode: string;
  deliveryPincode: string;
  actualWeightKg: number;
  volumetricWeightKg: number;
  chargeableWeightKg: number;
  awbNumber: string;
  trackingNumber: string;
  labelUrl: string;
  trackUrl: string;
  shippingCost: number;
  estimatedDeliveryDate: string;
  ndrStatus?: string | null;
  ndrReason?: string | null;
  rtoReason?: string | null;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  events: Array<{
    status: string;
    location: string;
    description: string;
    rawStatus: string;
    eventTimestamp: string;
  }>;
  reversePickups: Array<{
    id: string;
    reverseAwb: string;
    pickupPincode: string;
    returnWarehouseId: string;
    courierCode: string;
    reason: string;
    status: string;
    createdAt: string;
  }>;
}

export interface AuditLogRecord {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  actorRole: string;
  previousValueJson: string | null;
  newValueJson: string | null;
  notes: string;
  createdAt: string;
}

const deriveSecretKey = () => {
  const material =
    process.env.SHIPPING_ENCRYPTION_KEY ||
    process.env.SPRING_BACKEND_API_KEY ||
    process.env.PAYMENT_SHARED_SECRET ||
    'awf-local-shipping-aes-dev-key';
  return crypto.createHash('sha256').update(material).digest();
};

const encryptSecret = (plain?: string | null): string | null => {
  if (!plain || !plain.trim()) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveSecretKey(), iv);
  const enc = Buffer.concat([cipher.update(plain.trim(), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
};

// Sliding 60s window rate limiter for PIN code serviceability lookups
const pincodeRateMap = new Map<string, { windowStart: number; count: number }>();

export const checkPincodeRateLimit = (clientKey: string, maxPerMin = 90): boolean => {
  const key = clientKey || 'anon';
  const now = Date.now();
  const entry = pincodeRateMap.get(key);
  if (!entry || now - entry.windowStart > 60_000) {
    pincodeRateMap.set(key, { windowStart: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxPerMin;
};

export const verifyShippingWebhookHmac = (
  rawBody: string,
  providedSig: string | undefined,
  courierCode: string
): boolean => {
  const secret = process.env.SHIPPING_WEBHOOK_SECRET || '';
  if (!secret) return true; // Allows sandbox simulation when no secret is configured
  if (!providedSig) return false;
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const clean = providedSig.trim().toLowerCase();
  if (clean.length !== expectedHex.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expectedHex, 'utf8'), Buffer.from(clean, 'utf8'));
};

const zones: ShippingZoneConfig[] = [
  { id: 'zone_local', zoneCode: 'LOCAL', zoneName: 'Local Intra-City', zoneType: 'LOCAL', description: 'Same city warehouse fulfillment', active: true },
  { id: 'zone_metro', zoneCode: 'METRO', zoneName: 'Metro Cities', zoneType: 'METRO', description: 'Delhi, Mumbai, Bengaluru, Hyderabad, Chennai, Kolkata, Pune, Ahmedabad', active: true },
  { id: 'zone_national', zoneCode: 'NATIONAL', zoneName: 'Rest of India', zoneType: 'NATIONAL', description: 'Standard national lanes', active: true },
  { id: 'zone_special', zoneCode: 'SPECIAL_NE', zoneName: 'North East & Special Zones', zoneType: 'SPECIAL_NE', description: 'Assam, Meghalaya, J&K, Himachal, Islands', active: true },
];

const warehouses: WarehouseRecord[] = [
  { warehouseId: 'wh_hyderabad_01', warehouseName: 'Hyderabad Central Hub', pickupPincode: '500001', city: 'Hyderabad', state: 'Telangana', address: 'Begumpet Logistics Park, Hyderabad 500001', contactName: 'Rohan Rao', contactPhone: '+91-40-23456789', contactEmail: 'hyd-hub@amtashop.in', active: true, isDefault: true },
  { warehouseId: 'wh_mumbai_01', warehouseName: 'Mumbai West Fulfillment', pickupPincode: '400001', city: 'Mumbai', state: 'Maharashtra', address: 'Bandra Kurla Complex, Mumbai 400001', contactName: 'Asha Kulkarni', contactPhone: '+91-22-40012200', contactEmail: 'bom-hub@amtashop.in', active: true, isDefault: false },
  { warehouseId: 'wh_delhi_01', warehouseName: 'Delhi NCR North Hub', pickupPincode: '110001', city: 'New Delhi', state: 'Delhi', address: 'Connaught Place Dispatch Center, New Delhi 110001', contactName: 'Vikram Sharma', contactPhone: '+91-11-41008899', contactEmail: 'del-hub@amtashop.in', active: true, isDefault: false },
  { warehouseId: 'wh_bangalore_01', warehouseName: 'Bengaluru Tech Hub', pickupPincode: '560001', city: 'Bengaluru', state: 'Karnataka', address: 'MG Road Fulfillment Wing, Bengaluru 560001', contactName: 'Kavya Nair', contactPhone: '+91-80-49901122', contactEmail: 'blr-hub@amtashop.in', active: true, isDefault: false },
];

const pincodes = new Map<string, ShippingPincodeRecord>([
  ['500001', { pincode: '500001', city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', region: 'Metro', zoneCode: 'METRO', serviceable: true, prepaidAvailable: true, codAvailable: true, reversePickupAvailable: true, serviceStatus: 'DELIVERY_AVAILABLE', estimatedDaysMin: 1, estimatedDaysMax: 2, isRemoteArea: false }],
  ['110001', { pincode: '110001', city: 'New Delhi', district: 'New Delhi', state: 'Delhi', region: 'Metro', zoneCode: 'METRO', serviceable: true, prepaidAvailable: true, codAvailable: true, reversePickupAvailable: true, serviceStatus: 'DELIVERY_AVAILABLE', estimatedDaysMin: 2, estimatedDaysMax: 3, isRemoteArea: false }],
  ['400001', { pincode: '400001', city: 'Mumbai', district: 'Mumbai City', state: 'Maharashtra', region: 'Metro', zoneCode: 'METRO', serviceable: true, prepaidAvailable: true, codAvailable: true, reversePickupAvailable: true, serviceStatus: 'DELIVERY_AVAILABLE', estimatedDaysMin: 1, estimatedDaysMax: 3, isRemoteArea: false }],
  ['560001', { pincode: '560001', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', region: 'Metro', zoneCode: 'METRO', serviceable: true, prepaidAvailable: true, codAvailable: true, reversePickupAvailable: true, serviceStatus: 'DELIVERY_AVAILABLE', estimatedDaysMin: 1, estimatedDaysMax: 3, isRemoteArea: false }],
  ['600001', { pincode: '600001', city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', region: 'Metro', zoneCode: 'METRO', serviceable: true, prepaidAvailable: true, codAvailable: true, reversePickupAvailable: true, serviceStatus: 'DELIVERY_AVAILABLE', estimatedDaysMin: 2, estimatedDaysMax: 4, isRemoteArea: false }],
  ['700001', { pincode: '700001', city: 'Kolkata', district: 'Kolkata', state: 'West Bengal', region: 'Metro', zoneCode: 'METRO', serviceable: true, prepaidAvailable: true, codAvailable: true, reversePickupAvailable: true, serviceStatus: 'DELIVERY_AVAILABLE', estimatedDaysMin: 2, estimatedDaysMax: 4, isRemoteArea: false }],
  ['302001', { pincode: '302001', city: 'Jaipur', district: 'Jaipur', state: 'Rajasthan', region: 'Rest of India', zoneCode: 'NATIONAL', serviceable: true, prepaidAvailable: true, codAvailable: true, reversePickupAvailable: true, serviceStatus: 'DELIVERY_AVAILABLE', estimatedDaysMin: 3, estimatedDaysMax: 4, isRemoteArea: false }],
  ['781001', { pincode: '781001', city: 'Guwahati', district: 'Kamrup Metro', state: 'Assam', region: 'Special / NE', zoneCode: 'SPECIAL_NE', serviceable: true, prepaidAvailable: true, codAvailable: false, reversePickupAvailable: true, serviceStatus: 'COD_UNAVAILABLE', estimatedDaysMin: 4, estimatedDaysMax: 6, isRemoteArea: true }],
  ['790001', { pincode: '790001', city: 'Tawang', district: 'Tawang', state: 'Arunachal Pradesh', region: 'Special / NE', zoneCode: 'SPECIAL_NE', serviceable: true, prepaidAvailable: true, codAvailable: false, reversePickupAvailable: false, serviceStatus: 'COD_UNAVAILABLE', estimatedDaysMin: 5, estimatedDaysMax: 7, isRemoteArea: true, disruptionReason: 'Cash on Delivery unavailable for remote NE hills; prepaid courier active.' }],
  ['999999', { pincode: '999999', city: 'Restricted Sector', district: 'Restricted', state: 'Restricted', region: 'Special / NE', zoneCode: 'SPECIAL_NE', serviceable: false, prepaidAvailable: false, codAvailable: false, reversePickupAvailable: false, serviceStatus: 'TEMPORARY_DISRUPTION', estimatedDaysMin: 0, estimatedDaysMax: 0, isRemoteArea: true, disruptionReason: 'Temporary weather-related courier disruption reported in this PIN sector.' }],
]);

const rates: ShippingRateRecord[] = [
  { id: 'rate_metro_std', rateName: 'Metro Standard Surface', zoneCode: 'METRO', methodCode: 'STANDARD', baseRate: 49, minShippingCharge: 39, perAdditionalKgRate: 20, codHandlingCharge: 45, reversePickupCharge: 60, fuelSurchargePercent: 5, remoteAreaSurcharge: 0, handlingFee: 0, freeShippingThreshold: 999, gstPercent: 18, gstInclusive: false, volumetricDivisor: 5000, isActive: true },
  { id: 'rate_metro_exp', rateName: 'Metro Air Express', zoneCode: 'METRO', methodCode: 'EXPRESS', baseRate: 99, minShippingCharge: 79, perAdditionalKgRate: 35, codHandlingCharge: 45, reversePickupCharge: 75, fuelSurchargePercent: 5, remoteAreaSurcharge: 0, handlingFee: 0, freeShippingThreshold: 999, gstPercent: 18, gstInclusive: false, volumetricDivisor: 5000, isActive: true },
  { id: 'rate_national_std', rateName: 'National Standard Surface', zoneCode: 'NATIONAL', methodCode: 'STANDARD', baseRate: 65, minShippingCharge: 49, perAdditionalKgRate: 25, codHandlingCharge: 45, reversePickupCharge: 70, fuelSurchargePercent: 5, remoteAreaSurcharge: 0, handlingFee: 0, freeShippingThreshold: 999, gstPercent: 18, gstInclusive: false, volumetricDivisor: 5000, isActive: true },
  { id: 'rate_special_std', rateName: 'North-East & Special Standard', zoneCode: 'SPECIAL_NE', methodCode: 'STANDARD', baseRate: 95, minShippingCharge: 79, perAdditionalKgRate: 40, codHandlingCharge: 65, reversePickupCharge: 95, fuelSurchargePercent: 7.5, remoteAreaSurcharge: 100, handlingFee: 0, freeShippingThreshold: 1499, gstPercent: 18, gstInclusive: false, volumetricDivisor: 5000, isActive: true },
  { id: 'rate_local_sameday', rateName: 'Intra-City Same Day Fleet', zoneCode: 'LOCAL', methodCode: 'SAME_DAY', baseRate: 149, minShippingCharge: 99, perAdditionalKgRate: 40, codHandlingCharge: 45, reversePickupCharge: 60, fuelSurchargePercent: 5, remoteAreaSurcharge: 0, handlingFee: 0, freeShippingThreshold: 99999, gstPercent: 18, gstInclusive: false, volumetricDivisor: 5000, isActive: true },
];

const weightSlabs: WeightSlabRecord[] = [
  { id: 'slab_0_05', rateId: 'rate_metro_std', slabLabel: '0 - 0.5 kg', minWeightKg: 0, maxWeightKg: 0.5, slabRate: 49, roundingStepKg: 0.5, isActive: true },
  { id: 'slab_05_2', rateId: 'rate_metro_std', slabLabel: '0.5 - 2.0 kg', minWeightKg: 0.5, maxWeightKg: 2, slabRate: 79, roundingStepKg: 0.5, isActive: true },
  { id: 'slab_2_5', rateId: 'rate_metro_std', slabLabel: '2.0 - 5.0 kg', minWeightKg: 2, maxWeightKg: 5, slabRate: 129, roundingStepKg: 0.5, isActive: true },
];

const freeShippingRules: FreeShippingRuleRecord[] = [
  { id: 'rule_999', ruleName: 'Free Shipping Over ₹999 (After Discounts)', ruleType: 'CART_THRESHOLD', discountType: 'FREE_SHIPPING', discountValue: 100, minCartValue: 999, appliesAfterDiscounts: true, prepaidOnly: false, targetProducts: [], targetCategories: [], targetPincodes: [], targetZones: [], membershipTiers: [], promoCode: null, isActive: true, priority: 1 },
  { id: 'rule_prepaid_499', ruleName: 'Prepaid Free Shipping Promo (PREPAIDFREE)', ruleType: 'PREPAID_ONLY', discountType: 'FREE_SHIPPING', discountValue: 100, minCartValue: 499, appliesAfterDiscounts: true, prepaidOnly: true, targetProducts: [], targetCategories: [], targetPincodes: [], targetZones: [], membershipTiers: [], promoCode: 'PREPAIDFREE', isActive: true, priority: 2 },
];

const couriers: CourierPartnerConfig[] = [
  { id: 'cour_shiprocket', courierCode: 'SHIPROCKET', courierName: 'Shiprocket Aggregator', apiBaseUrl: 'https://apiv2.shiprocket.in', volumetricDivisor: 5000, isEnabled: true, isLiveApiConfigured: false, priorityRank: 1, supportsCod: true, supportsReversePickup: true },
  { id: 'cour_delhivery', courierCode: 'DELHIVERY', courierName: 'Delhivery Express', apiBaseUrl: 'https://track.delhivery.com', volumetricDivisor: 5000, isEnabled: true, isLiveApiConfigured: false, priorityRank: 2, supportsCod: true, supportsReversePickup: true },
  { id: 'cour_bluedart', courierCode: 'BLUEDART', courierName: 'Blue Dart Air Express', apiBaseUrl: 'https://api.bluedart.com', volumetricDivisor: 5000, isEnabled: true, isLiveApiConfigured: false, priorityRank: 3, supportsCod: true, supportsReversePickup: true },
  { id: 'cour_ecom', courierCode: 'ECOM_EXPRESS', courierName: 'Ecom Express Surface', apiBaseUrl: 'https://api.ecomexpress.in', volumetricDivisor: 5000, isEnabled: true, isLiveApiConfigured: false, priorityRank: 4, supportsCod: true, supportsReversePickup: true },
  { id: 'cour_manual', courierCode: 'MANUAL', courierName: 'Seller Self-Managed', apiBaseUrl: '', volumetricDivisor: 5000, isEnabled: true, isLiveApiConfigured: true, priorityRank: 5, supportsCod: true, supportsReversePickup: false },
];

const shipments = new Map<string, ShipmentRecord>();
const auditLogs: AuditLogRecord[] = [
  {
    id: 'aud_init_01',
    entityType: 'RATE',
    entityId: 'rate_metro_std',
    action: 'SEED',
    actorId: 'system',
    actorRole: 'ADMIN',
    previousValueJson: null,
    newValueJson: JSON.stringify({ freeShippingThreshold: 999, volumetricDivisor: 5000 }),
    notes: 'Initialized default Indian rate cards and ₹999 post-discount free shipping threshold',
    createdAt: new Date().toISOString(),
  },
];

const recordAudit = (entityType: string, entityId: string, action: string, actorId: string, prev: unknown, next: unknown, notes: string) => {
  auditLogs.unshift({
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    entityType,
    entityId,
    action,
    actorId: actorId || 'admin',
    actorRole: 'ADMIN',
    previousValueJson: prev ? JSON.stringify(prev) : null,
    newValueJson: next ? JSON.stringify(next) : null,
    notes,
    createdAt: new Date().toISOString(),
  });
  if (auditLogs.length > 200) auditLogs.pop();
};

const addDaysIso = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export const ShippingAdminStore = {
  checkPincode(rawPincode: string, _pickupPincode?: string, weightKg = 1, isCodRequest = false) {
    const pin = String(rawPincode || '').trim();
    if (!/^[1-9][0-9]{5}$/.test(pin)) {
      return {
        success: false,
        valid: false,
        serviceable: false,
        pincode: pin,
        serviceStatus: 'DELIVERY_UNAVAILABLE' as ServiceabilityStatus,
        message: 'Invalid 6-digit Indian PIN code format. Must be 6 digits and not start with 0.',
        city: 'Unknown',
        district: 'Unknown',
        state: 'Unknown',
        region: 'Unknown',
        zoneCode: 'NATIONAL',
        prepaidAvailable: false,
        codAvailable: false,
        reversePickupAvailable: false,
        estimatedDaysMin: 0,
        estimatedDaysMax: 0,
        estimatedDeliveryDate: null,
        availableCouriers: [],
      };
    }

    const dbEntry = pincodes.get(pin);
    let rec: ShippingPincodeRecord;
    if (dbEntry) {
      rec = dbEntry;
    } else {
      const legacy = AdvancedIndianShippingEngine.checkServiceability(pin);
      const isServ = legacy.status === 'DELIVERY_AVAILABLE' || legacy.status === 'COD_UNAVAILABLE';
      const isCodOk = legacy.status === 'DELIVERY_AVAILABLE';
      const zoneCode = legacy.region === 'Metro' ? 'METRO' : legacy.region === 'Special / NE' ? 'SPECIAL_NE' : 'NATIONAL';
      rec = {
        pincode: pin,
        city: legacy.city,
        district: legacy.city,
        state: legacy.state,
        region: legacy.region,
        zoneCode,
        serviceable: isServ,
        prepaidAvailable: isServ,
        codAvailable: isCodOk,
        reversePickupAvailable: isServ,
        serviceStatus: legacy.status,
        estimatedDaysMin: zoneCode === 'METRO' ? 2 : zoneCode === 'SPECIAL_NE' ? 4 : 3,
        estimatedDaysMax: zoneCode === 'METRO' ? 3 : zoneCode === 'SPECIAL_NE' ? 6 : 5,
        isRemoteArea: zoneCode === 'SPECIAL_NE',
        disruptionReason: isServ ? null : legacy.message,
      };
    }

    const enabledCouriers = couriers.filter((c) => c.isEnabled).sort((a, b) => a.priorityRank - b.priorityRank);
    const availableCouriers = rec.serviceable
      ? enabledCouriers
          .filter((c) => (!isCodRequest ? true : rec.codAvailable && c.supportsCod))
          .map((c, idx) => ({
            courierCode: c.courierCode,
            courierName: c.courierName,
            serviceable: true,
            prepaidSupported: rec.prepaidAvailable,
            codSupported: rec.codAvailable && c.supportsCod,
            reversePickupSupported: rec.reversePickupAvailable && c.supportsReversePickup,
            estimatedDays: Math.max(1, rec.estimatedDaysMax - (idx === 1 ? 1 : 0)),
            estimatedRate: Number((49 + Math.max(0, weightKg - 0.5) * 20 + idx * 12).toFixed(2)),
            liveApiRate: false,
            pricingSource: 'CONFIGURED_FALLBACK_RULES',
          }))
      : [];

    const serviceStatus: ServiceabilityStatus =
      rec.serviceable && availableCouriers.length === 0 ? 'COURIER_UNAVAILABLE' : rec.serviceStatus;

    return {
      success: true,
      valid: true,
      serviceable: rec.serviceable && availableCouriers.length > 0,
      pincode: rec.pincode,
      serviceStatus,
      message: rec.disruptionReason || (rec.serviceable ? `Delivery available to ${rec.city}, ${rec.state}.` : 'Delivery unavailable.'),
      city: rec.city,
      district: rec.district,
      state: rec.state,
      region: rec.region,
      zoneCode: rec.zoneCode,
      prepaidAvailable: rec.prepaidAvailable,
      codAvailable: rec.codAvailable,
      reversePickupAvailable: rec.reversePickupAvailable,
      estimatedDaysMin: rec.estimatedDaysMin,
      estimatedDaysMax: rec.estimatedDaysMax,
      estimatedDeliveryDate: rec.serviceable ? addDaysIso(rec.estimatedDaysMax) : null,
      availableCouriers,
    };
  },

  calculateCentralizedShipping(input: {
    pickupPincode?: string;
    deliveryPincode: string;
    items: Array<{ productId?: string; sku?: string; category?: string; quantity: number; weightKg?: number; lengthCm?: number; widthCm?: number; heightCm?: number; price?: number; unitPrice?: number }>;
    orderSubtotal: number;
    discountApplied?: number;
    paymentMethod?: string;
    shipmentType?: string;
    promoCode?: string;
    membershipTier?: string;
    volumetricDivisor?: number;
    preferredCourierCode?: string;
  }) {
    const isCod = String(input.paymentMethod || '').toLowerCase() === 'cod';
    const serviceability = this.checkPincode(input.deliveryPincode, input.pickupPincode, 1, false);
    if (!serviceability.valid || !serviceability.serviceable) {
      throw new Error(serviceability.message);
    }
    if (isCod && !serviceability.codAvailable) {
      throw new Error(`Cash on Delivery is unavailable for PIN code ${input.deliveryPincode}. Please choose Prepaid.`);
    }

    const activeWarehouses = warehouses.filter((w) => w.active);
    const defaultWh = activeWarehouses.find((w) => w.isDefault) || activeWarehouses[0];
    let selectedWh = defaultWh;
    if (input.pickupPincode) {
      selectedWh = activeWarehouses.find((w) => w.pickupPincode === input.pickupPincode) || defaultWh;
    } else {
      const p2 = String(input.deliveryPincode).slice(0, 2);
      if (['11', '12', '20'].includes(p2)) selectedWh = activeWarehouses.find((w) => w.pickupPincode === '110001') || defaultWh;
      else if (['40', '41', '38'].includes(p2)) selectedWh = activeWarehouses.find((w) => w.pickupPincode === '400001') || defaultWh;
      else if (['56', '57', '60'].includes(p2)) selectedWh = activeWarehouses.find((w) => w.pickupPincode === '560001') || defaultWh;
    }

    const methodCode = normalizeMethod(input.shipmentType);
    const activeCourier =
      couriers.find((c) => c.isEnabled && c.courierCode === input.preferredCourierCode) ||
      couriers.find((c) => c.isEnabled) ||
      couriers[0];

    const rateRule =
      rates.find((r) => r.isActive && r.zoneCode === serviceability.zoneCode && r.methodCode === methodCode) ||
      rates.find((r) => r.isActive && r.zoneCode === serviceability.zoneCode) ||
      rates[0];

    const divisor = Number(input.volumetricDivisor) || activeCourier?.volumetricDivisor || rateRule.volumetricDivisor || 5000;
    const items = Array.isArray(input.items) && input.items.length > 0
      ? input.items
      : [{ sku: 'CART-ITEM', quantity: 1, weightKg: 0.8, lengthCm: 20, widthCm: 15, heightCm: 10, price: input.orderSubtotal }];

    let totalActualWeightKg = 0;
    let totalVolumetricWeightKg = 0;
    for (const item of items) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const w = Math.max(0.1, Number(item.weightKg) || 0.5) * qty;
      const l = Math.max(1, Number(item.lengthCm) || 20);
      const wd = Math.max(1, Number(item.widthCm) || 15);
      const h = Math.max(1, Number(item.heightCm) || 10);
      totalActualWeightKg += w;
      totalVolumetricWeightKg += ((l * wd * h) / divisor) * qty;
    }

    const rawChargeable = Math.max(totalActualWeightKg, totalVolumetricWeightKg);
    const step = weightSlabs[0]?.roundingStepKg || 0.5;
    const totalChargeableWeightKg = Number((Math.ceil(rawChargeable / step) * step).toFixed(2));

    const netSubtotalAfterDiscount = Math.max(0, Number(input.orderSubtotal || 0) - Number(input.discountApplied || 0));

    const computeMethodCost = (mCode: string) => {
      const rMatch = rates.find((r) => r.isActive && r.zoneCode === serviceability.zoneCode && r.methodCode === mCode) || rateRule;
      const mult = mCode === 'EXPRESS' ? 1.75 : mCode === 'NEXT_DAY' ? 2.25 : mCode === 'SAME_DAY' ? 3.0 : 1.0;
      const baseRate = mCode === 'EXPRESS' && rMatch.methodCode !== 'EXPRESS' ? 99
        : mCode === 'NEXT_DAY' ? 149
        : mCode === 'SAME_DAY' ? 199
        : mCode === 'LOCAL' ? 39
        : rMatch.baseRate;
      const additionalWeightCharge = Number((Math.max(0, totalChargeableWeightKg - 0.5) * rMatch.perAdditionalKgRate * mult).toFixed(2));
      const codCharges = isCod ? rMatch.codHandlingCharge : 0;
      const fuelSurcharge = Number((((baseRate + additionalWeightCharge) * rMatch.fuelSurchargePercent) / 100).toFixed(2));
      const remoteAreaSurcharge = serviceability.zoneCode === 'SPECIAL_NE' ? rMatch.remoteAreaSurcharge : 0;
      const otherFees = rMatch.handlingFee;

      const grossBeforeDiscount = Math.max(
        rMatch.minShippingCharge,
        baseRate + additionalWeightCharge + codCharges + fuelSurcharge + remoteAreaSurcharge + otherFees
      );

      let freeDiscount = 0;
      if (mCode !== 'SAME_DAY' && mCode !== 'NEXT_DAY') {
        const sortedRules = freeShippingRules.filter((r) => r.isActive).sort((a, b) => a.priority - b.priority);
        for (const rule of sortedRules) {
          if (rule.prepaidOnly && isCod) continue;
          const thresholdTarget = rule.appliesAfterDiscounts ? netSubtotalAfterDiscount : input.orderSubtotal;
          let matched = false;
          if (rule.ruleType === 'CART_THRESHOLD') matched = thresholdTarget >= rule.minCartValue;
          else if (rule.ruleType === 'PREPAID_ONLY') matched = !isCod && thresholdTarget >= rule.minCartValue && (!rule.promoCode || rule.promoCode.toUpperCase() === String(input.promoCode || '').toUpperCase());
          else if (rule.ruleType === 'PROMOTIONAL') matched = Boolean(input.promoCode && rule.promoCode && input.promoCode.toUpperCase() === rule.promoCode.toUpperCase()) && thresholdTarget >= rule.minCartValue;
          else if (rule.ruleType === 'MEMBERSHIP') matched = Boolean(input.membershipTier && rule.membershipTiers.includes(input.membershipTier));
          else if (rule.ruleType === 'PINCODE_ZONE') matched = rule.targetPincodes.includes(input.deliveryPincode) || rule.targetZones.includes(serviceability.zoneCode);
          else if (rule.ruleType === 'SELECTED_PRODUCTS') matched = items.some((i) => i.productId && rule.targetProducts.includes(i.productId));
          else if (rule.ruleType === 'SELECTED_CATEGORIES') matched = items.some((i) => i.category && rule.targetCategories.includes(i.category));

          if (matched) {
            freeDiscount = rule.discountType === 'FREE_SHIPPING'
              ? baseRate + additionalWeightCharge
              : rule.discountType === 'PERCENTAGE'
                ? Number(((grossBeforeDiscount * rule.discountValue) / 100).toFixed(2))
                : Math.min(grossBeforeDiscount, rule.discountValue);
            break;
          }
        }
        if (freeDiscount === 0 && netSubtotalAfterDiscount >= rMatch.freeShippingThreshold) {
          freeDiscount = baseRate + additionalWeightCharge;
        }
      }

      const taxableSubtotal = Number(Math.max(0, grossBeforeDiscount - freeDiscount).toFixed(2));
      const gstAmount = rMatch.gstInclusive ? 0 : Number(((taxableSubtotal * rMatch.gstPercent) / 100).toFixed(2));
      const finalShippingCharge = Number((taxableSubtotal + gstAmount).toFixed(2));
      const etaDays = mCode === 'SAME_DAY' || mCode === 'NEXT_DAY' ? 1 : mCode === 'EXPRESS' ? Math.max(1, serviceability.estimatedDaysMax - 1) : serviceability.estimatedDaysMax;
      return {
        baseRate,
        additionalWeightCharge,
        codCharges,
        fuelSurcharge,
        remoteAreaSurcharge,
        otherFees,
        freeDiscount,
        taxableSubtotal,
        gstPercent: rMatch.gstPercent,
        gstAmount,
        finalShippingCharge,
        freeShippingThreshold: rMatch.freeShippingThreshold,
        freeShippingQualified: freeDiscount > 0,
        etaDays,
      };
    };

    const chosen = computeMethodCost(methodCode);
    const availableMethods = [
      { code: 'STANDARD', name: 'Standard Surface', desc: 'Cost-effective national ground delivery', minD: serviceability.estimatedDaysMin, maxD: serviceability.estimatedDaysMax },
      { code: 'EXPRESS', name: 'Express Air', desc: 'Priority air linehaul across metros', minD: 1, maxD: Math.max(1, serviceability.estimatedDaysMax - 1) },
      { code: 'NEXT_DAY', name: 'Next-Day Priority', desc: 'Guaranteed next business day arrival', minD: 1, maxD: 1 },
      { code: 'SAME_DAY', name: 'Same-Day Hyperlocal', desc: 'Intra-city dedicated dispatch fleet', minD: 0, maxD: 1 },
    ].map((m) => {
      const c = computeMethodCost(m.code);
      return {
        methodCode: m.code,
        methodName: m.name,
        description: m.desc,
        finalCharge: c.finalShippingCharge,
        estimatedDaysMin: m.minD,
        estimatedDaysMax: m.maxD,
        estimatedDeliveryDate: addDaysIso(m.maxD),
        freeShippingApplied: c.freeShippingQualified,
        available: true,
      };
    });

    const warehouseShipments = [
      {
        warehouseId: selectedWh.warehouseId,
        warehouseName: selectedWh.warehouseName,
        pickupPincode: selectedWh.pickupPincode,
        deliveryPincode: input.deliveryPincode,
        skus: items.map((i) => i.sku || i.productId || 'SKU'),
        actualWeightKg: Number(totalActualWeightKg.toFixed(3)),
        volumetricWeightKg: Number(totalVolumetricWeightKg.toFixed(3)),
        chargeableWeightKg: totalChargeableWeightKg,
        baseRate: chosen.baseRate,
        additionalWeightCharge: chosen.additionalWeightCharge,
        codCharges: chosen.codCharges,
        fuelSurcharge: chosen.fuelSurcharge,
        remoteAreaSurcharge: chosen.remoteAreaSurcharge,
        otherFees: chosen.otherFees,
        shippingDiscount: chosen.freeDiscount,
        taxableShippingAmount: chosen.taxableSubtotal,
        gstAmount: chosen.gstAmount,
        totalCharge: chosen.finalShippingCharge,
        courierCode: activeCourier.courierCode,
        courierName: activeCourier.courierName,
        estimatedDays: chosen.etaDays,
        estimatedDeliveryDate: addDaysIso(chosen.etaDays),
        liveCourierRate: false,
        estimatedFallback: true,
        pricingSource: 'CONFIGURED_FALLBACK_RULES',
      },
    ];

    return {
      success: true,
      calculationId: `calc_${Date.now().toString(36)}`,
      serviceStatus: serviceability.serviceStatus,
      message: serviceability.message,
      pickupPincode: selectedWh.pickupPincode,
      deliveryPincode: input.deliveryPincode,
      zoneCode: serviceability.zoneCode,
      city: serviceability.city,
      district: serviceability.district,
      state: serviceability.state,
      shippingMethod: methodCode,
      paymentMethod: isCod ? 'cod' : 'prepaid',
      recommendedCourierCode: activeCourier.courierCode,
      recommendedCourierName: activeCourier.courierName,
      volumetricDivisor: divisor,
      totalActualWeightKg: Number(totalActualWeightKg.toFixed(3)),
      totalVolumetricWeightKg: Number(totalVolumetricWeightKg.toFixed(3)),
      totalChargeableWeightKg,
      baseRate: chosen.baseRate,
      additionalWeightCharge: chosen.additionalWeightCharge,
      codCharges: chosen.codCharges,
      fuelSurcharge: chosen.fuelSurcharge,
      remoteAreaSurcharge: chosen.remoteAreaSurcharge,
      otherFees: chosen.otherFees,
      freeShippingDiscount: chosen.freeDiscount,
      taxableSubtotal: chosen.taxableSubtotal,
      gstPercent: chosen.gstPercent,
      gstAmount: chosen.gstAmount,
      finalShippingCharge: chosen.finalShippingCharge,
      freeShippingThreshold: chosen.freeShippingThreshold,
      freeShippingQualified: chosen.freeShippingQualified,
      estimatedDays: chosen.etaDays,
      estimatedDeliveryDate: addDaysIso(chosen.etaDays),
      liveCourierRatesUsed: false,
      estimatedFallback: true,
      pricingSource: 'CONFIGURED_FALLBACK_RULES',
      warehouseShipments,
      availableMethods,
    };
  },

  createIdempotentShipment(input: {
    orderId: string;
    warehouseId?: string;
    pickupPincode?: string;
    deliveryPincode: string;
    courierCode?: string;
    serviceType?: string;
    actualWeightKg?: number;
    volumetricWeightKg?: number;
    chargeableWeightKg?: number;
    shippingCost?: number;
    idempotencyKey?: string;
  }): ShipmentRecord {
    const key = input.idempotencyKey?.trim() || `${input.orderId}:${input.warehouseId || 'DEFAULT'}`;
    for (const existing of shipments.values()) {
      if (existing.idempotencyKey === key) return existing;
    }

    const shipmentId = `shp_${crypto.randomBytes(5).toString('hex')}`;
    const courier = (input.courierCode || 'SHIPROCKET').toUpperCase();
    const awb = `AWB-${courier.slice(0, 3)}-${Math.floor(10000000 + Math.random() * 89999999)}`;
    const now = new Date().toISOString();
    const rec: ShipmentRecord = {
      shipmentId,
      orderId: input.orderId,
      warehouseId: input.warehouseId || warehouses[0].warehouseId,
      courierPartner: courier,
      serviceType: input.serviceType || 'STANDARD',
      shipmentStatus: 'CREATED',
      pickupPincode: input.pickupPincode || warehouses[0].pickupPincode,
      deliveryPincode: input.deliveryPincode,
      actualWeightKg: Number(input.actualWeightKg || 0.5),
      volumetricWeightKg: Number(input.volumetricWeightKg || 0.5),
      chargeableWeightKg: Number(input.chargeableWeightKg || 0.5),
      awbNumber: awb,
      trackingNumber: awb,
      labelUrl: `https://labels.amtashop.in/${shipmentId}.pdf`,
      trackUrl: `https://track.amtashop.in/${awb}`,
      shippingCost: Number(input.shippingCost || 49),
      estimatedDeliveryDate: addDaysIso(3),
      idempotencyKey: key,
      createdAt: now,
      updatedAt: now,
      events: [
        {
          status: 'CREATED',
          location: input.pickupPincode || '500001',
          description: `Shipment manifested with ${courier} (AWB ${awb})`,
          rawStatus: 'CREATED',
          eventTimestamp: now,
        },
      ],
      reversePickups: [],
    };
    shipments.set(shipmentId, rec);
    return rec;
  },

  listShipments(orderId?: string) {
    const list = Array.from(shipments.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return orderId ? list.filter((s) => s.orderId === orderId) : list;
  },

  getShipment(shipmentId: string) {
    return shipments.get(shipmentId) || null;
  },

  schedulePickup(shipmentId: string, pickupWindow = 'Tomorrow 10:00 - 14:00') {
    const s = shipments.get(shipmentId);
    if (!s) throw new Error('Shipment not found');
    const now = new Date().toISOString();
    s.shipmentStatus = 'PICKUP_SCHEDULED';
    s.updatedAt = now;
    s.events.unshift({ status: 'PICKUP_SCHEDULED', location: s.pickupPincode, description: `Pickup scheduled (${pickupWindow})`, rawStatus: 'PICKUP_SCHEDULED', eventTimestamp: now });
    return s;
  },

  cancelShipment(shipmentId: string, reason = 'Cancelled by administrator') {
    const s = shipments.get(shipmentId);
    if (!s) throw new Error('Shipment not found');
    if (s.shipmentStatus === 'DELIVERED') throw new Error('Delivered shipment cannot be cancelled; create a reverse pickup.');
    const now = new Date().toISOString();
    s.shipmentStatus = 'CANCELLED';
    s.updatedAt = now;
    s.events.unshift({ status: 'CANCELLED', location: s.pickupPincode, description: reason, rawStatus: 'CANCELLED', eventTimestamp: now });
    return s;
  },

  recordNdrAction(shipmentId: string, input: { reason: string; action?: string; notes?: string }) {
    const s = shipments.get(shipmentId);
    if (!s) throw new Error('Shipment not found');
    const now = new Date().toISOString();
    if ((input.action || '').toUpperCase() === 'RTO') {
      s.shipmentStatus = 'RTO_INITIATED';
      s.rtoReason = input.reason;
      s.events.unshift({ status: 'RTO_INITIATED', location: s.deliveryPincode, description: `RTO initiated: ${input.reason}`, rawStatus: 'RTO_INITIATED', eventTimestamp: now });
    } else {
      s.shipmentStatus = 'DELIVERY_FAILED';
      s.ndrStatus = input.action || 'REATTEMPT';
      s.ndrReason = input.reason;
      s.events.unshift({ status: 'DELIVERY_FAILED', location: s.deliveryPincode, description: `NDR (${s.ndrStatus}): ${input.reason}`, rawStatus: 'NDR', eventTimestamp: now });
    }
    s.updatedAt = now;
    return s;
  },

  createReversePickup(shipmentId: string, input: { reason: string; pickupPincode?: string; returnWarehouseId?: string }) {
    const s = shipments.get(shipmentId);
    if (!s) throw new Error('Shipment not found');
    const now = new Date().toISOString();
    const revAwb = `REV-${s.courierPartner.slice(0, 3)}-${Math.floor(100000 + Math.random() * 899999)}`;
    const rp = {
      id: `rp_${crypto.randomBytes(4).toString('hex')}`,
      reverseAwb: revAwb,
      pickupPincode: input.pickupPincode || s.deliveryPincode,
      returnWarehouseId: input.returnWarehouseId || s.warehouseId,
      courierCode: s.courierPartner,
      reason: input.reason,
      status: 'SCHEDULED',
      createdAt: now,
    };
    s.reversePickups.unshift(rp);
    s.events.unshift({ status: 'REVERSE_PICKUP_SCHEDULED', location: rp.pickupPincode, description: `Reverse pickup scheduled (${revAwb}): ${input.reason}`, rawStatus: 'REVERSE_PICKUP', eventTimestamp: now });
    s.updatedAt = now;
    return rp;
  },

  applyWebhookUpdate(courier: string, payload: { awb?: string; shipmentId?: string; status?: string; location?: string; description?: string }) {
    const target = payload.shipmentId
      ? shipments.get(payload.shipmentId)
      : Array.from(shipments.values()).find((s) => s.awbNumber === payload.awb || s.trackingNumber === payload.awb);
    if (!target) return { success: true, ignored: true };
    const status = String(payload.status || 'IN_TRANSIT').toUpperCase();
    const now = new Date().toISOString();
    target.shipmentStatus = status;
    target.updatedAt = now;
    target.events.unshift({
      status,
      location: payload.location || 'Transit Hub',
      description: payload.description || `${courier.toUpperCase()} scan update: ${status}`,
      rawStatus: status,
      eventTimestamp: now,
    });
    return { success: true, shipmentId: target.shipmentId, status };
  },

  // --- Admin Endpoints Data Operations ---
  getAnalytics() {
    const all = Array.from(shipments.values());
    const byCourier = new Map<string, { courier: string; shipments: number; totalCost: number }>();
    for (const s of all) {
      const curr = byCourier.get(s.courierPartner) || { courier: s.courierPartner, shipments: 0, totalCost: 0 };
      curr.shipments += 1;
      curr.totalCost = Number((curr.totalCost + s.shippingCost).toFixed(2));
      byCourier.set(s.courierPartner, curr);
    }
    return {
      totalShipments: all.length,
      pendingShipments: all.filter((s) => ['CREATED', 'PICKUP_SCHEDULED', 'PENDING'].includes(s.shipmentStatus)).length,
      inTransitShipments: all.filter((s) => ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'SHIPPED'].includes(s.shipmentStatus)).length,
      deliveredShipments: all.filter((s) => s.shipmentStatus === 'DELIVERED').length,
      failedDeliveries: all.filter((s) => ['DELIVERY_FAILED', 'FAILED', 'NDR'].includes(s.shipmentStatus)).length,
      rtoShipments: all.filter((s) => ['RTO_INITIATED', 'RTO_DELIVERED', 'RETURNED'].includes(s.shipmentStatus)).length,
      courierCosts: Array.from(byCourier.values()),
    };
  },

  listRates: () => rates,
  createRate(payload: Partial<ShippingRateRecord>, actorId = 'admin') {
    const rec: ShippingRateRecord = {
      id: `rate_${crypto.randomBytes(4).toString('hex')}`,
      rateName: payload.rateName || 'Custom Shipping Rule',
      zoneCode: (payload.zoneCode || 'NATIONAL').toUpperCase(),
      methodCode: (payload.methodCode || 'STANDARD') as any,
      pincodePrefix: payload.pincodePrefix || null,
      stateName: payload.stateName || null,
      baseRate: Number(payload.baseRate ?? 49),
      minShippingCharge: Number(payload.minShippingCharge ?? 39),
      perAdditionalKgRate: Number(payload.perAdditionalKgRate ?? 20),
      codHandlingCharge: Number(payload.codHandlingCharge ?? 45),
      reversePickupCharge: Number(payload.reversePickupCharge ?? 60),
      fuelSurchargePercent: Number(payload.fuelSurchargePercent ?? 5),
      remoteAreaSurcharge: Number(payload.remoteAreaSurcharge ?? 100),
      handlingFee: Number(payload.handlingFee ?? 0),
      freeShippingThreshold: Number(payload.freeShippingThreshold ?? 999),
      gstPercent: Number(payload.gstPercent ?? 18),
      gstInclusive: Boolean(payload.gstInclusive),
      volumetricDivisor: Number(payload.volumetricDivisor ?? 5000),
      isActive: payload.isActive !== false,
    };
    rates.unshift(rec);
    recordAudit('RATE', rec.id, 'CREATE', actorId, null, rec, `Created shipping rate ${rec.rateName}`);
    return rec;
  },
  updateRate(id: string, payload: Partial<ShippingRateRecord>, actorId = 'admin') {
    const idx = rates.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    const prev = { ...rates[idx] };
    rates[idx] = { ...rates[idx], ...payload };
    recordAudit('RATE', id, 'UPDATE', actorId, prev, rates[idx], `Updated shipping rate ${rates[idx].rateName}`);
    return rates[idx];
  },
  bulkUpdateRates(payload: { percentageAdjustment?: number; freeShippingThreshold?: number }, actorId = 'admin') {
    const pct = Number(payload.percentageAdjustment || 0);
    const mult = 1 + pct / 100;
    for (const r of rates) {
      if (pct !== 0) {
        r.baseRate = Number((r.baseRate * mult).toFixed(2));
        r.perAdditionalKgRate = Number((r.perAdditionalKgRate * mult).toFixed(2));
      }
      if (payload.freeShippingThreshold !== undefined) {
        r.freeShippingThreshold = Number(payload.freeShippingThreshold);
      }
    }
    recordAudit('RATE', 'BULK', 'BULK_UPDATE', actorId, null, payload, `Bulk updated ${rates.length} rate cards`);
    return { success: true, updatedCount: rates.length };
  },

  listZones: () => zones,
  upsertZone(payload: Partial<ShippingZoneConfig>, actorId = 'admin') {
    const code = String(payload.zoneCode || 'CUSTOM').trim().toUpperCase();
    const existing = zones.find((z) => z.zoneCode === code);
    if (existing) {
      const prev = { ...existing };
      Object.assign(existing, payload, { zoneCode: code });
      recordAudit('ZONE', existing.id, 'UPDATE', actorId, prev, existing, `Updated zone ${code}`);
      return existing;
    }
    const created: ShippingZoneConfig = {
      id: `zone_${crypto.randomBytes(4).toString('hex')}`,
      zoneCode: code,
      zoneName: payload.zoneName || code,
      zoneType: (payload.zoneType || 'NATIONAL') as any,
      description: payload.description || '',
      active: payload.active !== false,
    };
    zones.push(created);
    recordAudit('ZONE', created.id, 'CREATE', actorId, null, created, `Created zone ${code}`);
    return created;
  },

  listPincodes: () => Array.from(pincodes.values()).sort((a, b) => a.pincode.localeCompare(b.pincode)),
  importPincodes(payload: { pincodes?: any[]; csvContent?: string }, actorId = 'admin') {
    let importedCount = 0;
    if (Array.isArray(payload.pincodes)) {
      for (const row of payload.pincodes) {
        const pin = String(row?.pincode || '').trim();
        if (!/^[1-9][0-9]{5}$/.test(pin)) continue;
        const serv = row.serviceable !== false;
        const cod = serv && row.codAvailable !== false;
        pincodes.set(pin, {
          pincode: pin,
          city: String(row.city || 'Unknown'),
          district: String(row.district || row.city || 'Unknown'),
          state: String(row.state || 'India'),
          region: String(row.region || 'Rest of India'),
          zoneCode: String(row.zoneCode || 'NATIONAL').toUpperCase(),
          serviceable: serv,
          prepaidAvailable: row.prepaidAvailable !== false && serv,
          codAvailable: cod,
          reversePickupAvailable: row.reversePickupAvailable !== false && serv,
          serviceStatus: row.serviceStatus || (serv ? (cod ? 'DELIVERY_AVAILABLE' : 'COD_UNAVAILABLE') : 'DELIVERY_UNAVAILABLE'),
          estimatedDaysMin: Number(row.estimatedDaysMin || 2),
          estimatedDaysMax: Number(row.estimatedDaysMax || 4),
          isRemoteArea: Boolean(row.isRemoteArea),
          disruptionReason: row.disruptionReason || null,
        });
        importedCount++;
      }
    }
    if (typeof payload.csvContent === 'string' && payload.csvContent.trim()) {
      const lines = payload.csvContent.split(/\r?\n/);
      lines.forEach((raw, idx) => {
        const line = raw.trim();
        if (!line || (idx === 0 && line.toLowerCase().includes('pincode'))) return;
        const cols = line.split(',').map((s) => s.trim());
        const pin = cols[0];
        if (!/^[1-9][0-9]{5}$/.test(pin)) return;
        const serviceable = cols[5] ? cols[5].toLowerCase() !== 'false' : true;
        const prepaid = cols[6] ? cols[6].toLowerCase() !== 'false' : serviceable;
        const cod = cols[7] ? cols[7].toLowerCase() !== 'false' : serviceable;
        pincodes.set(pin, {
          pincode: pin,
          city: cols[1] || 'City',
          district: cols[2] || cols[1] || 'District',
          state: cols[3] || 'India',
          region: cols[4] || 'Rest of India',
          zoneCode: (cols[4] || '').toLowerCase().includes('metro') ? 'METRO' : (cols[4] || '').toLowerCase().includes('ne') ? 'SPECIAL_NE' : 'NATIONAL',
          serviceable,
          prepaidAvailable: prepaid,
          codAvailable: cod,
          reversePickupAvailable: serviceable,
          serviceStatus: serviceable ? (cod ? 'DELIVERY_AVAILABLE' : 'COD_UNAVAILABLE') : 'DELIVERY_UNAVAILABLE',
          estimatedDaysMin: Number(cols[8]) || 2,
          estimatedDaysMax: Number(cols[9]) || 4,
          isRemoteArea: (cols[4] || '').toLowerCase().includes('ne'),
        });
        importedCount++;
      });
    }
    recordAudit('PINCODE', 'BULK_IMPORT', 'IMPORT', actorId, null, { importedCount }, `Bulk imported ${importedCount} PIN codes`);
    return { success: true, importedCount };
  },

  listWeightSlabs: () => weightSlabs,
  createWeightSlab(payload: Partial<WeightSlabRecord>, actorId = 'admin') {
    const slab: WeightSlabRecord = {
      id: `slab_${crypto.randomBytes(4).toString('hex')}`,
      rateId: payload.rateId || null,
      slabLabel: payload.slabLabel || `${payload.minWeightKg ?? 0} - ${payload.maxWeightKg ?? 1} kg`,
      minWeightKg: Number(payload.minWeightKg ?? 0),
      maxWeightKg: Number(payload.maxWeightKg ?? 1),
      slabRate: Number(payload.slabRate ?? 49),
      roundingStepKg: Number(payload.roundingStepKg ?? 0.5),
      isActive: payload.isActive !== false,
    };
    weightSlabs.push(slab);
    recordAudit('WEIGHT_SLAB', slab.id, 'CREATE', actorId, null, slab, `Added weight slab ${slab.slabLabel}`);
    return slab;
  },

  listRules: () => freeShippingRules,
  createRule(payload: Partial<FreeShippingRuleRecord>, actorId = 'admin') {
    const rule: FreeShippingRuleRecord = {
      id: `rule_${crypto.randomBytes(4).toString('hex')}`,
      ruleName: payload.ruleName || 'Free Shipping Rule',
      ruleType: (payload.ruleType || 'CART_THRESHOLD') as any,
      discountType: (payload.discountType || 'FREE_SHIPPING') as any,
      discountValue: Number(payload.discountValue ?? 100),
      minCartValue: Number(payload.minCartValue ?? 999),
      appliesAfterDiscounts: payload.appliesAfterDiscounts !== false,
      prepaidOnly: Boolean(payload.prepaidOnly),
      targetProducts: Array.isArray(payload.targetProducts) ? payload.targetProducts : [],
      targetCategories: Array.isArray(payload.targetCategories) ? payload.targetCategories : [],
      targetPincodes: Array.isArray(payload.targetPincodes) ? payload.targetPincodes : [],
      targetZones: Array.isArray(payload.targetZones) ? payload.targetZones : [],
      membershipTiers: Array.isArray(payload.membershipTiers) ? payload.membershipTiers : [],
      promoCode: payload.promoCode || null,
      isActive: payload.isActive !== false,
      priority: Number(payload.priority ?? 5),
    };
    freeShippingRules.push(rule);
    recordAudit('RULE', rule.id, 'CREATE', actorId, null, rule, `Created shipping rule ${rule.ruleName}`);
    return rule;
  },
  updateRule(id: string, payload: Partial<FreeShippingRuleRecord>, actorId = 'admin') {
    const idx = freeShippingRules.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    const prev = { ...freeShippingRules[idx] };
    freeShippingRules[idx] = { ...freeShippingRules[idx], ...payload };
    recordAudit('RULE', id, 'UPDATE', actorId, prev, freeShippingRules[idx], `Updated shipping rule ${freeShippingRules[idx].ruleName}`);
    return freeShippingRules[idx];
  },

  listWarehouses: () => warehouses.filter((w) => w.active),
  upsertWarehouse(payload: Partial<WarehouseRecord>, actorId = 'admin') {
    const id = payload.warehouseId?.trim() || `wh_${crypto.randomBytes(4).toString('hex')}`;
    const existing = warehouses.find((w) => w.warehouseId === id);
    if (existing) {
      const prev = { ...existing };
      Object.assign(existing, payload, { warehouseId: id });
      recordAudit('WAREHOUSE', id, 'UPDATE', actorId, prev, existing, `Updated warehouse ${existing.warehouseName}`);
      return existing;
    }
    const created: WarehouseRecord = {
      warehouseId: id,
      warehouseName: payload.warehouseName || 'New Fulfillment Center',
      pickupPincode: payload.pickupPincode || '500001',
      city: payload.city || 'Hyderabad',
      state: payload.state || 'Telangana',
      address: payload.address || '',
      contactName: payload.contactName || '',
      contactPhone: payload.contactPhone || '',
      contactEmail: payload.contactEmail || '',
      active: payload.active !== false,
      isDefault: Boolean(payload.isDefault),
    };
    warehouses.push(created);
    recordAudit('WAREHOUSE', id, 'CREATE', actorId, null, created, `Added warehouse ${created.warehouseName}`);
    return created;
  },

  listCouriers() {
    return couriers.map(({ encryptedApiKey, encryptedApiSecret, webhookSecretEncrypted, ...pub }) => ({
      ...pub,
      hasCredentials: Boolean(encryptedApiKey),
    }));
  },
  updateCourier(code: string, payload: Record<string, any>, actorId = 'admin') {
    let target = couriers.find((c) => c.courierCode.toLowerCase() === code.trim().toLowerCase());
    if (!target) {
      target = {
        id: `cour_${crypto.randomBytes(4).toString('hex')}`,
        courierCode: code.trim().toUpperCase(),
        courierName: String(payload.courierName || code.trim().toUpperCase()),
        apiBaseUrl: String(payload.apiBaseUrl || ''),
        volumetricDivisor: Number(payload.volumetricDivisor || 5000),
        isEnabled: payload.isEnabled !== false,
        isLiveApiConfigured: false,
        priorityRank: Number(payload.priorityRank || 10),
        supportsCod: payload.supportsCod !== false,
        supportsReversePickup: payload.supportsReversePickup !== false,
      };
      couriers.push(target);
    }
    if (payload.courierName !== undefined) target.courierName = String(payload.courierName);
    if (payload.apiBaseUrl !== undefined) target.apiBaseUrl = String(payload.apiBaseUrl);
    if (payload.volumetricDivisor !== undefined) target.volumetricDivisor = Number(payload.volumetricDivisor);
    if (payload.isEnabled !== undefined) target.isEnabled = Boolean(payload.isEnabled);
    if (payload.priorityRank !== undefined) target.priorityRank = Number(payload.priorityRank);
    if (payload.supportsCod !== undefined) target.supportsCod = Boolean(payload.supportsCod);
    if (payload.supportsReversePickup !== undefined) target.supportsReversePickup = Boolean(payload.supportsReversePickup);
    if (payload.apiKey && String(payload.apiKey).trim()) {
      target.encryptedApiKey = encryptSecret(String(payload.apiKey));
      target.isLiveApiConfigured = true;
    }
    if (payload.apiSecret && String(payload.apiSecret).trim()) {
      target.encryptedApiSecret = encryptSecret(String(payload.apiSecret));
    }
    if (payload.webhookSecret && String(payload.webhookSecret).trim()) {
      target.webhookSecretEncrypted = encryptSecret(String(payload.webhookSecret));
    }
    recordAudit('COURIER', target.courierCode, 'UPDATE_CONFIG', actorId, null, { courierCode: target.courierCode, isEnabled: target.isEnabled, volumetricDivisor: target.volumetricDivisor }, 'Updated courier API configuration (secrets encrypted)');
    return {
      success: true,
      courierCode: target.courierCode,
      isEnabled: target.isEnabled,
      isLiveApiConfigured: target.isLiveApiConfigured,
      hasCredentials: Boolean(target.encryptedApiKey),
    };
  },

  listMethods: () => [
    { methodCode: 'STANDARD', methodName: 'Standard Surface', description: 'Reliable national ground delivery (3-5 days)', minEstimatedDays: 3, maxEstimatedDays: 5, isActive: true },
    { methodCode: 'EXPRESS', methodName: 'Express Air', description: 'Priority air delivery (1-2 days)', minEstimatedDays: 1, maxEstimatedDays: 2, isActive: true },
    { methodCode: 'NEXT_DAY', methodName: 'Next-Day Priority', description: 'Guaranteed next business day', minEstimatedDays: 1, maxEstimatedDays: 1, isActive: true },
    { methodCode: 'SAME_DAY', methodName: 'Same-Day Hyperlocal', description: 'Same-day local darkstore fleet', minEstimatedDays: 0, maxEstimatedDays: 1, isActive: true },
    { methodCode: 'LOCAL', methodName: 'Local Pickup & Drop', description: 'Same city direct courier', minEstimatedDays: 1, maxEstimatedDays: 2, isActive: true },
    { methodCode: 'SELLER_MANAGED', methodName: 'Seller Self-Ship', description: 'Direct merchant-managed delivery', minEstimatedDays: 3, maxEstimatedDays: 7, isActive: true },
  ],

  listAuditLogs: () => auditLogs,
};

function normalizeMethod(raw?: string): 'STANDARD' | 'EXPRESS' | 'SAME_DAY' | 'NEXT_DAY' | 'LOCAL' | 'SELLER_MANAGED' {
  const up = String(raw || 'STANDARD').trim().toUpperCase().replace(/-/g, '_').replace(/\s+/g, '_');
  if (up.includes('EXPRESS')) return 'EXPRESS';
  if (up.includes('SAME')) return 'SAME_DAY';
  if (up.includes('NEXT')) return 'NEXT_DAY';
  if (up.includes('LOCAL')) return 'LOCAL';
  if (up.includes('SELLER')) return 'SELLER_MANAGED';
  return 'STANDARD';
}
