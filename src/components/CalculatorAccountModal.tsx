import React, { useState, useEffect } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import {
  X,
  Lock,
  Mail,
  User,
  Phone,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { auth, db } from "../firebase";

export type CalcAccessStatus =
  | "active"
  | "pending"
  | "blocked"
  | "unauthorized"
  | null;

interface CalculatorAccountModalProps {
  isOpen: boolean;
  initialMode?: "login" | "register";
  promptReason?: string | null;
  theme: "light" | "dark";
  user: FirebaseUser | null;
  calcAccessStatus: CalcAccessStatus;
  profileName?: string;
  onClose: () => void;
  onRefreshAccess?: () => Promise<void> | void;
  onSignOut?: () => Promise<void> | void;
  onAuthenticatedActive?: () => void;
}

export const CalculatorAccountModal: React.FC<CalculatorAccountModalProps> = ({
  isOpen,
  initialMode = "register",
  promptReason,
  theme,
  user,
  calcAccessStatus,
  profileName,
  onClose,
  onRefreshAccess,
  onSignOut,
  onAuthenticatedActive,
}) => {
  const [mode, setMode] = useState<"login" | "register" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
      setInfoMessage(null);
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (isOpen && user && calcAccessStatus === "active") {
      onAuthenticatedActive?.();
      onClose();
    }
  }, [isOpen, user, calcAccessStatus, onAuthenticatedActive, onClose]);

  if (!isOpen) return null;

  const isDark = theme === "dark";
  const cardSurface = isDark
    ? "bg-slate-900 border-slate-800 text-slate-100"
    : "bg-white border-slate-200 text-slate-900";
  const subSurface = isDark
    ? "bg-slate-950 border-slate-800"
    : "bg-slate-50 border-slate-200";
  const inputSurface = isDark
    ? "bg-slate-950 border-slate-800 text-white placeholder:text-slate-500 focus:border-violet-500"
    : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-violet-500";
  const mutedText = isDark ? "text-slate-400" : "text-slate-600";

  const mapAuthError = (err: any): string => {
    const code = err?.code || "";
    if (
      code === "auth/invalid-credential" ||
      code === "auth/wrong-password" ||
      code === "auth/user-not-found"
    ) {
      return "Email ou palavra-passe incorretos.";
    }
    if (code === "auth/email-already-in-use") {
      return "Já existe uma conta registada com este email. Entre na aba Entrar.";
    }
    if (code === "auth/weak-password") {
      return "A palavra-passe deve ter pelo menos 6 caracteres.";
    }
    if (code === "auth/invalid-email") {
      return "Introduza um endereço de email válido.";
    }
    if (code === "auth/too-many-requests") {
      return "Demasiadas tentativas seguidas. Aguarde alguns instantes e tente novamente.";
    }
    return err?.message || "Não foi possível concluir a autenticação.";
  };

  const ensurePendingCalculatorProfile = async (
    uid: string,
    userName: string,
    userEmail: string,
    userPhone: string
  ) => {
    const profileRef = doc(db, "calculatorProfiles", uid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid,
        name: (userName || userEmail.split("@")[0] || "Utilizador").slice(0, 100),
        email: userEmail.toLowerCase().slice(0, 120),
        phone: userPhone.trim().slice(0, 40),
        planNote: "Auto-registo · Calculadora",
        status: "pending",
        createdByUid: uid,
        createdByEmail: userEmail.toLowerCase().slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError("Introduza o seu email.");
      return;
    }

    if (mode === "reset") {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfoMessage(
          "Enviámos um link de redefinição de palavra-passe para o seu email."
        );
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password || password.length < 6) {
      setError("A palavra-passe deve ter pelo menos 6 caracteres.");
      return;
    }

    if (mode === "register" && !name.trim()) {
      setError("Introduza o seu nome completo para criar a conta.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        if (onRefreshAccess) {
          await onRefreshAccess();
        }
      } else {
        const cred = await createUserWithEmailAndPassword(
          auth,
          trimmedEmail,
          password
        );
        const trimmedName = name.trim().slice(0, 100);
        await updateProfile(cred.user, { displayName: trimmedName });
        await ensurePendingCalculatorProfile(
          cred.user.uid,
          trimmedName,
          trimmedEmail,
          phone
        );
        if (onRefreshAccess) {
          await onRefreshAccess();
        }
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAccessForCurrentUser = async () => {
    const current = auth.currentUser;
    if (!current) return;
    setRefreshing(true);
    setError(null);
    try {
      await ensurePendingCalculatorProfile(
        current.uid,
        current.displayName || profileName || current.email?.split("@")[0] || "Utilizador",
        current.email || "",
        ""
      );
      if (onRefreshAccess) {
        await onRefreshAccess();
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefreshCheck = async () => {
    if (!onRefreshAccess) return;
    setRefreshing(true);
    try {
      await onRefreshAccess();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSwitchAccount = async () => {
    if (!onSignOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
      setError(null);
      setInfoMessage(null);
      setPassword("");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-5 my-auto ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight">
              {user && calcAccessStatus === "pending"
                ? "Conta Aguardando Aprovação"
                : user && calcAccessStatus === "blocked"
                  ? "Acesso Bloqueado"
                  : user && calcAccessStatus === "unauthorized"
                    ? "Ativar Perfil para Guardar"
                    : mode === "login"
                      ? "Entrar na sua Conta"
                      : mode === "register"
                        ? "Criar Conta para Guardar"
                        : "Recuperar Palavra-passe"}
            </h2>
            <p className={`text-xs mt-1 leading-relaxed ${mutedText}`}>
              {promptReason ||
                "A simulação na calculadora é gratuita. Para guardar cálculos, registar lotes ou salvar arquivos PDF, é necessário ter uma conta aprovada."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${subSurface}`}
            aria-label="Fechar janela"
          >
            <X size={16} />
          </button>
        </div>

        {/* Authenticated but pending approval */}
        {user && calcAccessStatus === "pending" && (
          <div className="space-y-4">
            <div className={`p-4 rounded-xl border space-y-2 ${subSurface}`}>
              <div className="flex items-center gap-2 text-amber-500 font-semibold text-sm">
                <Clock size={17} />
                <span>Pedido enviado ao administrador</span>
              </div>
              <p className={`text-xs leading-relaxed ${mutedText}`}>
                A conta{" "}
                <strong className={isDark ? "text-white" : "text-slate-900"}>
                  {profileName || user.displayName || user.email}
                </strong>{" "}
                está pendente. Assim que o administrador aprovar no Valida C, poderá guardar todos os seus cálculos e ficheiros.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              {onRefreshAccess && (
                <button
                  type="button"
                  onClick={handleRefreshCheck}
                  disabled={refreshing}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
                  <span>{refreshing ? "A verificar..." : "Verificar Aprovação"}</span>
                </button>
              )}
              {onSignOut && (
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  disabled={signingOut}
                  className={`py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${subSurface}`}
                >
                  <LogOut size={14} />
                  <span>Trocar Conta</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold cursor-pointer ${subSurface}`}
            >
              Continuar na Calculadora Gratuita
            </button>
          </div>
        )}

        {/* Authenticated but blocked */}
        {user && calcAccessStatus === "blocked" && (
          <div className="space-y-4">
            <div className={`p-4 rounded-xl border space-y-2 ${subSurface}`}>
              <div className="flex items-center gap-2 text-rose-500 font-semibold text-sm">
                <AlertCircle size={17} />
                <span>Conta bloqueada</span>
              </div>
              <p className={`text-xs leading-relaxed ${mutedText}`}>
                A conta <strong>{user.email}</strong> encontra-se bloqueada pelo administrador para guardar registos. Pode continuar a simular gratuitamente ou trocar de conta.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {onSignOut && (
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  disabled={signingOut}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut size={14} />
                  <span>Sair / Trocar de Conta</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold cursor-pointer ${subSurface}`}
              >
                Continuar na Calculadora Gratuita
              </button>
            </div>
          </div>
        )}

        {/* Authenticated without calculator profile yet */}
        {user && calcAccessStatus === "unauthorized" && (
          <div className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-medium flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            <div className={`p-4 rounded-xl border space-y-2 ${subSurface}`}>
              <div className="flex items-center gap-2 text-violet-500 font-semibold text-sm">
                <Lock size={17} />
                <span>Conta sem perfil na Calculadora</span>
              </div>
              <p className={`text-xs leading-relaxed ${mutedText}`}>
                Está autenticado como <strong>{user.email}</strong>, mas esta conta ainda não solicitou acesso para guardar cálculos.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRequestAccessForCurrentUser}
                disabled={refreshing}
                className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {refreshing ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
                <span>Solicitar Aprovação para esta Conta</span>
              </button>
              {onSignOut && (
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  disabled={signingOut}
                  className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${subSurface}`}
                >
                  <LogOut size={14} />
                  <span>Trocar de Conta</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold cursor-pointer ${subSurface}`}
              >
                Continuar na Calculadora Gratuita
              </button>
            </div>
          </div>
        )}

        {/* Guest (not logged in) */}
        {!user && (
          <>
            {mode !== "reset" && (
              <div
                className={`grid grid-cols-2 p-1 rounded-xl border ${subSurface}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    mode === "register"
                      ? isDark
                        ? "bg-violet-600 text-white"
                        : "bg-white text-slate-900 shadow-xs"
                      : mutedText
                  }`}
                >
                  Criar Conta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    mode === "login"
                      ? isDark
                        ? "bg-violet-600 text-white"
                        : "bg-white text-slate-900 shadow-xs"
                      : mutedText
                  }`}
                >
                  Entrar
                </button>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-medium flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {infoMessage && (
              <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-medium flex items-start gap-2">
                <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                <span>{infoMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "register" && (
                <>
                  <div>
                    <label
                      htmlFor="modal-calc-name"
                      className="block text-xs font-semibold mb-1"
                    >
                      Nome completo
                    </label>
                    <div className="relative">
                      <User
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        id="modal-calc-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="O seu nome ou nome da loja"
                        required
                        maxLength={100}
                        className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="modal-calc-phone"
                      className="block text-xs font-semibold mb-1"
                    >
                      WhatsApp / Telefone{" "}
                      <span className={mutedText}>(opcional)</span>
                    </label>
                    <div className="relative">
                      <Phone
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        id="modal-calc-phone"
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="923 000 000"
                        maxLength={40}
                        className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="modal-calc-email"
                  className="block text-xs font-semibold mb-1"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="modal-calc-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.email@exemplo.com"
                    required
                    autoComplete="email"
                    className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                  />
                </div>
              </div>

              {mode !== "reset" && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="modal-calc-password"
                      className="text-xs font-semibold"
                    >
                      Palavra-passe
                    </label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("reset");
                          setError(null);
                          setInfoMessage(null);
                        }}
                        className="text-xs font-semibold text-violet-500 hover:text-violet-400 cursor-pointer"
                      >
                        Esqueceu a senha?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="modal-calc-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={6}
                      autoComplete={
                        mode === "register" ? "new-password" : "current-password"
                      }
                      className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300 cursor-pointer"
                      aria-label={
                        showPassword
                          ? "Ocultar palavra-passe"
                          : "Mostrar palavra-passe"
                      }
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>A processar...</span>
                  </>
                ) : (
                  <>
                    <span>
                      {mode === "register"
                        ? "Criar Conta e Solicitar Acesso"
                        : mode === "login"
                          ? "Entrar na Conta"
                          : "Enviar Link de Recuperação"}
                    </span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>

              {mode === "reset" && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`w-full py-2 rounded-xl text-xs font-semibold cursor-pointer ${mutedText}`}
                >
                  Voltar para o login
                </button>
              )}
            </form>

            <div className="pt-2 border-t border-slate-500/15 space-y-2.5">
              <div className={`flex items-start gap-2 text-xs ${mutedText}`}>
                <ShieldCheck
                  size={15}
                  className="text-emerald-500 shrink-0 mt-0.5"
                />
                <p className="leading-relaxed">
                  Os valores que digitou na calculadora permanecem intactos enquanto cria ou entra na sua conta.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className={`w-full py-2 px-4 rounded-xl border text-xs font-semibold cursor-pointer ${subSurface}`}
              >
                Continuar a Calcular Sem Conta
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
