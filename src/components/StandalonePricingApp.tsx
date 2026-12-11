import React, { useState, useEffect, useMemo } from "react";
import { User as FirebaseUser, signOut } from "firebase/auth";
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
  getDoc,
} from "firebase/firestore";
import {
  Calculator,
  History,
  CheckCircle2,
  Archive,
  Truck,
  Smartphone,
  Sun,
  Moon,
  LogOut,
  FileDown,
  FileSpreadsheet,
  Link2,
  ExternalLink,
  Pencil,
  Trash2,
  Copy,
  Eye,
  MoreVertical,
  Search,
  Plus,
  Check,
  X,
  RotateCcw,
  PackageCheck,
  AlertTriangle,
  ArrowRight,
  Loader2,
  CheckSquare,
  Square,
  SlidersHorizontal,
  ArrowLeft,
  UserPlus,
  LogIn,
  Lock,
} from "lucide-react";
import { auth, db, handleFirestoreError, OperationType } from "../firebase";
import {
  CalculatorAccountModal,
  CalcAccessStatus,
} from "./CalculatorAccountModal";
import {
  PricingFormInput,
  PricingComputedMetrics,
  PricingCalculationRecord,
  TransitItemRecord,
  HistoryStatus,
  TransitType,
  DEFAULT_PRICING_FORM,
  computePricingMetrics,
  formatKz,
  formatPercent,
  sanitizeExternalUrl,
  formatRecordDate,
  normalizeProductKey,
} from "../services/pricingCalculatorEngine";
import {
  exportTechnicalSheetPDF,
  exportCalculationsListPDF,
  exportCalculationsCSV,
  exportTransitListPDF,
  exportTransitCSV,
} from "../services/pricingExporters";

type ActiveTab =
  | "calculadora"
  | "historico"
  | "qualificados"
  | "arquivados"
  | "lotes"
  | "dispositivos";

interface StandalonePricingAppProps {
  user: FirebaseUser | null;
  calcAccessStatus: CalcAccessStatus;
  profileName?: string;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onRefreshAccess?: () => Promise<void> | void;
  onBackToValidaHome?: () => void;
}

function buildPricingFields(
  form: PricingFormInput,
  metrics: PricingComputedMetrics
) {
  return {
    productName: form.productName.trim().slice(0, 200),
    productUrl: (form.productUrl || "").trim().slice(0, 1000),
    quantity: Math.max(1, Number(form.quantity) || 1),
    weightKg: Math.max(0, Number(form.weightKg) || 0),
    purchaseMode: form.purchaseMode,
    unitPrice: Math.max(0, Number(form.unitPrice) || 0),
    totalPurchasePrice: Math.max(0, Number(form.totalPurchasePrice) || 0),
    shipping: Math.max(0, Number(form.shipping) || 0),
    taxes: Math.max(0, Number(form.taxes) || 0),
    marketingValue: Math.max(0, Number(form.marketingValue) || 0),
    marketingMode: form.marketingMode,
    marketingPerUnit: metrics.marketingPerUnit,
    marketingTotal: metrics.marketingTotal,
    deliveryFee: Math.max(0, Number(form.deliveryFee) || 0),
    pricingMode: form.pricingMode,
    markupPercentage: Math.max(0, Number(form.markupPercentage) || 0),
    definedSalePrice: Math.max(0, Number(form.definedSalePrice) || 0),
    totalPurchaseOnly: metrics.totalPurchaseOnly,
    totalPurchase: metrics.totalPurchase,
    unitCostBase: metrics.unitCostBase,
    unitCostWithMarketing: metrics.unitCostWithMarketing,
    unitCostTotal: metrics.unitCostTotal,
    salePrice: metrics.salePrice,
    effectiveMarkup: metrics.effectiveMarkup,
    totalSales: metrics.totalSales,
    netProfit: metrics.netProfit,
    netProfitPerUnit: metrics.netProfitPerUnit,
    totalExpenses: metrics.totalExpenses,
    roiPercentage: metrics.roiPercentage,
    realMarginPercentage: metrics.realMarginPercentage,
  };
}

function formFromRecord(
  rec: PricingFormInput
): PricingFormInput {
  return {
    productName: rec.productName || "",
    productUrl: rec.productUrl || "",
    quantity: rec.quantity || 1,
    weightKg: rec.weightKg || 0,
    purchaseMode: rec.purchaseMode === "total" ? "total" : "unit",
    unitPrice: rec.unitPrice || 0,
    totalPurchasePrice: rec.totalPurchasePrice || 0,
    shipping: rec.shipping || 0,
    taxes: rec.taxes || 0,
    marketingValue: rec.marketingValue || 0,
    marketingMode: rec.marketingMode === "campaign" ? "campaign" : "unit",
    deliveryFee: rec.deliveryFee || 0,
    pricingMode: rec.pricingMode === "fixed" ? "fixed" : "markup",
    markupPercentage: rec.markupPercentage ?? 200,
    definedSalePrice: rec.definedSalePrice || 0,
  };
}

function formatNumInput(value: number): string {
  return value === 0 ? "" : String(value);
}

const DRAFT_STORAGE_KEY = "calc_standalone_draft_v1";

function loadSavedDraft(): PricingFormInput {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRICING_FORM };
    const parsed = JSON.parse(raw);
    return formFromRecord({ ...DEFAULT_PRICING_FORM, ...parsed });
  } catch {
    return { ...DEFAULT_PRICING_FORM };
  }
}

