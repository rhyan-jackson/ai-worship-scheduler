import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type PeriodMode = "prepare" | "edit";

type PeriodContextValue = {
  periodId: number | null;
  mode: PeriodMode | null;
  openPeriod: (id: number, mode: PeriodMode) => void;
  closePeriod: () => void;
};

const PeriodContext = createContext<PeriodContextValue | null>(null);
const STORAGE_KEY = "escala:period";

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ periodId: number | null; mode: PeriodMode | null }>(() => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const id = raw ? Number(raw) : null;
    return { periodId: id, mode: id ? "prepare" : null };
  });

  const openPeriod = useCallback((id: number, mode: PeriodMode) => {
    setState({ periodId: id, mode });
    if (mode === "prepare") window.localStorage.setItem(STORAGE_KEY, String(id));
    else window.localStorage.removeItem(STORAGE_KEY);
  }, []);

  const closePeriod = useCallback(() => {
    setState({ periodId: null, mode: null });
    window.localStorage.removeItem(STORAGE_KEY);
  }, []);

  const value = useMemo(
    () => ({ ...state, openPeriod, closePeriod }),
    [state, openPeriod, closePeriod],
  );
  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function usePeriod() {
  const context = useContext(PeriodContext);
  if (!context) throw new Error("usePeriod precisa do PeriodProvider");
  return context;
}
