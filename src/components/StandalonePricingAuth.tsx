import React, { useState, useEffect } from "react";
import {
  Calculator,
  Lock,
  Mail,
  User,
  Eye,
  EyeOff,
  Loader2,
  Sun,
  Moon,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { auth, db } from "../firebase";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

interface StandalonePricingAuthProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  blockedMessage?: string | null;
}

export const StandalonePricingAuth: React.FC<StandalonePricingAuthProps> = ({
  theme,
  onToggleTheme,
  blockedMessage,
}) => {
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(blockedMessage || null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (blockedMessage) {
      setError(blockedMessage);
    }
  }, [blockedMessage]);

  const isDark = theme === "dark";

  const ensureUserDoc = async (uid: string, userName: string, userEmail: string) => {
    try {
      const ref = doc(db, "users", uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          name: (userName || userEmail.split("@")[0] || "Utilizador").slice(0, 100),
          email: userEmail.slice(0, 100),
          status: "pending",
          createdAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal if user doc already exists or offline
    }
  };

  const mapAuthError = (err: any): string => {
    const code = err?.code || "";
    if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
      return "Email ou palavra-passe incorretos.";
    }
    if (code === "auth/email-already-in-use") {
      return "Já existe uma conta registada com este email.";
    }
    if (code === "auth/weak-password") {
      return "A palavra-passe deve ter pelo menos 6 caracteres.";
    }
    if (code === "auth/invalid-email") {
      return "Introduza um endereço de email válido.";
    }
    if (code === "auth/popup-closed-by-user") {
      return "Autenticação cancelada antes da conclusão.";
    }
    if (code === "auth/too-many-requests") {
      return "Demasiadas tentativas seguidas. Aguarde alguns instantes e tente novamente.";
    }
    return err?.message || "Não foi possível concluir a autenticação.";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Introduza o seu email.");
      return;
    }

    if (mode === "reset") {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfoMessage("Enviámos um link de recuperação para o seu email.");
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
      setError("Introduza o seu nome para criar a conta.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await ensureUserDoc(cred.user.uid, name.trim(), trimmedEmail);
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setInfoMessage(null);
    setGoogleLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      if (cred.user) {
        await ensureUserDoc(
          cred.user.uid,
          cred.user.displayName || "Utilizador",
          cred.user.email || ""
        );
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      className={`min-h-screen font-calc-sans transition-colors duration-200 flex flex-col justify-center items-center px-4 py-8 ${
        isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
    >
      {/* Top right theme switcher */}
      <div className="fixed top-4 right-4 z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
            isDark
              ? "bg-slate-900 border-slate-800 text-amber-300 hover:bg-slate-800"
              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100 shadow-xs"
          }`}
          title={isDark ? "Mudar para modo claro" : "Mudar para modo escuro"}
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      <div className="w-full max-w-md">
        {/* App Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-violet-600 text-white shadow-lg shadow-violet-600/25 mb-4">
            <Calculator size={28} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Calculadora &amp; Gestão de Custos
          </h1>
          <p className={`text-sm mt-1.5 ${isDark ? "text-slate-400" : "text-slate-600"}`}>
            Precificação em Kz, qualificação de produtos e controlo de mercadorias em trânsito.
          </p>
        </div>

        {/* Auth Card */}
        <div
          className={`rounded-2xl border p-6 sm:p-7 ${
            isDark
              ? "bg-slate-900 border-slate-800"
              : "bg-white border-slate-200 shadow-sm"
          }`}
        >
          {/* Mode Tabs */}
          {mode !== "reset" && (
            <div
              className={`grid grid-cols-2 p-1 rounded-xl mb-5 border ${
                isDark ? "bg-slate-950 border-slate-800" : "bg-slate-100 border-slate-200"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
                  mode === "login"
                    ? isDark
                      ? "bg-violet-600 text-white"
                      : "bg-white text-slate-900 shadow-xs"
                    : isDark
                      ? "text-slate-400 hover:text-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
                  mode === "register"
                    ? isDark
                      ? "bg-violet-600 text-white"
                      : "bg-white text-slate-900 shadow-xs"
                    : isDark
                      ? "text-slate-400 hover:text-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Criar Conta
              </button>
            </div>
          )}

          {mode === "reset" && (
            <div className="mb-5">
              <h2 className="text-lg font-bold">Recuperar Palavra-passe</h2>
              <p className={`text-xs mt-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                Introduza o email da sua conta para receber o link de redefinição.
              </p>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-medium flex items-start gap-2">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMessage && (
            <div className="mb-4 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-medium flex items-start gap-2">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                  Nome completo
                </label>
                <div className="relative">
                  <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="O seu nome"
                    className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${
                      isDark
                        ? "bg-slate-950 border-slate-800 text-white focus:border-violet-500"
                        : "bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-violet-500"
                    }`}
                  />
                </div>
              </div>
            )}

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                Email
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="exemplo@email.com"
                  required
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${
                    isDark
                      ? "bg-slate-950 border-slate-800 text-white focus:border-violet-500"
                      : "bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-violet-500"
                  }`}
                />
              </div>
            </div>

            {mode !== "reset" && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`text-xs font-semibold ${isDark ? "text-slate-300" : "text-slate-700"}`}>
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
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm outline-none transition ${
                      isDark
                        ? "bg-slate-950 border-slate-800 text-white focus:border-violet-500"
                        : "bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-violet-500"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300 cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-md shadow-violet-600/20"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>A processar...</span>
                </>
              ) : (
                <>
                  <span>
                    {mode === "login"
                      ? "Entrar na Calculadora"
                      : mode === "register"
                        ? "Criar Conta e Aceder"
                        : "Enviar Link de Recuperação"}
                  </span>
                  <ArrowRight size={16} />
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
                className={`w-full py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  isDark ? "text-slate-400 hover:text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Voltar para o login
              </button>
            )}
          </form>

          {mode !== "reset" && (
            <>
              <div className="my-5 flex items-center gap-3">
                <div className={`flex-1 h-px ${isDark ? "bg-slate-800" : "bg-slate-200"}`} />
                <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  ou
                </span>
                <div className={`flex-1 h-px ${isDark ? "bg-slate-800" : "bg-slate-200"}`} />
              </div>

              <button
                type="button"
                disabled={loading || googleLoading}
                onClick={handleGoogleLogin}
                className={`w-full py-2.5 px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2.5 transition cursor-pointer ${
                  isDark
                    ? "bg-slate-950 border-slate-800 text-slate-100 hover:bg-slate-800"
                    : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                }`}
              >
                {googleLoading ? (
                  <Loader2 size={16} className="animate-spin text-violet-500" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                )}
                <span>Continuar com Google</span>
              </button>
            </>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-500">
          <ShieldCheck size={14} className="text-emerald-500" />
          <span>Dados privados sincronizados na nuvem por utilizador</span>
        </div>
      </div>
    </div>
  );
};
