export type PurchaseMode = "unit" | "total";
export type MarketingMode = "unit" | "campaign";
export type PricingMode = "markup" | "fixed";
export type HistoryStatus = "active" | "qualified" | "archived";
export type TransitType = "lote" | "dispositivo";
export type TransitStatus = "em_transito" | "chegado";

export interface PricingFormInput {
  productName: string;
  productUrl: string;
  quantity: number;
  weightKg: number;
  purchaseMode: PurchaseMode;
  unitPrice: number;
  totalPurchasePrice: number;
  shipping: number;
  taxes: number;
  marketingValue: number;
  marketingMode: MarketingMode;
  deliveryFee: number;
  pricingMode: PricingMode;
  markupPercentage: number;
  definedSalePrice: number;
}

export interface PricingComputedMetrics {
  effectiveUnitPrice: number;
  marketingPerUnit: number;
  marketingTotal: number;
  totalPurchaseOnly: number;
  totalPurchase: number;
  unitCostBase: number;
  unitCostWithMarketing: number;
  unitCostTotal: number;
  salePrice: number;
  effectiveMarkup: number;
  totalSales: number;
  netProfit: number;
  netProfitPerUnit: number;
  totalExpenses: number;
  roiPercentage: number;
  realMarginPercentage: number;
}

export interface PricingCalculationRecord extends PricingFormInput, PricingComputedMetrics {
  id: string;
  ownerId: string;
  historyStatus: HistoryStatus;
  createdAt?: any;
  updatedAt?: any;
  createdAtIso?: string;
}

export interface TransitItemRecord extends PricingFormInput, PricingComputedMetrics {
  id: string;
  ownerId: string;
  sourceCalculationId: string;
  transitType: TransitType;
  status: TransitStatus;
  expectedArrivalDate: string;
  arrivedAt: string;
  createdAt?: any;
  updatedAt?: any;
  createdAtIso?: string;
}

export const DEFAULT_PRICING_FORM: PricingFormInput = {
  productName: "",
  productUrl: "",
  quantity: 1,
  weightKg: 0,
  purchaseMode: "unit",
  unitPrice: 0,
  totalPurchasePrice: 0,
  shipping: 0,
  taxes: 0,
  marketingValue: 0,
  marketingMode: "unit",
  deliveryFee: 0,
  pricingMode: "markup",
  markupPercentage: 200,
  definedSalePrice: 0,
};

function sanitizeNonNegative(val: number): number {
  if (!Number.isFinite(val) || val < 0) return 0;
  return val;
}

export function computePricingMetrics(input: PricingFormInput): PricingComputedMetrics {
  const quantity = sanitizeNonNegative(input.quantity);
  const unitPrice = sanitizeNonNegative(input.unitPrice);
  const totalPurchasePrice = sanitizeNonNegative(input.totalPurchasePrice);
  const shipping = sanitizeNonNegative(input.shipping);
  const taxes = sanitizeNonNegative(input.taxes);
  const marketingValue = sanitizeNonNegative(input.marketingValue);
  const deliveryFee = sanitizeNonNegative(input.deliveryFee);
  const markupPercentage = sanitizeNonNegative(input.markupPercentage);
  const definedSalePrice = sanitizeNonNegative(input.definedSalePrice);

  const effectiveUnitPrice =
    input.purchaseMode === "total"
      ? quantity > 0
        ? totalPurchasePrice / quantity
        : 0
      : unitPrice;

  const totalPurchaseOnly =
    input.purchaseMode === "total" ? totalPurchasePrice : quantity * unitPrice;

  const totalPurchase = totalPurchaseOnly + shipping + taxes;
  const unitCostBase = quantity > 0 ? totalPurchase / quantity : 0;

  const marketingPerUnit =
    input.marketingMode === "unit"
      ? marketingValue
      : quantity > 0
        ? marketingValue / quantity
        : 0;

  const marketingTotal =
    input.marketingMode === "unit" ? marketingValue * quantity : marketingValue;

  const unitCostWithMarketing = unitCostBase + marketingPerUnit;
  const unitCostTotal = unitCostWithMarketing + deliveryFee;

  // Markup incide apenas sobre custo base + marketing; a taxa de entrega soma-se sem markup
  const salePrice =
    input.pricingMode === "fixed"
      ? definedSalePrice
      : unitCostWithMarketing * (markupPercentage / 100) + deliveryFee;

  const effectiveMarkup =
    input.pricingMode === "fixed" && unitCostWithMarketing > 0
      ? ((salePrice - deliveryFee) / unitCostWithMarketing) * 100
      : markupPercentage;

  const totalSales = salePrice * quantity;
  const netProfit =
    totalSales - totalPurchase - marketingPerUnit * quantity - deliveryFee * quantity;
  const netProfitPerUnit = quantity > 0 ? netProfit / quantity : 0;
  const totalExpenses = totalPurchase + marketingTotal + deliveryFee * quantity;
  const roiPercentage = totalExpenses > 0 ? (netProfit / totalExpenses) * 100 : 0;
  const realMarginPercentage = totalSales > 0 ? (netProfit / totalSales) * 100 : 0;

  return {
    effectiveUnitPrice,
    marketingPerUnit,
    marketingTotal,
    totalPurchaseOnly,
    totalPurchase,
    unitCostBase,
    unitCostWithMarketing,
    unitCostTotal,
    salePrice,
    effectiveMarkup,
    totalSales,
    netProfit,
    netProfitPerUnit,
    totalExpenses,
    roiPercentage,
    realMarginPercentage,
  };
}

export function formatKz(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${new Intl.NumberFormat("pt-AO", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe)} Kz`;
}

export function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(1)}%`;
}

export function sanitizeExternalUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    return "";
  }
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function formatRecordDate(ts: any, fallbackIso?: string): string {
  try {
    if (ts && typeof ts.toDate === "function") {
      return ts.toDate().toLocaleDateString("pt-AO", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    }
    if (ts instanceof Date) {
      return ts.toLocaleDateString("pt-AO", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    }
    if (typeof ts === "string" && ts) {
      return new Date(ts).toLocaleDateString("pt-AO", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    }
    if (fallbackIso) {
      return new Date(fallbackIso).toLocaleDateString("pt-AO", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    }
  } catch {
    // ignore date parsing errors
  }
  return "Hoje";
}

export function normalizeProductKey(name: string): string {
  return (name || "").trim().toLowerCase().replace(/\s+/g, " ");
}
