import React, { useState, useEffect, useRef } from "react";
import {
  Calculator,
  Lock,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  Sun,
  Moon,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  LogOut,
  TrendingUp,
  Layers,
  Truck,
  FileSpreadsheet,
} from "lucide-react";
import { auth } from "../firebase";
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from "firebase/auth";
import heroWorkspaceImg from "../assets/images/hero_calculator_workspace_1797007300562.jpg";

interface StandalonePricingAuthProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  blockedMessage?: string | null;
  signedInEmail?: string | null;
  onSignOut?: () => Promise<void> | void;
}

export const StandalonePricingAuth: React.FC<StandalonePricingAuthProps> = ({
  theme,
  onToggleTheme,
  blockedMessage,
  signedInEmail,
  onSignOut,
}) => {
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(blockedMessage || null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setError(blockedMessage || null);
  }, [blockedMessage]);

  const isDark = theme === "dark";

  const focusLoginCard = () => {
    setMode("login");
    emailInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      emailInputRef.current?.focus();
    }, 350);
  };

  const mapAuthError = (err: any): string => {
    const code = err?.code || "";
    if (
      code === "auth/invalid-credential" ||
      code === "auth/wrong-password" ||
      code === "auth/user-not-found"
    ) {
      return "Email ou palavra-passe incorretos. Verifique os dados enviados pelo administrador.";
    }
    if (code === "auth/invalid-email") {
      return "Introduza um endereço de email válido.";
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
      setError("Introduza o seu email de acesso.");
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

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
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

  const cardSurface = isDark
    ? "bg-slate-900 border-slate-800"
    : "bg-white border-slate-200 shadow-xs";
  const inputSurface = isDark
    ? "bg-slate-950 border-slate-800 text-white placeholder:text-slate-500 focus:border-violet-500"
    : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-violet-500";
  const mutedText = isDark ? "text-slate-400" : "text-slate-600";
  const subtleBorder = isDark ? "border-slate-800" : "border-slate-200";

  return (
    <div
      className={`min-h-screen font-calc-sans transition-colors duration-200 flex flex-col ${
        isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className={`border-b ${subtleBorder} ${isDark ? "bg-slate-950/95" : "bg-white/95"} sticky top-0 z-30 backdrop-blur-md`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#inicio"
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
              <Calculator size={17} />
            </span>
            <span>CalculaC</span>
          </a>

          {/* Zone 2: Concise Navigation Links */}
          <nav
            className={`hidden md:flex items-center gap-6 text-sm font-medium ${mutedText}`}
          >
            <a
              href="#recursos"
              className="hover:text-violet-500 transition-colors whitespace-nowrap shrink-0"
            >
              Recursos
            </a>
            <a
              href="#como-funciona"
              className="hover:text-violet-500 transition-colors whitespace-nowrap shrink-0"
            >
              Como Funciona
            </a>
            <a
              href="#privacidade"
              className="hover:text-violet-500 transition-colors whitespace-nowrap shrink-0"
            >
              Privacidade
            </a>
            <button
              type="button"
              onClick={focusLoginCard}
              className="hover:text-violet-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Acesso
            </button>
          </nav>

          {/* Zone 3: Theme + Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                isDark
                  ? "bg-slate-900 border-slate-800 text-amber-300 hover:bg-slate-800"
                  : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
              title={isDark ? "Mudar para modo claro" : "Mudar para modo escuro"}
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button
              type="button"
              onClick={focusLoginCard}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Entrar
            </button>
          </div>
        </div>
      </header>

      <main id="inicio" className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 sm:pt-12 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left 7 Cols: Welcome Presentation & Product Visual */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className={`flex flex-wrap items-center gap-2 text-xs font-medium ${mutedText}`}>
                  <span>Gestão de Custos</span>
                  <span aria-hidden="true">·</span>
                  <span>Moeda: Kwanza (Kz)</span>
                  <span aria-hidden="true">·</span>
                  <span>Perfis Individuais</span>
                </div>

                <h1
                  className="font-bold tracking-tight leading-[1.08] max-w-2xl"
                  style={{
                    fontSize: "clamp(2rem, 3.6vw, 3.25rem)",
                    textWrap: "balance",
                  }}
                >
                  Seja bem-vindo à sua Calculadora de Custos e Lucro Real.
                </h1>

                <p className={`text-base sm:text-lg leading-relaxed max-w-2xl ${mutedText}`}>
                  Estruture o preço de venda ideal em Kwanzas calculando compra, frete,
                  taxas, marketing e entrega. Cada conta mantém o seu próprio histórico,
                  produtos qualificados e controlo de mercadorias em trânsito.
                </p>
              </div>

              {/* Hero Product Showcase Image */}
              <div
                className={`relative rounded-2xl border overflow-hidden aspect-[16/9] ${subtleBorder} ${
                  isDark ? "bg-slate-900" : "bg-slate-200"
                }`}
              >
                {!heroImgFailed ? (
                  <img
                    src={heroWorkspaceImg}
                    alt="Painel de análise financeira de custos, margem líquida e controlo de mercadorias"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-900 via-slate-800 to-violet-950 text-white">
                    <TrendingUp size={36} className="text-violet-400 mb-3" />
                    <p className="text-base font-bold">Precificação &amp; Controlo de Lotes</p>
                    <p className="text-xs text-slate-300 mt-1 max-w-sm">
                      Calcule margens, ROI e acompanhe remessas numa conta pessoal protegida.
                    </p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent pointer-events-none" />
                <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3 text-white">
                  <div>
                    <p className="text-xs text-slate-300">Resumo de operação</p>
                    <p className="text-sm sm:text-base font-semibold">
                      Cálculo unitário, qualificação de catálogo e remessas num só lugar
                    </p>
                  </div>
                  <span className="font-calc-mono text-xs font-semibold text-emerald-300">
                    Kz · ROI · Margem Líquida
                  </span>
                </div>
              </div>
            </div>

            {/* Right 5 Cols: Restricted Login Card */}
            <div className="lg:col-span-5 flex flex-col justify-center">
              <div className={`rounded-2xl border p-6 sm:p-8 ${cardSurface}`}>
                <div className="mb-6">
                  <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-violet-600 text-white mb-4">
                    <Lock size={20} />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                    {mode === "login" ? "Entrar na sua Conta" : "Recuperar Palavra-passe"}
                  </h2>
                  <p className={`text-sm mt-1.5 leading-relaxed ${mutedText}`}>
                    {mode === "login"
                      ? "Introduza o email e a palavra-passe fornecidos pelo administrador para aceder ao seu espaço privado."
                      : "Introduza o email da sua conta para receber o link de redefinição."}
                  </p>
                </div>

                {error && (
                  <div className="mb-5 p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-medium space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={16} className="shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{error}</span>
                    </div>
                    {signedInEmail && onSignOut && (
                      <div className="pt-2 border-t border-rose-500/20 flex items-center justify-between gap-2">
                        <span className="truncate opacity-90 font-mono text-[11px]">
                          {signedInEmail}
                        </span>
                        <button
                          type="button"
                          onClick={handleSwitchAccount}
                          disabled={signingOut}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <LogOut size={12} />
                          <span>{signingOut ? "A sair..." : "Trocar Conta"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {infoMessage && (
                  <div className="mb-5 p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-medium flex items-start gap-2">
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                    <span>{infoMessage}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="calc-login-email"
                      className={`block text-xs font-semibold mb-1.5 ${
                        isDark ? "text-slate-300" : "text-slate-700"
                      }`}
                    >
                      Email de Acesso
                    </label>
                    <div className="relative">
                      <Mail
                        size={16}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        ref={emailInputRef}
                        id="calc-login-email"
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

                  {mode === "login" && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="calc-login-password"
                          className={`text-xs font-semibold ${
                            isDark ? "text-slate-300" : "text-slate-700"
                          }`}
                        >
                          Palavra-passe
                        </label>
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
                      </div>
                      <div className="relative">
                        <Lock
                          size={16}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          id="calc-login-password"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          required
                          autoComplete="current-password"
                          className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm outline-none transition ${inputSurface}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300 cursor-pointer"
                          aria-label={showPassword ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-sm whitespace-nowrap"
                  >
                    {loading ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>A verificar credenciais...</span>
                      </>
                    ) : (
                      <>
                        <span>
                          {mode === "login"
                            ? "Entrar na Calculadora"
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
                      className={`w-full py-2 rounded-xl text-xs font-semibold cursor-pointer ${mutedText}`}
                    >
                      Voltar para o login
                    </button>
                  )}
                </form>

                <div className={`mt-6 pt-5 border-t ${subtleBorder} flex items-start gap-2.5 text-xs ${mutedText}`}>
                  <ShieldCheck size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Acesso exclusivo para utilizadores autorizados. Cada conta dispõe de base de dados isolada para guardar os seus produtos sem mistura com outros utilizadores.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Bento Grid */}
        <section
          id="recursos"
          className={`border-t ${subtleBorder} ${isDark ? "bg-slate-900/40" : "bg-white"}`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-10">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Tudo o que precisa para precificar e proteger a sua margem
              </h2>
              <p className={`text-sm sm:text-base ${mutedText}`}>
                Ferramentas desenhadas para importadores, lojas online e equipas comerciais em Angola.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Featured Wide Card */}
              <div className={`md:col-span-2 rounded-2xl border p-6 sm:p-7 space-y-5 ${cardSurface}`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold">01. Simulação Completa em Kwanzas</h3>
                    <p className={`text-sm max-w-xl leading-relaxed ${mutedText}`}>
                      Calcule por preço unitário ou valor total do lote. Inclua frete, taxas alfandegárias, marketing (por unidade ou campanha) e taxa de entrega para saber exatamente quanto lucra por venda.
                    </p>
                  </div>
                  <Calculator size={20} className="text-violet-500 shrink-0" />
                </div>

                <div className={`grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t ${subtleBorder}`}>
                  <div>
                    <p className={`text-xs ${mutedText}`}>Custo Base Unitário</p>
                    <p className="font-calc-mono text-sm sm:text-base font-bold mt-0.5">
                      4 850 Kz
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedText}`}>Preço de Venda</p>
                    <p className="font-calc-mono text-sm sm:text-base font-bold text-violet-500 mt-0.5">
                      14 500 Kz
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedText}`}>Lucro Líquido / Un.</p>
                    <p className="font-calc-mono text-sm sm:text-base font-bold text-emerald-500 mt-0.5">
                      6 650 Kz
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedText}`}>Margem &amp; ROI</p>
                    <p className="font-calc-mono text-sm sm:text-base font-bold mt-0.5">
                      45,8% / 137%
                    </p>
                  </div>
                </div>
              </div>

              {/* Card 2 */}
              <div className={`rounded-2xl border p-6 space-y-3 ${cardSurface}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold">02. Histórico &amp; Qualificados</h3>
                  <Layers size={19} className="text-emerald-500 shrink-0" />
                </div>
                <p className={`text-sm leading-relaxed ${mutedText}`}>
                  Guarde as simulações no seu Histórico, aprove os produtos vencedores na aba Qualificados ou arquive testes antigos sem perder os números.
                </p>
              </div>

              {/* Card 3 */}
              <div className={`rounded-2xl border p-6 space-y-3 ${cardSurface}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold">03. Lotes &amp; Dispositivos em Trânsito</h3>
                  <Truck size={19} className="text-violet-500 shrink-0" />
                </div>
                <p className={`text-sm leading-relaxed ${mutedText}`}>
                  Acompanhe mercadorias e equipamentos a caminho de Angola com datas previstas, prevenção contra duplicação e registo de chegada.
                </p>
              </div>

              {/* Card 4 Wide */}
              <div className={`md:col-span-2 rounded-2xl border p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6 ${cardSurface}`}>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold">04. Fichas Técnicas em PDF e Relatórios CSV</h3>
                  <p className={`text-sm max-w-xl leading-relaxed ${mutedText}`}>
                    Exporte fichas detalhadas de cada produto ou listas consolidadas de histórico, qualificados e remessas em trânsito num clique.
                  </p>
                </div>
                <FileSpreadsheet size={24} className="text-violet-500 shrink-0" />
              </div>
            </div>
          </div>
        </section>

        {/* How It Works & Data Privacy */}
        <section id="como-funciona" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div id="privacidade" className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2">
              <p className="font-calc-mono text-xs font-semibold text-violet-500">Passo 01</p>
              <h3 className="text-base font-bold">Credenciais Individuais</h3>
              <p className={`text-sm leading-relaxed ${mutedText}`}>
                Após a compra, recebe um email de acesso e uma palavra-passe pessoal configurados pelo administrador.
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-calc-mono text-xs font-semibold text-violet-500">Passo 02</p>
              <h3 className="text-base font-bold">Histórico 100% Isolado</h3>
              <p className={`text-sm leading-relaxed ${mutedText}`}>
                Todos os seus produtos, margens, qualificados e lotes em trânsito ficam ligados apenas à sua conta. Nenhum outro utilizador vê os seus dados.
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-calc-mono text-xs font-semibold text-violet-500">Passo 03</p>
              <h3 className="text-base font-bold">Acesso em Qualquer Dispositivo</h3>
              <p className={`text-sm leading-relaxed ${mutedText}`}>
                Inicie sessão no computador ou telemóvel sempre que precisar de simular novas compras ou atualizar a chegada dos seus lotes.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className={`border-t ${subtleBorder} py-6`}>
        <div className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs ${mutedText}`}>
          <span>Calculadora &amp; Gestão de Custos · Precificação em Kz</span>
          <span>Contas privadas isoladas por utilizador</span>
        </div>
      </footer>
    </div>
  );
};
