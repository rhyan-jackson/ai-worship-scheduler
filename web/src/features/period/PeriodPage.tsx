import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useBootstrap, useSchedule } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { useDraftGuard } from "../../app/draft-guard";
import { PageHeader } from "../../components/PageHeader";
import {
  Badge,
  Button,
  ConfirmDialog,
  DatePicker,
  DialogShell,
  Field,
  Input,
  Select,
  SheetShell,
  Switch,
  useToast,
} from "../../components/ui";
import { api } from "../../lib/api";
import { cn, formatDate, isoDate, plural, rangeDays, useMediaQuery, weekdayName } from "../../lib/utils";
import type { ScheduleEvent } from "../../types";

const WEEKDAY_SHORT = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

const periodModeKey = (id: number) => `escala:period-mode:${id}`;

type PeriodMode = "duration" | "range";

function storedPeriodMode(id: number): PeriodMode {
  const value = localStorage.getItem(periodModeKey(id));
  return value === "duration" || value === "range" ? value : "range";
}

type Extra = { date: string; template_id: number | null; name: string; origin: "extra" | "kept" };

type DraftPayload = {
  label: string;
  start_date: string;
  end_date: string;
  full_participation: boolean;
  continuity_weight: "low" | "medium" | "high";
  recurrence: Record<number, number>;
  extras: Extra[];
};

function weekdayIndex(iso: string) {
  return (new Date(`${iso}T12:00:00`).getDay() + 6) % 7;
}

