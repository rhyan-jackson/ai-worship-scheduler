import { useEffect, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useBootstrap } from "./queries";
import { usePeriod } from "./period-context";

export function RequirePeriod({ children }: { children: ReactNode }) {
  const { periodId, openPeriod } = usePeriod();
  const { data: bootstrap, isLoading } = useBootstrap();
  const open = bootstrap?.periods.find((period) => period.status !== "published") ?? null;

  useEffect(() => {
    if (bootstrap && periodId === null && open) openPeriod(open.id, "prepare");
  }, [bootstrap, periodId, open, openPeriod]);

  if (isLoading) return null;
  if (periodId === null && open) return null;
  if (periodId === null) return <Navigate to="/periodo" replace />;
  return <>{children}</>;
}