export const StandalonePricingApp: React.FC<StandalonePricingAppProps> = ({
  user,
  calcAccessStatus,
  profileName,
  theme,
  onToggleTheme,
  onRefreshAccess,
  onBackToValidaHome,
}) => {
  const isDark = theme === "dark";
  const canPersist = Boolean(user && calcAccessStatus === "active");

  // Navigation & collections state
  const [activeTab, setActiveTab] = useState<ActiveTab>("calculadora");
  const [calculations, setCalculations] = useState<PricingCalculationRecord[]>([]);
  const [transitItems, setTransitItems] = useState<TransitItemRecord[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Account prompt modal state (triggered when guest tries to save or access cloud tabs)
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalInitialMode, setAccountModalInitialMode] = useState<"login" | "register">("register");
  const [accountModalReason, setAccountModalReason] = useState<string | null>(null);

  const openAccountGate = (
    reason?: string,
    preferredMode: "login" | "register" = "register"
  ) => {
    setAccountModalReason(reason || null);
    setAccountModalInitialMode(preferredMode);
    setAccountModalOpen(true);
  };

  // Calculator Form State (persists unsaved draft locally so nothing is lost on signup/login)
  const [form, setForm] = useState<PricingFormInput>(loadSavedDraft);
  const [editingCalcId, setEditingCalcId] = useState<string | null>(null);
  const [editingCalcStatus, setEditingCalcStatus] = useState<HistoryStatus>("active");
  const [editingTransitId, setEditingTransitId] = useState<string | null>(null);
  const [editingTransitMeta, setEditingTransitMeta] = useState<{
    sourceCalculationId: string;
    transitType: TransitType;
    status: "em_transito" | "chegado";
    expectedArrivalDate: string;
    arrivedAt: string;
  } | null>(null);

  // Link input UI
  const [isLinkEditorOpen, setIsLinkEditorOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Search & Selection
  const [searchQuery, setSearchQuery] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Action Menu & Modals
  const [desktopMenuOpenId, setDesktopMenuOpenId] = useState<string | null>(null);
  const [mobileSheetItem, setMobileSheetItem] = useState<
    | { kind: "calc"; item: PricingCalculationRecord }
    | { kind: "transit"; item: TransitItemRecord }
    | null
  >(null);

  const [detailModalItem, setDetailModalItem] = useState<
    | { kind: "calc"; item: PricingCalculationRecord }
    | { kind: "transit"; item: TransitItemRecord }
    | null
  >(null);

  // Transit destination modal
  const [transitModalSource, setTransitModalSource] = useState<{
    formSnapshot: PricingFormInput;
    metricsSnapshot: PricingComputedMetrics;
    sourceCalculationId: string;
  } | null>(null);
  const [transitModalType, setTransitModalType] = useState<TransitType>("lote");
  const [transitModalDate, setTransitModalDate] = useState("");
  const [transitTargetExistingId, setTransitTargetExistingId] = useState<string | "new">("new");

  // Confirm modals
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: "calc" | "transit";
    id: string;
    name: string;
  } | null>(null);

  const [confirmUnmarkTransit, setConfirmUnmarkTransit] = useState<TransitItemRecord | null>(null);

  const metrics = useMemo(() => computePricingMetrics(form), [form]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  // Reset selection when switching tabs
  useEffect(() => {
    setSelectionMode(false);
    setSelectedIds([]);
    setDesktopMenuOpenId(null);
  }, [activeTab]);

  // Keep free/unsaved calculator draft persisted in browser while filling
  useEffect(() => {
    if (editingCalcId || editingTransitId) return;
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form));
    } catch {
      // ignore storage quota errors
    }
  }, [form, editingCalcId, editingTransitId]);

  // Real-time Firestore listeners (only attached for approved active accounts)
  useEffect(() => {
    if (!user || !canPersist) {
      setCalculations([]);
      setTransitItems([]);
      setIsLoadingData(false);
      return;
    }

    setIsLoadingData(true);

    const calcQuery = query(
      collection(db, "pricingCalculations"),
      where("ownerId", "==", user.uid),
      limit(200)
    );

    const unsubCalc = onSnapshot(
      calcQuery,
      (snap) => {
        const list: PricingCalculationRecord[] = snap.docs.map((d) => {
          const data = d.data() as any;
          const computed = computePricingMetrics(formFromRecord(data));
          return {
            id: d.id,
            ownerId: data.ownerId,
            ...formFromRecord(data),
            ...computed,
            effectiveUnitPrice: computed.effectiveUnitPrice,
            historyStatus: (data.historyStatus || "active") as HistoryStatus,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return tb - ta;
        });
        setCalculations(list);
        setIsLoadingData(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, "pricingCalculations");
      }
    );

    const transitQuery = query(
      collection(db, "transitItems"),
      where("ownerId", "==", user.uid),
      limit(200)
    );

    const unsubTransit = onSnapshot(
      transitQuery,
      (snap) => {
        const list: TransitItemRecord[] = snap.docs.map((d) => {
          const data = d.data() as any;
          const computed = computePricingMetrics(formFromRecord(data));
          return {
            id: d.id,
            ownerId: data.ownerId,
            sourceCalculationId: data.sourceCalculationId || "",
            ...formFromRecord(data),
            ...computed,
            transitType: (data.transitType === "dispositivo" ? "dispositivo" : "lote") as TransitType,
            status: (data.status === "chegado" ? "chegado" : "em_transito") as "em_transito" | "chegado",
            expectedArrivalDate: data.expectedArrivalDate || "",
            arrivedAt: data.arrivedAt || "",
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return tb - ta;
        });
        setTransitItems(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, "transitItems");
      }
    );

    return () => {
      unsubCalc();
      unsubTransit();
    };
  }, [user?.uid, canPersist]);

  // Derived filtered lists per tab
  const activeCalculations = useMemo(
    () => calculations.filter((c) => c.historyStatus === "active"),
    [calculations]
  );
  const qualifiedCalculations = useMemo(
    () => calculations.filter((c) => c.historyStatus === "qualified"),
    [calculations]
  );
  const archivedCalculations = useMemo(
    () => calculations.filter((c) => c.historyStatus === "archived"),
    [calculations]
  );
  const lotesTransit = useMemo(
    () => transitItems.filter((t) => t.transitType === "lote"),
    [transitItems]
  );
  const dispositivosTransit = useMemo(
    () => transitItems.filter((t) => t.transitType === "dispositivo"),
    [transitItems]
  );

  const currentTabCalcs = useMemo(() => {
    const base =
      activeTab === "qualificados"
        ? qualifiedCalculations
        : activeTab === "arquivados"
          ? archivedCalculations
          : activeCalculations;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) => c.productName.toLowerCase().includes(q));
  }, [activeTab, activeCalculations, qualifiedCalculations, archivedCalculations, searchQuery]);

  const currentTabTransit = useMemo(() => {
    const base = activeTab === "dispositivos" ? dispositivosTransit : lotesTransit;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((t) => t.productName.toLowerCase().includes(q));
  }, [activeTab, lotesTransit, dispositivosTransit, searchQuery]);

  // Matching active transit item for duplicate prevention
  const matchingInTransitForModal = useMemo(() => {
    if (!transitModalSource) return null;
    const key = normalizeProductKey(transitModalSource.formSnapshot.productName);
    if (!key) return null;
    return (
      transitItems.find(
        (t) => t.status === "em_transito" && normalizeProductKey(t.productName) === key
      ) || null
    );
  }, [transitModalSource, transitItems]);

  useEffect(() => {
    if (matchingInTransitForModal) {
      setTransitTargetExistingId(matchingInTransitForModal.id);
      setTransitModalType(matchingInTransitForModal.transitType);
      setTransitModalDate(matchingInTransitForModal.expectedArrivalDate || "");
    } else {
      setTransitTargetExistingId("new");
    }
  }, [matchingInTransitForModal]);

  const handleClearForm = () => {
    setForm({ ...DEFAULT_PRICING_FORM });
    setEditingCalcId(null);
    setEditingCalcStatus("active");
    setEditingTransitId(null);
    setEditingTransitMeta(null);
    setIsLinkEditorOpen(false);
    setLinkDraft("");
    setFormError(null);
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const handleLoadIntoForm = (rec: PricingFormInput) => {
    setForm(formFromRecord(rec));
    setEditingCalcId(null);
    setEditingTransitId(null);
    setEditingTransitMeta(null);
    setIsLinkEditorOpen(false);
    setFormError(null);
    setActiveTab("calculadora");
  };

  const handleEditCalc = (rec: PricingCalculationRecord) => {
    setForm(formFromRecord(rec));
    setEditingCalcId(rec.id);
    setEditingCalcStatus(rec.historyStatus);
    setEditingTransitId(null);
    setEditingTransitMeta(null);
    setIsLinkEditorOpen(false);
    setFormError(null);
    setActiveTab("calculadora");
  };

  const handleEditTransit = (item: TransitItemRecord) => {
    setForm(formFromRecord(item));
    setEditingTransitId(item.id);
    setEditingTransitMeta({
      sourceCalculationId: item.sourceCalculationId || "",
      transitType: item.transitType,
      status: item.status,
      expectedArrivalDate: item.expectedArrivalDate || "",
      arrivedAt: item.arrivedAt || "",
    });
    setEditingCalcId(null);
    setIsLinkEditorOpen(false);
    setFormError(null);
    setActiveTab("calculadora");
  };

  const handleSaveCalculation = async () => {
    setFormError(null);
    if (!user || !canPersist) {
      openAccountGate(
        "Para guardar os seus cálculos e arquivos no seu Histórico privado, crie uma conta ou entre na sua conta.",
        "register"
      );
      return;
    }
    if (!form.productName.trim()) {
      setFormError("Informe o nome do produto ou artigo.");
      return;
    }
    if (!form.quantity || form.quantity <= 0) {
      setFormError("A quantidade deve ser superior a 0.");
      return;
    }

    setIsSaving(true);
    try {
      const fields = buildPricingFields(form, metrics);
      const targetStatus: HistoryStatus = editingCalcId ? editingCalcStatus : "active";

      if (editingCalcId) {
        await updateDoc(doc(db, "pricingCalculations", editingCalcId), {
          ...fields,
          historyStatus: targetStatus,
          updatedAt: serverTimestamp(),
        });

        const updatedPreview: PricingCalculationRecord = {
          id: editingCalcId,
          ownerId: user.uid,
          ...form,
          ...metrics,
          historyStatus: targetStatus,
          createdAtIso: new Date().toISOString(),
        };

        const destTab: ActiveTab =
          targetStatus === "qualified"
            ? "qualificados"
            : targetStatus === "archived"
              ? "arquivados"
              : "historico";
        handleClearForm();
        setActiveTab(destTab);
        setDetailModalItem({ kind: "calc", item: updatedPreview });
        showToast("Cálculo atualizado com sucesso.");
      } else {
        const docRef = await addDoc(collection(db, "pricingCalculations"), {
          ownerId: user.uid,
          ...fields,
          historyStatus: "active",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const createdPreview: PricingCalculationRecord = {
          id: docRef.id,
          ownerId: user.uid,
          ...form,
          ...metrics,
          historyStatus: "active",
          createdAtIso: new Date().toISOString(),
        };

        handleClearForm();
        setActiveTab("historico");
        setDetailModalItem({ kind: "calc", item: createdPreview });
        showToast("Cálculo guardado no Histórico.");
      }
    } catch (err) {
      handleFirestoreError(
        err,
        editingCalcId ? OperationType.UPDATE : OperationType.CREATE,
        "pricingCalculations"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenTransitModalFromForm = async () => {
    setFormError(null);
    if (!user || !canPersist) {
      openAccountGate(
        "Para registar e salvar lotes ou dispositivos em trânsito, crie uma conta ou entre na sua conta.",
        "register"
      );
      return;
    }
    if (!form.productName.trim()) {
      setFormError("Informe o nome do produto antes de registar em trânsito.");
      return;
    }
    if (!form.quantity || form.quantity <= 0) {
      setFormError("A quantidade deve ser superior a 0.");
      return;
    }

    // If directly editing an existing transit item, update it immediately
    if (editingTransitId && editingTransitMeta) {
      setIsSaving(true);
      try {
        const fields = buildPricingFields(form, metrics);
        await updateDoc(doc(db, "transitItems", editingTransitId), {
          sourceCalculationId: editingTransitMeta.sourceCalculationId,
          ...fields,
          transitType: editingTransitMeta.transitType,
          status: editingTransitMeta.status,
          expectedArrivalDate: editingTransitMeta.expectedArrivalDate,
          arrivedAt: editingTransitMeta.arrivedAt,
          updatedAt: serverTimestamp(),
        });
        const destTab: ActiveTab =
          editingTransitMeta.transitType === "dispositivo" ? "dispositivos" : "lotes";
        handleClearForm();
        setActiveTab(destTab);
        showToast("Lote em trânsito atualizado.");
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `transitItems/${editingTransitId}`);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    setTransitModalType("lote");
    setTransitModalDate("");
    setTransitModalSource({
      formSnapshot: { ...form },
      metricsSnapshot: { ...metrics },
      sourceCalculationId: editingCalcId || "",
    });
  };

  const handleConfirmRegisterTransit = async () => {
    if (!transitModalSource || !user) return;
    setIsSaving(true);
    try {
      const { formSnapshot, metricsSnapshot, sourceCalculationId } = transitModalSource;
      const fields = buildPricingFields(formSnapshot, metricsSnapshot);

      if (transitTargetExistingId !== "new") {
        const existingItem = transitItems.find((t) => t.id === transitTargetExistingId);
        await updateDoc(doc(db, "transitItems", transitTargetExistingId), {
          sourceCalculationId: sourceCalculationId || existingItem?.sourceCalculationId || "",
          ...fields,
          transitType: transitModalType,
          status: "em_transito",
          expectedArrivalDate: transitModalDate.trim().slice(0, 40),
          arrivedAt: "",
          updatedAt: serverTimestamp(),
        });
        showToast("Registo em trânsito existente atualizado.");
      } else {
        await addDoc(collection(db, "transitItems"), {
          ownerId: user.uid,
          sourceCalculationId: sourceCalculationId || "",
          ...fields,
          transitType: transitModalType,
          status: "em_transito",
          expectedArrivalDate: transitModalDate.trim().slice(0, 40),
          arrivedAt: "",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(
          transitModalType === "dispositivo"
            ? "Dispositivo registado em trânsito."
            : "Lote registado em trânsito."
        );
      }

      const destTab: ActiveTab =
        transitModalType === "dispositivo" ? "dispositivos" : "lotes";
      setTransitModalSource(null);
      handleClearForm();
      setActiveTab(destTab);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "transitItems");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicateCalc = async (rec: PricingCalculationRecord) => {
    if (!user) return;
    setIsSaving(true);
    try {
      const copyForm: PricingFormInput = {
        ...formFromRecord(rec),
        productName: `${rec.productName} (Cópia)`.slice(0, 200),
      };
      const copyMetrics = computePricingMetrics(copyForm);
      const fields = buildPricingFields(copyForm, copyMetrics);
      await addDoc(collection(db, "pricingCalculations"), {
        ownerId: user.uid,
        ...fields,
        historyStatus: rec.historyStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast("Cálculo duplicado.");
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "pricingCalculations");
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangeCalcStatus = async (id: string, nextStatus: HistoryStatus) => {
    setIsSaving(true);
    try {
      await updateDoc(doc(db, "pricingCalculations", id), {
        historyStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextStatus === "qualified"
          ? "Produto qualificado e aprovado."
          : nextStatus === "archived"
            ? "Cálculo arquivado."
            : "Cálculo movido para o Histórico."
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `pricingCalculations/${id}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleBatchStatusUpdate = async (nextStatus: HistoryStatus) => {
    if (selectedIds.length === 0) return;
    setIsSaving(true);
    try {
      const batch = writeBatch(db);
      for (const id of selectedIds) {
        batch.update(doc(db, "pricingCalculations", id), {
          historyStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      const count = selectedIds.length;
      setSelectedIds([]);
      setSelectionMode(false);
      showToast(`${count} registo(s) atualizado(s).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, "pricingCalculations");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmArrival = async (item: TransitItemRecord) => {
    setIsSaving(true);
    try {
      const arrivedDate = new Date().toLocaleDateString("pt-AO");
      await updateDoc(doc(db, "transitItems", item.id), {
        status: "chegado",
        arrivedAt: arrivedDate,
        updatedAt: serverTimestamp(),
      });
      showToast("Chegada confirmada! Stock atualizado.");
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `transitItems/${item.id}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnmarkTransit = async (item: TransitItemRecord) => {
    if (!user) return;
    setIsSaving(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, "transitItems", item.id));

      // Check if source calculation still exists or another calc with same normalized name exists
      let alreadyExists = false;
      if (item.sourceCalculationId) {
        const existingLocal = calculations.find((c) => c.id === item.sourceCalculationId);
        if (existingLocal) {
          alreadyExists = true;
        } else {
          const snap = await getDoc(doc(db, "pricingCalculations", item.sourceCalculationId));
          if (snap.exists()) alreadyExists = true;
        }
      }
      if (!alreadyExists) {
        const normKey = normalizeProductKey(item.productName);
        if (calculations.some((c) => normalizeProductKey(c.productName) === normKey)) {
          alreadyExists = true;
        }
      }

      if (!alreadyExists) {
        const fields = buildPricingFields(formFromRecord(item), computePricingMetrics(formFromRecord(item)));
        const newCalcRef = doc(collection(db, "pricingCalculations"));
        batch.set(newCalcRef, {
          ownerId: user.uid,
          ...fields,
          historyStatus: "active",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setConfirmUnmarkTransit(null);
      showToast("Item removido do trânsito sem duplicar o Histórico.");
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "transitItems");
    } finally {
      setIsSaving(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete) return;
    setIsSaving(true);
    try {
      const colName = confirmDelete.kind === "calc" ? "pricingCalculations" : "transitItems";
      await deleteDoc(doc(db, colName, confirmDelete.id));
      setSelectedIds((prev) => prev.filter((id) => id !== confirmDelete.id));
      setConfirmDelete(null);
      showToast("Registo eliminado.");
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, confirmDelete.kind === "calc" ? "pricingCalculations" : "transitItems");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExportCurrentTabPDF = () => {
    if (activeTab === "historico") exportCalculationsListPDF(currentTabCalcs, "active");
    else if (activeTab === "qualificados") exportCalculationsListPDF(currentTabCalcs, "qualified");
    else if (activeTab === "arquivados") exportCalculationsListPDF(currentTabCalcs, "archived");
    else if (activeTab === "lotes") exportTransitListPDF(currentTabTransit, "lote");
    else if (activeTab === "dispositivos") exportTransitListPDF(currentTabTransit, "dispositivo");
  };

  const handleExportCurrentTabCSV = () => {
    if (activeTab === "historico") exportCalculationsCSV(currentTabCalcs, "active");
    else if (activeTab === "qualificados") exportCalculationsCSV(currentTabCalcs, "qualified");
    else if (activeTab === "arquivados") exportCalculationsCSV(currentTabCalcs, "archived");
    else if (activeTab === "lotes") exportTransitCSV(currentTabTransit, "lote");
    else if (activeTab === "dispositivos") exportTransitCSV(currentTabTransit, "dispositivo");
  };

  const isListingTab = activeTab !== "calculadora";
  const isCalcListingTab =
    activeTab === "historico" ||
    activeTab === "qualificados" ||
    activeTab === "arquivados";

  const cardSurface = isDark
    ? "bg-slate-900 border-slate-800"
    : "bg-white border-slate-200";
  const subSurface = isDark
    ? "bg-slate-950 border-slate-800"
    : "bg-slate-50 border-slate-200";
  const inputSurface = isDark
    ? "bg-slate-950 border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-violet-500"
    : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-violet-500";
  const mutedText = isDark ? "text-slate-400" : "text-slate-500";

  const tabsConfig: {
    id: ActiveTab;
    label: string;
    count?: number;
    icon: React.ReactNode;
    accent?: "default" | "green" | "amber";
  }[] = [
    {
      id: "calculadora",
      label: editingTransitId
        ? "Calculadora (Lote)"
        : editingCalcId
          ? "Calculadora (Editar)"
          : "Calculadora",
      icon: <Calculator size={15} />,
      accent: "default",
    },
    {
      id: "historico",
      label: "Histórico",
      count: activeCalculations.length,
      icon: <History size={15} />,
      accent: "default",
    },
    {
      id: "qualificados",
      label: "Qualificados",
      count: qualifiedCalculations.length,
      icon: <CheckCircle2 size={15} />,
      accent: "green",
    },
    {
      id: "arquivados",
      label: "Arquivados",
      count: archivedCalculations.length,
      icon: <Archive size={15} />,
      accent: "amber",
    },
    {
      id: "lotes",
      label: "Lotes Trânsito",
      count: lotesTransit.length,
      icon: <Truck size={15} />,
      accent: "default",
    },
    {
      id: "dispositivos",
      label: "Dispositivos",
      count: dispositivosTransit.length,
      icon: <Smartphone size={15} />,
      accent: "default",
    },
  ];

  const getTabClasses = (tab: (typeof tabsConfig)[number], isActive: boolean) => {
    if (isActive) {
      if (tab.accent === "green") {
        return "bg-emerald-600 text-white border-emerald-600 shadow-xs";
      }
      if (tab.accent === "amber") {
        return "bg-amber-600 text-white border-amber-600 shadow-xs";
      }
      return "bg-violet-600 text-white border-violet-600 shadow-xs";
    }
    if (tab.accent === "green") {
      return isDark
        ? "bg-slate-900/70 border-slate-800 text-emerald-400 hover:bg-slate-800"
        : "bg-white border-slate-200 text-emerald-700 hover:bg-emerald-50/70";
    }
    if (tab.accent === "amber") {
      return isDark
        ? "bg-slate-900/70 border-slate-800 text-amber-400 hover:bg-slate-800"
        : "bg-white border-slate-200 text-amber-700 hover:bg-amber-50/70";
    }
    return isDark
      ? "bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800"
      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100";
  };

  return (
    <div
      className={`min-h-screen flex flex-col font-calc-sans transition-colors duration-200 ${
        isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
    >
      {/* Top Header */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-md ${
          isDark
            ? "bg-slate-950/90 border-slate-800"
            : "bg-white/90 border-slate-200"
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
                <Calculator size={19} />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                  Calculadora &amp; Gestão de Custos
                </h1>
                <p className={`text-[11px] truncate ${mutedText}`}>
                  {canPersist
                    ? `${profileName || user?.displayName || user?.email} · Moeda: Kz`
                    : calcAccessStatus === "pending"
                      ? "Modo Gratuito (Conta Aguardando Aprovação) · Moeda: Kz"
                      : calcAccessStatus === "blocked"
                        ? "Modo Gratuito (Conta Bloqueada) · Moeda: Kz"
                        : "Modo Gratuito (Sem Conta) · Moeda: Kz"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {isListingTab && canPersist && (
                <>
                  <button
                    type="button"
                    onClick={handleExportCurrentTabPDF}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      isDark
                        ? "bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                    title="Exportar lista em PDF"
                  >
                    <FileDown size={14} className="text-rose-500" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCurrentTabCSV}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      isDark
                        ? "bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                    title="Exportar lista em CSV"
                  >
                    <FileSpreadsheet size={14} className="text-emerald-500" />
                    <span>CSV</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onToggleTheme}
                className={`p-2 rounded-lg border transition cursor-pointer ${
                  isDark
                    ? "bg-slate-900 border-slate-800 text-amber-300 hover:bg-slate-800"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
                title={isDark ? "Ativar modo claro" : "Ativar modo escuro"}
              >
                {isDark ? <Sun size={16} /> : <Moon size={16} />}
              </button>

              {!canPersist && (
                <button
                  type="button"
                  onClick={() =>
                    openAccountGate(
                      "Crie uma conta ou entre para guardar os seus cálculos, lotes e ficheiros PDF.",
                      user ? "login" : "register"
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <UserPlus size={14} />
                  <span>{user ? "Estado da Conta" : "Criar Conta / Entrar"}</span>
                </button>
              )}

              {user && (
                <button
                  type="button"
                  onClick={() => signOut(auth)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    isDark
                      ? "bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                  title="Terminar sessão"
                >
                  <LogOut size={14} />
                  <span className="hidden sm:inline">Sair</span>
                </button>
              )}
            </div>
          </div>

          {/* 6 Visible Tabs: 3x2 grid on mobile (zero horizontal clipping), single flex row on desktop */}
          <nav className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap gap-1.5">
            {tabsConfig.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center lg:justify-start gap-1.5 transition cursor-pointer ${getTabClasses(
                    tab,
                    isActive
                  )}`}
                >
                  {tab.icon}
                  <span className="truncate">{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className={`font-calc-mono text-[11px] font-bold ${
                        isActive
                          ? "text-white/90"
                          : tab.accent === "green"
                            ? "text-emerald-500"
                            : tab.accent === "amber"
                              ? "text-amber-500"
                              : mutedText
                      }`}
                    >
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-6 pb-12">
        {/* Toast feedback */}
        {toastMessage && (
          <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white border border-slate-700 shadow-lg text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* TAB 1: CALCULADORA */}
        {activeTab === "calculadora" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Inputs Form */}
            <section className={`lg:col-span-7 rounded-2xl border p-4 sm:p-6 space-y-5 ${cardSurface}`}>
              {(editingCalcId || editingTransitId) && (
                <div
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                    editingTransitId
                      ? "bg-amber-500/10 border-amber-500/30 text-amber-500"
                      : "bg-violet-500/10 border-violet-500/30 text-violet-400"
                  }`}
                >
                  <span className="font-semibold">
                    {editingTransitId
                      ? `A editar registo em trânsito: ${form.productName || "Sem nome"}`
                      : `A editar cálculo: ${form.productName || "Sem nome"}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearForm}
                    className="font-bold underline cursor-pointer shrink-0"
                  >
                    Cancelar
                  </button>
                </div>
              )}

              {formError && (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Nome do Produto */}
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Nome do Produto / Artigo <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.productName}
                  onChange={(e) => setForm({ ...form, productName: e.target.value })}
                  placeholder="Ex.: SmartWatch Ultra 2 ou Lote Capas iPhone"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                />
              </div>

              {/* Link de Compra / Fornecedor */}
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Link de Compra / Fornecedor (Opcional)
                </label>

                {!isLinkEditorOpen && !form.productUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLinkDraft("");
                      setIsLinkEditorOpen(true);
                    }}
                    className={`px-3.5 py-2 rounded-xl border border-dashed text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                      isDark
                        ? "border-slate-700 text-violet-400 hover:bg-slate-800/70"
                        : "border-slate-300 text-violet-600 hover:bg-violet-50"
                    }`}
                  >
                    <Plus size={14} />
                    <span>Colar Link de Compra / Fornecedor</span>
                  </button>
                )}

                {isLinkEditorOpen && (
                  <div className={`p-3 rounded-xl border space-y-2.5 ${subSurface}`}>
                    <input
                      type="url"
                      value={linkDraft}
                      onChange={(e) => setLinkDraft(e.target.value)}
                      placeholder="https://aliexpress.com/item/..."
                      className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputSurface}`}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const cleaned = sanitizeExternalUrl(linkDraft);
                          setForm({ ...form, productUrl: cleaned });
                          setIsLinkEditorOpen(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsLinkEditorOpen(false)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${cardSurface}`}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {!isLinkEditorOpen && form.productUrl && (
                  <div
                    className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${subSurface}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Link2 size={14} className="text-violet-500 shrink-0" />
                      <span className="text-xs truncate font-medium">
                        {form.productUrl}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={sanitizeExternalUrl(form.productUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg text-violet-500 hover:bg-violet-500/10"
                        title="Abrir em nova aba"
                      >
                        <ExternalLink size={14} />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setLinkDraft(form.productUrl);
                          setIsLinkEditorOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 cursor-pointer"
                        title="Editar link"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, productUrl: "" })}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        title="Remover link"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Quantidade & Peso */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    Quantidade (Unidades) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={form.quantity === 0 ? "" : form.quantity}
                    onChange={(e) =>
                      setForm({ ...form, quantity: Math.max(0, Number(e.target.value)) })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    Peso Total (kg) <span className={mutedText}>(opcional)</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formatNumInput(form.weightKg)}
                    placeholder="0.00"
                    onChange={(e) =>
                      setForm({ ...form, weightKg: Math.max(0, Number(e.target.value)) })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                  />
                </div>
              </div>

              {/* Custo de Compra (Kz) */}
              <div className={`p-4 rounded-xl border space-y-3 ${subSurface}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold">
                    Custo de Compra do Produto (Kz)
                  </label>
                  <div
                    className={`inline-flex p-0.5 rounded-lg border text-[11px] font-semibold ${cardSurface}`}
                  >
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, purchaseMode: "unit" })}
                      className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                        form.purchaseMode === "unit"
                          ? "bg-violet-600 text-white"
                          : mutedText
                      }`}
                    >
                      Por Unidade
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, purchaseMode: "total" })}
                      className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                        form.purchaseMode === "total"
                          ? "bg-violet-600 text-white"
                          : mutedText
                      }`}
                    >
                      Total da Compra
                    </button>
                  </div>
                </div>

                {form.purchaseMode === "unit" ? (
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formatNumInput(form.unitPrice)}
                    placeholder="Preço de compra de 1 unidade em Kz"
                    onChange={(e) =>
                      setForm({ ...form, unitPrice: Math.max(0, Number(e.target.value)) })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                  />
                ) : (
                  <div className="space-y-1.5">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={formatNumInput(form.totalPurchasePrice)}
                      placeholder="Valor total pago pelo lote ao fornecedor em Kz"
                      onChange={(e) =>
                        setForm({
                          ...form,
                          totalPurchasePrice: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                    />
                    <p className={`text-[11px] font-calc-mono ${mutedText}`}>
                      Unitário calculado automaticamente:{" "}
                      <strong className={isDark ? "text-slate-200" : "text-slate-800"}>
                        {formatKz(metrics.effectiveUnitPrice, 2)} / un
                      </strong>
                    </p>
                  </div>
                )}
              </div>

              {/* Frete & Taxas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    Frete / Envio Total (Kz)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formatNumInput(form.shipping)}
                    placeholder="0"
                    onChange={(e) =>
                      setForm({ ...form, shipping: Math.max(0, Number(e.target.value)) })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    Taxas / Desembaraço (Kz)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formatNumInput(form.taxes)}
                    placeholder="0"
                    onChange={(e) =>
                      setForm({ ...form, taxes: Math.max(0, Number(e.target.value)) })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                  />
                </div>
              </div>

              {/* Marketing & Entrega */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold">Marketing (Kz)</label>
                    <div
                      className={`inline-flex p-0.5 rounded-lg border text-[11px] font-semibold ${cardSurface}`}
                    >
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, marketingMode: "unit" })}
                        className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                          form.marketingMode === "unit"
                            ? "bg-violet-600 text-white"
                            : mutedText
                        }`}
                      >
                        / unidade
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, marketingMode: "campaign" })}
                        className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                          form.marketingMode === "campaign"
                            ? "bg-violet-600 text-white"
                            : mutedText
                        }`}
                      >
                        / campanha
                      </button>
                    </div>
                  </div>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formatNumInput(form.marketingValue)}
                    placeholder="0"
                    onChange={(e) =>
                      setForm({
                        ...form,
                        marketingValue: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                  />
                  <p className={`text-[11px] mt-1 font-calc-mono ${mutedText}`}>
                    {form.marketingMode === "unit"
                      ? `Total campanha: ${formatKz(metrics.marketingTotal)}`
                      : `Por unidade: ${formatKz(metrics.marketingPerUnit, 2)}`}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    Taxa de Entrega / Estafeta por Un. (Kz)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formatNumInput(form.deliveryFee)}
                    placeholder="0"
                    onChange={(e) =>
                      setForm({
                        ...form,
                        deliveryFee: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                  />
                  <p className={`text-[11px] mt-1 ${mutedText}`}>
                    Soma-se ao preço final sem incidência de markup.
                  </p>
                </div>
              </div>

              {/* Estratégia de Precificação */}
              <div className={`p-4 rounded-xl border space-y-3 ${subSurface}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold">
                    Estratégia de Precificação
                  </label>
                  <div
                    className={`inline-flex p-0.5 rounded-lg border text-[11px] font-semibold ${cardSurface}`}
                  >
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, pricingMode: "markup" })}
                      className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                        form.pricingMode === "markup"
                          ? "bg-violet-600 text-white"
                          : mutedText
                      }`}
                    >
                      Por Markup (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, pricingMode: "fixed" })}
                      className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                        form.pricingMode === "fixed"
                          ? "bg-violet-600 text-white"
                          : mutedText
                      }`}
                    >
                      Preço Fixo (Kz)
                    </button>
                  </div>
                </div>

                {form.pricingMode === "markup" ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-4 gap-2">
                      {[150, 200, 250, 300].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setForm({ ...form, markupPercentage: preset })}
                          className={`py-2 rounded-lg border text-xs font-calc-mono font-bold transition cursor-pointer ${
                            form.markupPercentage === preset
                              ? "bg-violet-600 text-white border-violet-600"
                              : isDark
                                ? "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
                                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {preset}%
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={formatNumInput(form.markupPercentage)}
                      placeholder="Markup personalizado (%)"
                      onChange={(e) =>
                        setForm({
                          ...form,
                          markupPercentage: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={formatNumInput(form.definedSalePrice)}
                      placeholder="Preço de venda final desejado (Kz)"
                      onChange={(e) =>
                        setForm({
                          ...form,
                          definedSalePrice: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-calc-mono outline-none transition ${inputSurface}`}
                    />
                    <p className={`text-[11px] font-calc-mono ${mutedText}`}>
                      Markup equivalente calculado:{" "}
                      <strong>{formatPercent(metrics.effectiveMarkup)}</strong>
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Right Column: Live Results & Actions */}
            <aside className="lg:col-span-5 space-y-4 lg:sticky lg:top-28">
              {/* Violet Recommended Price Card */}
              <div className="rounded-2xl bg-violet-600 text-white p-5 sm:p-6 shadow-md shadow-violet-600/20">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-violet-100">
                      Preço de Venda Recomendado
                    </p>
                    <p className="text-3xl sm:text-4xl font-bold font-calc-mono mt-1.5">
                      {formatKz(metrics.salePrice)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-violet-100 font-medium">
                      Markup Efetivo
                    </p>
                    <p className="text-lg font-bold font-calc-mono">
                      {formatPercent(metrics.effectiveMarkup)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Cost & Revenue Breakdown */}
              <div className={`rounded-2xl border p-4 sm:p-5 space-y-2.5 text-xs ${cardSurface}`}>
                <h2 className="text-sm font-bold mb-2">Discriminação Financeira</h2>

                <div className="flex justify-between items-center py-1 border-b border-slate-500/10">
                  <span className={mutedText}>Preço Compra Fornecedor</span>
                  <span className="font-calc-mono font-semibold text-right">
                    {formatKz(metrics.totalPurchaseOnly)}{" "}
                    <span className={mutedText}>
                      ({formatKz(metrics.effectiveUnitPrice, 0)}/un)
                    </span>
                  </span>
                </div>

                {(form.shipping > 0 || form.taxes > 0) && (
                  <div className="flex justify-between items-center py-1 border-b border-slate-500/10">
                    <span className={mutedText}>Frete &amp; Desembaraço</span>
                    <span className="font-calc-mono font-semibold">
                      {formatKz(form.shipping + form.taxes)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-center py-1 border-b border-slate-500/10">
                  <span className={mutedText}>Total de Compra</span>
                  <span className="font-calc-mono font-semibold">
                    {formatKz(metrics.totalPurchase)}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-500/10">
                  <span className={mutedText}>Custo Base por Unidade</span>
                  <span className="font-calc-mono font-semibold">
                    {formatKz(metrics.unitCostBase, 0)}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-500/10">
                  <span className={mutedText}>Custo Total por Unidade (+Mkt e Entrega)</span>
                  <span className="font-calc-mono font-bold">
                    {formatKz(metrics.unitCostTotal, 0)}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-500/10">
                  <span className={mutedText}>Investimento Total na Compra</span>
                  <span className="font-calc-mono font-semibold">
                    {formatKz(metrics.totalExpenses)}
                  </span>
                </div>

                <div className="flex justify-between items-center pt-1">
                  <span className="font-semibold">Faturamento Bruto Previsto</span>
                  <span className="font-calc-mono font-bold text-sm">
                    {formatKz(metrics.totalSales)}
                  </span>
                </div>
              </div>

              {/* 4 Profitability Blocks */}
              <div className="grid grid-cols-2 gap-3">
                <div className={`rounded-xl border p-3.5 ${cardSurface}`}>
                  <p className={`text-[11px] font-medium ${mutedText}`}>
                    Lucro Líquido Real Total
                  </p>
                  <p
                    className={`text-base sm:text-lg font-bold font-calc-mono mt-1 ${
                      metrics.netProfit >= 0 ? "text-emerald-500" : "text-rose-500"
                    }`}
                  >
                    {formatKz(metrics.netProfit)}
                  </p>
                </div>

                <div className={`rounded-xl border p-3.5 ${cardSurface}`}>
                  <p className={`text-[11px] font-medium ${mutedText}`}>
                    Lucro Líquido por Unidade
                  </p>
                  <p
                    className={`text-base sm:text-lg font-bold font-calc-mono mt-1 ${
                      metrics.netProfitPerUnit >= 0 ? "text-emerald-500" : "text-rose-500"
                    }`}
                  >
                    {formatKz(metrics.netProfitPerUnit)}
                  </p>
                </div>

                <div className={`rounded-xl border p-3.5 ${cardSurface}`}>
                  <p className={`text-[11px] font-medium ${mutedText}`}>
                    Margem Líquida (%)
                  </p>
                  <p
                    className={`text-base sm:text-lg font-bold font-calc-mono mt-1 ${
                      metrics.realMarginPercentage >= 0 ? "text-emerald-500" : "text-rose-500"
                    }`}
                  >
                    {formatPercent(metrics.realMarginPercentage)}
                  </p>
                </div>

                <div className={`rounded-xl border p-3.5 ${cardSurface}`}>
                  <p className={`text-[11px] font-medium ${mutedText}`}>
                    Retorno / ROI (%)
                  </p>
                  <p
                    className={`text-base sm:text-lg font-bold font-calc-mono mt-1 ${
                      metrics.roiPercentage >= 0 ? "text-violet-500" : "text-rose-500"
                    }`}
                  >
                    {formatPercent(metrics.roiPercentage)}
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5">
                {!editingTransitId && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleSaveCalculation}
                    className="w-full py-3 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    {isSaving ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                    <span>
                      {editingCalcId ? "Atualizar Cálculo" : "Gravar no Histórico"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleOpenTransitModalFromForm}
                  className="w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Truck size={16} />
                  <span>
                    {editingTransitId
                      ? "Atualizar Lote em Trânsito"
                      : "Registar em Trânsito"}
                  </span>
                </button>

                {form.productName.trim().length > 0 && form.quantity > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!canPersist) {
                        openAccountGate(
                          "Para salvar e baixar a Ficha Técnica em PDF, crie uma conta gratuita ou entre na sua conta.",
                          "register"
                        );
                        return;
                      }
                      exportTechnicalSheetPDF({
                        ...form,
                        ...metrics,
                        statusLabel: "Pré-visualização / Calculadora",
                      });
                    }}
                    className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${cardSurface}`}
                  >
                    <FileDown size={15} className="text-rose-500" />
                    <span>Baixar Ficha Técnica (PDF)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClearForm}
                  className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                    isDark
                      ? "border-slate-800 text-slate-400 hover:text-white hover:bg-slate-900"
                      : "border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <RotateCcw size={14} />
                  <span>Limpar Formulário</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* TABS 2, 3, 4: HISTÓRICO / QUALIFICADOS / ARQUIVADOS */}
        {isCalcListingTab && !canPersist && (
          <div className={`rounded-2xl border p-8 sm:p-10 text-center space-y-4 ${cardSurface}`}>
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-violet-500/15 text-violet-500 mx-auto">
              <Lock size={22} />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-base sm:text-lg font-bold">
                {calcAccessStatus === "pending"
                  ? "A sua conta aguarda aprovação"
                  : calcAccessStatus === "blocked"
                    ? "Conta bloqueada para arquivo"
                    : "Crie uma conta para guardar os seus arquivos"}
              </h2>
              <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                {calcAccessStatus === "pending"
                  ? "Enquanto o administrador analisa o seu pedido no Valida C, pode continuar a usar a Calculadora gratuitamente na primeira aba."
                  : "Pode simular preços e margens gratuitamente sem conta. Para guardar o Histórico, Qualificados, Arquivados e exportar PDF/CSV, é necessário criar uma conta."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  openAccountGate(
                    "Crie uma conta gratuita ou entre para guardar os seus cálculos e arquivos privados.",
                    user ? "login" : "register"
                  )
                }
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <UserPlus size={14} />
                <span>{user ? "Ver Estado da Conta" : "Criar Conta / Solicitar Acesso"}</span>
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={() =>
                    openAccountGate(
                      "Entre com a sua conta para aceder ao seu histórico privado.",
                      "login"
                    )
                  }
                  className={`px-4 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${subSurface}`}
                >
                  <LogIn size={14} />
                  <span>Entrar na Conta</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("calculadora")}
                className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${subSurface}`}
              >
                Voltar à Calculadora Gratuita
              </button>
            </div>
          </div>
        )}

        {isCalcListingTab && canPersist && (
          <div className="space-y-4">
            {/* Batch Multi-select Bar */}
            {selectionMode && selectedIds.length > 0 && (
              <div
                className={`sticky top-[132px] sm:top-[116px] z-20 rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${
                  isDark
                    ? "bg-slate-900 border-violet-500/40"
                    : "bg-violet-50 border-violet-200"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="font-calc-mono text-violet-500">
                    {selectedIds.length} marcado(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedIds.length === currentTabCalcs.length) {
                        setSelectedIds([]);
                      } else {
                        setSelectedIds(currentTabCalcs.map((c) => c.id));
                      }
                    }}
                    className="underline cursor-pointer"
                  >
                    {selectedIds.length === currentTabCalcs.length
                      ? "Desmarcar todos"
                      : "Marcar todos"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIds([]);
                      setSelectionMode(false);
                    }}
                    className={`underline cursor-pointer ${mutedText}`}
                  >
                    Limpar
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeTab !== "qualificados" && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleBatchStatusUpdate("qualified")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Qualificar ({selectedIds.length})
                    </button>
                  )}
                  {activeTab !== "arquivados" && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleBatchStatusUpdate("archived")}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Arquivar ({selectedIds.length})
                    </button>
                  )}
                  {activeTab !== "historico" && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleBatchStatusUpdate("active")}
                      className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Voltar ao Histórico ({selectedIds.length})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Search & Action Header */}
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Pesquisar produto por nome..."
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectionMode) {
                      setSelectionMode(false);
                      setSelectedIds([]);
                    } else {
                      setSelectionMode(true);
                    }
                  }}
                  className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    selectionMode
                      ? "bg-violet-600 text-white border-violet-600"
                      : cardSurface
                  }`}
                >
                  <CheckSquare size={15} />
                  <span>{selectionMode ? "Cancelar Seleção" : "Selecionar"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleClearForm();
                    setActiveTab("calculadora");
                  }}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={15} />
                  <span>Novo Cálculo</span>
                </button>
              </div>
            </div>

            {/* Listing */}
            {isLoadingData ? (
              <div className={`rounded-2xl border p-10 text-center ${cardSurface}`}>
                <Loader2 size={24} className="animate-spin mx-auto text-violet-500 mb-2" />
                <p className={`text-xs ${mutedText}`}>A carregar registos...</p>
              </div>
            ) : currentTabCalcs.length === 0 ? (
              <div className={`rounded-2xl border p-10 text-center ${cardSurface}`}>
                <p className="text-sm font-semibold">Sem registos nesta aba</p>
                <p className={`text-xs mt-1 ${mutedText}`}>
                  Crie um cálculo na aba Calculadora ou ajuste a sua pesquisa.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {currentTabCalcs.map((rec) => {
                  const safeUrl = sanitizeExternalUrl(rec.productUrl);
                  const isSelected = selectedIds.includes(rec.id);
                  const isQualified = rec.historyStatus === "qualified";
                  const isArchived = rec.historyStatus === "archived";

                  return (
                    <article
                      key={rec.id}
                      className={`rounded-2xl border p-4 transition ${
                        isSelected
                          ? isDark
                            ? "bg-slate-900 border-violet-500"
                            : "bg-violet-50/40 border-violet-500"
                          : cardSurface
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        {/* Left Info */}
                        <div className="flex items-start gap-3 min-w-0">
                          {selectionMode && (
                            <button
                              type="button"
                              onClick={() => handleToggleSelectId(rec.id)}
                              className="mt-0.5 text-violet-500 cursor-pointer shrink-0"
                            >
                              {isSelected ? <CheckSquare size={18} /> : <Square size={18} />}
                            </button>
                          )}

                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              isQualified
                                ? "bg-emerald-500/15 text-emerald-500"
                                : isArchived
                                  ? "bg-amber-500/15 text-amber-500"
                                  : "bg-violet-500/15 text-violet-500"
                            }`}
                          >
                            {isQualified ? (
                              <CheckCircle2 size={18} />
                            ) : isArchived ? (
                              <Archive size={18} />
                            ) : (
                              <Calculator size={18} />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm sm:text-base font-bold truncate max-w-full">
                                {rec.productName}
                              </h3>
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-violet-500 hover:text-violet-400 inline-flex items-center"
                                  title="Abrir link do fornecedor"
                                >
                                  <ExternalLink size={14} />
                                </a>
                              )}
                            </div>

                            <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs mt-1 ${mutedText}`}>
                              <span className="font-calc-mono font-semibold">
                                {rec.quantity} un
                              </span>
                              {(isQualified || isArchived) && (
                                <span
                                  className={`font-semibold ${
                                    isQualified ? "text-emerald-500" : "text-amber-500"
                                  }`}
                                >
                                  {isQualified ? "• Qualificado" : "• Arquivado"}
                                </span>
                              )}
                              <span>• {formatRecordDate(rec.createdAt)}</span>
                              <span className="font-calc-mono">
                                • Custo Un.: {formatKz(rec.unitCostTotal, 0)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Right Metrics (2x2 mobile, inline desktop) + Menu */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 lg:gap-5">
                          <div className="grid grid-cols-2 lg:flex lg:items-center gap-3 lg:gap-6">
                            <div>
                              <p className={`text-[11px] ${mutedText}`}>Preço Venda</p>
                              <p className="text-sm font-bold font-calc-mono text-violet-500">
                                {formatKz(rec.salePrice)}
                              </p>
                            </div>
                            <div>
                              <p className={`text-[11px] ${mutedText}`}>Total Compra</p>
                              <p className="text-sm font-semibold font-calc-mono">
                                {formatKz(rec.totalPurchase)}
                              </p>
                            </div>
                            <div>
                              <p className={`text-[11px] ${mutedText}`}>Lucro Real</p>
                              <p
                                className={`text-sm font-bold font-calc-mono ${
                                  rec.netProfit >= 0 ? "text-emerald-500" : "text-rose-500"
                                }`}
                              >
                                {formatKz(rec.netProfit)}
                              </p>
                            </div>
                            <div>
                              <p className={`text-[11px] ${mutedText}`}>Margem %</p>
                              <p
                                className={`text-sm font-bold font-calc-mono ${
                                  rec.realMarginPercentage >= 0
                                    ? "text-emerald-500"
                                    : "text-rose-500"
                                }`}
                              >
                                {formatPercent(rec.realMarginPercentage)}
                              </p>
                            </div>
                          </div>

                          {/* Desktop Popover Button */}
                          <div className="relative hidden sm:block shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setDesktopMenuOpenId((prev) =>
                                  prev === rec.id ? null : rec.id
                                )
                              }
                              className={`p-2 rounded-xl border transition cursor-pointer ${cardSurface}`}
                              title="Mais ações"
                            >
                              <MoreVertical size={16} />
                            </button>

                            {desktopMenuOpenId === rec.id && (
                              <>
                                <div
                                  className="fixed inset-0 z-30"
                                  onClick={() => setDesktopMenuOpenId(null)}
                                />
                                <div
                                  className={`absolute right-0 mt-1.5 w-52 rounded-xl border shadow-lg z-40 py-1.5 text-xs font-medium ${
                                    isDark
                                      ? "bg-slate-900 border-slate-700 text-slate-200"
                                      : "bg-white border-slate-200 text-slate-800"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectionMode(true);
                                      handleToggleSelectId(rec.id);
                                      setDesktopMenuOpenId(null);
                                    }}
                                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                  >
                                    <CheckSquare size={14} />
                                    <span>{isSelected ? "Desmarcar" : "Marcar"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDetailModalItem({ kind: "calc", item: rec });
                                      setDesktopMenuOpenId(null);
                                    }}
                                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                  >
                                    <Eye size={14} />
                                    <span>Ver Detalhes</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      exportTechnicalSheetPDF({
                                        ...rec,
                                        statusLabel:
                                          rec.historyStatus === "qualified"
                                            ? "Qualificado"
                                            : rec.historyStatus === "archived"
                                              ? "Arquivado"
                                              : "Histórico Ativo",
                                      });
                                      setDesktopMenuOpenId(null);
                                    }}
                                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                  >
                                    <FileDown size={14} />
                                    <span>Exportar PDF</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleEditCalc(rec);
                                      setDesktopMenuOpenId(null);
                                    }}
                                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                  >
                                    <Pencil size={14} />
                                    <span>Editar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleDuplicateCalc(rec);
                                      setDesktopMenuOpenId(null);
                                    }}
                                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                  >
                                    <Copy size={14} />
                                    <span>Duplicar</span>
                                  </button>

                                  <div className="my-1 border-t border-slate-500/15" />

                                  {rec.historyStatus !== "qualified" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleChangeCalcStatus(rec.id, "qualified");
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-emerald-500 hover:bg-emerald-500/10 cursor-pointer"
                                    >
                                      <CheckCircle2 size={14} />
                                      <span>Qualificar / Aprovar</span>
                                    </button>
                                  )}
                                  {rec.historyStatus !== "archived" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleChangeCalcStatus(rec.id, "archived");
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-amber-500 hover:bg-amber-500/10 cursor-pointer"
                                    >
                                      <Archive size={14} />
                                      <span>Arquivar</span>
                                    </button>
                                  )}
                                  {rec.historyStatus !== "active" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleChangeCalcStatus(rec.id, "active");
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-violet-500 hover:bg-violet-500/10 cursor-pointer"
                                    >
                                      <RotateCcw size={14} />
                                      <span>Voltar ao Histórico</span>
                                    </button>
                                  )}

                                  <div className="my-1 border-t border-slate-500/15" />

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmDelete({
                                        kind: "calc",
                                        id: rec.id,
                                        name: rec.productName,
                                      });
                                      setDesktopMenuOpenId(null);
                                    }}
                                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                  >
                                    <Trash2 size={14} />
                                    <span>Eliminar</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>

                          {/* Mobile Bottom Sheet Trigger */}
                          <button
                            type="button"
                            onClick={() =>
                              setMobileSheetItem({ kind: "calc", item: rec })
                            }
                            className={`sm:hidden w-full py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${subSurface}`}
                          >
                            <SlidersHorizontal size={14} />
                            <span>Opções</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TABS 5 & 6: LOTES TRÂNSITO & DISPOSITIVOS */}
        {(activeTab === "lotes" || activeTab === "dispositivos") && !canPersist && (
          <div className={`rounded-2xl border p-8 sm:p-10 text-center space-y-4 ${cardSurface}`}>
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-amber-500/15 text-amber-500 mx-auto">
              <Truck size={22} />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-base sm:text-lg font-bold">
                {calcAccessStatus === "pending"
                  ? "A sua conta aguarda aprovação"
                  : "Crie uma conta para gerir lotes e dispositivos em trânsito"}
              </h2>
              <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                A calculadora é gratuita para simulações rápidas. Para guardar remessas, acompanhar datas previstas e exportar relatórios, crie uma conta ou inicie sessão.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  openAccountGate(
                    "Crie uma conta gratuita ou entre para registar lotes e dispositivos em trânsito.",
                    user ? "login" : "register"
                  )
                }
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <UserPlus size={14} />
                <span>{user ? "Ver Estado da Conta" : "Criar Conta / Solicitar Acesso"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("calculadora")}
                className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${subSurface}`}
              >
                Voltar à Calculadora Gratuita
              </button>
            </div>
          </div>
        )}

        {(activeTab === "lotes" || activeTab === "dispositivos") && canPersist && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === "dispositivos"
                      ? "Pesquisar dispositivo em trânsito..."
                      : "Pesquisar lote em trânsito..."
                  }
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  handleClearForm();
                  setActiveTab("calculadora");
                }}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} />
                <span>Novo Registo</span>
              </button>
            </div>

            {isLoadingData ? (
              <div className={`rounded-2xl border p-10 text-center ${cardSurface}`}>
                <Loader2 size={24} className="animate-spin mx-auto text-amber-500 mb-2" />
                <p className={`text-xs ${mutedText}`}>A carregar mercadorias...</p>
              </div>
            ) : currentTabTransit.length === 0 ? (
              <div className={`rounded-2xl border p-10 text-center ${cardSurface}`}>
                <p className="text-sm font-semibold">
                  Nenhum registo em{" "}
                  {activeTab === "dispositivos" ? "Dispositivos" : "Lotes Trânsito"}
                </p>
                <p className={`text-xs mt-1 ${mutedText}`}>
                  Calcule um produto na Calculadora e clique em "Registar em Trânsito".
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {currentTabTransit.map((item) => {
                  const isArrived = item.status === "chegado";
                  const safeUrl = sanitizeExternalUrl(item.productUrl);

                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl border p-4 transition ${cardSurface}`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        {/* Left */}
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              isArrived
                                ? "bg-emerald-500/15 text-emerald-500"
                                : "bg-amber-500/15 text-amber-500"
                            }`}
                          >
                            {isArrived ? (
                              <PackageCheck size={18} />
                            ) : item.transitType === "dispositivo" ? (
                              <Smartphone size={18} />
                            ) : (
                              <Truck size={18} />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm sm:text-base font-bold truncate">
                                {item.productName}
                              </h3>
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-violet-500 hover:text-violet-400"
                                  title="Abrir link"
                                >
                                  <ExternalLink size={14} />
                                </a>
                              )}
                            </div>

                            <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs mt-1 ${mutedText}`}>
                              <span
                                className={`font-semibold ${
                                  isArrived ? "text-emerald-500" : "text-amber-500"
                                }`}
                              >
                                {isArrived ? "Chegado / Em Stock" : "Em Trânsito"}
                              </span>
                              <span className="font-calc-mono font-semibold">
                                • {item.quantity} un
                              </span>
                              <span className="font-calc-mono">
                                • Custo Un.: {formatKz(item.unitCostTotal, 0)}
                              </span>
                              <span>
                                •{" "}
                                {isArrived && item.arrivedAt
                                  ? `Chegou em ${item.arrivedAt}`
                                  : item.expectedArrivalDate
                                    ? `Previsão: ${item.expectedArrivalDate}`
                                    : formatRecordDate(item.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Metrics + Confirm Arrival + Actions */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 lg:gap-5">
                          <div className="grid grid-cols-2 gap-3 lg:flex lg:items-center lg:gap-6">
                            <div>
                              <p className={`text-[11px] ${mutedText}`}>Total Compra</p>
                              <p className="text-sm font-semibold font-calc-mono">
                                {formatKz(item.totalPurchase)}
                              </p>
                            </div>
                            <div>
                              <p className={`text-[11px] ${mutedText}`}>
                                Faturamento Previsto
                              </p>
                              <p className="text-sm font-bold font-calc-mono text-violet-500">
                                {formatKz(item.totalSales)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {!isArrived && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleConfirmArrival(item)}
                                className="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Check size={14} />
                                <span>Confirmar Chegada</span>
                              </button>
                            )}

                            {/* Desktop Menu */}
                            <div className="relative hidden sm:block">
                              <button
                                type="button"
                                onClick={() =>
                                  setDesktopMenuOpenId((prev) =>
                                    prev === item.id ? null : item.id
                                  )
                                }
                                className={`p-2 rounded-xl border transition cursor-pointer ${cardSurface}`}
                              >
                                <MoreVertical size={16} />
                              </button>

                              {desktopMenuOpenId === item.id && (
                                <>
                                  <div
                                    className="fixed inset-0 z-30"
                                    onClick={() => setDesktopMenuOpenId(null)}
                                  />
                                  <div
                                    className={`absolute right-0 mt-1.5 w-60 rounded-xl border shadow-lg z-40 py-1.5 text-xs font-medium ${
                                      isDark
                                        ? "bg-slate-900 border-slate-700 text-slate-200"
                                        : "bg-white border-slate-200 text-slate-800"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDetailModalItem({ kind: "transit", item });
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                    >
                                      <Eye size={14} />
                                      <span>Ver Detalhes</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        exportTechnicalSheetPDF({
                                          ...item,
                                          statusLabel:
                                            item.status === "chegado"
                                              ? "Chegado / Em Stock"
                                              : "Em Trânsito",
                                        });
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                    >
                                      <FileDown size={14} />
                                      <span>Exportar PDF</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleEditTransit(item);
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-violet-500/10 cursor-pointer"
                                    >
                                      <Pencil size={14} />
                                      <span>Editar Lote</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmUnmarkTransit(item);
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-amber-500 hover:bg-amber-500/10 cursor-pointer"
                                    >
                                      <RotateCcw size={14} />
                                      <span>Desmarcar Trânsito</span>
                                    </button>
                                    <div className="my-1 border-t border-slate-500/15" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDelete({
                                          kind: "transit",
                                          id: item.id,
                                          name: item.productName,
                                        });
                                        setDesktopMenuOpenId(null);
                                      }}
                                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                    >
                                      <Trash2 size={14} />
                                      <span>Eliminar</span>
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Mobile Sheet Trigger */}
                            <button
                              type="button"
                              onClick={() =>
                                setMobileSheetItem({ kind: "transit", item })
                              }
                              className={`sm:hidden py-2 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer ${subSurface}`}
                            >
                              <SlidersHorizontal size={14} />
                              <span>Opções</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* MOBILE BOTTOM SHEET ACTIONS */}
      {mobileSheetItem && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:hidden"
          onClick={() => setMobileSheetItem(null)}
        >
          <div
            className={`w-full rounded-t-3xl border-t p-5 space-y-2 ${cardSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-500/15">
              <p className="text-sm font-bold truncate pr-4">
                {mobileSheetItem.item.productName}
              </p>
              <button
                type="button"
                onClick={() => setMobileSheetItem(null)}
                className="p-1.5 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            {mobileSheetItem.kind === "calc" ? (
              <div className="space-y-1 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode(true);
                    handleToggleSelectId(mobileSheetItem.item.id);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <CheckSquare size={16} />
                  <span>
                    {selectedIds.includes(mobileSheetItem.item.id)
                      ? "Desmarcar"
                      : "Marcar"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailModalItem(mobileSheetItem);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <Eye size={16} />
                  <span>Ver Detalhes</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportTechnicalSheetPDF(mobileSheetItem.item);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <FileDown size={16} />
                  <span>Exportar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleEditCalc(mobileSheetItem.item);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <Pencil size={16} />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleDuplicateCalc(mobileSheetItem.item);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <Copy size={16} />
                  <span>Duplicar</span>
                </button>
                {mobileSheetItem.item.historyStatus !== "qualified" && (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangeCalcStatus(mobileSheetItem.item.id, "qualified");
                      setMobileSheetItem(null);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 text-emerald-500 hover:bg-emerald-500/10 text-left"
                  >
                    <CheckCircle2 size={16} />
                    <span>Qualificar / Aprovar</span>
                  </button>
                )}
                {mobileSheetItem.item.historyStatus !== "archived" && (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangeCalcStatus(mobileSheetItem.item.id, "archived");
                      setMobileSheetItem(null);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 text-amber-500 hover:bg-amber-500/10 text-left"
                  >
                    <Archive size={16} />
                    <span>Arquivar</span>
                  </button>
                )}
                {mobileSheetItem.item.historyStatus !== "active" && (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangeCalcStatus(mobileSheetItem.item.id, "active");
                      setMobileSheetItem(null);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 text-violet-500 hover:bg-violet-500/10 text-left"
                  >
                    <RotateCcw size={16} />
                    <span>Voltar ao Histórico</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete({
                      kind: "calc",
                      id: mobileSheetItem.item.id,
                      name: mobileSheetItem.item.productName,
                    });
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 text-rose-500 hover:bg-rose-500/10 text-left"
                >
                  <Trash2 size={16} />
                  <span>Eliminar</span>
                </button>
              </div>
            ) : (
              <div className="space-y-1 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setDetailModalItem(mobileSheetItem);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <Eye size={16} />
                  <span>Ver Detalhes</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportTechnicalSheetPDF(mobileSheetItem.item);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <FileDown size={16} />
                  <span>Exportar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleEditTransit(mobileSheetItem.item);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 hover:bg-violet-500/10 text-left"
                >
                  <Pencil size={16} />
                  <span>Editar Lote</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUnmarkTransit(mobileSheetItem.item);
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 text-amber-500 hover:bg-amber-500/10 text-left"
                >
                  <RotateCcw size={16} />
                  <span>Desmarcar Trânsito</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete({
                      kind: "transit",
                      id: mobileSheetItem.item.id,
                      name: mobileSheetItem.item.productName,
                    });
                    setMobileSheetItem(null);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl flex items-center gap-3 text-rose-500 hover:bg-rose-500/10 text-left"
                >
                  <Trash2 size={16} />
                  <span>Eliminar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VER DETALHES / RESUMO MODAL */}
      {detailModalItem && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailModalItem(null)}
        >
          <div
            className={`w-full max-w-lg rounded-2xl border overflow-hidden shadow-xl max-h-[90vh] flex flex-col ${cardSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-500/15 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                  Resumo &amp; Ficha de Custos
                </p>
                <h3 className="text-base sm:text-lg font-bold truncate">
                  {detailModalItem.item.productName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalItem(null)}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Highlight Top */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-violet-600 text-white">
                  <p className="text-[11px] text-violet-100">Preço de Venda</p>
                  <p className="text-lg font-bold font-calc-mono mt-0.5">
                    {formatKz(detailModalItem.item.salePrice)}
                  </p>
                </div>
                <div className={`p-3.5 rounded-xl border ${subSurface}`}>
                  <p className={`text-[11px] ${mutedText}`}>Lucro Líquido Real</p>
                  <p
                    className={`text-lg font-bold font-calc-mono mt-0.5 ${
                      detailModalItem.item.netProfit >= 0
                        ? "text-emerald-500"
                        : "text-rose-500"
                    }`}
                  >
                    {formatKz(detailModalItem.item.netProfit)}
                  </p>
                </div>
              </div>

              <div className={`rounded-xl border p-3.5 space-y-2 ${subSurface}`}>
                <div className="flex justify-between">
                  <span className={mutedText}>Quantidade</span>
                  <span className="font-calc-mono font-semibold">
                    {detailModalItem.item.quantity} un
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Compra Fornecedor</span>
                  <span className="font-calc-mono font-semibold">
                    {formatKz(detailModalItem.item.totalPurchaseOnly)} (
                    {formatKz(detailModalItem.item.effectiveUnitPrice, 0)}/un)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Frete + Taxas</span>
                  <span className="font-calc-mono font-semibold">
                    {formatKz(
                      detailModalItem.item.shipping + detailModalItem.item.taxes
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Total Compra</span>
                  <span className="font-calc-mono font-semibold">
                    {formatKz(detailModalItem.item.totalPurchase)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Marketing Total / Entrega Total</span>
                  <span className="font-calc-mono font-semibold">
                    {formatKz(detailModalItem.item.marketingTotal)} /{" "}
                    {formatKz(
                      detailModalItem.item.deliveryFee * detailModalItem.item.quantity
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Custo Total por Unidade</span>
                  <span className="font-calc-mono font-bold">
                    {formatKz(detailModalItem.item.unitCostTotal, 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Faturamento Previsto</span>
                  <span className="font-calc-mono font-bold">
                    {formatKz(detailModalItem.item.totalSales)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Lucro p/ Un. • Margem • ROI</span>
                  <span className="font-calc-mono font-bold text-emerald-500">
                    {formatKz(detailModalItem.item.netProfitPerUnit)} •{" "}
                    {formatPercent(detailModalItem.item.realMarginPercentage)} •{" "}
                    {formatPercent(detailModalItem.item.roiPercentage)}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-500/15 flex flex-wrap gap-2">
              {sanitizeExternalUrl(detailModalItem.item.productUrl) && (
                <a
                  href={sanitizeExternalUrl(detailModalItem.item.productUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <ExternalLink size={14} />
                  <span>Ver Produto</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => exportTechnicalSheetPDF(detailModalItem.item)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${subSurface}`}
              >
                <FileDown size={14} className="text-rose-500" />
                <span>Exportar PDF</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleLoadIntoForm(detailModalItem.item);
                  setDetailModalItem(null);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${subSurface}`}
              >
                <ArrowRight size={14} />
                <span>Carregar no Form</span>
              </button>

              {detailModalItem.kind === "calc" && (
                <button
                  type="button"
                  onClick={() => {
                    const rec = detailModalItem.item as PricingCalculationRecord;
                    setDetailModalItem(null);
                    setTransitModalType("lote");
                    setTransitModalDate("");
                    setTransitModalSource({
                      formSnapshot: formFromRecord(rec),
                      metricsSnapshot: computePricingMetrics(formFromRecord(rec)),
                      sourceCalculationId: rec.id,
                    });
                  }}
                  className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Truck size={14} />
                  <span>Marcar em Trânsito</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TRANSIT DESTINATION MODAL */}
      {transitModalSource && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setTransitModalSource(null)}
        >
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-xl ${cardSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Registar em Trânsito</h3>
              <button
                type="button"
                onClick={() => setTransitModalSource(null)}
                className="p-1.5 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <p className={`text-xs ${mutedText}`}>
              Produto:{" "}
              <strong className={isDark ? "text-white" : "text-slate-900"}>
                {transitModalSource.formSnapshot.productName}
              </strong>{" "}
              ({transitModalSource.formSnapshot.quantity} un)
            </p>

            {matchingInTransitForModal && (
              <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2 text-xs">
                <p className="font-bold text-amber-500">
                  Já existe um registo "Em Trânsito" com este nome!
                </p>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      name="transitTarget"
                      checked={transitTargetExistingId === matchingInTransitForModal.id}
                      onChange={() =>
                        setTransitTargetExistingId(matchingInTransitForModal.id)
                      }
                    />
                    <span>Atualizar Registo Existente (Evitar Duplicados)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="transitTarget"
                      checked={transitTargetExistingId === "new"}
                      onChange={() => setTransitTargetExistingId("new")}
                    />
                    <span>Criar um novo registo separado</span>
                  </label>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-semibold">Destino / Categoria</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTransitModalType("lote")}
                  className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 cursor-pointer ${
                    transitModalType === "lote"
                      ? "bg-amber-600 text-white border-amber-600"
                      : subSurface
                  }`}
                >
                  <Truck size={18} />
                  <span>Novo Lote em Trânsito</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTransitModalType("dispositivo")}
                  className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 cursor-pointer ${
                    transitModalType === "dispositivo"
                      ? "bg-amber-600 text-white border-amber-600"
                      : subSurface
                  }`}
                >
                  <Smartphone size={18} />
                  <span>Novo Dispositivo em Trânsito</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Previsão de Chegada (opcional)
              </label>
              <input
                type="date"
                value={transitModalDate}
                onChange={(e) => setTransitModalDate(e.target.value)}
                className={`w-full px-3.5 py-2 rounded-xl border text-sm outline-none ${inputSurface}`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTransitModalSource(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${subSurface}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmRegisterTransit}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {isSaving && <Loader2 size={14} className="animate-spin" />}
                <span>Confirmar Registo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM UNMARK TRANSIT MODAL */}
      {confirmUnmarkTransit && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmUnmarkTransit(null)}
        >
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-xl ${cardSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold">Desmarcar Trânsito?</h3>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              O artigo{" "}
              <strong className={isDark ? "text-white" : "text-slate-900"}>
                {confirmUnmarkTransit.productName}
              </strong>{" "}
              será removido da lista de trânsito e garantido uma única vez no Histórico (sem
              duplicações).
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmUnmarkTransit(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${subSurface}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleUnmarkTransit(confirmUnmarkTransit)}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE MODAL */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-xl ${cardSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-rose-500">Eliminar Registo?</h3>
            <p className={`text-xs ${mutedText}`}>
              Tem a certeza que deseja eliminar permanentemente{" "}
              <strong className={isDark ? "text-white" : "text-slate-900"}>
                {confirmDelete.name}
              </strong>
              ?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${subSurface}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleExecuteDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Sim, Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ACCOUNT PROMPT / LOGIN MODAL */}
      <CalculatorAccountModal
        isOpen={accountModalOpen}
        initialMode={accountModalInitialMode}
        promptReason={accountModalReason}
        theme={theme}
        user={user}
        calcAccessStatus={calcAccessStatus}
        profileName={profileName}
        onClose={() => setAccountModalOpen(false)}
        onRefreshAccess={onRefreshAccess}
        onSignOut={() => signOut(auth)}
        onAuthenticatedActive={() => {
          showToast("Sessão ativa! Já pode guardar os seus cálculos e arquivos.");
        }}
      />

      {/* Quiet Footer with Bottom Corner Return to Valida C */}
      <footer
        className={`border-t py-5 ${
          isDark ? "border-slate-800 bg-slate-950" : "border-slate-200 bg-slate-50"
        }`}
      >
        <div
          className={`max-w-7xl mx-auto px-3 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs ${mutedText}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>Calculadora &amp; Gestão de Custos</span>
            <span aria-hidden="true">·</span>
            <span>Uso gratuito para calcular · Conta necessária para guardar</span>
          </div>

          {onBackToValidaHome && (
            <button
              type="button"
              onClick={onBackToValidaHome}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? "bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800"
                  : "bg-white border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              <ArrowLeft size={14} />
              <span>Voltar à Página Inicial do Valida C</span>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
