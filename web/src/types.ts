export type Role = { id: number; name: string };

export type Member = {
  id: number;
  name: string;
  name_key: string;
  color: string;
  max_shifts: number;
  active: boolean;
  roles: Role[];
  load: number;
  window_load?: number;
};

export type TemplateRule = {
  id?: number;
  role_id: number;
  role: string;
  min_qty: number;
  max_qty: number;
};

export type Template = {
  id: number;
  name: string;
  rules: TemplateRule[];
  usage: number;
};

export type PeriodSummary = {
  id: number;
  label: string;
  start_date: string;
  end_date: string;
  status: "draft" | "published";
  full_participation: boolean;
  limit_days: number;
  continuity_weight: "low" | "medium" | "high";
  recurrence: Record<string, number>;
  published_at: string | null;
  updated_at: string | null;
  notes: string | null;
  event_count: number;
  filled: number;
  total: number;
};

export type Slot = {
  id: number;
  role_id: number;
  role: string;
  slot_index: number;
  mandatory: boolean;
  member_id: number | null;
  member: string | null;
  member_color: string | null;
  pinned: boolean;
  source: string;
};

export type CustomDemand = {
  id: number;
  role_id: number;
  role: string;
  min_qty: number;
  max_qty: number;
  note: string | null;
};

export type EventOrigin = "recurrence" | "extra" | "kept";

export type ScheduleEvent = {
  id: number;
  date: string;
  weekday: string;
  template_id: number | null;
  template: string | null;
  name: string | null;
  origin: EventOrigin;
  custom_demands: CustomDemand[];
  slots: Slot[];
};

export type ContinuityInfo = {
  weight: "low" | "medium" | "high";
  previous_period: {
    id: number;
    label: string;
    end_date: string;
    last_event_date: string | null;
  } | null;
};

export type PeriodDetail = {
  period: PeriodSummary;
  events: ScheduleEvent[];
  continuity: ContinuityInfo;
};

export type Conflict = {
  type: string;
  assignment_id: number | null;
  event_id: number | null;
  member_id: number;
  message: string;
};

export type ScheduleData = PeriodDetail & {
  loads: Record<string, number>;
  conflicts: Conflict[];
  members: Member[];
  last_published?: Record<string, string>;
  boundary_members?: number[];
  member_history?: Record<string, { date: string; role: string; template: string }[]>;
  unavailabilities?: { member_id: number; date: string }[];
};

export type Diagnostic = {
  level: "error" | "warning" | "info";
  code: string;
  message: string;
  event_id?: number | null;
  member_id?: number | null;
  role_id?: number | null;
  slot_index?: number | null;
  action?: string | null;
};

export type SolveResult = {
  status: string;
  elapsed_ms: number;
  objective: number | null;
  diagnostics: Diagnostic[];
  continuity_warnings: {
    member_id: number;
    member: string;
    color: string;
    first_date: string;
    second_date: string;
    distance: number;
    severity: string;
  }[];
  assignments?: Record<string, number | null>;
};

export type Publication = {
  period_id: number;
  label: string;
  start_date: string;
  end_date: string;
  status: string;
  published_at: string | null;
  updated_at: string | null;
  rendered_at: string | null;
  notes: string | null;
  pdf_path: string | null;
  png_path: string | null;
  filled: number;
  total: number;
  previous: {
    id: number;
    label: string;
    end_date: string;
    last_event_date: string | null;
  } | null;
};

export type Settings = Record<string, string>;

export type Bootstrap = {
  settings: Settings;
  periods: PeriodSummary[];
  members: Member[];
  roles: Role[];
  templates: Template[];
};

export type CsvPreview = {
  kind: "publication" | "table";
  table?: string;
  rows: number;
  columns?: string[];
  missing?: string[];
  sample?: Record<string, string>[];
  periods?: number;
  events?: number;
  members?: number;
  assignments?: number;
  period_labels?: string[];
};

export type ExportResult = {
  pdf: string;
  png: string;
  directory: string;
  generated_at: string;
  slots: number;
  members: number;
};
