import type {
  Bootstrap,
  CsvPreview,
  Member,
  PeriodDetail,
  Publication,
  Role,
  ScheduleData,
  Settings,
  SolveResult,
} from "../types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
    ...init,
  });
  if (!response.ok) {
    let message = `Erro ${response.status}`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body.detail)) {
        message = body.detail
          .map((item: { msg?: string; loc?: unknown[] }) => {
            const field = Array.isArray(item.loc) ? item.loc.slice(1).join(".") : "";
            return field ? `${field}: ${item.msg ?? "valor inválido"}` : (item.msg ?? "valor inválido");
          })
          .join(" · ");
      }
    } catch {
      // keep the status message
    }
    throw new Error(message);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const api = {
  bootstrap: () => request<Bootstrap>("/api/bootstrap"),

  createPeriod: (body: {
    label: string;
    start_date: string;
    end_date: string;
    full_participation?: boolean;
    limit_days?: number;
    continuity_weight?: string;
  }) => request<{ id: number }>("/api/periods", { method: "POST", body: JSON.stringify(body) }),
  updatePeriod: (id: number, body: Record<string, unknown>) =>
    request<{ id: number }>(`/api/periods/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deletePeriod: (id: number) => request<void>(`/api/periods/${id}`, { method: "DELETE" }),
  deleteEvent: (eventId: number) => request<void>(`/api/events/${eventId}`, { method: "DELETE" }),
  setDemand: (
    eventId: number,
    body: { role_id: number; min_qty: number; max_qty: number; note?: string | null },
  ) =>
    request<{ id: number | null }>(`/api/events/${eventId}/demands`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),

  schedule: (id: number) => request<ScheduleData>(`/api/periods/${id}/schedule`),
  solve: (id: number) =>
    request<{ job_id: string; status: string }>(`/api/periods/${id}/solve`, { method: "POST" }),
  job: (jobId: string) =>
    request<{ id: string; status: string; result?: SolveResult; detail?: string }>(`/api/jobs/${jobId}`),
  patchAssignment: (assignmentId: number, body: { member_id?: number | null; pinned?: boolean }) =>
    request<{ id: number; member_id: number | null; pinned: boolean }>(
      `/api/assignments/${assignmentId}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),
  moveAssignment: (fromId: number, toId: number) =>
    request<{
      assignments: { id: number; member_id: number | null; pinned: boolean; source: string }[];
    }>("/api/assignments/move", {
      method: "POST",
      body: JSON.stringify({ from_id: fromId, to_id: toId }),
    }),
  publish: (id: number, notes?: string) =>
    request<{ period_id: number; published_at: string }>(`/api/periods/${id}/publish`, {
      method: "POST",
      body: JSON.stringify({ notes }),
    }),
  unpublish: (id: number) =>
    request<{ period_id: number; status: string }>(`/api/periods/${id}/unpublish`, {
      method: "POST",
    }),

  createMember: (body: {
    name: string;
    role_ids: number[];
    max_shifts: number;
    active: boolean;
  }) => request<Member>("/api/members", { method: "POST", body: JSON.stringify(body) }),
  updateMember: (id: number, body: Record<string, unknown>) =>
    request<Member>(`/api/members/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteMember: (id: number) => request<void>(`/api/members/${id}`, { method: "DELETE" }),
  unavailabilities: (memberId?: number) =>
    request<{ id: number; member_id: number; date: string; reason: string | null }[]>(
      `/api/unavailabilities${memberId ? `?member_id=${memberId}` : ""}`,
    ),
  setUnavailability: (body: {
    member_id: number;
    date: string;
    unavailable: boolean;
    reason?: string;
  }) =>
    request<{ unavailability: unknown }>("/api/unavailabilities", {
      method: "PUT",
      body: JSON.stringify(body),
    }),

  createRole: (name: string) => request<Role>("/api/roles", { method: "POST", body: JSON.stringify({ name }) }),
  renameRole: (id: number, name: string) =>
    request<Role>(`/api/roles/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  deleteRole: (id: number) => request<void>(`/api/roles/${id}`, { method: "DELETE" }),

  templateWarnings: () =>
    request<{ template: string; role: string; required: number; available: number }[]>(
      "/api/templates/warnings",
    ),
  createTemplate: (body: { name: string; rules: unknown[] }) =>
    request<{ id: number }>("/api/templates", { method: "POST", body: JSON.stringify(body) }),
  updateTemplate: (id: number, body: { name: string; rules: unknown[] }) =>
    request<{ id: number }>(`/api/templates/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  duplicateTemplate: (id: number) =>
    request<{ id: number }>(`/api/templates/${id}/duplicate`, { method: "POST" }),
  deleteTemplate: (id: number) => request<void>(`/api/templates/${id}`, { method: "DELETE" }),

  publications: () => request<Publication[]>("/api/publications"),
  publication: (id: number) => request<PeriodDetail & { notes: string | null }>(`/api/publications/${id}`),

  saveSettings: (values: Settings) =>
    request<Settings>("/api/settings", { method: "PUT", body: JSON.stringify({ values }) }),

  csvPreview: (file: File, kind: string, table?: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    if (table) form.append("table", table);
    return request<CsvPreview>("/api/csv/preview", { method: "POST", body: form });
  },
  csvImport: (file: File, kind: string, table?: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    form.append("dry_run", "false");
    if (table) form.append("table", table);
    return request<Record<string, unknown>>("/api/csv/import", { method: "POST", body: form });
  },

  backups: () => request<{ name: string; size: number; modified_at: string }[]>("/api/backups"),
  createBackup: () => request<{ path: string; name: string }>("/api/backups", { method: "POST" }),
  restoreBackup: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ status: string }>("/api/backups/restore", { method: "POST", body: form });
  },
};
