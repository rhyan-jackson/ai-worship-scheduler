import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type PeriodContextValue = {
  periodId: number | null;
  setPeriodId: (id: number | null) => void;
};

const PeriodContext = createContext<PeriodContextValue | null>(null);
const STORAGE_KEY = "escala:period";

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [periodId, setPeriodIdState] = useState<number | null>(() => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? Number(raw) : null;
  });

  const setPeriodId = (id: number | null) => {
    setPeriodIdState(id);
    if (id) window.localStorage.setItem(STORAGE_KEY, String(id));
    else window.localStorage.removeItem(STORAGE_KEY);
  };

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && Number(stored) !== periodId) {
      setPeriodIdState(Number(stored));
    }
  }, [periodId]);

  const value = useMemo(() => ({ periodId, setPeriodId }), [periodId]);
  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function usePeriod() {
  const context = useContext(PeriodContext);
  if (!context) throw new Error("usePeriod precisa do PeriodProvider");
  return context;
}
