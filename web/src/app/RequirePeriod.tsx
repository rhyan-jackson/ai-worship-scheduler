import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { usePeriod } from "./period-context";
import { useBootstrap } from "./queries";

export function RequirePeriod({ children }: { children: ReactNode }) {
  const { data: bootstrap, isLoading } = useBootstrap();
  const { periodId } = usePeriod();

  if (isLoading) return null;
  if (!bootstrap?.periods.length) return <Navigate to="/periodo" replace />;
  if (periodId === null) return null;
  return <>{children}</>;
}
