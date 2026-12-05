import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CircleAlert,
  History,
  Pin,
  PinOff,
  Plus,
  Play,
  Redo2,
  Search,
  Settings2,
  SlidersHorizontal,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useSchedule } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageContainer } from "../../components/PageContainer";
import { PageHeader } from "../../components/PageHeader";
import {
  Badge,
  Button,
  DialogShell,
  EmptyState,
  Field,
  Input,
  Select,
  SheetShell,
  Spinner,
  Switch,
  useToast,
} from "../../components/ui";
import { api } from "../../lib/api";
import { cn, contrastText, formatDate, plural, useMediaQuery } from "../../lib/utils";
import type { ScheduleEvent, Slot, SolveResult } from "../../types";

type Patch = { assignmentId: number; member_id?: number | null; pinned: boolean };
type SlotKey = { eventId: number; roleId: number; slotIndex: number };

export function SchedulePage() {
  const { periodId } = usePeriod();
  const navigate = useNavigate();
  const { data: schedule, isLoading } = useSchedule(periodId);
  const queryClient = useQueryClient();
  const toast = useToast();
  const desktop = useMediaQuery("(min-width: 1024px)");

  const [memberFilter, setMemberFilter] = useState<number | "all">("all");
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fullParticipation, setFullParticipation] = useState(true);
  const [continuity, setContinuity] = useState<"low" | "medium" | "high">("medium");
  const [selected, setSelected] = useState<SlotKey | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [solveResult, setSolveResult] = useState<SolveResult | null>(null);
  const [solveDiff, setSolveDiff] = useState<number | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<Patch[][]>([]);
  const [redoStack, setRedoStack] = useState<Patch[][]>([]);
  const beforeSolve = useRef<{ patches: Patch[]; keys: Record<number, string> } | null>(null);

  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
    setSelected(null);
    setSolveResult(null);
    setSolveDiff(null);
  }, [periodId]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["schedule", periodId] });
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: ["publications"] });
  };

  const patchMutation = useMutation({
    mutationFn: (patches: Patch[]) =>
      Promise.all(
        patches.map((patch) =>
          api.patchAssignment(patch.assignmentId, {
            ...(patch.member_id !== undefined ? { member_id: patch.member_id } : {}),
            pinned: patch.pinned,
          }),
        ),
      ),
    onSuccess: () => invalidate(),
    onError: (error: Error) => toast.push({ title: "Não foi possível editar", description: error.message, tone: "error" }),
  });

  const moveMutation = useMutation({
    mutationFn: ({ from, to }: { from: Slot; to: Slot }) =>
      api.moveAssignment(from.id, to.id),
    onSuccess: () => invalidate(),
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível mover", description: error.message, tone: "error" }),
  });

  const moveSlot = (fromId: number, toId: number) => {
    const slots = events.flatMap((event) => event.slots);
    const from = slots.find((slot) => slot.id === fromId);
    const to = slots.find((slot) => slot.id === toId);
    if (from && to && from.id !== to.id) moveMutation.mutate({ from, to });
  };

  const openSettings = () => {
    if (!schedule) return;
    setFullParticipation(schedule.period.full_participation);
    setContinuity(schedule.period.continuity_weight);
    setSettingsOpen(true);
  };

  const settingsMutation = useMutation({
    mutationFn: () =>
      api.updatePeriod(periodId as number, {
        full_participation: fullParticipation,
        continuity_weight: continuity,
      }),
    onSuccess: () => {
      setSettingsOpen(false);
      invalidate();
      toast.push({ title: "Ajustes salvos", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível salvar", description: error.message, tone: "error" }),
  });

  const solveMutation = useMutation({
    mutationFn: () => api.solve(periodId as number),
    onSuccess: (response) => {
      setJobId(response.job_id);
      setSolveResult(null);
      setSolveDiff(null);
      setJobError(null);
      const patches = allPatches(schedule);
      const keys: Record<number, string> = {};
      for (const event of schedule?.events ?? []) {
        for (const slot of event.slots) {
          keys[slot.id] = `${event.id}:${slot.role_id}:${slot.slot_index}`;
        }
      }
      beforeSolve.current = { patches, keys };
    },
    onError: (error: Error) => toast.push({ title: "Falha ao resolver", description: error.message, tone: "error" }),
  });

  useEffect(() => {
    if (!jobId) return;
    let alive = true;
    const timer = window.setInterval(async () => {
      try {
        const job = await api.job(jobId);
        if (!alive) return;
        if (job.status === "done" && job.result) {
          window.clearInterval(timer);
          setJobId(null);
          setSolveResult(job.result);
          invalidate();
          if (job.result.status === "optimal" || job.result.status === "feasible") {
            const snapshot = beforeSolve.current;
            if (snapshot && job.result.assignments) {
              const changed = snapshot.patches.filter(
                (patch) => job.result?.assignments?.[snapshot.keys[patch.assignmentId]] !== patch.member_id,
              ).length;
              setSolveDiff(changed);
              setUndoStack((stack) => [...stack, snapshot.patches]);
              setRedoStack([]);
            }
          }
          if (job.result.status !== "optimal" && job.result.status !== "feasible") {
            toast.push({
              title: "O solver não fechou a escala",
              description: job.result.diagnostics.find((item) => item.level === "error")?.message ?? "Veja o diagnóstico.",
              tone: "error",
            });
          }
        } else if (job.status === "error") {
          window.clearInterval(timer);
          setJobId(null);
          setJobError(job.detail ?? "Erro no solver");
        }
      } catch (error) {
        if (!alive) return;
        window.clearInterval(timer);
        setJobId(null);
        setJobError(error instanceof Error ? error.message : "Erro no solver");
      }
    }, 700);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [jobId]);

  const events = schedule?.events ?? [];
  const members = schedule?.members ?? [];
  const realConflicts = (schedule?.conflicts ?? []).filter(
    (conflict) => conflict.type !== "open_mandatory",
  );
  const conflictIds = new Set(realConflicts.map((conflict) => conflict.assignment_id));
  const columns = useMemo(() => buildColumns(events), [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      if (onlyConflicts && !event.slots.some((slot) => conflictIds.has(slot.id))) return false;
      if (onlyOpen && !event.slots.some((slot) => !slot.member_id)) return false;
      return true;
    });
  }, [events, onlyConflicts, onlyOpen, conflictIds]);

  const selectedEvent = selected ? events.find((event) => event.id === selected.eventId) ?? null : null;
  const selectedSlot = selectedEvent
    ? selectedEvent.slots.find(
        (slot) => slot.role_id === selected?.roleId && slot.slot_index === selected?.slotIndex,
      ) ?? null
    : null;
  const firstEventDate = events[0]?.date ?? null;

  const currentPatch = (assignmentId: number): Patch | null => {
    for (const event of events) {
      for (const slot of event.slots) {
        if (slot.id === assignmentId) return { assignmentId, member_id: slot.member_id, pinned: slot.pinned };
      }
    }
    return null;
  };

  const editSlot = (slot: Slot, memberId: number | null, pinned?: boolean) => {
    const previous = currentPatch(slot.id);
    if (!previous) return;
    setUndoStack((stack) => [...stack, [previous]]);
    setRedoStack([]);
    patchMutation.mutate([{ assignmentId: slot.id, member_id: memberId, pinned: pinned ?? slot.pinned }]);
  };

  const togglePin = (slot: Slot) => {
    if (!slot.member_id) return;
    const previous = currentPatch(slot.id);
    if (!previous) return;
    setUndoStack((stack) => [...stack, [previous]]);
    setRedoStack([]);
    patchMutation.mutate([{ assignmentId: slot.id, pinned: !slot.pinned }]);
  };

  const undo = () => {
    const entry = undoStack[undoStack.length - 1];
    if (!entry) return;
    const current = entry
      .map((patch) => currentPatch(patch.assignmentId))
      .filter((patch): patch is Patch => Boolean(patch));
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack, current]);
    patchMutation.mutate(entry);
  };

  const redo = () => {
    const entry = redoStack[redoStack.length - 1];
    if (!entry) return;
    const current = entry
      .map((patch) => currentPatch(patch.assignmentId))
      .filter((patch): patch is Patch => Boolean(patch));
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack, current]);
    patchMutation.mutate(entry);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (event.key === "Escape") {
        setSelected(null);
        return;
      }
      if (selectedSlot && !typing) {
        if (event.key === "Backspace") {
          event.preventDefault();
          editSlot(selectedSlot, null, false);
          return;
        }
        if (event.key.toLowerCase() === "p") {
          event.preventDefault();
          togglePin(selectedSlot);
          return;
        }
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "z" && event.shiftKey) {
        event.preventDefault();
        redo();
      } else if (event.key.toLowerCase() === "z") {
        event.preventDefault();
        undo();
      } else if (event.key === "Enter") {
        event.preventDefault();
        solveMutation.mutate();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  if (!periodId) {
    return (
      <PageContainer>
        <PageHeader title="Escala" subtitle="Monte a escala do período e publique o documento." />
        <EmptyState
          icon={<Wand2 size={28} />}
          title="Nenhum período selecionado"
          description="Crie um período e gere as datas para começar a escalar."
          action={
            <Button variant="primary" onClick={() => navigate("/periodo")}>
              <Plus size={14} /> Criar período
            </Button>
          }
        />
      </PageContainer>
    );
  }

  if (isLoading || !schedule) {
    return (
      <PageContainer>
        <div className="py-6"><Spinner /></div>
      </PageContainer>
    );
  }

  const openMandatory = events.flatMap((event) =>
    event.slots.filter((slot) => slot.mandatory && !slot.member_id),
  ).length;
  const activeFilters =
    (memberFilter !== "all" ? 1 : 0) + (onlyConflicts ? 1 : 0) + (onlyOpen ? 1 : 0);
  const clearFilters = () => {
    setMemberFilter("all");
    setOnlyConflicts(false);
    setOnlyOpen(false);
  };

  return (
    <PageContainer className="h-full min-h-0">
      <PageHeader
        title="Escala"
        subtitle="Resolva, ajuste e publique."
        meta={
          <>
            {openMandatory > 0 ? (
              <span className="text-warning">{plural(openMandatory, "vaga aberta", "vagas abertas")}</span>
            ) : null}
            {realConflicts.length > 0 ? (
              <span className="text-danger">{plural(realConflicts.length, "conflito", "conflitos")}</span>
            ) : null}
          </>
        }
        actions={
          <>
            <div className="flex items-center gap-0.5 rounded-[6px] border border-line bg-surface p-0.5">
              <Button size="icon" variant="ghost" onClick={undo} disabled={undoStack.length === 0} aria-label="Desfazer">
                <Undo2 size={14} />
              </Button>
              <Button size="icon" variant="ghost" onClick={redo} disabled={redoStack.length === 0} aria-label="Refazer">
                <Redo2 size={14} />
              </Button>
            </div>
            <Button variant="primary" onClick={() => solveMutation.mutate()} disabled={Boolean(jobId)}>
              <Play size={14} /> {jobId ? "Resolvendo…" : "Resolver"}
            </Button>
            <Button variant="secondary" onClick={() => navigate("/publicar")}>
              <span className="hidden sm:inline">Próximo: Publicar</span>
              <span className="sm:hidden">Publicar</span>
              <ArrowRight size={14} />
            </Button>
          </>
        }
      />

      {jobId ? (
        <div className="flex items-center gap-2 border-b border-line bg-info/5 py-2 text-[13.5px] text-info">
          <Spinner label="O solver está trabalhando" />
          <span className="text-muted">Isso pode levar alguns segundos.</span>
        </div>
      ) : null}

      {jobError ? (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger/5 py-2 text-[13.5px] text-danger">
          <CircleAlert size={14} /> {jobError}
        </div>
      ) : null}

      {solveResult ? (
        <SolveBanner
          result={solveResult}
          diff={solveDiff}
          onDismiss={() => {
            setSolveResult(null);
            setSolveDiff(null);
          }}
          onUndo={() => {
            undo();
            setSolveResult(null);
            setSolveDiff(null);
          }}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-b border-line py-2">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={filtersOpen}
          aria-controls="schedule-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal size={14} /> Filtros
          {activeFilters > 0 ? <Badge>{activeFilters}</Badge> : null}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={openSettings}
          aria-label="Ajustes do solver"
          title="Ajustes do solver"
        >
          <Settings2 size={14} /> Ajustes
        </Button>
        <span className="ml-auto text-[13.5px] text-faint">
          {filteredEvents.length} de {events.length} datas
        </span>
      </div>

      {filtersOpen ? (
        <div
          id="schedule-filters"
          className="flex flex-col gap-3 border-b border-line bg-surface py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-[52px] shrink-0 text-[13.5px] text-faint">Carga</span>
            {members.map((member) => {
              const active = memberFilter === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setMemberFilter(active ? "all" : member.id)}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center gap-2 rounded-[6px] border px-2 text-[13.5px]",
                    active
                      ? "border-line-strong bg-raised text-ink"
                      : "border-line bg-sunken text-muted hover:text-ink",
                  )}
                  title={`${member.name} · ${member.window_load ?? member.load}/${member.max_shifts} em 30 dias`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: member.color }} />
                  {member.name.split(" ")[0]}
                  <span className="num text-[13.5px] text-faint">
                    {member.window_load ?? member.load}/{member.max_shifts}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-[52px] shrink-0 text-[13.5px] text-faint">Mostrar</span>
            <button
              type="button"
              aria-pressed={onlyConflicts}
              onClick={() => setOnlyConflicts((value) => !value)}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-[6px] border px-2 text-[13.5px]",
                onlyConflicts
                  ? "border-danger/40 bg-danger/10 text-danger"
                  : "border-line bg-sunken text-muted hover:text-ink",
              )}
            >
              <AlertTriangle size={12} /> Conflitos
            </button>
            <button
              type="button"
              aria-pressed={onlyOpen}
              onClick={() => setOnlyOpen((value) => !value)}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-[6px] border px-2 text-[13.5px]",
                onlyOpen
                  ? "border-warning/40 bg-warning/10 text-warning"
                  : "border-line bg-sunken text-muted hover:text-ink",
              )}
            >
              <CircleAlert size={12} /> Vagas abertas
            </button>
            {activeFilters > 0 ? (
              <Button size="sm" variant="ghost" onClick={clearFilters}>
                <X size={12} /> Limpar
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="min-h-0 min-w-0 flex-1 overflow-auto scroll-thin">
        {events.length === 0 ? (
          <EmptyState
            icon={<Wand2 size={26} />}
            title="Sem datas para escalar"
            description="Gere as datas na tela Período e volte para resolver a escala."
          />
        ) : filteredEvents.length === 0 ? (
          <EmptyState
            icon={<SlidersHorizontal size={26} />}
            title="Nenhuma data com esses filtros"
            description="Ajuste ou limpe os filtros para ver a escala."
            action={
              <Button size="sm" variant="secondary" onClick={clearFilters}>
                <X size={12} /> Limpar filtros
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <table className="w-full min-w-max border-separate border-spacing-0 text-[13.5px]">
                <thead>
              <tr>
                <th
                  rowSpan={2}
                  className="sticky left-0 top-0 z-30 w-[104px] border-b border-r border-line bg-sunken px-2 py-1.5 text-left text-[13.5px] font-medium text-faint"
                >
                  Dia · Data
                </th>
                <th
                  rowSpan={2}
                  className="sticky left-[104px] top-0 z-30 w-[132px] border-b border-r border-line bg-sunken px-2 py-1.5 text-left text-[13.5px] font-medium text-faint"
                >
                  Evento
                </th>
                {columns.map((column) => (
                  <th
                    key={column.roleId}
                    colSpan={column.count}
                    className="sticky top-0 z-20 border-b border-r border-line bg-sunken px-2 py-1.5 text-center text-[13.5px] font-semibold text-muted"
                  >
                    {column.name}
                  </th>
                ))}
              </tr>
              <tr>
                {columns.flatMap((column) =>
                  Array.from({ length: column.count }, (_, index) => (
                    <th
                      key={`${column.roleId}-${index}`}
                      className="sticky top-[29px] z-20 w-[118px] border-b border-r border-line bg-sunken px-2 py-1 text-center text-[13.5px] font-medium text-faint"
                    >
                      {index + 1}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((event) => (
                <tr key={event.id} className="group bg-surface even:bg-[var(--color-surface-alt)]">
                  <td className="sticky left-0 z-10 border-b border-r border-line bg-surface px-2 py-1.5 group-even:bg-[var(--color-surface-alt)]">
                    <p className="num text-[13.5px] font-medium">
                      {event.weekday.slice(0, 3)} · {formatDate(event.date).slice(0, 5)}
                    </p>
                  </td>
                  <td className="sticky left-[104px] z-10 border-b border-r border-line bg-surface px-2 py-1.5 group-even:bg-[var(--color-surface-alt)]">
                    <p className="truncate text-[13.5px]" title={event.name ?? event.template ?? "Sem modelo"}>
                      {event.name ?? event.template ?? "Sem modelo"}
                    </p>
                    <p className="flex items-center gap-1 text-[13.5px] text-faint">
                      {event.origin !== "recurrence" ? (
                        <span className={event.origin === "extra" ? "text-info" : "text-warning"}>
                          {event.origin === "extra" ? "avulsa" : "mantida"}
                        </span>
                      ) : null}
                      <span>{plural(event.slots.length, "vaga", "vagas")}</span>
                    </p>
                  </td>
                  {columns.flatMap((column) =>
                    Array.from({ length: column.count }, (_, index) => {
                      const slot = event.slots.find(
                        (item) => item.role_id === column.roleId && item.slot_index === index + 1,
                      );
                      if (!slot) {
                        return (
                          <td
                            key={`${event.id}-${column.roleId}-${index}`}
                            className="border-b border-r border-line px-1 py-1"
                          >
                            <div className="h-10" />
                          </td>
                        );
                      }
                      const dimmed = memberFilter !== "all" && slot.member_id !== memberFilter;
                      const hasConflict = conflictIds.has(slot.id);
                      return (
                        <td key={slot.id} className="border-b border-r border-line p-1">
                          <button
                            type="button"
                            draggable={desktop && Boolean(slot.member)}
                            onDragStart={(event) => {
                              event.currentTarget.blur();
                              event.dataTransfer.setData("text/plain", String(slot.id));
                              event.dataTransfer.effectAllowed = "move";
                            }}
                            onDragOver={(event) => {
                              if (desktop) event.preventDefault();
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              const fromId = Number(event.dataTransfer.getData("text/plain"));
                              const from = events
                                .flatMap((item) => item.slots)
                                .find((item) => item.id === fromId);
                              if (from && from.id !== slot.id) {
                                moveMutation.mutate({ from, to: slot });
                              }
                            }}
                            onClick={() => setSelected({ eventId: event.id, roleId: slot.role_id, slotIndex: slot.slot_index })}
                            className={cn(
                              "relative flex h-10 w-full items-center justify-center gap-1 overflow-hidden rounded-[4px] px-1 text-[13.5px] font-medium transition-opacity",
                              slot.member
                                ? "cursor-grab active:cursor-grabbing"
                                : "border border-dashed border-line text-faint hover:border-line-strong hover:text-ink",
                              hasConflict && "ring-1 ring-danger",
                              dimmed && "opacity-30",
                            )}
                            style={
                              slot.member && slot.member_color
                                ? { background: slot.member_color, color: contrastText(slot.member_color) }
                                : undefined
                            }
                            title={
                              slot.member
                                ? `${slot.member}${slot.pinned ? " · fixado" : ""}${hasConflict ? " · conflito" : ""} · arraste para trocar`
                                : "Vaga aberta · solte alguém aqui"
                            }
                          >
                            {slot.pinned ? <Pin size={9} className="absolute right-1 top-0.5 opacity-70" /> : null}
                            {hasConflict ? <AlertTriangle size={9} className="absolute left-1 top-0.5 text-danger" /> : null}
                            <span className="truncate">{slot.member ?? "+"}</span>
                          </button>
                        </td>
                      );
                    }),
                  )}
                </tr>
              ))}
                </tbody>
              </table>
            </div>
            <MobileSchedule
              events={filteredEvents}
              conflictIds={conflictIds}
              onSelect={(eventId, roleId, slotIndex) => setSelected({ eventId, roleId, slotIndex })}
              onMove={moveSlot}
            />
          </>
        )}
      </div>

      <SlotInspector
        open={Boolean(selectedSlot)}
        onOpenChange={(open) => !open && setSelected(null)}
        slot={selectedSlot}
        event={selectedEvent}
        schedule={schedule}
        firstEventDate={firstEventDate}
        onAssign={(memberId, pinned) => selectedSlot && editSlot(selectedSlot, memberId, pinned)}
        onPin={() => selectedSlot && togglePin(selectedSlot)}
        onClear={() => selectedSlot && editSlot(selectedSlot, null, false)}
      />

      <DialogShell
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title="Ajustes do solver"
        description="Valem para a próxima vez que você resolver a escala."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSettingsOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => settingsMutation.mutate()}
              disabled={settingsMutation.isPending}
            >
              <Check size={14} /> {settingsMutation.isPending ? "Salvando…" : "Salvar ajustes"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Switch
            checked={fullParticipation}
            onCheckedChange={setFullParticipation}
            label="Todos servem pelo menos uma vez no período"
          />
          <div className="flex items-start justify-between gap-4">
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
          <p className="border-t border-line pt-3 text-[13.5px] text-faint">
            Cada pessoa tem um limite próprio de escalas a cada 30 dias, definido na Equipe.
          </p>
        </div>
      </DialogShell>

    </PageContainer>
  );
}

function MobileSchedule({
  events,
  conflictIds,
  onSelect,
  onMove,
}: {
  events: ScheduleEvent[];
  conflictIds: Set<number | null>;
  onSelect: (eventId: number, roleId: number, slotIndex: number) => void;
  onMove: (fromId: number, toId: number) => void;
}) {
  const [drag, setDrag] = useState<{ fromId: number; overId: number | null } | null>(null);
  const dragRef = useRef<{ fromId: number; overId: number | null } | null>(null);
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const scrollParent = useRef<HTMLElement | null>(null);
  const suppressClick = useRef(false);

  const updateDrag = (next: { fromId: number; overId: number | null } | null) => {
    dragRef.current = next;
    setDrag(next);
  };

  const clearTimer = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const restoreScroll = () => {
    if (scrollParent.current) {
      scrollParent.current.style.overflow = "";
      scrollParent.current = null;
    }
  };

  const endDrag = () => {
    clearTimer();
    restoreScroll();
    start.current = null;
    updateDrag(null);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, slot: Slot) => {
    if (event.pointerType === "mouse" || !slot.member) return;
    start.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    scrollParent.current = event.currentTarget.closest("main");
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // synthetic pointer events do not own a real pointer
    }
    timer.current = window.setTimeout(() => {
      if (scrollParent.current) scrollParent.current.style.overflow = "hidden";
      updateDrag({ fromId: slot.id, overId: null });
      navigator.vibrate?.(10);
    }, 280);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!start.current) return;
    if (!dragRef.current) {
      const dx = Math.abs(event.clientX - start.current.x);
      const dy = Math.abs(event.clientY - start.current.y);
      if (dx > 8 || dy > 8) {
        clearTimer();
        start.current = null;
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          // ignore
        }
      }
      return;
    }
    event.preventDefault();
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-slot-id]");
    const overId = target ? Number(target.dataset.slotId) : null;
    updateDrag({ ...dragRef.current, overId });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!start.current) return;
    clearTimer();
    if (current) {
      const target = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-slot-id]");
      const toId = target ? Number(target.dataset.slotId) : null;
      if (toId && toId !== current.fromId) onMove(current.fromId, toId);
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
    endDrag();
  };

  const handleClick = (eventId: number, roleId: number, slotIndex: number) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onSelect(eventId, roleId, slotIndex);
  };

  return (
    <div className="divide-y divide-line md:hidden">
      {events.map((event) => {
        const title = event.name ?? event.template ?? "Sem modelo";
        return (
          <section key={event.id} className="bg-surface">
            <div className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="num text-[13.5px] text-faint">
                  {event.weekday.slice(0, 3)} · {formatDate(event.date).slice(0, 5)}
                </p>
                <p className="truncate text-[14.5px] font-medium" title={title}>
                  {title}
                </p>
              </div>
              <span className="shrink-0 text-[13.5px] text-faint">
                {plural(event.slots.length, "vaga", "vagas")}
              </span>
            </div>
            <div className="flex flex-col gap-1.5 px-3 pb-3">
              {event.slots.map((slot) => {
                const conflict = conflictIds.has(slot.id);
                const filled = Boolean(slot.member);
                const dragging = drag?.fromId === slot.id;
                const target = drag?.overId === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    data-mobile-slot
                    data-slot-id={slot.id}
                    data-dragging={dragging || undefined}
                    data-target={target || undefined}
                    onPointerDown={(event) => handlePointerDown(event, slot)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={endDrag}
                    onContextMenu={(event) => event.preventDefault()}
                    onClick={() => handleClick(event.id, slot.role_id, slot.slot_index)}
                    className={cn(
                      "flex min-h-11 touch-pan-y select-none items-center justify-between gap-3 rounded-[6px] border px-3 py-1.5 text-left transition-shadow",
                      filled
                        ? "border-transparent"
                        : "border-dashed border-line-strong text-muted",
                      slot.mandatory && !filled && "border-warning/50",
                      dragging && "opacity-40",
                      target && "ring-2 ring-accent ring-inset",
                    )}
                    style={
                      filled && slot.member_color
                        ? { background: slot.member_color, color: contrastText(slot.member_color) }
                        : undefined
                    }
                  >
                    <span className="min-w-0">
                      <span className={cn("block text-[12.5px]", filled ? "opacity-70" : "text-faint")}>
                        {slot.role} {slot.slot_index}
                      </span>
                      <span className="block truncate text-[14px] font-medium">
                        {slot.member ?? "Vaga aberta"}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {slot.pinned ? <Pin size={11} className="opacity-70" /> : null}
                      {conflict ? <AlertTriangle size={12} className="text-danger" /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function allPatches(schedule: ReturnType<typeof useSchedule>["data"]): Patch[] {
  if (!schedule) return [];
  return schedule.events.flatMap((event) =>
    event.slots.map((slot) => ({
      assignmentId: slot.id,
      member_id: slot.member_id,
      pinned: slot.pinned,
    })),
  );
}

function buildColumns(events: ScheduleEvent[]) {
  const map = new Map<number, { roleId: number; name: string; count: number }>();
  for (const event of events) {
    for (const slot of event.slots) {
      const current = map.get(slot.role_id);
      if (!current) map.set(slot.role_id, { roleId: slot.role_id, name: slot.role, count: slot.slot_index });
      else current.count = Math.max(current.count, slot.slot_index);
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function SolveBanner({
  result,
  diff,
  onDismiss,
  onUndo,
}: {
  result: SolveResult;
  diff: number | null;
  onDismiss: () => void;
  onUndo: () => void;
}) {
  const navigate = useNavigate();
  const success = result.status === "optimal" || result.status === "feasible";
  const errors = result.diagnostics.filter((item) => item.level === "error");
  return (
    <div
      className={cn(
        "flex flex-wrap items-start gap-3 border-b py-2.5",
        success ? "border-success/25 bg-success/5" : "border-danger/30 bg-danger/5",
      )}
    >
      <div className="mt-0.5">
        {success ? <Check size={15} className="text-success" /> : <AlertTriangle size={15} className="text-danger" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[14.5px] font-medium", success ? "text-success" : "text-danger")}>
          {success ? "Escala resolvida" : "Não foi possível fechar a escala"}
          {success && diff !== null ? ` · ${plural(diff, "vaga alterada", "vagas alteradas")}` : ""}
        </p>
        {success ? (
          result.continuity_warnings.length > 0 ? (
            <p className="mt-0.5 text-[13.5px] text-warning">
              {plural(result.continuity_warnings.length, "repetição", "repetições")} em eventos próximos. A escala continua válida.
            </p>
          ) : (
            <p className="mt-0.5 text-[13.5px] text-muted">Sem repetições problemáticas na fronteira.</p>
          )
        ) : (
          <ul className="mt-1 space-y-1 text-[13.5px] text-muted">
            {errors.slice(0, 4).map((item) => (
              <li key={`${item.code}-${item.message}`}>
                {item.message} {item.action ? <span className="text-faint">{item.action}</span> : null}
              </li>
            ))}
          </ul>
        )}
        {success ? (
          <button
            type="button"
            onClick={() => navigate("/publicar")}
            className="mt-1.5 inline-flex items-center gap-1 text-[13.5px] text-accent hover:underline"
          >
            Próximo: Publicar <ArrowRight size={12} />
          </button>
        ) : null}
      </div>
      {success ? (
        <Button size="sm" variant="ghost" onClick={onUndo}>
          <Undo2 size={13} /> Desfazer
        </Button>
      ) : null}
      <Button size="icon" variant="ghost" onClick={onDismiss} aria-label="Fechar resultado">
        <X size={14} />
      </Button>
    </div>
  );
}

function SlotInspector({
  open,
  onOpenChange,
  slot,
  event,
  schedule,
  firstEventDate,
  onAssign,
  onPin,
  onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slot: Slot | null;
  event: ScheduleEvent | null;
  schedule: ReturnType<typeof useSchedule>["data"];
  firstEventDate: string | null;
  onAssign: (memberId: number | null, pinned?: boolean) => void;
  onPin: () => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  useEffect(() => setQuery(""), [slot?.id]);

  if (!slot || !event || !schedule) return null;
  const unavailable = new Set(
    (schedule.unavailabilities ?? [])
      .filter((row) => row.date === event.date)
      .map((row) => row.member_id),
  );
  const assignedToday = new Map<number, number>();
  for (const other of schedule.events) {
    if (other.id === event.id || other.date !== event.date) continue;
    for (const item of other.slots) {
      if (item.member_id) assignedToday.set(item.member_id, (assignedToday.get(item.member_id) ?? 0) + 1);
    }
  }
  for (const item of event.slots) {
    if (item.id !== slot.id && item.member_id) {
      assignedToday.set(item.member_id, (assignedToday.get(item.member_id) ?? 0) + 1);
    }
  }
  const lastPublished = schedule.last_published ?? {};
  const boundary = new Set(schedule.boundary_members ?? []);

  const rows = schedule.members
    .map((member) => {
      const hasRole = member.roles.some((role) => role.id === slot.role_id);
      const isUnavailable = unavailable.has(member.id);
      const alreadyToday = assignedToday.has(member.id);
      const currentLoad = member.window_load ?? member.load ?? 0;
      const overLimit = currentLoad >= member.max_shifts && member.id !== slot.member_id;
      let reason = "";
      if (!member.active) reason = "Inativo";
      else if (!hasRole) reason = "Sem o papel";
      else if (isUnavailable) reason = "Indisponível nesta data";
      else if (alreadyToday) reason = "Já escalado nesta data";
      else if (overLimit) reason = "Limite atingido";
      const lessDesirable =
        !reason && boundary.has(member.id) && firstEventDate === event.date;
      return { member, eligible: !reason, reason, lessDesirable };
    })
    .filter((row) => {
      if (!query) return true;
      return row.member.name.toLowerCase().includes(query.toLowerCase());
    });

  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title={`${slot.member ?? "Vaga aberta"}`}
      description={`${formatDate(event.date)} · ${event.name ?? event.template ?? "Sem modelo"} · ${slot.role} ${slot.slot_index}`}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onPin} disabled={!slot.member_id}>
            {slot.pinned ? <PinOff size={14} /> : <Pin size={14} />}
            {slot.pinned ? "Desafixar" : "Fixar escolha"}
          </Button>
          <Button variant="danger" onClick={onClear}>
            <X size={14} /> Remover
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          {slot.member && slot.member_color ? (
            <span className="flex h-8 w-8 items-center justify-center rounded-full text-[13.5px] font-semibold" style={{ background: slot.member_color, color: contrastText(slot.member_color) }}>
              {slot.member.slice(0, 1)}
            </span>
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-line text-faint">?</span>
          )}
          <div>
            <p className="text-[14.5px] font-medium">{slot.member ?? "Ninguém escalado"}</p>
            <p className="text-[13.5px] text-faint">
              {slot.member ? `${slot.role} ${slot.slot_index}` : "Escolha um membro abaixo"}
              {slot.member && lastPublished[String(slot.member_id)] ? ` · última escala ${formatDate(lastPublished[String(slot.member_id)])}` : ""}
            </p>
          </div>
          {slot.pinned ? <Badge tone="info"><Pin size={10} /> fixado</Badge> : null}
        </div>

        <Field label="Buscar membro">
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2 top-2 text-faint" />
            <Input className="pl-7" value={query} onChange={(change) => setQuery(change.target.value)} placeholder="Nome" />
          </div>
        </Field>

        <div className="flex flex-col gap-1">
          {rows.length === 0 ? (
            <p className="py-4 text-center text-[13.5px] text-muted">Nenhum membro encontrado.</p>
          ) : (
            rows.map(({ member, eligible, reason, lessDesirable }) => (
              <button
                key={member.id}
                type="button"
                data-member-option
                disabled={!eligible}
                onClick={() => onAssign(member.id)}
                className={cn(
                  "flex items-center gap-2 rounded-[6px] border px-2 py-1.5 text-left",
                  member.id === slot.member_id
                    ? "border-accent/40 bg-accent/10"
                    : "border-line bg-sunken hover:border-line-strong",
                  !eligible && "opacity-45",
                )}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: member.color }} />
                <span className="flex-1 text-[13.5px]">{member.name}</span>
                {lessDesirable ? <Badge tone="warning">menos desejável</Badge> : null}
                {eligible ? (
                  <span className="num text-[13.5px] text-faint">
                    {member.window_load ?? member.load}/{member.max_shifts}
                  </span>
                ) : (
                  <span className="text-[13.5px] text-faint">{reason}</span>
                )}
              </button>
            ))
          )}
        </div>

        <div className="rounded-[6px] border border-line bg-sunken p-2.5">
          <p className="flex items-center gap-2 text-[13.5px] text-faint">
            <History size={11} /> Escalas anteriores
          </p>
          <p className="mt-1 text-[13.5px] text-muted">
            {schedule.continuity.previous_period
              ? `Publicação anterior: ${schedule.continuity.previous_period.label} · última data ${formatDate(schedule.continuity.previous_period.last_event_date)}`
              : "Sem publicação anterior. Este é o começo da cadeia."}
          </p>
          <p className="mt-1 text-[13.5px] text-faint">
            Repetir alguém em eventos consecutivos é permitido, mas o solver prefere alternativas com carga parecida.
          </p>
          {slot.member_id && (schedule.member_history?.[String(slot.member_id)] ?? []).length > 0 ? (
            <div className="mt-3 border-t border-line pt-2">
              <p className="text-[13.5px] text-faint">Últimas escalas publicadas</p>
              <ul className="mt-1 space-y-0.5">
                {(schedule.member_history?.[String(slot.member_id)] ?? []).slice(0, 5).map((item) => (
                  <li key={`${item.date}-${item.role}`} className="flex items-center justify-between text-[13.5px] text-muted">
                    <span className="num">{formatDate(item.date)}</span>
                    <span>{item.role}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </SheetShell>
  );
}
