import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarPlus,
  Check,
  ChevronRight,
  CircleAlert,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBootstrap, useSchedule } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageHeader } from "../../components/PageHeader";
import {
  Badge,
  Button,
  ConfirmDialog,
  DialogShell,
  EmptyState,
  Field,
  Input,
  Select,
  Spinner,
  Switch,
  useToast,
} from "../../components/ui";
import { api } from "../../lib/api";
import { cn, formatDate, weekdayName } from "../../lib/utils";
import type { CustomDemand, ScheduleEvent } from "../../types";

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export function PeriodPage() {
  const { periodId, setPeriodId } = usePeriod();
  const { data: bootstrap, isLoading: loadingBootstrap } = useBootstrap();
  const { data: schedule } = useSchedule(periodId);
  const queryClient = useQueryClient();
  const toast = useToast();

  const [label, setLabel] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [fullParticipation, setFullParticipation] = useState(true);
  const [limitDays, setLimitDays] = useState(30);
  const [continuityWeight, setContinuityWeight] = useState("medium");
  const [recurrence, setRecurrence] = useState<Record<number, number | "">>({
    2: "",
    6: "",
  });
  const [newDate, setNewDate] = useState("");
  const [newTemplate, setNewTemplate] = useState<number | "">("");
  const [demandEvent, setDemandEvent] = useState<ScheduleEvent | null>(null);
  const [drafts, setDrafts] = useState<Record<number, { min: number; max: number }>>({});
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmPublishedSave, setConfirmPublishedSave] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newStart, setNewStart] = useState("");
  const [newEnd, setNewEnd] = useState("");

  const period = schedule?.period ?? null;
  const templates = bootstrap?.templates ?? [];
  const roles = bootstrap?.roles ?? [];

  useEffect(() => {
    if (!period) return;
    setLabel(period.label);
    setStartDate(period.start_date);
    setEndDate(period.end_date);
    setFullParticipation(period.full_participation);
    setLimitDays(period.limit_days);
    setContinuityWeight(period.continuity_weight);
  }, [period?.id, period?.label, period?.start_date, period?.end_date, period?.full_participation, period?.limit_days, period?.continuity_weight]);

  useEffect(() => {
    if (templates.length === 0) return;
    setRecurrence((current) => {
      const next = { ...current };
      for (const day of [2, 6]) {
        if (next[day] === "" || next[day] === undefined) {
          const fallback = day === 6 ? templates.find((t) => /domingo/i.test(t.name)) : templates.find((t) => /quarta/i.test(t.name));
          next[day] = (fallback ?? templates[0]).id;
        }
      }
      return next;
    });
    if (newTemplate === "") setNewTemplate(templates[0].id);
  }, [templates, newTemplate]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: ["schedule"] });
    queryClient.invalidateQueries({ queryKey: ["period"] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      api.updatePeriod(periodId as number, {
        label,
        start_date: startDate,
        end_date: endDate,
        full_participation: fullParticipation,
        limit_days: limitDays,
        continuity_weight: continuityWeight,
      }),
    onSuccess: () => {
      invalidate();
      toast.push({ title: "Período salvo", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Não foi possível salvar", description: error.message, tone: "error" }),
  });

  const generateMutation = useMutation({
    mutationFn: () => {
      const weekdays: Record<number, number> = {};
      for (const day of WEEKDAYS) {
        const value = recurrence[day];
        if (value !== "" && value !== undefined) weekdays[day] = Number(value);
      }
      return api.generate(periodId as number, weekdays);
    },
    onSuccess: (result) => {
      invalidate();
      toast.push({
        title: result.created > 0 ? `${result.created} datas criadas` : "Nenhuma data nova",
        description: result.created > 0 ? "As datas existentes foram preservadas." : "O período já tinha todas as datas dessa recorrência.",
        tone: "success",
      });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao gerar datas", description: error.message, tone: "error" }),
  });

  const addEventMutation = useMutation({
    mutationFn: () => api.addEvent(periodId as number, { date: newDate, template_id: Number(newTemplate) }),
    onSuccess: () => {
      setNewDate("");
      invalidate();
      toast.push({ title: "Data adicionada", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao adicionar", description: error.message, tone: "error" }),
  });

  const updateEventMutation = useMutation({
    mutationFn: ({ eventId, templateId }: { eventId: number; templateId: number }) =>
      api.updateEvent(eventId, templateId),
    onSuccess: () => invalidate(),
    onError: (error: Error) => toast.push({ title: "Falha ao trocar o modelo", description: error.message, tone: "error" }),
  });

  const deleteEventMutation = useMutation({
    mutationFn: (eventId: number) => api.deleteEvent(eventId),
    onSuccess: () => {
      invalidate();
      toast.push({ title: "Data removida", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao remover", description: error.message, tone: "error" }),
  });

  const deletePeriodMutation = useMutation({
    mutationFn: () => api.deletePeriod(periodId as number),
    onSuccess: () => {
      setPeriodId(null);
      invalidate();
      setDeleteOpen(false);
      toast.push({ title: "Período excluído", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Não foi possível excluir", description: error.message, tone: "error" }),
  });

  const createMutation = useMutation({
    mutationFn: () => api.createPeriod({ label: newLabel, start_date: newStart, end_date: newEnd }),
    onSuccess: async (result) => {
      setCreateOpen(false);
      setNewLabel("");
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      setPeriodId(result.id);
      toast.push({ title: "Período criado", description: "Agora defina a recorrência e gere as datas.", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Não foi possível criar", description: error.message, tone: "error" }),
  });

  const demandMutation = useMutation({
    mutationFn: async () => {
      if (!demandEvent) return;
      const template = templates.find((item) => item.id === demandEvent.template_id);
      for (const role of roles) {
        const base = template?.rules.find((rule) => rule.role_id === role.id);
        const override = demandEvent.custom_demands.find((item) => item.role_id === role.id);
        const draft = drafts[role.id] ?? {
          min: override?.min_qty ?? base?.min_qty ?? 0,
          max: override?.max_qty ?? base?.max_qty ?? 0,
        };
        const baseMin = base?.min_qty ?? 0;
        const baseMax = base?.max_qty ?? 0;
        const changed = draft.min !== baseMin || draft.max !== baseMax;
        const hasOverride = Boolean(override);
        if (changed || hasOverride) {
          await api.setDemand(demandEvent.id, {
            role_id: role.id,
            min_qty: changed ? draft.min : 0,
            max_qty: changed ? draft.max : 0,
            note: null,
          });
        }
      }
    },
    onSuccess: () => {
      setDemandEvent(null);
      invalidate();
      toast.push({ title: "Exceções atualizadas", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao salvar exceções", description: error.message, tone: "error" }),
  });

  const openDemands = (event: ScheduleEvent) => {
    setDemandEvent(event);
    const template = templates.find((item) => item.id === event.template_id);
    const next: Record<number, { min: number; max: number }> = {};
    for (const role of roles) {
      const override = event.custom_demands.find((item) => item.role_id === role.id);
      const base = template?.rules.find((rule) => rule.role_id === role.id);
      next[role.id] = {
        min: override?.min_qty ?? base?.min_qty ?? 0,
        max: override?.max_qty ?? base?.max_qty ?? 0,
      };
    }
    setDrafts(next);
  };

  const events = useMemo(() => schedule?.events ?? [], [schedule?.events]);

  const requestSave = () => {
    if (period?.status === "published") setConfirmPublishedSave(true);
    else saveMutation.mutate();
  };

  if (loadingBootstrap) return <div className="p-6"><Spinner /></div>;

  if (!periodId || !period) {
    return (
      <div>
        <PageHeader
          title="Período"
          subtitle="Crie o intervalo de datas, defina a recorrência semanal e ajuste as exceções."
          actions={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> Novo período
            </Button>
          }
        />
        <EmptyState
          icon={<Sparkles size={28} />}
          title="Nenhum período selecionado"
          description="Um período é o intervalo de cultos que você vai montar, publicar e exportar. Comece criando o primeiro."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              Criar período
            </Button>
          }
        />
        <CreatePeriodDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          label={newLabel}
          start={newStart}
          end={newEnd}
          setLabel={setNewLabel}
          setStart={setNewStart}
          setEnd={setNewEnd}
          pending={createMutation.isPending}
          onCreate={() => createMutation.mutate()}
        />
      </div>
    );
  }

  return (
    <div className="pb-10">
      <PageHeader
        title="Período"
        subtitle="O intervalo e as datas que alimentam a escala. Alterações em período publicado afetam o documento."
        meta={
          <>
            <span className="num">{formatDate(period.start_date)} a {formatDate(period.end_date)}</span>
            <span>·</span>
            <span>{events.length} datas</span>
            <span>·</span>
            <Badge tone={period.status === "published" ? "success" : "neutral"}>
              {period.status === "published" ? "Publicado" : "Rascunho"}
            </Badge>
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(true)}>
              <Plus size={14} /> Novo
            </Button>
            <Button variant="primary" onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending}>
              <Sparkles size={14} />
              {generateMutation.isPending ? "Gerando…" : "Gerar datas"}
            </Button>
          </>
        }
      />

      {period.status === "published" ? (
        <div className="flex items-center gap-2 border-b border-warning/25 bg-warning/5 px-4 py-2 text-xs text-warning lg:px-6">
          <CircleAlert size={14} />
          Período publicado. Alterar datas ou regras atualiza o documento e a cadeia de histórico dos próximos períodos.
        </div>
      ) : null}

      <div className="grid gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:px-6">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Dados do período</h2>
              <Button size="sm" onClick={requestSave} disabled={saveMutation.isPending}>
                <Check size={14} /> {saveMutation.isPending ? "Salvando…" : "Salvar"}
              </Button>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <Field label="Rótulo" className="sm:col-span-2">
                <Input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Dezembro 2026" />
              </Field>
              <Field label="Data inicial">
                <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
              </Field>
              <Field label="Data final">
                <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
              </Field>
            </div>
          </section>

          <section className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Datas do período</h2>
              <span className="text-[11px] text-faint">{events.length} eventos</span>
            </div>
            {events.length === 0 ? (
              <EmptyState
                icon={<CalendarPlus size={24} />}
                title="Sem datas ainda"
                description="Escolha os dias da semana na lateral e clique em Gerar datas. Você também pode adicionar uma data avulsa."
              />
            ) : (
              <div className="divide-y divide-line">
                {events.map((event) => (
                  <div key={event.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 hover:bg-raised/40">
                    <div className="w-[92px] shrink-0">
                      <p className="num text-[13px] font-medium">{formatDate(event.date)}</p>
                      <p className="text-[11px] text-faint">{event.weekday}</p>
                    </div>
                    <Select
                      aria-label={`Modelo de ${formatDate(event.date)}`}
                      className="h-7 w-[150px] text-xs"
                      value={event.template_id}
                      onChange={(change) =>
                        updateEventMutation.mutate({ eventId: event.id, templateId: Number(change.target.value) })
                      }
                    >
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </Select>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {event.custom_demands.length > 0 ? (
                        event.custom_demands.map((demand) => (
                          <Badge key={demand.id} tone="warning">
                            {demand.role}: {demand.min_qty}-{demand.max_qty}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-[11px] text-faint">Demanda do modelo</span>
                      )}
                    </div>
                    <div className="ml-auto flex items-center gap-1">
                      <Button size="sm" variant="ghost" onClick={() => openDemands(event)}>
                        Exceções
                        <ChevronRight size={13} />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Remover ${formatDate(event.date)}`}
                        onClick={() => deleteEventMutation.mutate(event.id)}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Data avulsa</h2>
            </div>
            <div className="flex flex-wrap items-end gap-2 p-4">
              <Field label="Data" className="w-[160px]">
                <Input type="date" value={newDate} onChange={(event) => setNewDate(event.target.value)} />
              </Field>
              <Field label="Modelo" className="w-[180px]">
                <Select value={newTemplate} onChange={(event) => setNewTemplate(Number(event.target.value))}>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                variant="secondary"
                disabled={!newDate || newTemplate === "" || addEventMutation.isPending}
                onClick={() => addEventMutation.mutate()}
              >
                <Plus size={14} /> Adicionar
              </Button>
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-4">
          <section className="panel">
            <div className="border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Recorrência semanal</h2>
              <p className="mt-0.5 text-[11px] text-faint">Marque os dias e escolha o modelo de cada um.</p>
            </div>
            <div className="flex flex-col gap-2 p-4">
              {WEEKDAYS.map((day) => {
                const active = recurrence[day] !== "" && recurrence[day] !== undefined;
                return (
                  <div key={day} className="flex items-center gap-2">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={active}
                      aria-label={weekdayName(day)}
                      onClick={() =>
                        setRecurrence((current) => ({
                          ...current,
                          [day]: active ? "" : templates[0]?.id ?? "",
                        }))
                      }
                      className={cn(
                        "flex h-4 w-4 items-center justify-center rounded-[3px] border",
                        active ? "border-accent bg-accent text-accent-ink" : "border-line-strong bg-sunken",
                      )}
                    >
                      {active ? <Check size={11} /> : null}
                    </button>
                    <span className={cn("w-16 text-[12px]", active ? "text-ink" : "text-faint")}>{weekdayName(day)}</span>
                    <Select
                      aria-label={`Modelo de ${weekdayName(day)}`}
                      className="h-7 flex-1 text-xs"
                      value={recurrence[day] ?? ""}
                      disabled={!active}
                      onChange={(event) =>
                        setRecurrence((current) => ({ ...current, [day]: Number(event.target.value) }))
                      }
                    >
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Regras do período</h2>
            </div>
            <div className="flex flex-col gap-3 p-4">
              <Switch checked={fullParticipation} onCheckedChange={setFullParticipation} label="Exigir participação total" />
              <Field label="Janela de descanso" hint="Dias considerados no limite de escalas por membro.">
                <Input
                  type="number"
                  min={0}
                  value={limitDays}
                  onChange={(event) => setLimitDays(Number(event.target.value))}
                />
              </Field>
              <Field label="Peso da continuidade" hint="Quanto o solver evita repetir a mesma pessoa em eventos próximos.">
                <Select value={continuityWeight} onChange={(event) => setContinuityWeight(event.target.value)}>
                  <option value="low">Baixo</option>
                  <option value="medium">Médio</option>
                  <option value="high">Alto</option>
                </Select>
              </Field>
              <Button variant="secondary" onClick={requestSave} disabled={saveMutation.isPending}>
                <Check size={14} /> Salvar regras
              </Button>
            </div>
          </section>

          <section className="panel border-danger/20">
            <div className="border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-danger">Zona de risco</h2>
            </div>
            <div className="p-4">
              <p className="text-xs text-muted">
                Excluir o período apaga as datas e a escala. Períodos publicados precisam ser despublicados antes.
              </p>
              <Button variant="danger" className="mt-3" onClick={() => setDeleteOpen(true)}>
                <Trash2 size={14} /> Excluir período
              </Button>
            </div>
          </section>
        </div>
      </div>

      <DialogShell
        open={Boolean(demandEvent)}
        onOpenChange={(open) => !open && setDemandEvent(null)}
        title="Exceções de demanda"
        description={
          demandEvent
            ? `${formatDate(demandEvent.date)} · ${demandEvent.template}`
            : undefined
        }
        width="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDemandEvent(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => demandMutation.mutate()} disabled={demandMutation.isPending}>
              {demandMutation.isPending ? "Salvando…" : "Salvar exceções"}
            </Button>
          </>
        }
      >
        {demandEvent ? (
          <div className="flex flex-col gap-2">
            <p className="mb-1 text-xs text-muted">
              O valor do modelo é a base. Alterar mínimo ou máximo cria uma exceção só nesta data.
            </p>
            {roles.map((role) => {
              const template = templates.find((item) => item.id === demandEvent.template_id);
              const base = template?.rules.find((rule) => rule.role_id === role.id);
              const draft = drafts[role.id] ?? { min: base?.min_qty ?? 0, max: base?.max_qty ?? 0 };
              return (
                <div key={role.id} className="grid grid-cols-[1fr_72px_72px_88px] items-center gap-2 rounded-[6px] border border-line px-3 py-2">
                  <div>
                    <p className="text-[13px]">{role.name}</p>
                    <p className="text-[11px] text-faint">modelo: {base?.min_qty ?? 0}-{base?.max_qty ?? 0}</p>
                  </div>
                  <Input
                    aria-label={`Mínimo de ${role.name}`}
                    type="number"
                    min={0}
                    value={draft.min}
                    onChange={(event) =>
                      setDrafts((current) => ({
                        ...current,
                        [role.id]: { ...draft, min: Number(event.target.value) },
                      }))
                    }
                  />
                  <Input
                    aria-label={`Máximo de ${role.name}`}
                    type="number"
                    min={0}
                    value={draft.max}
                    onChange={(event) =>
                      setDrafts((current) => ({
                        ...current,
                        [role.id]: { ...draft, max: Number(event.target.value) },
                      }))
                    }
                  />
                  <span className="text-[11px] text-faint">
                    {draft.min !== (base?.min_qty ?? 0) || draft.max !== (base?.max_qty ?? 0) ? (
                      <Badge tone="warning">
                        <CircleAlert size={11} /> alterado
                      </Badge>
                    ) : (
                      "igual"
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}
      </DialogShell>

      <CreatePeriodDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        label={newLabel}
        start={newStart}
        end={newEnd}
        setLabel={setNewLabel}
        setStart={setNewStart}
        setEnd={setNewEnd}
        pending={createMutation.isPending}
        onCreate={() => createMutation.mutate()}
      />

      <ConfirmDialog
        open={confirmPublishedSave}
        onOpenChange={setConfirmPublishedSave}
        title="Alterar período publicado"
        description="Este período já foi publicado. Salvar as alterações atualiza a publicação e o histórico usado pelo solver nos próximos períodos. Continuar?"
        confirmLabel="Salvar alterações"
        tone="primary"
        onConfirm={() => {
          setConfirmPublishedSave(false);
          saveMutation.mutate();
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Excluir período"
        description={`Isso apaga “${period.label}” e todas as datas e escalas ligadas a ele. Não dá para desfazer.`}
        confirmLabel="Excluir"
        onConfirm={() => deletePeriodMutation.mutate()}
      />
    </div>
  );
}

function CreatePeriodDialog({
  open,
  onOpenChange,
  label,
  start,
  end,
  setLabel,
  setStart,
  setEnd,
  pending,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  start: string;
  end: string;
  setLabel: (value: string) => void;
  setStart: (value: string) => void;
  setEnd: (value: string) => void;
  pending: boolean;
  onCreate: () => void;
}) {
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Novo período"
      description="Um intervalo de datas com um rótulo. A recorrência vem depois."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={onCreate} disabled={pending || !label || !start || !end}>
            {pending ? "Criando…" : "Criar período"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Rótulo">
          <Input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Janeiro 2027" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data inicial">
            <Input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </Field>
          <Field label="Data final">
            <Input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </Field>
        </div>
      </div>
    </DialogShell>
  );
}

export function DemandEditor({
  demand,
  onSave,
}: {
  demand: CustomDemand;
  onSave: (value: CustomDemand) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        value={demand.min_qty}
        type="number"
        onChange={(event) => onSave({ ...demand, min_qty: Number(event.target.value) })}
      />
      <Input
        value={demand.max_qty}
        type="number"
        onChange={(event) => onSave({ ...demand, max_qty: Number(event.target.value) })}
      />
    </div>
  );
}
