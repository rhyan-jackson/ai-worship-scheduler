import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarPlus,
  Check,
  ChevronRight,
  CircleAlert,
  Link2,
  Plus,
  Sparkles,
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
  Switch,
  useToast,
} from "../../components/ui";
import { api } from "../../lib/api";
import { cn, formatDate, isoDate, rangeDays, weekdayName } from "../../lib/utils";
import type { ScheduleEvent } from "../../types";

const WEEKDAY_SHORT = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

type Extra = { date: string; template_id: number | null; name: string };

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
  const navigate = useNavigate();
  const { setDraft } = useDraftGuard();

  const period = schedule?.period ?? null;
  const events = useMemo(() => schedule?.events ?? [], [schedule?.events]);
  const templates = bootstrap?.templates ?? [];
  const roles = bootstrap?.roles ?? [];

  const [label, setLabel] = useState("");
  const [mode, setMode] = useState<"duration" | "range">("range");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [duration, setDuration] = useState(30);
  const [recurrence, setRecurrence] = useState<Record<number, number>>({});
  const [extras, setExtras] = useState<Extra[]>([]);
  const [fullParticipation, setFullParticipation] = useState(true);
  const [continuity, setContinuity] = useState<"low" | "medium" | "high">("medium");
  const [selected, setSelected] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newTemplate, setNewTemplate] = useState<number | "">("");
  const [newNoTemplate, setNewNoTemplate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newWeekday, setNewWeekday] = useState<number | "">("");
  const [newWeekdayTemplate, setNewWeekdayTemplate] = useState<number | "">("");
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmPublished, setConfirmPublished] = useState(false);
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
    setMode("range");
    setRecurrence(
      Object.fromEntries(
        Object.entries(period.recurrence ?? {}).map(([key, value]) => [Number(key), Number(value)]),
      ),
    );
    setExtras(
      events
        .filter((event) => event.origin === "extra")
        .map((event) => ({
          date: event.date,
          template_id: event.template_id,
          name: event.name ?? "",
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
          .filter((event) => event.origin === "extra")
          .map((event) => ({
            date: event.date,
            template_id: event.template_id,
            name: event.name ?? "",
          })),
      }),
    );
  }, [period, events]);

  useEffect(() => {
    if (!period || !schedule) return;
    if (schedule.period.id !== periodId) return;
    if (initialized.current === period.id) return;
    initialized.current = period.id;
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
        origin: "extra",
      });
    }
    const existing = new Map(events.map((event) => [event.date, event]));
    const create = [...desired.keys()].filter((day) => !existing.has(day));
    const remove = events.filter((event) => !desired.has(event.date) && !isProtected(event));
    const keep = events.filter((event) => !desired.has(event.date) && isProtected(event));
    const update = [...desired.entries()].filter(([day, target]) => {
      const event = existing.get(day);
      if (!event) return false;
      return (
        event.template_id !== target.template_id || (event.name ?? null) !== target.name
      );
    });
    return { desired, existing, create, remove, keep, update };
  }, [start, effectiveEnd, recurrence, extras, events]);

  const dates = useMemo(
    () => [...preview.desired.keys()].sort(),
    [preview.desired],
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
    queryClient.invalidateQueries({ queryKey: ["period"] });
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
        })),
      }),
    onSuccess: async () => {
      setSaved(JSON.stringify(payload));
      await invalidate();
      setConfirmPublished(false);
      toast.push({ title: "Período salvo", tone: "success" });
      const firstNew = preview.create[0] ?? dates[0];
      if (firstNew && !selected) setSelected(firstNew);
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
    onSuccess: () => {
      invalidate();
      toast.push({ title: "Papéis atualizados", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Falha ao salvar papéis", description: error.message, tone: "error" }),
  });

  const deletePeriodMutation = useMutation({
    mutationFn: () => api.deletePeriod(periodId as number),
    onSuccess: () => {
      setPeriodId(null);
      initialized.current = null;
      invalidate();
      setDeleteOpen(false);
      toast.push({ title: "Período excluído", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível excluir", description: error.message, tone: "error" }),
  });

  const createMutation = useMutation({
    mutationFn: (body: { label: string; start_date: string; end_date: string }) =>
      api.createPeriod(body),
    onSuccess: async (result) => {
      setCreateOpen(false);
      initialized.current = null;
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      setPeriodId(result.id);
      toast.push({ title: "Período criado", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível criar", description: error.message, tone: "error" }),
  });

  const selectedEvent = selected ? preview.existing.get(selected) ?? null : null;
  const selectedTarget = selected ? preview.desired.get(selected) ?? null : null;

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

  const addExtra = () => {
    if (!newDate) return;
    const name = newNoTemplate ? newName.trim() : "";
    const templateId = newNoTemplate ? null : newTemplate === "" ? (templates[0]?.id ?? null) : newTemplate;
    if (!templateId && !name) {
      toast.push({ title: "Dê um nome para a data", tone: "error" });
      return;
    }
    setExtras((current) => {
      const next = current.filter((extra) => extra.date !== newDate);
      return [...next, { date: newDate, template_id: templateId, name }];
    });
    setSelected(newDate);
    setNewDate("");
    setNewName("");
    setNewNoTemplate(false);
  };

  const removeSelected = () => {
    if (!selected) return;
    const extra = extras.find((item) => item.date === selected);
    if (extra) {
      setExtras((current) => current.filter((item) => item.date !== selected));
      setSelected(null);
      return;
    }
    const weekday = weekdayIndex(selected);
    setRecurrence((current) => {
      const next = { ...current };
      delete next[weekday];
      return next;
    });
  };

  const selectedWeekday = selected ? weekdayIndex(selected) : null;
  const selectedFromRecurrence = Boolean(
    selectedWeekday !== null && recurrence[selectedWeekday] !== undefined,
  );

  if (loadingBootstrap) {
    return <div className="p-6 text-xs text-muted">Carregando…</div>;
  }

  if (!periodId || !period) {
    return (
      <div>
        <PageHeader
          title="Período"
          subtitle="Defina o intervalo, os dias da semana e as datas avulsas. A escala sai daqui."
          actions={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> Novo período
            </Button>
          }
        />
        <div className="px-4 py-16 text-center">
          <Sparkles size={26} className="mx-auto text-faint" />
          <p className="mt-3 text-sm font-medium">Nenhum período selecionado</p>
          <p className="mt-1 text-xs text-muted">
            Um período é o intervalo de cultos que você vai montar, publicar e exportar.
          </p>
          <Button variant="primary" className="mt-4" onClick={() => setCreateOpen(true)}>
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

  return (
    <div className="pb-10">
      <PageHeader
        title="Período"
        subtitle="O intervalo e as datas que alimentam a escala. O que você vê à esquerda é o rascunho; nada é gravado até Salvar."
        meta={
          <>
            <span className="num">
              {formatDate(start)} a {formatDate(effectiveEnd)}
            </span>
            <span>·</span>
            <span>
              {dates.length} datas
              {preview.create.length > 0 ? ` · ${preview.create.length} a criar` : ""}
              {preview.remove.length > 0 ? ` · ${preview.remove.length} a remover` : ""}
            </span>
            <Badge tone={period.status === "published" ? "success" : "neutral"}>
              {period.status === "published" ? "Publicado" : "Rascunho"}
            </Badge>
            {dirty ? <Badge tone="warning">Não salvo</Badge> : null}
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(true)}>
              <Plus size={14} /> Novo
            </Button>
            <Button
              variant="primary"
              onClick={requestSave}
              disabled={saveMutation.isPending || !dirty}
            >
              <Check size={14} /> {saveMutation.isPending ? "Salvando…" : "Salvar"}
            </Button>
          </>
        }
      />

      {period.status === "published" ? (
        <div className="flex items-center gap-2 border-b border-warning/25 bg-warning/5 px-4 py-2 text-xs text-warning lg:px-6">
          <CircleAlert size={14} />
          Período publicado. Salvar alterações atualiza o documento e a cadeia de histórico.
        </div>
      ) : null}

      <div className="grid items-start gap-4 px-4 py-4 xl:grid-cols-[minmax(0,1fr)_360px] lg:px-6">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Intervalo</h2>
              <div className="flex gap-1" role="group" aria-label="Modo de criação">
                {(
                  [
                    ["duration", "Por duração"],
                    ["range", "Ponto a ponto"],
                  ] as const
                ).map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                    className={cn(
                      "h-7 rounded-[4px] border px-2 text-[11px] transition-colors",
                      mode === value
                        ? "border-accent/50 bg-accent/10 text-accent"
                        : "border-line text-muted hover:text-ink",
                    )}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2">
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
                <Field label="Fim" hint={start && effectiveEnd ? `${rangeDays(start, effectiveEnd).length} dias` : undefined}>
                  <DatePicker value={end} onChange={setEnd} min={start || undefined} />
                </Field>
              ) : (
                <Field label="Dias após o início" hint={start ? `termina em ${formatDate(effectiveEnd)}` : undefined}>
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
          </section>

          <section className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <div>
                <h2 className="text-[13px] font-semibold">Datas do período</h2>
                <p className="mt-0.5 text-[11px] text-faint">
                  Clique em uma data para editar à direita.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {preview.create.length > 0 ? (
                  <Badge tone="success">{preview.create.length} a criar</Badge>
                ) : null}
                {preview.remove.length > 0 ? (
                  <Badge tone="danger">{preview.remove.length} a remover</Badge>
                ) : null}
                {preview.keep.length > 0 ? (
                  <Badge tone="warning">{preview.keep.length} mantidas</Badge>
                ) : null}
              </div>
            </div>
            {dates.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <CalendarPlus size={24} className="mx-auto text-faint" />
                <p className="mt-3 text-sm font-medium">Nenhuma data</p>
                <p className="mt-1 text-xs text-muted">
                  Adicione um dia da semana ou uma data avulsa no painel à direita.
                </p>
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
                    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-sunken px-4 py-1.5 text-[11px] text-faint">
                      <span>{monthHeading(days[0]).replace(/^./, (char) => char.toUpperCase())}</span>
                      <span>{days.length} datas</span>
                    </div>
                    <div className="divide-y divide-line">
                      {days.map((day) => {
                        const target = preview.desired.get(day)!;
                        const event = preview.existing.get(day);
                        const isNew = !event;
                        const name =
                          target.name ??
                          templates.find((item) => item.id === target.template_id)?.name ??
                          "Sem modelo";
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => setSelected(day)}
                            aria-pressed={selected === day}
                            className={cn(
                              "flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-raised/40",
                              selected === day && "bg-raised/70",
                              target.origin === "extra" && "border-l-2 border-l-info",
                            )}
                          >
                            <span className="num w-[86px] shrink-0 text-[12px]">
                              {WEEKDAY_SHORT[weekdayIndex(day)].replace(/^./, (c) => c.toUpperCase())} ·{" "}
                              {formatDate(day).slice(0, 5)}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[13px]">{name}</span>
                            <span className="flex shrink-0 items-center gap-1">
                              {target.origin === "extra" ? <Badge tone="info">avulsa</Badge> : null}
                              {isNew ? <Badge tone="success">nova</Badge> : null}
                              {event?.origin === "kept" ? <Badge tone="warning">mantida</Badge> : null}
                              {event && event.origin !== "kept" && !isNew ? (
                                <span className="text-[11px] text-faint">
                                  {event.slots.filter((slot) => slot.member_id).length}/
                                  {event.slots.length}
                                </span>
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

          <section className="panel">
            <details>
              <summary className="flex cursor-pointer items-center justify-between px-4 py-2.5 text-[13px] font-semibold">
                Ajustes do solver
                <span className="text-[11px] font-normal text-faint">2 regras</span>
              </summary>
              <div className="flex flex-col gap-3 border-t border-line p-4">
                <p className="text-xs text-muted">
                  Cada membro tem um limite próprio de escalas a cada 30 dias, definido na{" "}
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
                    onClick={() => navigate("/equipe")}
                  >
                    <Link2 size={11} /> Equipe
                  </button>
                  .
                </p>
                <Switch
                  checked={fullParticipation}
                  onCheckedChange={setFullParticipation}
                  label="Todos servem pelo menos uma vez no período"
                />
                <Switch
                  checked={continuity !== "low"}
                  onCheckedChange={(checked) => setContinuity(checked ? "medium" : "low")}
                  label="Evitar a mesma pessoa em cultos seguidos"
                />
              </div>
            </details>
          </section>
        </div>

        <div className="flex flex-col gap-4 xl:sticky xl:top-4">
          <section className="panel">
            <div className="border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Nova data</h2>
            </div>
            <div className="flex flex-col gap-3 p-4">
              <Field label="Data">
                <DatePicker value={newDate} onChange={setNewDate} min={start} max={effectiveEnd} />
              </Field>
              <label className="flex items-center gap-2 text-[12px] text-muted">
                <input
                  type="checkbox"
                  checked={newNoTemplate}
                  onChange={(event) => setNewNoTemplate(event.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                />
                Sem modelo
              </label>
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
              <Button variant="secondary" onClick={addExtra} disabled={!newDate}>
                <Plus size={14} /> Adicionar data
              </Button>
            </div>
          </section>

          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">
                {selected ? formatDate(selected) : "Data selecionada"}
              </h2>
              {selected ? (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Remover data do rascunho"
                  onClick={removeSelected}
                >
                  <Trash2 size={14} />
                </Button>
              ) : null}
            </div>
            {!selected || !selectedTarget ? (
              <p className="px-4 py-6 text-xs text-muted">
                Escolha uma data na lista para trocar o modelo, nomear ou ajustar os papéis.
              </p>
            ) : (
              <div className="flex flex-col gap-3 p-4">
                <p className="text-[11px] text-faint">
                  {selectedFromRecurrence
                    ? `Vem da recorrência de ${weekdayName(selectedWeekday ?? 0).toLowerCase()}. Trocar o modelo muda todas as ${weekdayName(selectedWeekday ?? 0).toLowerCase()}s.`
                    : "Data avulsa: só esta data."}
                </p>
                {selectedTarget.template_id === null ? (
                  <Field label="Nome do culto">
                    <Input
                      value={
                        extras.find((extra) => extra.date === selected)?.name ??
                        selectedEvent?.name ??
                        ""
                      }
                      onChange={(event) =>
                        setExtras((current) =>
                          current.map((extra) =>
                            extra.date === selected ? { ...extra, name: event.target.value } : extra,
                          ),
                        )
                      }
                      placeholder="Vigília, ensaio"
                    />
                  </Field>
                ) : (
                  <Field label="Modelo">
                    <Select
                      value={selectedTarget.template_id}
                      onChange={(event) => {
                        const templateId = Number(event.target.value);
                        if (selectedFromRecurrence && selectedWeekday !== null) {
                          setRecurrence((current) => ({ ...current, [selectedWeekday]: templateId }));
                          return;
                        }
                        setExtras((current) =>
                          current.map((extra) =>
                            extra.date === selected
                              ? { ...extra, template_id: templateId, name: "" }
                              : extra,
                          ),
                        );
                      }}
                    >
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                {selectedTarget.origin === "extra" ? (
                  <label className="flex items-center gap-2 text-[12px] text-muted">
                    <input
                      type="checkbox"
                      checked={selectedTarget.template_id === null}
                      onChange={(event) => {
                        const noTemplate = event.target.checked;
                        setExtras((current) =>
                          current.map((extra) =>
                            extra.date === selected
                              ? {
                                  ...extra,
                                  template_id: noTemplate
                                    ? null
                                    : (templates[0]?.id ?? null),
                                  name: noTemplate ? extra.name : "",
                                }
                              : extra,
                          ),
                        );
                      }}
                      className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                    />
                    Sem modelo
                  </label>
                ) : null}

                <div className="border-t border-line pt-3">
                  <p className="mb-2 text-[11px] text-faint">
                    Papéis nesta data
                    {!selectedEvent ? " (salve o período para editar)" : ""}
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {roles.map((role) => {
                      const base = templates
                        .find((item) => item.id === selectedTarget.template_id)
                        ?.rules.find((rule) => rule.role_id === role.id);
                      const draft = demandDraft[role.id] ?? {
                        min: base?.min_qty ?? 0,
                        max: base?.max_qty ?? 0,
                      };
                      return (
                        <div key={role.id} className="grid grid-cols-[1fr_56px_56px] items-center gap-2">
                          <span className="truncate text-[12px]">{role.name}</span>
                          <Input
                            aria-label={`Mínimo de ${role.name}`}
                            type="number"
                            min={0}
                            disabled={!selectedEvent}
                            className="num h-7 text-[12px]"
                            value={draft.min}
                            onChange={(event) =>
                              setDemandDraft((current) => ({
                                ...current,
                                [role.id]: { ...draft, min: Number(event.target.value) },
                              }))
                            }
                          />
                          <Input
                            aria-label={`Máximo de ${role.name}`}
                            type="number"
                            min={0}
                            disabled={!selectedEvent}
                            className="num h-7 text-[12px]"
                            value={draft.max}
                            onChange={(event) =>
                              setDemandDraft((current) => ({
                                ...current,
                                [role.id]: { ...draft, max: Number(event.target.value) },
                              }))
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                  {selectedEvent ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2"
                      disabled={demandMutation.isPending}
                      onClick={() => demandMutation.mutate(selectedEvent)}
                    >
                      <Check size={13} /> Salvar papéis
                    </Button>
                  ) : null}
                </div>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Recorrência semanal</h2>
              <span className="text-[11px] text-faint">{Object.keys(recurrence).length} dias</span>
            </div>
            <div className="flex flex-col gap-2 p-4">
              {Object.keys(recurrence).length === 0 ? (
                <p className="text-xs text-muted">
                  Nada marcado. Um período novo começa vazio: escolha os dias que se repetem.
                </p>
              ) : null}
              {Object.entries(recurrence)
                .map(([key, value]) => ({ weekday: Number(key), templateId: value }))
                .sort((a, b) => a.weekday - b.weekday)
                .map((row) => (
                  <div key={row.weekday} className="flex items-center gap-2">
                    <span className="w-[76px] text-[12px]">{weekdayName(row.weekday)}</span>
                    <Select
                      aria-label={`Modelo de ${weekdayName(row.weekday)}`}
                      className="h-7 flex-1 text-xs"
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
                      onClick={() =>
                        setRecurrence((current) => {
                          const next = { ...current };
                          delete next[row.weekday];
                          return next;
                        })
                      }
                    >
                      <X size={14} />
                    </Button>
                  </div>
                ))}
              <div className="mt-1 flex items-end gap-2 border-t border-line pt-3">
                <Select
                  aria-label="Dia da semana"
                  className="h-8 text-xs"
                  value={newWeekday}
                  onChange={(event) => setNewWeekday(Number(event.target.value))}
                >
                  <option value="">Dia…</option>
                  {[0, 1, 2, 3, 4, 5, 6]
                    .filter((day) => recurrence[day] === undefined)
                    .map((day) => (
                      <option key={day} value={day}>
                        {weekdayName(day)}
                      </option>
                    ))}
                </Select>
                <Select
                  aria-label="Modelo do dia"
                  className="h-8 flex-1 text-xs"
                  value={newWeekdayTemplate === "" ? (templates[0]?.id ?? "") : newWeekdayTemplate}
                  onChange={(event) => setNewWeekdayTemplate(Number(event.target.value))}
                >
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </Select>
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Adicionar dia da semana"
                  disabled={newWeekday === ""}
                  onClick={() => {
                    if (newWeekday === "") return;
                    setRecurrence((current) => ({
                      ...current,
                      [Number(newWeekday)]:
                        newWeekdayTemplate === ""
                          ? (templates[0]?.id ?? 0)
                          : Number(newWeekdayTemplate),
                    }));
                    setNewWeekday("");
                  }}
                >
                  <Plus size={14} />
                </Button>
              </div>
            </div>
          </section>

          <section className="panel border-danger/20">
            <div className="border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-danger">Zona de risco</h2>
            </div>
            <div className="p-4">
              <p className="text-xs text-muted">
                Excluir apaga as datas e a escala. Despublique antes se o período estiver publicado.
              </p>
              <Button variant="danger" className="mt-3" onClick={() => setDeleteOpen(true)}>
                <Trash2 size={14} /> Excluir período
              </Button>
            </div>
          </section>
        </div>
      </div>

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
  onCreate: (body: { label: string; start_date: string; end_date: string }) => void;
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
      description="Começa hoje por padrão. Ajuste o intervalo e salve."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!ready || pending}
            onClick={() =>
              onCreate({ label: label.trim(), start_date: start, end_date: effectiveEnd })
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
              ["range", "Ponto a ponto"],
            ] as const
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                "h-7 rounded-[4px] border px-2 text-[11px] transition-colors",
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
            <Field label="Dias após o início" hint={`termina em ${formatDate(effectiveEnd)}`}>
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
        <p className="text-[11px] text-faint">
          A recorrência semanal começa vazia. Você escolhe os dias depois de criar.
        </p>
      </div>
    </DialogShell>
  );
}
