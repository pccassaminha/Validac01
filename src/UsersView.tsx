import React, { useState, useEffect, useMemo } from "react";
import {
  User,
  ShieldAlert,
  CheckCircle,
  XCircle,
  Trash2,
  Shield,
  ArrowLeft,
  Loader2,
  Info,
  Plus,
  X,
  Calculator,
  Clock,
  Search,
  Lock,
  Unlock,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { auth, db, handleFirestoreError, OperationType, firebaseConfig } from "./firebase";
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  deleteDoc,
  setDoc,
  onSnapshot,
  query,
  limit,
  serverTimestamp,
} from "firebase/firestore";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword, updateProfile } from "firebase/auth";

interface UsersViewProps {
  onBack: () => void;
  currentUserEmail: string | null;
}

interface CalcBuyerRow {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  planNote: string;
  status: "pending" | "active" | "blocked" | "suspended";
  createdAt?: any;
}

export default function UsersView({ onBack, currentUserEmail }: UsersViewProps) {
  const [activeSection, setActiveSection] = useState<"calculator" | "staff">("calculator");

  // Valida C Staff Users state
  const [users, setUsers] = useState<any[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(true);
  const [staffError, setStaffError] = useState("");
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [isCreatingStaff, setIsCreatingStaff] = useState(false);
  const [createStaffError, setCreateStaffError] = useState("");

  // Calculator Buyer Accounts state
  const [calcProfiles, setCalcProfiles] = useState<CalcBuyerRow[]>([]);
  const [isLoadingCalc, setIsLoadingCalc] = useState(true);
  const [calcFilter, setCalcFilter] = useState<"all" | "pending" | "active" | "blocked">("all");
  const [calcSearch, setCalcSearch] = useState("");
  const [busyCalcId, setBusyCalcId] = useState<string | null>(null);
  const [showCalcModal, setShowCalcModal] = useState(false);
  const [newCalcName, setNewCalcName] = useState("");
  const [newCalcEmail, setNewCalcEmail] = useState("");
  const [newCalcPhone, setNewCalcPhone] = useState("");
  const [newCalcPassword, setNewCalcPassword] = useState("");
  const [isCreatingCalc, setIsCreatingCalc] = useState(false);
  const [createCalcError, setCreateCalcError] = useState("");
  const [confirmDeleteCalc, setConfirmDeleteCalc] = useState<CalcBuyerRow | null>(null);

  const normalizedEmail = currentUserEmail?.toLowerCase() || "";
  const isSuperAdmin =
    normalizedEmail === "exportacoes.extras@gmail.com" ||
    normalizedEmail === "grupocassaminha@gmail.com" ||
    normalizedEmail === "grupocasssaminha@gmail.com";

  useEffect(() => {
    if (!isSuperAdmin) return;
    loadUsers();

    setIsLoadingCalc(true);
    const q = query(collection(db, "calculatorProfiles"), limit(300));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CalcBuyerRow[] = snap.docs.map((d) => {
          const data = d.data() as any;
          const rawStatus = data.status;
          const normalizedStatus: CalcBuyerRow["status"] =
            rawStatus === "active"
              ? "active"
              : rawStatus === "blocked" || rawStatus === "suspended"
                ? rawStatus
                : "pending";
          return {
            id: d.id,
            uid: data.uid || d.id,
            name: data.name || "",
            email: data.email || "",
            phone: data.phone || "",
            planNote: data.planNote || "",
            status: normalizedStatus,
            createdAt: data.createdAt,
          };
        });
        list.sort((a, b) => {
          // Put pending accounts first for quick admin review, then newest
          if (a.status === "pending" && b.status !== "pending") return -1;
          if (a.status !== "pending" && b.status === "pending") return 1;
          const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return tb - ta;
        });
        setCalcProfiles(list);
        setIsLoadingCalc(false);
      },
      (err) => {
        setIsLoadingCalc(false);
        handleFirestoreError(err, OperationType.LIST, "calculatorProfiles");
      }
    );

    return () => unsub();
  }, [isSuperAdmin]);

  const loadUsers = async () => {
    setIsLoadingStaff(true);
    setStaffError("");
    try {
      const q = collection(db, "users");
      const querySnapshot = await getDocs(q);
      const userList = querySnapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      setUsers(userList);
    } catch (err: any) {
      console.error("Error fetching users:", err);
      setStaffError("Erro ao aceder aos utilizadores. O utilizador poderá não ter permissões.");
    } finally {
      setIsLoadingStaff(false);
    }
  };

  const updateUserStatus = async (userId: string, newStatus: string) => {
    try {
      await updateDoc(doc(db, "users", userId), {
        status: newStatus,
      });
      setUsers(users.map((u) => (u.id === userId ? { ...u, status: newStatus } : u)));
    } catch (err) {
      console.error("Error updating user:", err);
      handleFirestoreError(err, OperationType.UPDATE, "users");
    }
  };

  const deleteStaffUser = async (userId: string) => {
    if (!window.confirm("Tem certeza que deseja apagar este utilizador? Esta ação não pode ser desfeita.")) return;
    try {
      await deleteDoc(doc(db, "users", userId));
      setUsers(users.filter((u) => u.id !== userId));
    } catch (err) {
      console.error("Error deleting user:", err);
      handleFirestoreError(err, OperationType.DELETE, "users");
    }
  };

  const handleCreateStaffUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName || !newUserEmail || newUserPassword.length < 6) {
      setCreateStaffError("Preencha os campos obrigatórios e a palavra-passe (mín 6 caracteres).");
      return;
    }
    setIsCreatingStaff(true);
    setCreateStaffError("");
    let secondaryApp: ReturnType<typeof initializeApp> | null = null;

    try {
      const secondaryAppName = "SecondaryApp-" + Date.now();
      secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
      const secondaryAuth = getAuth(secondaryApp);

      const userCredential = await createUserWithEmailAndPassword(
        secondaryAuth,
        newUserEmail,
        newUserPassword
      );
      await updateProfile(userCredential.user, { displayName: newUserName });
      const newUid = userCredential.user.uid;
      await secondaryAuth.signOut();

      await setDoc(doc(db, "users", newUid), {
        name: newUserName,
        email: newUserEmail,
        status: "approved",
        createdAt: serverTimestamp(),
      });

      setUsers([
        ...users,
        { id: newUid, name: newUserName, email: newUserEmail, status: "approved" },
      ]);
      setShowStaffModal(false);
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
    } catch (err: any) {
      console.error("Error creating user:", err);
      setCreateStaffError(
        "Erro ao criar utilizador. O email já pode estar em uso ou a senha é muito fraca."
      );
    } finally {
      if (secondaryApp) {
        try {
          await deleteApp(secondaryApp);
        } catch {
          // ignore cleanup
        }
      }
      setIsCreatingStaff(false);
    }
  };

  // Calculator account actions
  const updateCalcProfileStatus = async (
    profileId: string,
    nextStatus: "active" | "blocked"
  ) => {
    setBusyCalcId(profileId);
    try {
      await updateDoc(doc(db, "calculatorProfiles", profileId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `calculatorProfiles/${profileId}`);
    } finally {
      setBusyCalcId(null);
    }
  };

  const handleExecuteDeleteCalcProfile = async () => {
    if (!confirmDeleteCalc) return;
    setBusyCalcId(confirmDeleteCalc.id);
    try {
      await deleteDoc(doc(db, "calculatorProfiles", confirmDeleteCalc.id));
      setConfirmDeleteCalc(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `calculatorProfiles/${confirmDeleteCalc.id}`
      );
    } finally {
      setBusyCalcId(null);
    }
  };

  const handleCreateCalcUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newCalcName.trim().slice(0, 100);
    const trimmedEmail = newCalcEmail.trim().toLowerCase().slice(0, 120);
    const trimmedPhone = newCalcPhone.trim().slice(0, 40);
    if (!trimmedName || !trimmedEmail || newCalcPassword.length < 6) {
      setCreateCalcError(
        "Preencha nome, email válido e palavra-passe com pelo menos 6 caracteres."
      );
      return;
    }

    setIsCreatingCalc(true);
    setCreateCalcError("");
    let secondaryApp: ReturnType<typeof initializeApp> | null = null;

    try {
      secondaryApp = initializeApp(firebaseConfig, "CalcUserMgmt-" + Date.now());
      const secondaryAuth = getAuth(secondaryApp);
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        trimmedEmail,
        newCalcPassword
      );
      await updateProfile(cred.user, { displayName: trimmedName });
      const uid = cred.user.uid;
      await secondaryAuth.signOut();

      await setDoc(doc(db, "calculatorProfiles", uid), {
        uid,
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        planNote: "Licença Vitalícia · Calculadora",
        status: "active",
        createdByUid: auth.currentUser?.uid || uid,
        createdByEmail: (auth.currentUser?.email || trimmedEmail).slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setShowCalcModal(false);
      setNewCalcName("");
      setNewCalcEmail("");
      setNewCalcPhone("");
      setNewCalcPassword("");
    } catch (err: any) {
      if (err?.code === "auth/email-already-in-use") {
        setCreateCalcError("Este email já possui conta criada na plataforma.");
      } else {
        setCreateCalcError(
          err?.message || "Não foi possível criar a conta da Calculadora."
        );
      }
    } finally {
      if (secondaryApp) {
        try {
          await deleteApp(secondaryApp);
        } catch {
          // ignore
        }
      }
      setIsCreatingCalc(false);
    }
  };

  const calcCounts = useMemo(() => {
    const pending = calcProfiles.filter((p) => p.status === "pending").length;
    const active = calcProfiles.filter((p) => p.status === "active").length;
    const blocked = calcProfiles.filter(
      (p) => p.status === "blocked" || p.status === "suspended"
    ).length;
    return { total: calcProfiles.length, pending, active, blocked };
  }, [calcProfiles]);

  const filteredCalcProfiles = useMemo(() => {
    const q = calcSearch.trim().toLowerCase();
    return calcProfiles.filter((p) => {
      if (calcFilter === "pending" && p.status !== "pending") return false;
      if (calcFilter === "active" && p.status !== "active") return false;
      if (
        calcFilter === "blocked" &&
        p.status !== "blocked" &&
        p.status !== "suspended"
      )
        return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
      );
    });
  }, [calcProfiles, calcFilter, calcSearch]);

  if (!isSuperAdmin) {
    return (
      <div className="w-full h-[60vh] flex flex-col items-center justify-center p-6 text-center">
        <ShieldAlert size={64} className="text-red-500 mb-4" />
        <h1 className="text-2xl font-bold text-slate-800 mb-2">Acesso Negado</h1>
        <p className="text-slate-600 mb-6">
          Apenas o super administrador (Grupo Cassaminha) pode aceder a esta página.
        </p>
        <button
          onClick={onBack}
          className="bg-indigo-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-indigo-700"
        >
          Voltar
        </button>
      </div>
    );
  }

  return (
    <main className="w-full max-w-[1400px] mx-auto px-4 py-10 flex-grow">
      <div className="mb-6 block">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-indigo-600 font-medium mb-4 transition-colors cursor-pointer"
        >
          <ArrowLeft size={16} /> Voltar
        </button>

        <div className="flex justify-between items-center flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
              <Shield size={32} className="text-indigo-600" />
              Gestão de Utilizadores
            </h1>
            <p className="text-slate-500 mt-1">
              Aprove, bloqueie ou desbloqueie contas da Calculadora e gestores do Valida C.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {activeSection === "calculator" ? (
              <button
                onClick={() => setShowCalcModal(true)}
                className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 rounded-xl font-bold shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Plus size={18} /> Nova Conta Calculadora
              </button>
            ) : (
              <button
                onClick={() => setShowStaffModal(true)}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl font-bold shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Plus size={18} /> Novo Gestor Valida C
              </button>
            )}
          </div>
        </div>

        {/* Section Tabs */}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveSection("calculator")}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeSection === "calculator"
                ? "bg-violet-600 text-white shadow-sm"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Calculator size={16} />
            <span>Contas da Calculadora</span>
            <span className="font-mono text-xs opacity-90">({calcCounts.total})</span>
            {calcCounts.pending > 0 && (
              <span className="ml-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-slate-950">
                {calcCounts.pending} pendente{calcCounts.pending > 1 ? "s" : ""}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("staff")}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeSection === "staff"
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <User size={16} />
            <span>Gestores Valida C</span>
            <span className="font-mono text-xs opacity-90">({users.length})</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: CALCULATOR ACCOUNTS (APPROVE / BLOCK / UNBLOCK) */}
      {activeSection === "calculator" && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70">
            <div className="relative flex-1 max-w-md">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={calcSearch}
                onChange={(e) => setCalcSearch(e.target.value)}
                placeholder="Pesquisar conta por nome, email ou telefone..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-violet-500"
              />
            </div>

            <div className="inline-flex p-1 rounded-xl bg-slate-200/70 border border-slate-200 text-xs font-semibold">
              {(
                [
                  { id: "all", label: `Todos (${calcCounts.total})` },
                  { id: "pending", label: `Pendentes (${calcCounts.pending})` },
                  { id: "active", label: `Aprovados (${calcCounts.active})` },
                  { id: "blocked", label: `Bloqueados (${calcCounts.blocked})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCalcFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    calcFilter === tab.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {isLoadingCalc ? (
            <div className="p-12 text-center text-slate-500 flex flex-col items-center">
              <Loader2 className="animate-spin mb-4 text-violet-600" size={32} />
              <p>A carregar contas da Calculadora...</p>
            </div>
          ) : filteredCalcProfiles.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              <Info className="mx-auto mb-3 text-slate-400" size={32} />
              <h3 className="font-bold text-lg text-slate-700 mb-1">
                Nenhuma conta encontrada
              </h3>
              <p className="text-sm">
                As contas criadas na página inicial da Calculadora aparecem aqui para aprovação.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs uppercase tracking-wider">
                    <th className="font-semibold py-3.5 px-5">Nome / Contacto</th>
                    <th className="font-semibold py-3.5 px-5">Email (Login)</th>
                    <th className="font-semibold py-3.5 px-5">Estado Atual</th>
                    <th className="font-semibold py-3.5 px-5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCalcProfiles.map((profile) => {
                    const isBusy = busyCalcId === profile.id;
                    const isBlocked =
                      profile.status === "blocked" || profile.status === "suspended";
                    return (
                      <tr key={profile.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-4 px-5">
                          <div className="text-sm font-semibold text-slate-900">
                            {profile.name || "Sem Nome"}
                          </div>
                          {(profile.phone || profile.planNote) && (
                            <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                              {profile.phone && (
                                <span className="font-mono">{profile.phone}</span>
                              )}
                              {profile.phone && profile.planNote && (
                                <span aria-hidden="true">·</span>
                              )}
                              {profile.planNote && <span>{profile.planNote}</span>}
                            </div>
                          )}
                        </td>

                        <td className="py-4 px-5 text-sm font-mono text-slate-600">
                          {profile.email}
                        </td>

                        <td className="py-4 px-5">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${
                              profile.status === "active"
                                ? "text-emerald-700"
                                : isBlocked
                                  ? "text-rose-600"
                                  : "text-amber-600"
                            }`}
                          >
                            {profile.status === "active" && <CheckCircle size={14} />}
                            {profile.status === "pending" && <Clock size={14} />}
                            {isBlocked && <XCircle size={14} />}
                            <span>
                              {profile.status === "active"
                                ? "Aprovado"
                                : isBlocked
                                  ? "Bloqueado"
                                  : "Pendente"}
                            </span>
                          </span>
                        </td>

                        <td className="py-4 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {profile.status !== "active" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  updateCalcProfileStatus(profile.id, "active")
                                }
                                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-lg transition border border-emerald-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                <Unlock size={13} />
                                <span>{isBlocked ? "Desbloquear" : "Aprovar"}</span>
                              </button>
                            )}

                            {!isBlocked && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  updateCalcProfileStatus(profile.id, "blocked")
                                }
                                className="px-3 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold rounded-lg transition border border-orange-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                <Lock size={13} />
                                <span>Bloquear</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteCalc(profile)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                              title="Excluir conta"
                            >
                              <Trash2 size={16} />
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
        </div>
      )}

      {/* SECTION 2: VALIDA C ADMIN STAFF USERS */}
      {activeSection === "staff" && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          {isLoadingStaff ? (
            <div className="p-12 text-center text-slate-500 flex flex-col items-center">
              <Loader2 className="animate-spin mb-4" size={32} />
              <p>A carregar gestores Valida C...</p>
            </div>
          ) : staffError ? (
            <div className="p-8 text-center text-red-600 bg-red-50">
              <ShieldAlert className="mx-auto mb-3" size={32} />
              <p className="font-medium">{staffError}</p>
            </div>
          ) : users.length === 0 ? (
            <div className="p-12 text-center text-slate-500 border-t border-slate-200 bg-slate-50">
              <Info className="mx-auto mb-3 text-slate-400" size={32} />
              <h3 className="font-bold text-lg text-slate-700 mb-1">
                Nenhum utilizador encontrado
              </h3>
              <p>Nenhuma conta foi registada na plataforma ainda.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-sm">
                    <th className="font-semibold py-4 px-6">Nome</th>
                    <th className="font-semibold py-4 px-6">Email</th>
                    <th className="font-semibold py-4 px-6">Estado Atual</th>
                    <th className="font-semibold py-4 px-6 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-4 px-6 text-sm font-semibold text-slate-900">
                        {user.name || "Sem Nome"}
                      </td>
                      <td className="py-4 px-6 text-sm text-slate-500">
                        {user.email || "N/A"}
                      </td>
                      <td className="py-4 px-6">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                            user.status === "approved"
                              ? "text-emerald-700"
                              : user.status === "blocked"
                                ? "text-red-600"
                                : "text-amber-600"
                          }`}
                        >
                          {user.status === "approved" && <CheckCircle size={13} />}
                          {user.status === "pending" && <Info size={13} />}
                          {user.status === "blocked" && <XCircle size={13} />}
                          {user.status === "approved"
                            ? "Aprovado"
                            : user.status === "blocked"
                              ? "Bloqueado"
                              : "Pendente"}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right space-x-2">
                        {user.status !== "approved" && (
                          <button
                            onClick={() => updateUserStatus(user.id, "approved")}
                            className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-lg transition border border-emerald-200 cursor-pointer"
                          >
                            Aprovar
                          </button>
                        )}
                        {user.status !== "blocked" && (
                          <button
                            onClick={() => updateUserStatus(user.id, "blocked")}
                            className="px-3 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold rounded-lg transition border border-orange-200 cursor-pointer"
                          >
                            Bloquear
                          </button>
                        )}
                        <button
                          onClick={() => deleteStaffUser(user.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                          title="Excluir"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Criar Conta Calculadora */}
      <AnimatePresence>
        {showCalcModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="flex justify-between items-center p-5 border-b border-slate-100 bg-slate-50">
                <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                  <Calculator size={20} className="text-violet-600" />
                  Criar Conta da Calculadora
                </h3>
                <button
                  onClick={() => setShowCalcModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-200 transition"
                  disabled={isCreatingCalc}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 overflow-y-auto">
                {createCalcError && (
                  <div className="mb-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg border border-red-100 font-medium">
                    {createCalcError}
                  </div>
                )}
                <form id="createCalcUserForm" onSubmit={handleCreateCalcUser} className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      Nome completo <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={newCalcName}
                      onChange={(e) => setNewCalcName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-violet-500 rounded-xl px-4 py-2.5 outline-none transition"
                      placeholder="Ex.: João Manuel"
                      required
                      disabled={isCreatingCalc}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      WhatsApp / Telefone
                    </label>
                    <input
                      type="text"
                      value={newCalcPhone}
                      onChange={(e) => setNewCalcPhone(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-violet-500 rounded-xl px-4 py-2.5 outline-none transition"
                      placeholder="923 000 000"
                      disabled={isCreatingCalc}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      Email <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="email"
                      value={newCalcEmail}
                      onChange={(e) => setNewCalcEmail(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-violet-500 rounded-xl px-4 py-2.5 outline-none transition"
                      placeholder="comprador@exemplo.com"
                      required
                      disabled={isCreatingCalc}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      Palavra-passe (Mínimo 6) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="password"
                      value={newCalcPassword}
                      onChange={(e) => setNewCalcPassword(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-violet-500 rounded-xl px-4 py-2.5 outline-none transition"
                      placeholder="••••••••"
                      required
                      minLength={6}
                      disabled={isCreatingCalc}
                    />
                    <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1">
                      <Info size={12} /> Esta conta é aprovada apenas para a Calculadora (sem acesso ao painel admin).
                    </p>
                  </div>
                </form>
              </div>

              <div className="p-5 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCalcModal(false)}
                  className="px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition"
                  disabled={isCreatingCalc}
                >
                  Cancelar
                </button>
                <button
                  form="createCalcUserForm"
                  type="submit"
                  className="px-5 py-2.5 text-sm font-bold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition shadow-sm disabled:opacity-70 flex items-center gap-2"
                  disabled={isCreatingCalc}
                >
                  {isCreatingCalc ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Plus size={16} />
                  )}
                  {isCreatingCalc ? "A Criar..." : "Criar e Aprovar"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Confirmar Exclusão Conta Calculadora */}
      {confirmDeleteCalc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Remover Conta da Calculadora?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              O perfil de <strong>{confirmDeleteCalc.name}</strong> ({confirmDeleteCalc.email}) perderá imediatamente o acesso à Calculadora.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCalc(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyCalcId === confirmDeleteCalc.id}
                onClick={handleExecuteDeleteCalcProfile}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Remover Conta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Criar Gestor Valida C */}
      <AnimatePresence>
        {showStaffModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="flex justify-between items-center p-5 border-b border-slate-100 bg-slate-50">
                <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                  <User size={20} className="text-indigo-600" />
                  Criar Gestor de Conta
                </h3>
                <button
                  onClick={() => setShowStaffModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-200 transition"
                  disabled={isCreatingStaff}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 overflow-y-auto">
                {createStaffError && (
                  <div className="mb-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg border border-red-100 font-medium">
                    {createStaffError}
                  </div>
                )}
                <form id="createUserForm" onSubmit={handleCreateStaffUser} className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      Nome de Exibição <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 outline-none transition"
                      placeholder="Ex: Ana Silva"
                      required
                      disabled={isCreatingStaff}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      Email <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="email"
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 outline-none transition"
                      placeholder="ana.silva@exemplo.com"
                      required
                      disabled={isCreatingStaff}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      Palavra-passe (Mínimo 6) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="password"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 outline-none transition"
                      placeholder="••••••••"
                      required
                      minLength={6}
                      disabled={isCreatingStaff}
                    />
                    <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1">
                      <Info size={12} /> A nova conta será aprovada automaticamente.
                    </p>
                  </div>
                </form>
              </div>

              <div className="p-5 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowStaffModal(false)}
                  className="px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition"
                  disabled={isCreatingStaff}
                >
                  Cancelar
                </button>
                <button
                  form="createUserForm"
                  type="submit"
                  className="px-5 py-2.5 text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition shadow-sm disabled:opacity-70 disabled:cursor-not-allowed flex items-center gap-2"
                  disabled={isCreatingStaff}
                >
                  {isCreatingStaff ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Plus size={16} />
                  )}
                  {isCreatingStaff ? "A Criar Utilizador..." : "Criar e Aprovar"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </main>
  );
}
