import React, { useState, useEffect, useMemo } from "react";
import {
  KeyRound,
  UserPlus,
  Mail,
  Lock,
  Phone,
  User,
  Copy,
  Check,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Pencil,
  Send,
  RefreshCw,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  MessageCircle,
  ExternalLink,
  Clock,
} from "lucide-react";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db, firebaseConfig, handleFirestoreError, OperationType } from "../firebase";

export interface CalculatorBuyerProfile {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  planNote: string;
  status: "pending" | "active" | "blocked" | "suspended";
  createdByUid: string;
  createdByEmail: string;
  createdAt?: any;
  updatedAt?: any;
}

interface CalculatorCredentialsViewProps {
  isDark: boolean;
  currentUser: FirebaseUser | null;
}

function generateReadablePassword(): string {
  const prefixes = ["Valida", "Calcula", "Lucro", "Margem", "Acesso"];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}@${digits}`;
}

function formatDatePt(ts: any): string {
  if (!ts) return "Agora";
  try {
    const d = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("pt-AO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export const CalculatorCredentialsView: React.FC<CalculatorCredentialsViewProps> = ({
  isDark,
  currentUser,
}) => {
  const [profiles, setProfiles] = useState<CalculatorBuyerProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Create form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [planNote, setPlanNote] = useState("Licença Vitalícia · Calculadora");
  const [password, setPassword] = useState(() => generateReadablePassword());
  const [showPassword, setShowPassword] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Last created credentials banner (shown once so admin can copy/send)
  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    email: string;
    password: string;
    phone: string;
  } | null>(null);
  const [copiedLastBanner, setCopiedLastBanner] = useState(false);

  // Search & filter
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "active" | "blocked">("all");

  // Action feedback & modals
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState<CalculatorBuyerProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPlanNote, setEditPlanNote] = useState("");
  const [confirmDeleteProfile, setConfirmDeleteProfile] =
    useState<CalculatorBuyerProfile | null>(null);

  const shareUrl = `${window.location.origin}/?calculadora0`;

  const showToastMessage = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Listen to calculatorProfiles
  useEffect(() => {
    setIsLoading(true);
    const q = query(collection(db, "calculatorProfiles"), limit(300));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CalculatorBuyerProfile[] = snap.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            uid: data.uid || d.id,
            name: data.name || "",
            email: data.email || "",
            phone: data.phone || "",
            planNote: data.planNote || "",
            status:
              data.status === "active"
                ? "active"
                : data.status === "blocked" || data.status === "suspended"
                  ? data.status
                  : "pending",
            createdByUid: data.createdByUid || "",
            createdByEmail: data.createdByEmail || "",
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        list.sort((a, b) => {
          if (a.status === "pending" && b.status !== "pending") return -1;
          if (a.status !== "pending" && b.status === "pending") return 1;
          const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return tb - ta;
        });
        setProfiles(list);
        setIsLoading(false);
      },
      (err) => {
        setIsLoading(false);
        handleFirestoreError(err, OperationType.LIST, "calculatorProfiles");
      }
    );
    return () => unsub();
  }, []);

  const counts = useMemo(() => {
    const pending = profiles.filter((p) => p.status === "pending").length;
    const active = profiles.filter((p) => p.status === "active").length;
    const blocked = profiles.filter(
      (p) => p.status === "blocked" || p.status === "suspended"
    ).length;
    return { total: profiles.length, pending, active, blocked };
  }, [profiles]);

  const filteredProfiles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return profiles.filter((p) => {
      if (statusFilter === "pending" && p.status !== "pending") return false;
      if (statusFilter === "active" && p.status !== "active") return false;
      if (
        statusFilter === "blocked" &&
        p.status !== "blocked" &&
        p.status !== "suspended"
      )
        return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.planNote.toLowerCase().includes(q)
      );
    });
  }, [profiles, searchTerm, statusFilter]);

  const buildWelcomeMessage = (
    buyerName: string,
    buyerEmail: string,
    buyerPassword?: string
  ) => {
    if (buyerPassword) {
      return `Olá ${buyerName}! O seu acesso pessoal à Calculadora & Gestão de Custos está ativo.\n\nAceda aqui: ${shareUrl}\nEmail: ${buyerEmail}\nPalavra-passe: ${buyerPassword}\n\nOs seus cálculos, histórico e lotes em trânsito ficam guardados na sua conta privada.`;
    }
    return `Olá ${buyerName}! Aceda à sua conta pessoal na Calculadora & Gestão de Custos:\n\nLink: ${shareUrl}\nEmail: ${buyerEmail}`;
  };

  const copyText = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    }
  };

  const handleCreateBuyer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const trimmedName = name.trim().slice(0, 100);
    const trimmedEmail = email.trim().toLowerCase().slice(0, 120);
    const trimmedPhone = phone.trim().slice(0, 40);
    const trimmedNote = planNote.trim().slice(0, 120);

    if (!trimmedName) {
      setCreateError("Informe o nome do comprador.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setCreateError("Informe um email válido.");
      return;
    }
    if (!password || password.length < 6) {
      setCreateError("A palavra-passe deve ter pelo menos 6 caracteres.");
      return;
    }
    if (!currentUser) {
      setCreateError("Sessão de administrador não detetada.");
      return;
    }

    setIsCreating(true);
    let secondaryApp: ReturnType<typeof initializeApp> | null = null;

    try {
      const appName = `CalcBuyerProvision-${Date.now()}`;
      secondaryApp = initializeApp(firebaseConfig, appName);
      const secondaryAuth = getAuth(secondaryApp);

      const userCred = await createUserWithEmailAndPassword(
        secondaryAuth,
        trimmedEmail,
        password
      );
      await updateProfile(userCred.user, { displayName: trimmedName });
      const buyerUid = userCred.user.uid;
      await secondaryAuth.signOut();

      await setDoc(doc(db, "calculatorProfiles", buyerUid), {
        uid: buyerUid,
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        planNote: trimmedNote,
        status: "active",
        createdByUid: currentUser.uid,
        createdByEmail: (currentUser.email || "").slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setCreatedCredentials({
        name: trimmedName,
        email: trimmedEmail,
        password,
        phone: trimmedPhone,
      });
      setCopiedLastBanner(false);

      // Reset form with fresh generated password
      setName("");
      setEmail("");
      setPhone("");
      setPassword(generateReadablePassword());
      showToastMessage("Credenciais criadas e perfil ativado!");
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/email-already-in-use") {
        setCreateError(
          "Este email já está registado na autenticação. Utilize outro email para criar uma nova credencial."
        );
      } else if (code === "auth/invalid-email") {
        setCreateError("O endereço de email introduzido não é válido.");
      } else if (code === "auth/weak-password") {
        setCreateError("A palavra-passe é demasiado fraca (mínimo 6 caracteres).");
      } else {
        setCreateError(err?.message || "Erro ao criar credencial de comprador.");
      }
    } finally {
      if (secondaryApp) {
        try {
          await deleteApp(secondaryApp);
        } catch {
          // ignore cleanup errors
        }
      }
      setIsCreating(false);
    }
  };

  const handleSetStatus = async (
    profile: CalculatorBuyerProfile,
    nextStatus: "active" | "blocked"
  ) => {
    setBusyId(profile.id);
    try {
      await updateDoc(doc(db, "calculatorProfiles", profile.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showToastMessage(
        nextStatus === "active"
          ? `Acesso de ${profile.name} aprovado!`
          : `Acesso de ${profile.name} bloqueado.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `calculatorProfiles/${profile.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSendPasswordReset = async (profile: CalculatorBuyerProfile) => {
    setBusyId(profile.id);
    try {
      await sendPasswordResetEmail(auth, profile.email);
      showToastMessage(`Email de redefinição enviado para ${profile.email}.`);
    } catch (err: any) {
      showToastMessage(
        err?.message || "Não foi possível enviar o email de redefinição."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    const trimmedName = editName.trim().slice(0, 100);
    if (!trimmedName) return;
    setBusyId(editingProfile.id);
    try {
      await updateDoc(doc(db, "calculatorProfiles", editingProfile.id), {
        name: trimmedName,
        phone: editPhone.trim().slice(0, 40),
        planNote: editPlanNote.trim().slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      setEditingProfile(null);
      showToastMessage("Perfil atualizado.");
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `calculatorProfiles/${editingProfile.id}`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleExecuteDelete = async () => {
    if (!confirmDeleteProfile) return;
    setBusyId(confirmDeleteProfile.id);
    try {
      await deleteDoc(doc(db, "calculatorProfiles", confirmDeleteProfile.id));
      setConfirmDeleteProfile(null);
      showToastMessage("Acesso de comprador removido.");
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `calculatorProfiles/${confirmDeleteProfile.id}`
      );
    } finally {
      setBusyId(null);
    }
  };

  const cardSurface = isDark
    ? "bg-slate-900 border-slate-800 text-slate-100"
    : "bg-white border-slate-200 text-slate-900 shadow-xs";
  const inputSurface = isDark
    ? "bg-slate-950 border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-violet-500"
    : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-violet-500";
  const mutedText = isDark ? "text-slate-400" : "text-slate-500";

  const formatWhatsAppHref = (phoneStr: string, message: string) => {
    const digits = phoneStr.replace(/\D/g, "");
    const cleanPhone = digits.length === 9 ? `244${digits}` : digits;
    const encoded = encodeURIComponent(message);
    return cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white border border-slate-700 shadow-lg text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header & Summary Strip */}
      <div className={`rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2.5">
              <KeyRound size={22} className="text-violet-500 shrink-0" />
              <span>Credenciais de Compradores — Calculadora</span>
            </h2>
            <p className={`text-sm mt-1 ${mutedText}`}>
              Crie perfis exclusivos para clientes que adquiriram a calculadora. Cada conta tem login próprio e histórico 100% isolado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm shrink-0">
            <div className="flex items-center gap-2">
              <span className={mutedText}>Perfis:</span>
              <span className="font-mono tabular-nums font-bold">{counts.total}</span>
            </div>
            <span className={mutedText} aria-hidden="true">·</span>
            <div className="flex items-center gap-2">
              <span className="text-amber-500 font-medium">Pendentes:</span>
              <span className="font-mono tabular-nums font-bold text-amber-500">
                {counts.pending}
              </span>
            </div>
            <span className={mutedText} aria-hidden="true">·</span>
            <div className="flex items-center gap-2">
              <span className="text-emerald-500 font-medium">Aprovados:</span>
              <span className="font-mono tabular-nums font-bold text-emerald-500">
                {counts.active}
              </span>
            </div>
            <span className={mutedText} aria-hidden="true">·</span>
            <div className="flex items-center gap-2">
              <span className="text-rose-500 font-medium">Bloqueados:</span>
              <span className="font-mono tabular-nums font-bold text-rose-500">
                {counts.blocked}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Created Credentials Ready-to-Send Banner */}
      {createdCredentials && (
        <div
          className={`rounded-2xl border p-5 ${
            isDark
              ? "bg-emerald-950/30 border-emerald-500/40 text-slate-100"
              : "bg-emerald-50 border-emerald-200 text-slate-900"
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-sm">
                <CheckCircle2 size={17} />
                <span>Conta criada para {createdCredentials.name}</span>
              </div>
              <div className="text-xs sm:text-sm space-y-0.5 font-mono tabular-nums">
                <p>
                  <span className={mutedText}>Link:</span> {shareUrl}
                </p>
                <p>
                  <span className={mutedText}>Email:</span> {createdCredentials.email}
                </p>
                <p>
                  <span className={mutedText}>Senha:</span> {createdCredentials.password}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyText(
                    buildWelcomeMessage(
                      createdCredentials.name,
                      createdCredentials.email,
                      createdCredentials.password
                    )
                  );
                  if (ok) {
                    setCopiedLastBanner(true);
                    showToastMessage("Mensagem com login e senha copiada!");
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                {copiedLastBanner ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedLastBanner ? "Copiado!" : "Copiar Acesso Completo"}</span>
              </button>

              <a
                href={formatWhatsAppHref(
                  createdCredentials.phone,
                  buildWelcomeMessage(
                    createdCredentials.name,
                    createdCredentials.email,
                    createdCredentials.password
                  )
                )}
                target="_blank"
                rel="noopener noreferrer"
                className={`px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                  isDark
                    ? "bg-slate-900 border-slate-700 text-emerald-400 hover:bg-slate-800"
                    : "bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-100/60"
                }`}
              >
                <MessageCircle size={14} />
                <span>Enviar WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                className={`p-2 rounded-xl border transition cursor-pointer ${
                  isDark
                    ? "border-slate-800 text-slate-400 hover:text-white"
                    : "border-emerald-200 text-slate-500 hover:text-slate-900"
                }`}
                title="Fechar aviso"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Create Credential Form (Left 4 cols) + Buyers Directory (Right 8 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Create Buyer Profile */}
        <section className={`xl:col-span-4 rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-base font-bold flex items-center gap-2">
              <UserPlus size={18} className="text-violet-500" />
              <span>Criar Credencial de Comprador</span>
            </h3>
          </div>

          {createError && (
            <div className="mb-4 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-medium flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{createError}</span>
            </div>
          )}

          <form onSubmit={handleCreateBuyer} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">
                Nome do Comprador / Loja <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: António Manuel"
                  required
                  maxLength={100}
                  disabled={isCreating}
                  className={`w-full pl-9 pr-3 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Email de Acesso (Login) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="cliente@exemplo.com"
                  required
                  maxLength={120}
                  disabled={isCreating}
                  className={`w-full pl-9 pr-3 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold">
                  Palavra-passe Inicial <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setPassword(generateReadablePassword())}
                  className="text-xs font-semibold text-violet-500 hover:text-violet-400 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={12} />
                  <span>Gerar</span>
                </button>
              </div>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  required
                  minLength={6}
                  disabled={isCreating}
                  className={`w-full pl-9 pr-9 py-2.5 rounded-xl border text-sm font-mono outline-none transition ${inputSurface}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                WhatsApp / Telefone <span className={mutedText}>(opcional)</span>
              </label>
              <div className="relative">
                <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="923 000 000"
                  maxLength={40}
                  disabled={isCreating}
                  className={`w-full pl-9 pr-3 py-2.5 rounded-xl border text-sm font-mono outline-none transition ${inputSurface}`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Referência / Licença
              </label>
              <input
                type="text"
                value={planNote}
                onChange={(e) => setPlanNote(e.target.value)}
                placeholder="Ex.: Licença Vitalícia"
                maxLength={120}
                disabled={isCreating}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
              />
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
            >
              {isCreating ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>A criar perfil...</span>
                </>
              ) : (
                <>
                  <UserPlus size={16} />
                  <span>Criar Credencial e Ativar</span>
                </>
              )}
            </button>

            <p className={`text-[11px] leading-relaxed ${mutedText}`}>
              Esta conta dá acesso exclusivo à Calculadora (/?calculadora0), sem permissão para entrar no painel administrativo do Valida C.
            </p>
          </form>
        </section>

        {/* Right: Directory of Buyer Profiles */}
        <section className={`xl:col-span-8 rounded-2xl border overflow-hidden ${cardSurface}`}>
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Pesquisar comprador por nome, email ou telefone..."
                className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs sm:text-sm outline-none transition ${inputSurface}`}
              />
            </div>

            <div
              className={`inline-flex p-1 rounded-xl border text-xs font-semibold ${
                isDark ? "bg-slate-950 border-slate-800" : "bg-slate-100 border-slate-200"
              }`}
            >
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "pending", label: "Pendentes" },
                  { id: "active", label: "Aprovados" },
                  { id: "blocked", label: "Bloqueados" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    statusFilter === tab.id
                      ? isDark
                        ? "bg-slate-800 text-white"
                        : "bg-white text-slate-900 shadow-xs"
                      : mutedText
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="p-12 text-center flex flex-col items-center gap-3">
              <Loader2 size={28} className="animate-spin text-violet-500" />
              <p className={`text-sm ${mutedText}`}>A carregar perfis de compradores...</p>
            </div>
          ) : filteredProfiles.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <KeyRound size={32} className={`mx-auto ${mutedText}`} />
              <h4 className="text-sm font-bold">Nenhum perfil encontrado</h4>
              <p className={`text-xs max-w-sm mx-auto ${mutedText}`}>
                {profiles.length === 0
                  ? "Crie a primeira credencial de comprador no formulário ao lado para gerar um acesso individual."
                  : "Nenhum comprador corresponde aos filtros selecionados."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className={`border-b text-xs ${
                      isDark
                        ? "bg-slate-950/60 border-slate-800 text-slate-400"
                        : "bg-slate-50 border-slate-200 text-slate-500"
                    }`}
                  >
                    <th className="py-3 px-4 font-semibold">Comprador</th>
                    <th className="py-3 px-4 font-semibold">Login (Email)</th>
                    <th className="py-3 px-4 font-semibold">Estado</th>
                    <th className="py-3 px-4 font-semibold">Criado em</th>
                    <th className="py-3 px-4 font-semibold text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                  {filteredProfiles.map((profile) => {
                    const isBusy = busyId === profile.id;
                    const isCopied = copiedRowId === profile.id;
                    return (
                      <tr
                        key={profile.id}
                        className={
                          isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50/70"
                        }
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold">{profile.name}</div>
                          <div className={`text-[11px] flex items-center gap-1.5 mt-0.5 ${mutedText}`}>
                            {profile.planNote && <span>{profile.planNote}</span>}
                            {profile.planNote && profile.phone && (
                              <span aria-hidden="true">·</span>
                            )}
                            {profile.phone && (
                              <span className="font-mono tabular-nums">{profile.phone}</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 font-mono text-xs">
                          {profile.email}
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                              profile.status === "active"
                                ? "text-emerald-500"
                                : profile.status === "pending"
                                  ? "text-amber-500"
                                  : "text-rose-500"
                            }`}
                          >
                            {profile.status === "active" ? (
                              <ShieldCheck size={14} />
                            ) : profile.status === "pending" ? (
                              <Clock size={14} />
                            ) : (
                              <ShieldOff size={14} />
                            )}
                            <span>
                              {profile.status === "active"
                                ? "Aprovado"
                                : profile.status === "pending"
                                  ? "Pendente"
                                  : "Bloqueado"}
                            </span>
                          </span>
                        </td>

                        <td className={`py-3 px-4 text-xs tabular-nums ${mutedText}`}>
                          {formatDatePt(profile.createdAt)}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await copyText(
                                  buildWelcomeMessage(profile.name, profile.email)
                                );
                                if (ok) {
                                  setCopiedRowId(profile.id);
                                  setTimeout(() => setCopiedRowId(null), 2000);
                                  showToastMessage("Link e email copiados.");
                                }
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                                isDark
                                  ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                                  : "border-slate-200 text-slate-700 hover:bg-slate-100"
                              }`}
                              title="Copiar link e email de acesso"
                            >
                              {isCopied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                              <span>Link</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSendPasswordReset(profile)}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                                isDark
                                  ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                                  : "border-slate-200 text-slate-700 hover:bg-slate-100"
                              }`}
                              title="Enviar email para redefinir palavra-passe"
                            >
                              <Send size={13} />
                              <span className="hidden md:inline">Nova Senha</span>
                            </button>

                            {profile.status !== "active" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSetStatus(profile, "active")}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10 text-xs font-semibold transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                {profile.status === "blocked" || profile.status === "suspended"
                                  ? "Desbloquear"
                                  : "Aprovar"}
                              </button>
                            )}

                            {profile.status !== "blocked" && profile.status !== "suspended" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSetStatus(profile, "blocked")}
                                className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-amber-500 hover:bg-amber-500/10 text-xs font-semibold transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                Bloquear
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setEditingProfile(profile);
                                setEditName(profile.name);
                                setEditPhone(profile.phone);
                                setEditPlanNote(profile.planNote);
                              }}
                              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                isDark
                                  ? "border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800"
                                  : "border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                              }`}
                              title="Editar dados"
                            >
                              <Pencil size={14} />
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteProfile(profile)}
                              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                isDark
                                  ? "border-slate-800 text-rose-400 hover:bg-rose-500/10"
                                  : "border-slate-200 text-rose-600 hover:bg-rose-50"
                              }`}
                              title="Remover acesso"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div
            className={`px-4 py-3 border-t text-xs flex flex-wrap items-center justify-between gap-2 ${
              isDark
                ? "border-slate-800 bg-slate-950/40 text-slate-400"
                : "border-slate-200 bg-slate-50 text-slate-500"
            }`}
          >
            <span>
              Endereço oficial da calculadora:{" "}
              <strong className="font-mono text-violet-500">{shareUrl}</strong>
            </span>
            <a
              href="/?calculadora0"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-violet-500 hover:underline"
            >
              <span>Abrir em nova aba</span>
              <ExternalLink size={12} />
            </a>
          </div>
        </section>
      </div>

      {/* Edit Modal */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 ${cardSurface}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Editar Perfil de Comprador</h3>
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className={mutedText}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Nome</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  maxLength={100}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputSurface}`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">WhatsApp / Telefone</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  maxLength={40}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputSurface}`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Referência / Licença</label>
                <input
                  type="text"
                  value={editPlanNote}
                  onChange={(e) => setEditPlanNote(e.target.value)}
                  maxLength={120}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${inputSurface}`}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProfile(null)}
                  className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${cardSurface}`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingProfile.id}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Guardar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteProfile && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-6 space-y-4 ${cardSurface}`}>
            <h3 className="text-base font-bold">Remover Acesso de Comprador?</h3>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              O perfil de <strong>{confirmDeleteProfile.name}</strong> ({confirmDeleteProfile.email}) deixará de ter autorização para abrir a Calculadora.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProfile(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${cardSurface}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === confirmDeleteProfile.id}
                onClick={handleExecuteDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Remover Acesso
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