function addDaysIso(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

function diffDays(start: string, end: string) {
  const a = Date.parse(`${start}T12:00:00`);
  const b = Date.parse(`${end}T12:00:00`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

function monthKey(iso: string) {
  return iso.slice(0, 7);
}

function monthHeading(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

function isProtected(event: ScheduleEvent) {
  return event.slots.some((slot) => slot.pinned || slot.source === "manual");
}

export function PeriodPage() {
  const { periodId, setPeriodId } = usePeriod();
  const { data: bootstrap, isLoading: loadingBootstrap } = useBootstrap();
  const { data: schedule } = useSchedule(periodId);
  const queryClient = useQueryClient();
  const toast = useToast();
  const { setDraft, guardNavigation } = useDraftGuard();
  const navigate = useNavigate();

  const period = schedule?.period ?? null;
  const events = useMemo(() => schedule?.events ?? [], [schedule?.events]);
  const templates = bootstrap?.templates ?? [];
  const roles = bootstrap?.roles ?? [];
  const periods = bootstrap?.periods ?? [];
  const desktop = useMediaQuery("(min-width: 1024px)");

  const [label, setLabel] = useState("");
  const [mode, setMode] = useState<PeriodMode>("range");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [duration, setDuration] = useState(30);
  const [recurrence, setRecurrence] = useState<Record<number, number>>({});
  const [extras, setExtras] = useState<Extra[]>([]);
  const [fullParticipation, setFullParticipation] = useState(true);
  const [continuity, setContinuity] = useState<"low" | "medium" | "high">("medium");
  const [selected, setSelected] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [intervalOpen, setIntervalOpen] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [newTemplate, setNewTemplate] = useState<number | "">("");
  const [newNoTemplate, setNewNoTemplate] = useState(false);
  const [newName, setNewName] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [pendingPeriodId, setPendingPeriodId] = useState<number | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmPublished, setConfirmPublished] = useState(false);
  const [removeKeptOpen, setRemoveKeptOpen] = useState(false);
  const [demandDraft, setDemandDraft] = useState<Record<number, { min: number; max: number }>>({});
  const initialized = useRef<number | null>(null);
  const saveRef = useRef<() => Promise<boolean>>(async () => false);

  const effectiveEnd = mode === "range" ? end : start ? addDaysIso(start, duration) : "";

  const payload: DraftPayload = useMemo(
    () => ({
      label,
      start_date: start,
      end_date: effectiveEnd,
      full_participation: fullParticipation,
      continuity_weight: continuity,
      recurrence,
      extras,
    }),
    [label, start, effectiveEnd, fullParticipation, continuity, recurrence, extras],
  );
  const snapshot = useMemo(() => JSON.stringify(payload), [payload]);
  const dirty = Boolean(saved) && snapshot !== saved;

  const applyFromServer = useCallback(() => {
    if (!period) return;
    setLabel(period.label);
    setStart(period.start_date);
    setEnd(period.end_date);
    setDuration(Math.max(1, diffDays(period.start_date, period.end_date)));
    setMode(storedPeriodMode(period.id));
    setRecurrence(
      Object.fromEntries(
        Object.entries(period.recurrence ?? {}).map(([key, value]) => [Number(key), Number(value)]),
      ),
    );
    setExtras(
      events
        .filter((event) => event.origin === "extra" || (event.origin === "kept" && !isProtected(event)))
        .map((event) => ({
          date: event.date,
          template_id: event.template_id,
          name: event.name ?? "",
          origin: event.origin === "kept" ? "kept" : "extra",
        })),
    );
    setFullParticipation(period.full_participation);
    setContinuity(period.continuity_weight);
    setSelected(null);
    setSaved(
      JSON.stringify({
        label: period.label,
        start_date: period.start_date,
        end_date: period.end_date,
        full_participation: period.full_participation,
        continuity_weight: period.continuity_weight,
        recurrence: Object.fromEntries(
          Object.entries(period.recurrence ?? {}).map(([key, value]) => [Number(key), Number(value)]),
        ),
        extras: events
          .filter((event) => event.origin === "extra" || (event.origin === "kept" && !isProtected(event)))
          .map((event) => ({
            date: event.date,
            template_id: event.template_id,
            name: event.name ?? "",
            origin: event.origin === "kept" ? "kept" : "extra",
          })),
      }),
    );
  }, [period, events]);

  useEffect(() => {
    if (!period || !schedule) return;
    if (schedule.period.id !== periodId) return;
    if (initialized.current === period.id) return;
    initialized.current = period.id;
    setIntervalOpen(false);
    applyFromServer();
  }, [period, schedule, periodId, applyFromServer]);

  const preview = useMemo(() => {
    const desired = new Map<string, { template_id: number | null; name: string | null; origin: string }>();
    if (start && effectiveEnd && start <= effectiveEnd) {
      for (const day of rangeDays(start, effectiveEnd)) {
        const templateId = recurrence[weekdayIndex(day)];
        if (templateId) desired.set(day, { template_id: templateId, name: null, origin: "recurrence" });
      }
    }
    for (const extra of extras) {
      if (!extra.date) continue;
      desired.set(extra.date, {
        template_id: extra.template_id,
        name: extra.name.trim() || null,
        origin: extra.origin,
      });
    }
    const existing = new Map(events.map((event) => [event.date, event]));
    const create = [...desired.keys()].filter((day) => !existing.has(day));
    const remove = events.filter((event) => !desired.has(event.date) && !isProtected(event));
    const keep = events.filter((event) => !desired.has(event.date) && isProtected(event));
    return { desired, existing, create, remove, keep };
  }, [start, effectiveEnd, recurrence, extras, events]);

  const dates = useMemo(
    () => [...new Set([...preview.desired.keys(), ...preview.keep.map((event) => event.date)])].sort(),
    [preview.desired, preview.keep],
  );

  const problems: string[] = [];
  if (!label.trim()) problems.push("O rótulo é obrigatório.");
  if (!start) problems.push("Escolha a data inicial.");
  if (!effectiveEnd) problems.push("Escolha a data final.");
  if (start && effectiveEnd && effectiveEnd < start) problems.push("O fim precisa ser depois do início.");
  for (const extra of extras) {
    if (!extra.template_id && !extra.name.trim()) {
      problems.push(`A data avulsa ${formatDate(extra.date)} precisa de um nome.`);
    }
    if (extra.date < start || extra.date > effectiveEnd) {
      problems.push(`A data avulsa ${formatDate(extra.date)} está fora do período.`);
    }
  }

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: ["schedule"] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      api.updatePeriod(periodId as number, {
        ...payload,
        recurrence,
        extras: extras.map((extra) => ({
          date: extra.date,
          template_id: extra.template_id,
          name: extra.name.trim() || null,
          origin: extra.origin,
        })),
      }),
    onSuccess: async () => {
      setSaved(JSON.stringify(payload));
      await invalidate();
      setConfirmPublished(false);
      toast.push({ title: "Período salvo", tone: "success" });
    },
    onError: (error: Error) => {
      setConfirmPublished(false);
      toast.push({ title: "Não foi possível salvar", description: error.message, tone: "error" });
    },
  });

  const requestSave = () => {
    if (problems.length > 0) {
      toast.push({ title: "Revise o período", description: problems[0], tone: "error" });
      return;
    }
    if (period?.status === "published") setConfirmPublished(true);
    else saveMutation.mutate();
  };

  saveRef.current = async () => {
    if (problems.length > 0) return false;
    try {
      await saveMutation.mutateAsync();
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    setDraft({
      dirty,
      discard: applyFromServer,
      save: () => saveRef.current(),
    });
    return () => setDraft({ dirty: false });
  }, [dirty, applyFromServer, setDraft]);

  const demandMutation = useMutation({
    mutationFn: async (event: ScheduleEvent) => {
      for (const role of roles) {
        const base = templates
          .find((item) => item.id === event.template_id)
          ?.rules.find((rule) => rule.role_id === role.id);
        const override = event.custom_demands.find((item) => item.role_id === role.id);
        const draft = demandDraft[role.id] ?? {
          min: override?.min_qty ?? base?.min_qty ?? 0,
          max: override?.max_qty ?? base?.max_qty ?? 0,
        };
        const changed = draft.min !== (base?.min_qty ?? 0) || draft.max !== (base?.max_qty ?? 0);
        if (changed || override) {
          await api.setDemand(event.id, {
            role_id: role.id,
            min_qty: changed ? draft.min : 0,
            max_qty: changed ? draft.max : 0,
            note: null,
          });
        }
      }
    },
    onSuccess: async () => {
      await invalidate();
      toast.push({ title: "Vagas atualizadas", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível atualizar", description: error.message, tone: "error" }),
  });

  const deletePeriodMutation = useMutation({
    mutationFn: () => api.deletePeriod(periodId as number),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["schedule", periodId] });
      setPeriodId(null);
      initialized.current = null;
      invalidate();
      setDeleteOpen(false);
      toast.push({ title: "Período excluído", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível excluir", description: error.message, tone: "error" }),
  });

  const deleteEventMutation = useMutation({
    mutationFn: (eventId: number) => api.deleteEvent(eventId),
    onSuccess: async () => {
      setRemoveKeptOpen(false);
      setSelected(null);
      await invalidate();
      toast.push({ title: "Data removida", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível remover", description: error.message, tone: "error" }),
  });

  const createMutation = useMutation({
    mutationFn: (body: { label: string; start_date: string; end_date: string; mode: PeriodMode }) =>
      api.createPeriod({ label: body.label, start_date: body.start_date, end_date: body.end_date }),
    onSuccess: async (result, variables) => {
      localStorage.setItem(periodModeKey(result.id), variables.mode);
      setMode(variables.mode);
      setCreateOpen(false);
      initialized.current = null;
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      setPendingPeriodId(result.id);
      toast.push({ title: "Período criado", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível criar", description: error.message, tone: "error" }),
  });

  useEffect(() => {
    if (pendingPeriodId === null) return;
    if (!periods.some((item) => item.id === pendingPeriodId)) return;
    setPeriodId(pendingPeriodId);
    setPendingPeriodId(null);
  }, [periods, pendingPeriodId, setPeriodId]);

  const selectedEvent = selected ? preview.existing.get(selected) ?? null : null;
  const selectedTarget = selected ? preview.desired.get(selected) ?? null : null;
  const selectedWeekday = selected ? weekdayIndex(selected) : null;

  useEffect(() => {
    if (!selectedEvent) {
      setDemandDraft({});
      return;
    }
    const template = templates.find((item) => item.id === selectedEvent.template_id);
    const next: Record<number, { min: number; max: number }> = {};
    for (const role of roles) {
      const override = selectedEvent.custom_demands.find((item) => item.role_id === role.id);
      const base = template?.rules.find((rule) => rule.role_id === role.id);
      next[role.id] = {
        min: override?.min_qty ?? base?.min_qty ?? 0,
        max: override?.max_qty ?? base?.max_qty ?? 0,
      };
    }
    setDemandDraft(next);
  }, [selectedEvent, templates, roles]);

  const setOverride = (day: string, templateId: number) => {
    setExtras((current) => [
      ...current.filter((extra) => extra.date !== day),
      { date: day, template_id: templateId, name: "", origin: "kept" },
    ]);
  };

  const addExtra = () => {
    if (!newDate) return;
    const name = newNoTemplate ? newName.trim() : "";
    const templateId = newNoTemplate ? null : newTemplate === "" ? (templates[0]?.id ?? null) : newTemplate;
    if (!templateId && !name) {
      toast.push({ title: "Dê um nome para a data", tone: "error" });
      return;
    }
    setExtras((current) => [
      ...current.filter((extra) => extra.date !== newDate),
      { date: newDate, template_id: templateId, name, origin: "extra" },
    ]);
    setNewDate("");
    setNewName("");
    setNewNoTemplate(false);
    setExtraOpen(false);
  };

  const removeSelected = () => {
    if (!selected) return;
    const extra = extras.find((item) => item.date === selected);
    if (extra) {
      setExtras((current) => current.filter((item) => item.date !== selected));
      setSelected(null);
      return;
    }
    if (selectedEvent?.origin === "kept" && !extras.some((extra) => extra.date === selected)) {
      setRemoveKeptOpen(true);
      return;
    }
    const weekday = weekdayIndex(selected);
    setRecurrence((current) => {
      const next = { ...current };
      delete next[weekday];
      return next;
    });
    setSelected(null);
  };

  const toggleWeekday = (weekday: number) => {
    setRecurrence((current) => {
      if (current[weekday]) {
        const next = { ...current };
        delete next[weekday];
        return next;
      }
      const label = weekdayName(weekday).toLowerCase();
      const match =
        templates.find((item) => item.name.toLowerCase().includes(label)) ??
        templates.find((item) => item.name.toLowerCase() === label.slice(0, 3)) ??
        templates[0];
      return match ? { ...current, [weekday]: match.id } : current;
    });
  };

  const markUsualWeekdays = () => {
    const sunday = templates.find((item) => item.name.toLowerCase().includes("domingo"));
    const wednesday = templates.find((item) => item.name.toLowerCase().includes("quarta"));
    const first = wednesday ?? templates[0];
    const second = sunday ?? templates[1] ?? templates[0];
    if (!first) return;
    const next: Record<number, number> = { 2: first.id };
    if (second) next[6] = second.id;
    setRecurrence(next);
  };

  const selectedName = (day: string) => {
    const target = preview.desired.get(day);
    const event = preview.existing.get(day);
    return (
      target?.name ??
      event?.name ??
      templates.find((item) => item.id === (target?.template_id ?? event?.template_id))?.name ??
      "Sem modelo"
    );
  };

  if (loadingBootstrap || pendingPeriodId !== null) {
    return <div className="p-6 text-[13.5px] text-muted">Carregando…</div>;
  }

  if (!periodId) {
    return (
      <div>
        <PageHeader
          title="Período"
          actions={
            <Button variant="primary" onClick={() => setCreateOpen(true)} disabled={!desktop}>
              <Plus size={15} /> Novo período
            </Button>
          }
        />
        {!desktop ? (
          <div className="border-b border-warning/20 bg-warning/5 px-4 py-1.5 text-[13.5px] text-warning">
            Modo leitura no celular. Abra no desktop para criar um período.
          </div>
        ) : null}
        <div className="px-4 py-16 text-center">
          <CalendarPlus size={26} className="mx-auto text-faint" />
          <p className="mt-3 text-[15px] font-medium">Nenhum período selecionado</p>
          <p className="mt-1 text-[13.5px] text-muted">Crie um período para montar a escala.</p>
          <Button variant="primary" className="mt-4" onClick={() => setCreateOpen(true)} disabled={!desktop}>
            Criar período
          </Button>
        </div>
        <CreatePeriodDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          pending={createMutation.isPending}
          onCreate={(body) => createMutation.mutate(body)}
        />
      </div>
    );
  }

  if (!period) {
    return <div className="p-6 text-[13.5px] text-muted">Carregando…</div>;
  }

  const createCount = preview.create.length;
  const removeCount = preview.remove.length;

  return (
    <div className="pb-10">
      <PageHeader
        title="Período"
        meta={
          <>
            <Select
              aria-label="Período em edição"
              className="h-8 w-[190px] text-[13.5px]"
              value={periodId ?? ""}
              onChange={(event) => {
                const next = Number(event.target.value);
                guardNavigation(() => setPeriodId(next));
              }}
            >
              {periods.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
            <span>{plural(dates.length, "data", "datas")}</span>
            {dirty ? <Badge tone="warning">Não salvo</Badge> : null}
          </>
        }
        actions={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(true)} disabled={!desktop}>
              <Plus size={14} /> Novo
            </Button>
            <Button
              variant="primary"
              onClick={requestSave}
              disabled={!desktop || saveMutation.isPending || !dirty}
            >
              <Check size={14} /> {saveMutation.isPending ? "Salvando…" : "Salvar"}
            </Button>
            <Button variant="secondary" onClick={() => guardNavigation(() => navigate("/equipe"))}>
              Próximo: Equipe <ArrowRight size={14} />
            </Button>
          </>
        }
      />

      {period.status === "published" ? (
        <div className="flex items-center gap-2 border-b border-warning/25 bg-warning/5 px-4 py-2 text-[13.5px] text-warning lg:px-6">
          <CircleAlert size={14} />
          Publicado. Salvar atualiza o documento publicado.
        </div>
      ) : null}

      {!desktop ? (
        <div className="border-b border-warning/20 bg-warning/5 px-4 py-1.5 text-[13.5px] text-warning">
          Modo leitura no celular. Abra no desktop para editar o período.
        </div>
      ) : null}

      <div className="flex w-full max-w-4xl flex-col gap-4 px-4 py-4 lg:px-6">
        <fieldset disabled={!desktop} className="contents">
        <section className="panel">
          <div
            className={cn(
              "flex items-center justify-between gap-2 px-4 py-2.5",
              intervalOpen && "border-b border-line",
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="shrink-0 text-[14.5px] font-semibold">Intervalo</h2>
              {!intervalOpen ? (
                <span className="num truncate text-[13.5px] text-faint">
                  {start && effectiveEnd
                    ? `${formatDate(start)} a ${formatDate(effectiveEnd)}`
                    : "Sem datas"}
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {intervalOpen ? (
                <Select
                  aria-label="Modo de intervalo"
                  className="h-8 w-[132px] text-[13.5px]"
                  value={mode}
                  onChange={(event) => {
                    const next = event.target.value as PeriodMode;
                    setMode(next);
                    if (periodId) localStorage.setItem(periodModeKey(periodId), next);
                  }}
                >
                  <option value="range">Por data final</option>
                  <option value="duration">Por duração</option>
                </Select>
              ) : null}
              <Button
                variant="ghost"
                size="icon"
                aria-expanded={intervalOpen}
                aria-controls="period-interval-fields"
                title={intervalOpen ? "Ocultar intervalo" : "Mostrar intervalo"}
                onClick={() => setIntervalOpen((open) => !open)}
              >
                <ChevronDown
                  size={15}
                  className={cn("transition-transform", intervalOpen && "rotate-180")}
                />
                <span className="sr-only">
                  {intervalOpen ? "Ocultar intervalo" : "Mostrar intervalo"}
                </span>
              </Button>
            </div>
          </div>
          {intervalOpen ? (
            <div id="period-interval-fields" className="grid gap-3 p-4 sm:grid-cols-2">
              <Field label="Rótulo" className="sm:col-span-2">
                <Input
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="Dezembro 2026"
                />
              </Field>
              <Field label="Início">
                <DatePicker
                  value={start}
                  onChange={(value) => {
                    setStart(value);
                    if (mode === "range" && end && value && end < value) setEnd(addDaysIso(value, 30));
                  }}
                />
              </Field>
              {mode === "range" ? (
                <Field
                  label="Fim"
                  hint={start && effectiveEnd ? `${rangeDays(start, effectiveEnd).length} dias` : undefined}
                >
                  <DatePicker value={end} onChange={setEnd} min={start || undefined} />
                </Field>
              ) : (
                <Field label="Dias após o início" hint={start ? `até ${formatDate(effectiveEnd)}` : undefined}>
                  <Input
                    type="number"
                    min={1}
                    max={180}
                    value={duration}
                    onChange={(event) => setDuration(Math.max(1, Number(event.target.value)))}
                  />
                </Field>
              )}
            </div>
          ) : null}
        </section>

        <section className="panel">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <div>
              <h2 className="text-[14.5px] font-semibold">Recorrência semanal</h2>
              <p className="mt-0.5 text-[13.5px] text-faint">As datas abaixo saem daqui.</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => guardNavigation(() => navigate("/modelos"))}>
              Editar modelos <ArrowRight size={13} />
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 border-b border-line p-4">
            {WEEKDAY_SHORT.map((short, weekday) => {
              const active = Boolean(recurrence[weekday]);
              return (
                <button
                  key={short}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleWeekday(weekday)}
                  className={cn(
                    "h-8 rounded-[6px] border px-3 text-[13.5px] capitalize transition-colors",
                    active
                      ? "border-accent/50 bg-accent/10 text-accent"
                      : "border-line text-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {weekdayName(weekday).toLowerCase()}
                </button>
              );
            })}
          </div>
          {Object.keys(recurrence).length === 0 ? (
            <p className="px-4 py-3 text-[13.5px] text-faint">
              Nenhum dia marcado. Sem dia da semana, a lista fica vazia mesmo com o intervalo definido.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {Object.entries(recurrence)
                .map(([key, value]) => ({ weekday: Number(key), templateId: value }))
                .sort((a, b) => a.weekday - b.weekday)
                .map((row) => (
                  <div key={row.weekday} className="flex items-center gap-2 px-4 py-2">
                    <span className="w-[84px] text-[13.5px]">{weekdayName(row.weekday)}</span>
                    <Select
                      aria-label={`Modelo de ${weekdayName(row.weekday)}`}
                      className="h-8 flex-1 text-[13.5px]"
                      value={row.templateId}
                      onChange={(event) =>
                        setRecurrence((current) => ({
                          ...current,
                          [row.weekday]: Number(event.target.value),
                        }))
                      }
                    >
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </Select>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remover ${weekdayName(row.weekday)}`}
                      onClick={() => toggleWeekday(row.weekday)}
                    >
                      <X size={14} />
                    </Button>
                  </div>
                ))}
            </div>
          )}
        </section>
        </fieldset>

        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <div>
              <h2 className="text-[14.5px] font-semibold">Datas do período</h2>
              <p className="mt-0.5 text-[13.5px] text-faint">
                {dates.length === 0
                  ? "Nenhuma data"
                  : createCount > 0
                    ? `${createCount} a criar`
                    : "Tudo criado"}
                {removeCount > 0 ? ` · ${removeCount} a remover` : ""}
                {preview.keep.length > 0 ? ` · ${preview.keep.length} ajustada(s)` : ""}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={!desktop}
              onClick={() => setExtraOpen((current) => !current)}
            >
              <Plus size={13} /> Data avulsa
            </Button>
          </div>

          {extraOpen ? (
            <div className="grid gap-3 border-b border-line bg-sunken/60 p-4 sm:grid-cols-2">
              <Field label="Data">
                <DatePicker value={newDate} onChange={setNewDate} min={start} max={effectiveEnd} />
              </Field>
              {newNoTemplate ? (
                <Field label="Nome do culto">
                  <Input
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    placeholder="Vigília, ensaio, culto especial"
                  />
                </Field>
              ) : (
                <Field label="Modelo">
                  <Select
                    value={newTemplate === "" ? (templates[0]?.id ?? "") : newTemplate}
                    onChange={(event) => setNewTemplate(Number(event.target.value))}
                  >
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <label className="flex items-center gap-2 text-[13.5px] text-muted sm:col-span-2">
                <input
                  type="checkbox"
                  checked={newNoTemplate}
                  onChange={(event) => setNewNoTemplate(event.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                />
                Sem modelo
              </label>
              <Button
                variant="primary"
                className="w-full sm:col-span-2"
                onClick={addExtra}
                disabled={!newDate}
              >
                <Plus size={14} /> Adicionar
              </Button>
            </div>
          ) : null}

          {dates.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <CalendarPlus size={22} className="mx-auto text-faint" />
              <p className="mt-3 text-[15px] font-medium">Nenhuma data ainda</p>
              <p className="mx-auto mt-1 max-w-sm text-[13.5px] text-muted">
                Marque um dia da semana acima. As datas aparecem aqui na hora, antes de salvar.
              </p>
              <Button variant="secondary" className="mt-3" onClick={markUsualWeekdays}>
                Marcar quarta e domingo
              </Button>
            </div>
          ) : (
            <div>
              {Object.entries(
                dates.reduce<Record<string, string[]>>((groups, day) => {
                  groups[monthKey(day)] = [...(groups[monthKey(day)] ?? []), day];
                  return groups;
                }, {}),
              ).map(([month, days]) => (
                <div key={month}>
                  <div className="flex items-center justify-between border-b border-line bg-sunken px-4 py-1.5 text-[13.5px] text-faint">
                    <span>{monthHeading(days[0]).replace(/^./, (char) => char.toUpperCase())}</span>
                    <span>{plural(days.length, "data", "datas")}</span>
                  </div>
                  <div className="divide-y divide-line">
                    {days.map((day) => {
                      const target = preview.desired.get(day);
                      const event = preview.existing.get(day);
                      const kept = !target && event?.origin === "kept";
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => setSelected(day)}
                          aria-pressed={selected === day}
                          className={cn(
                            "flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-raised/40",
                            selected === day && "bg-raised/70",
                            (target?.origin === "extra" || kept) && "border-l-2 border-l-info",
                          )}
                        >
                          <span className="num w-[104px] shrink-0 text-[13.5px]">
                            {WEEKDAY_SHORT[weekdayIndex(day)].replace(/^./, (c) => c.toUpperCase())} ·{" "}
                            {formatDate(day).slice(0, 5)}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[14.5px]">{selectedName(day)}</span>
                          <span className="flex shrink-0 items-center gap-2">
                            {target?.origin === "extra" ? <Badge tone="info">avulsa</Badge> : null}
                            {target?.origin === "kept" || kept ? (
                              <span className="text-[13.5px] text-warning">ajustada</span>
                            ) : null}
                            <ChevronRight size={13} className="text-faint" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <details className="panel">
          <summary className="cursor-pointer px-4 py-2.5 text-[14.5px] font-semibold">
            Ajustes do solver
          </summary>
          <div className="divide-y divide-line border-t border-line">
            <div className="px-4 py-3">
              <Switch
                checked={fullParticipation}
                onCheckedChange={setFullParticipation}
                label="Todos servem pelo menos uma vez no período"
              />
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[14.5px] text-muted">Evitar repetição</p>
                <p className="mt-0.5 text-[13.5px] text-faint">
                  Alta evita a mesma pessoa em cultos seguidos; baixa permite repetir.
                </p>
              </div>
              <Select
                aria-label="Evitar repetição"
                className="h-8 w-[132px] shrink-0 text-[13.5px]"
                value={continuity}
                onChange={(event) => setContinuity(event.target.value as "low" | "medium" | "high")}
              >
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
              </Select>
            </div>
          </div>
          <p className="border-t border-line px-4 py-2.5 text-[13.5px] text-faint">
            Cada pessoa tem um limite próprio de escalas a cada 30 dias, definido na Equipe.
          </p>
        </details>

        <details className="panel border-danger/20">
          <summary className="cursor-pointer px-4 py-2.5 text-[14.5px] font-semibold text-danger">
            Zona de risco
          </summary>
          <div className="border-t border-line p-4">
            <p className="text-[13.5px] text-muted">
              Excluir apaga as datas e a escala deste período. Despublique antes se estiver publicado.
            </p>
            <Button variant="danger" className="mt-3" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={14} /> Excluir período
            </Button>
          </div>
        </details>
      </div>

      <SheetShell
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected ? `${WEEKDAY_SHORT[weekdayIndex(selected)].replace(/^./, (c) => c.toUpperCase())} · ${formatDate(selected)}` : ""}
        description={
          selectedTarget
            ? selectedTarget.origin === "extra"
              ? "Data avulsa, só neste dia."
              : selectedTarget.origin === "kept"
                ? "Ajustada só nesta data."
                : "Segue a recorrência semanal."
            : selectedEvent?.origin === "kept"
              ? "Mantida por pino ou troca manual."
              : undefined
        }
      >
        {!selected || (!selectedTarget && !selectedEvent) ? (
          <p className="text-[13.5px] text-muted">Data fora da prévia.</p>
        ) : (
          <fieldset disabled={!desktop} className="contents">
          <div className="flex flex-col gap-4">
            {selectedTarget ? (
              <>
                {selectedTarget.origin === "recurrence" ? (
                  <Field
                    label="Modelo desta data"
                    hint={`Só esta data. As outras ${weekdayName(selectedWeekday ?? 0).toLowerCase()}s continuam como estão.`}
                  >
                    <Select
                      value={selectedTarget.template_id ?? ""}
                      onChange={(event) => setOverride(selected, Number(event.target.value))}
                    >
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : selectedTarget.origin === "kept" ? (
                  <>
                    <Field
                      label="Modelo desta data"
                      hint="Esta data foi ajustada e não segue mais o modelo do dia da semana."
                    >
                      <Select
                        value={selectedTarget.template_id ?? ""}
                        onChange={(event) => setOverride(selected, Number(event.target.value))}
                      >
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    {recurrence[selectedWeekday ?? 0] ? (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setExtras((current) => current.filter((extra) => extra.date !== selected));
                        }}
                      >
                        Voltar a seguir a recorrência
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Field label="Nome do culto">
                      <Input
                        value={extras.find((extra) => extra.date === selected)?.name ?? ""}
                        onChange={(event) =>
                          setExtras((current) =>
                            current.map((extra) =>
                              extra.date === selected ? { ...extra, name: event.target.value } : extra,
                            ),
                          )
                        }
                        placeholder="Vigília, ensaio, culto especial"
                      />
                    </Field>
                    <Field label="Modelo" hint="Deixe “Sem modelo” para usar só o nome.">
                      <Select
                        value={selectedTarget.template_id ?? ""}
                        onChange={(event) =>
                          setExtras((current) =>
                            current.map((extra) =>
                              extra.date === selected
                                ? {
                                    ...extra,
                                    template_id: event.target.value ? Number(event.target.value) : null,
                                  }
                                : extra,
                            ),
                          )
                        }
                      >
                        <option value="">Sem modelo</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </>
                )}
              </>
            ) : (
              <p className="text-[13.5px] text-muted">
                Esta data não está na recorrência nem nas avulsas, mas ficou porque tem pino ou troca
                manual. Remover apaga a escala dela.
              </p>
            )}

            {selectedEvent ? (
              <div className="flex flex-col gap-2 border-t border-line pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-[13.5px] font-medium">Vagas desta data</p>
                  <span className="num text-[13.5px] text-faint">
                    {Object.values(demandDraft).reduce((sum, row) => sum + row.max, 0)} vagas
                  </span>
                </div>
                {roles.map((role) => {
                  const draft = demandDraft[role.id] ?? { min: 0, max: 0 };
                  return (
                    <div key={role.id} className="grid grid-cols-[1fr_52px_52px] items-center gap-2">
                      <span className="truncate text-[13.5px] text-muted">{role.name}</span>
                      <Input
                        aria-label={`Mínimo de ${role.name}`}
                        className="h-8 text-center"
                        type="number"
                        min={0}
                        max={99}
                        value={draft.min}
                        onChange={(event) => {
                          const min = Math.max(0, Number(event.target.value));
                          setDemandDraft((current) => ({
                            ...current,
                            [role.id]: { min, max: Math.max(min, draft.max) },
                          }));
                        }}
                      />
                      <Input
                        aria-label={`Máximo de ${role.name}`}
                        className="h-8 text-center"
                        type="number"
                        min={0}
                        max={99}
                        value={draft.max}
                        onChange={(event) => {
                          const max = Math.max(0, Number(event.target.value));
                          setDemandDraft((current) => ({
                            ...current,
                            [role.id]: { max, min: Math.min(draft.min, max) },
                          }));
                        }}
                      />
                    </div>
                  );
                })}
                <div className="flex items-center justify-between text-[13.5px] text-faint">
                  <span>mínimo · máximo</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={demandMutation.isPending}
                    onClick={() => demandMutation.mutate(selectedEvent)}
                  >
                    Salvar vagas
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-[13.5px] text-faint">
                Salve o período para definir papéis e vagas desta data.
              </p>
            )}

            <Button variant="danger" onClick={removeSelected}>
              <Trash2 size={14} />
              {selectedEvent?.origin === "kept" && !extras.some((extra) => extra.date === selected)
                ? "Remover do período"
                : selectedTarget?.origin === "recurrence"
                  ? `Remover todas as ${weekdayName(selectedWeekday ?? 0).toLowerCase()}s`
                  : "Remover data"}
            </Button>
          </div>
          </fieldset>
        )}
      </SheetShell>

      <CreatePeriodDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        pending={createMutation.isPending}
        onCreate={(body) => createMutation.mutate(body)}
      />

      <ConfirmDialog
        open={confirmPublished}
        onOpenChange={setConfirmPublished}
        title="Salvar período publicado"
        description="As alterações atualizam o documento publicado e o histórico dos próximos períodos."
        confirmLabel="Salvar mesmo assim"
        tone="primary"
        onConfirm={() => saveMutation.mutate()}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Excluir período"
        description={`Excluir “${period.label}” apaga ${events.length} datas e a escala. Não dá para desfazer.`}
        confirmLabel="Excluir"
        onConfirm={() => deletePeriodMutation.mutate()}
      />

      <ConfirmDialog
        open={removeKeptOpen}
        onOpenChange={setRemoveKeptOpen}
        title="Remover data mantida"
        description={`A data ${selected ? formatDate(selected) : ""} tem pino ou troca manual. Remover apaga a escala dela.`}
        confirmLabel="Remover"
        onConfirm={() => {
          if (selectedEvent) deleteEventMutation.mutate(selectedEvent.id);
        }}
      />
    </div>
  );
}

function CreatePeriodDialog({
  open,
  onOpenChange,
  pending,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onCreate: (body: { label: string; start_date: string; end_date: string; mode: PeriodMode }) => void;
}) {
  const today = isoDate(new Date());
  const [mode, setMode] = useState<"duration" | "range">("duration");
  const [label, setLabel] = useState("");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDaysIso(today, 30));
  const [days, setDays] = useState(30);

  useEffect(() => {
    if (!open) return;
    const now = isoDate(new Date());
    setMode("duration");
    setLabel("");
    setStart(now);
    setEnd(addDaysIso(now, 30));
    setDays(30);
  }, [open]);

  const effectiveEnd = mode === "range" ? end : addDaysIso(start, days);
  const ready = label.trim().length > 0 && start && effectiveEnd && effectiveEnd >= start;

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Novo período"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!ready || pending}
            onClick={() =>
              onCreate({ label: label.trim(), start_date: start, end_date: effectiveEnd, mode })
            }
          >
            {pending ? "Criando…" : "Criar período"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Rótulo">
          <Input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Dezembro 2026"
            autoFocus
          />
        </Field>
        <div className="flex gap-1" role="group" aria-label="Modo de criação">
          {(
            [
              ["duration", "Por duração"],
              ["range", "Por data final"],
            ] as const
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                "h-8 rounded-[4px] border px-2 text-[13.5px] transition-colors",
                mode === value
                  ? "border-accent/50 bg-accent/10 text-accent"
                  : "border-line text-muted hover:text-ink",
              )}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Início">
            <DatePicker value={start} onChange={setStart} />
          </Field>
          {mode === "range" ? (
            <Field label="Fim">
              <DatePicker value={end} onChange={setEnd} min={start} />
            </Field>
          ) : (
            <Field label="Dias após o início" hint={`até ${formatDate(effectiveEnd)}`}>
              <Input
                type="number"
                min={1}
                max={180}
                value={days}
                onChange={(event) => setDays(Math.max(1, Number(event.target.value)))}
              />
            </Field>
          )}
        </div>
      </div>
    </DialogShell>
  );
}
