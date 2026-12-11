import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CommercialMembership } from "@/types/crm";

type CompanyContextValue = {
  memberships: CommercialMembership[];
  current: CommercialMembership;
  setCurrentCompanyId: (id: string) => void;
};

const STORAGE_KEY = "lion-crm-company";
const CompanyContext = createContext<CompanyContextValue | null>(null);

/** Empresa ativa no CRM. Só é montado quando há pelo menos uma associação comercial. */
export function CompanyProvider({ memberships, children }: { memberships: CommercialMembership[]; children: ReactNode }) {
  const [currentId, setCurrentId] = useState<string>(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    return memberships.some((m) => m.company_id === saved) ? saved! : memberships[0].company_id;
  });

  useEffect(() => {
    if (!memberships.some((m) => m.company_id === currentId)) setCurrentId(memberships[0].company_id);
  }, [memberships, currentId]);

  const value = useMemo<CompanyContextValue>(() => ({
    memberships,
    current: memberships.find((m) => m.company_id === currentId) ?? memberships[0],
    setCurrentCompanyId: (id) => {
      setCurrentId(id);
      try { localStorage.setItem(STORAGE_KEY, id); } catch { /* armazenamento indisponível */ }
    },
  }), [memberships, currentId]);

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function useCompany() {
  const ctx = useContext(CompanyContext);
  if (!ctx) throw new Error("useCompany precisa estar dentro de CompanyProvider");
  return ctx;
}
