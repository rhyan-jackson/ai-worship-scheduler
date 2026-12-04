import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";

export const queryKeys = {
  bootstrap: ["bootstrap"] as const,
  schedule: (id: number) => ["schedule", id] as const,
  period: (id: number) => ["period", id] as const,
  members: ["members"] as const,
  templates: ["templates"] as const,
  roles: ["roles"] as const,
  publications: ["publications"] as const,
  unavailabilities: ["unavailabilities"] as const,
  backups: ["backups"] as const,
  warnings: ["template-warnings"] as const,
};

export function useBootstrap() {
  return useQuery({ queryKey: queryKeys.bootstrap, queryFn: api.bootstrap, staleTime: 15_000 });
}

export function useSchedule(periodId: number | null) {
  return useQuery({
    queryKey: queryKeys.schedule(periodId ?? 0),
    queryFn: () => api.schedule(periodId as number),
    enabled: Boolean(periodId),
  });
}

export function usePublications() {
  return useQuery({ queryKey: queryKeys.publications, queryFn: api.publications });
}

export function useUnavailabilities() {
  return useQuery({ queryKey: queryKeys.unavailabilities, queryFn: () => api.unavailabilities() });
}
