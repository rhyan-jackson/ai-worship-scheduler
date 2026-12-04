import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  CircleAlert,
  Eye,
  FileImage,
  FileText,
  Filter,
  History,
  Lock,
  Pin,
  PinOff,
  Play,
  Redo2,
  Search,
  Unlock,
  Undo2,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSchedule } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageHeader } from "../../components/PageHeader";
import {
  Badge,
  Button,
  DialogShell,
  EmptyState,
  Field,
  Input,
  SheetShell,
  Spinner,
  Textarea,
  useToast,
} from "../../components/ui";
import { api, fileUrl } from "../../lib/api";
import { cn, contrastText, formatDate, plural, useMediaQuery } from "../../lib/utils";
import type { ExportResult, ScheduleEvent, Slot, SolveResult } from "../../types";

type Patch = { assignmentId: number; member_id?: number | null; pinned: boolean };
type SlotKey = { eventId: number; roleId: number; slotIndex: number };

export function SchedulePage() {
  const { periodId } = usePeriod();
  const { data: schedule, isLoading } = useSchedule(periodId);
  const queryClient = useQueryClient();
  const toast = useToast();
  const desktop = useMediaQuery("(min-width: 1024px)");

  const [memberFilter, setMemberFilter] = useState<number | "all">("all");
  const [roleFilter, setRoleFilter] = useState<number | "all">("all");
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [selected, setSelected] = useState<SlotKey | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [solveResult, setSolveResult] = useState<SolveResult | null>(null);
  const [solveDiff, setSolveDiff] = useState<number | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<Patch[][]>([]);
  const [redoStack, setRedoStack] = useState<Patch[][]>([]);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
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

  const publishMutation = useMutation({
    mutationFn: () => api.publish(periodId as number, notes),
    onSuccess: () => {
      setPublishOpen(false);
      invalidate();
      toast.push({ title: "Período publicado", description: "O documento agora pode ser exportado.", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Publicação bloqueada", description: error.message, tone: "error" }),
  });

  const unpublishMutation = useMutation({
    mutationFn: () => api.unpublish(periodId as number),
    onSuccess: () => {
      invalidate();
      toast.push({ title: "Publicação removida", description: "A escala continua como rascunho.", tone: "info" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao despublicar", description: error.message, tone: "error" }),
  });

  const exportMutation = useMutation({
    mutationFn: () => api.exportPeriod(periodId as number),
    onSuccess: () => invalidate(),
    onError: (error: Error) => toast.push({ title: "Falha ao exportar", description: error.message, tone: "error" }),
  });

  const period = schedule?.period ?? null;
  const events = schedule?.events ?? [];
  const members = schedule?.members ?? [];
  const conflictIds = new Set((schedule?.conflicts ?? []).map((conflict) => conflict.assignment_id));
  const roleOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const event of events) for (const slot of event.slots) map.set(slot.role_id, slot.role);
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [events]);
  const columns = useMemo(() => buildColumns(events), [events]);
  const visibleColumns = useMemo(
    () => (roleFilter === "all" ? columns : columns.filter((column) => column.roleId === roleFilter)),
    [columns, roleFilter],
  );

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      if (onlyConflicts && !event.slots.some((slot) => conflictIds.has(slot.id))) return false;
      if (onlyOpen && !event.slots.some((slot) => !slot.member_id)) return false;
      if (search) {
        const haystack = `${event.date} ${event.weekday} ${event.template}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [events, onlyConflicts, onlyOpen, conflictIds, search]);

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
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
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
      <div>
        <PageHeader title="Escala" subtitle="Monte a escala do período e publique o documento." />
        <EmptyState
          icon={<Wand2 size={28} />}
          title="Nenhum período selecionado"
          description="Crie um período e gere as datas para começar a escalar."
        />
      </div>
    );
  }

  if (isLoading || !schedule) return <div className="p-6"><Spinner /></div>;

  const openMandatory = events.flatMap((event) =>
    event.slots.filter((slot) => slot.mandatory && !slot.member_id),
  ).length;

  return (
    <div className="flex min-h-full flex-col pb-2">
      <PageHeader
        title="Escala"
        subtitle="Resolva, ajuste, fixe e publique. Cada célula é uma vaga; o inspetor mostra a elegibilidade e o histórico."
        meta={
          <>
            <Badge tone={period?.status === "published" ? "success" : "neutral"}>
              {period?.status === "published" ? "Publicado" : "Rascunho"}
            </Badge>
            <span>{period?.label}</span>
            <span className="num">{formatDate(period?.start_date)} a {formatDate(period?.end_date)}</span>
            <span>{plural(schedule.conflicts.length, "conflito", "conflitos")}</span>
            {openMandatory > 0 ? (
              <span className="text-warning">{plural(openMandatory, "obrigatória aberta", "obrigatórias abertas")}</span>
            ) : null}
          </>
        }
        actions={
          desktop ? (
            <>
              <div className="flex items-center gap-0.5 rounded-[6px] border border-line bg-surface p-0.5">
                <Button size="icon" variant="ghost" onClick={undo} disabled={undoStack.length === 0} aria-label="Desfazer">
                  <Undo2 size={14} />
                </Button>
                <Button size="icon" variant="ghost" onClick={redo} disabled={redoStack.length === 0} aria-label="Refazer">
                  <Redo2 size={14} />
                </Button>
              </div>
              <Button variant="secondary" onClick={() => setExportOpen(true)}>
                <ArrowDownToLine size={14} /> Exportar
              </Button>
              <Button variant="secondary" onClick={() => setPublishOpen(true)}>
                <Lock size={14} /> Publicar
              </Button>
              <Button variant="primary" onClick={() => solveMutation.mutate()} disabled={Boolean(jobId)}>
                <Play size={14} /> {jobId ? "Resolvendo…" : "Resolver"}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setExportOpen(true)}>
              <ArrowDownToLine size={14} /> Exportar
            </Button>
          )
        }
      />

      {!desktop ? (
        <div className="border-b border-warning/20 bg-warning/5 px-4 py-1.5 text-xs text-warning">
          Modo leitura no celular. Abra no desktop para editar a escala.
        </div>
      ) : null}

      {jobId ? (
        <div className="flex items-center gap-2 border-b border-line bg-info/5 px-4 py-2 text-xs text-info">
          <Spinner label="O solver está trabalhando" />
          <span className="text-muted">Isso pode levar alguns segundos.</span>
        </div>
      ) : null}

      {jobError ? (
        <div className="flex items-center gap-2 border-b border-danger/30 bg-danger/5 px-4 py-2 text-xs text-danger">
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

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 lg:px-6">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-2 top-2 text-faint" />
          <Input
            ref={searchRef}
            className="h-7 w-[150px] pl-7 text-xs"
            placeholder="Buscar data"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2 py-1">
          <Filter size={12} className="text-faint" />
          <select
            aria-label="Filtrar por membro"
            className="h-6 border-0 bg-transparent text-xs text-muted focus:outline-none"
            value={memberFilter}
            onChange={(event) => setMemberFilter(event.target.value === "all" ? "all" : Number(event.target.value))}
          >
            <option value="all">Todos os membros</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2 py-1">
          <Users size={12} className="text-faint" />
          <select
            aria-label="Filtrar por papel"
            className="h-6 border-0 bg-transparent text-xs text-muted focus:outline-none"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value === "all" ? "all" : Number(event.target.value))}
          >
            <option value="all">Todos os papéis</option>
            {roleOptions.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setOnlyConflicts((value) => !value)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-[6px] border px-2 text-xs",
            onlyConflicts ? "border-danger/40 bg-danger/10 text-danger" : "border-line bg-surface text-muted",
          )}
        >
          <AlertTriangle size={12} /> Conflitos
        </button>
        <button
          type="button"
          onClick={() => setOnlyOpen((value) => !value)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-[6px] border px-2 text-xs",
            onlyOpen ? "border-warning/40 bg-warning/10 text-warning" : "border-line bg-surface text-muted",
          )}
        >
          <CircleAlert size={12} /> Vagas abertas
        </button>
        {(memberFilter !== "all" || roleFilter !== "all" || onlyConflicts || onlyOpen || search) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setMemberFilter("all");
              setRoleFilter("all");
              setOnlyConflicts(false);
              setOnlyOpen(false);
              setSearch("");
            }}
          >
            <X size={12} /> Limpar
          </Button>
        )}
        <span className="ml-auto text-[11px] text-faint">
          {filteredEvents.length} de {events.length} datas
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto scroll-thin">
        {events.length === 0 ? (
          <EmptyState
            icon={<Wand2 size={26} />}
            title="Sem datas para escalar"
            description="Gere as datas na tela Período e volte para resolver a escala."
          />
        ) : (
          <table className="w-full min-w-max border-separate border-spacing-0 text-[12px]">
            <thead>
              <tr>
                <th
                  rowSpan={2}
                  className="sticky left-0 top-0 z-30 w-[104px] border-b border-r border-line bg-sunken px-2 py-1.5 text-left text-[11px] font-medium uppercase tracking-wide text-faint"
                >
                  Dia · Data
                </th>
                <th
                  rowSpan={2}
                  className="sticky left-[104px] top-0 z-30 w-[132px] border-b border-r border-line bg-sunken px-2 py-1.5 text-left text-[11px] font-medium uppercase tracking-wide text-faint"
                >
                  Evento
                </th>
                {visibleColumns.map((column) => (
                  <th
                    key={column.roleId}
                    colSpan={column.count}
                    className="sticky top-0 z-20 border-b border-r border-line bg-sunken px-2 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-muted"
                  >
                    {column.name}
                  </th>
                ))}
              </tr>
              <tr>
                {visibleColumns.flatMap((column) =>
                  Array.from({ length: column.count }, (_, index) => (
                    <th
                      key={`${column.roleId}-${index}`}
                      className="sticky top-[29px] z-20 w-[118px] border-b border-r border-line bg-sunken px-2 py-1 text-center text-[11px] font-medium text-faint"
                    >
                      {index + 1}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((event) => (
                <tr key={event.id} className="group">
                  <td className="sticky left-0 z-10 border-b border-r border-line bg-surface px-2 py-1.5">
                    <p className="num text-[11px] font-medium">
                      {event.weekday.slice(0, 3)} · {formatDate(event.date).slice(0, 5)}
                    </p>
                  </td>
                  <td className="sticky left-[104px] z-10 border-b border-r border-line bg-surface px-2 py-1.5">
                    <p className="truncate text-[11px]" title={event.name ?? event.template ?? "Sem modelo"}>
                      {event.name ?? event.template ?? "Sem modelo"}
                    </p>
                    <p className="flex items-center gap-1 text-[10px] text-faint">
                      {event.origin !== "recurrence" ? (
                        <span className={event.origin === "extra" ? "text-info" : "text-warning"}>
                          {event.origin === "extra" ? "avulsa" : "mantida"}
                        </span>
                      ) : null}
                      <span>{event.slots.length} vagas</span>
                    </p>
                  </td>
                  {visibleColumns.flatMap((column) =>
                    Array.from({ length: column.count }, (_, index) => {
                      const slot = event.slots.find(
                        (item) => item.role_id === column.roleId && item.slot_index === index + 1,
                      );
                      if (!slot) {
                        return (
                          <td
                            key={`${event.id}-${column.roleId}-${index}`}
                            className={cn(
                              "border-b border-r border-line bg-surface/40 px-1 py-1",
                            )}
                          >
                            <div className="h-8" />
                          </td>
                        );
                      }
                      const dimmed = memberFilter !== "all" && slot.member_id !== memberFilter;
                      const hasConflict = conflictIds.has(slot.id);
                      return (
                        <td key={slot.id} className="border-b border-r border-line bg-surface p-1">
                          <button
                            type="button"
                            disabled={!desktop}
                            onClick={() => setSelected({ eventId: event.id, roleId: slot.role_id, slotIndex: slot.slot_index })}
                            className={cn(
                              "relative flex h-8 w-full items-center justify-center gap-1 overflow-hidden rounded-[4px] px-1 text-[11px] font-medium transition-opacity",
                              slot.member ? "" : "border border-dashed border-line text-faint hover:border-line-strong hover:text-ink",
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
                                ? `${slot.member}${slot.pinned ? " · fixado" : ""}${hasConflict ? " · conflito" : ""}`
                                : "Vaga aberta"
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
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-surface px-4 py-2">
        <span className="mr-1 text-[11px] uppercase tracking-wide text-faint">Carga</span>
        {members.map((member) => {
          const active = memberFilter === member.id;
          return (
            <button
              key={member.id}
              type="button"
              onClick={() => setMemberFilter(active ? "all" : member.id)}
              className={cn(
                "inline-flex h-6 items-center gap-1.5 rounded-[4px] border px-1.5 text-[11px]",
                active ? "border-line-strong bg-raised text-ink" : "border-line bg-sunken text-muted hover:text-ink",
              )}
              title={`${member.name} · ${member.load}/${member.max_shifts}`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: member.color }} />
              {member.name.split(" ")[0]}
              <span className="num text-[11px] text-faint">
                {member.load}/{member.max_shifts}
              </span>
            </button>
          );
        })}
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

      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        period={period}
        openMandatory={openMandatory}
        conflicts={schedule.conflicts.length}
        continuityWarnings={solveResult?.continuity_warnings ?? []}
        notes={notes}
        setNotes={setNotes}
        pending={publishMutation.isPending}
        onPublish={() => publishMutation.mutate()}
        onUnpublish={() => unpublishMutation.mutate()}
        published={period?.status === "published"}
      />

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        result={exportMutation.data ?? null}
        pending={exportMutation.isPending}
        onGenerate={() => exportMutation.mutate()}
        published={period?.status === "published"}
      />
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
  const success = result.status === "optimal" || result.status === "feasible";
  const errors = result.diagnostics.filter((item) => item.level === "error");
  return (
    <div
      className={cn(
        "flex flex-wrap items-start gap-3 border-b px-4 py-2.5",
        success ? "border-success/25 bg-success/5" : "border-danger/30 bg-danger/5",
      )}
    >
      <div className="mt-0.5">
        {success ? <Check size={15} className="text-success" /> : <AlertTriangle size={15} className="text-danger" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[13px] font-medium", success ? "text-success" : "text-danger")}>
          {success ? `Escala resolvida em ${result.elapsed_ms} ms` : "Não foi possível fechar a escala"}
          {success && diff !== null ? ` · ${plural(diff, "vaga alterada", "vagas alteradas")}` : ""}
        </p>
        {success ? (
          result.continuity_warnings.length > 0 ? (
            <p className="mt-0.5 text-xs text-warning">
              {plural(result.continuity_warnings.length, "repetição", "repetições")} em eventos próximos. A escala continua válida.
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-muted">Sem repetições problemáticas na fronteira.</p>
          )
        ) : (
          <ul className="mt-1 space-y-1 text-xs text-muted">
            {errors.slice(0, 4).map((item) => (
              <li key={`${item.code}-${item.message}`}>
                {item.message} {item.action ? <span className="text-faint">{item.action}</span> : null}
              </li>
            ))}
          </ul>
        )}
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
      const overLimit = (member.load ?? 0) >= member.max_shifts;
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
      description={`${formatDate(event.date)} · ${event.template} · ${slot.role} ${slot.slot_index}`}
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
            <span className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold" style={{ background: slot.member_color, color: contrastText(slot.member_color) }}>
              {slot.member.slice(0, 1)}
            </span>
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-line text-faint">?</span>
          )}
          <div>
            <p className="text-[13px] font-medium">{slot.member ?? "Ninguém escalado"}</p>
            <p className="text-[11px] text-faint">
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
            <p className="py-4 text-center text-xs text-muted">Nenhum membro encontrado.</p>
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
                <span className="flex-1 text-[12px]">{member.name}</span>
                {lessDesirable ? <Badge tone="warning">menos desejável</Badge> : null}
                {eligible ? (
                  <span className="num text-[11px] text-faint">
                    {member.load}/{member.max_shifts}
                  </span>
                ) : (
                  <span className="text-[11px] text-faint">{reason}</span>
                )}
              </button>
            ))
          )}
        </div>

        <div className="rounded-[6px] border border-line bg-sunken p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-faint">
            <History size={11} /> Continuidade
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {schedule.continuity.previous_period
              ? `Publicação anterior: ${schedule.continuity.previous_period.label} · última data ${formatDate(schedule.continuity.previous_period.last_event_date)}`
              : "Sem publicação anterior. Este é o começo da cadeia."}
          </p>
          <p className="mt-1 text-[11px] text-faint">
            Repetir alguém em eventos consecutivos é permitido, mas o solver prefere alternativas com carga parecida.
          </p>
          {slot.member_id && (schedule.member_history?.[String(slot.member_id)] ?? []).length > 0 ? (
            <div className="mt-3 border-t border-line pt-2">
              <p className="text-[11px] uppercase tracking-wide text-faint">Últimas escalas publicadas</p>
              <ul className="mt-1 space-y-0.5">
                {(schedule.member_history?.[String(slot.member_id)] ?? []).slice(0, 5).map((item) => (
                  <li key={`${item.date}-${item.role}`} className="flex items-center justify-between text-[11px] text-muted">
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

function PublishDialog({
  open,
  onOpenChange,
  period,
  openMandatory,
  conflicts,
  continuityWarnings,
  notes,
  setNotes,
  pending,
  onPublish,
  onUnpublish,
  published,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: { label: string; start_date: string; end_date: string; filled: number; total: number; full_participation: boolean } | null;
  openMandatory: number;
  conflicts: number;
  continuityWarnings: { member: string; first_date: string; second_date: string }[];
  notes: string;
  setNotes: (value: string) => void;
  pending: boolean;
  onPublish: () => void;
  onUnpublish: () => void;
  published: boolean;
}) {
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={published ? "Período publicado" : "Publicar período"}
      description={period ? `${period.label} · ${formatDate(period.start_date)} a ${formatDate(period.end_date)}` : undefined}
      footer={
        published ? (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Fechar</Button>
            <Button variant="danger" onClick={onUnpublish}>Despublicar</Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button variant="primary" onClick={onPublish} disabled={pending || openMandatory > 0}>
              {pending ? "Publicando…" : "Publicar"}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-[6px] border border-line bg-sunken p-2.5">
            <p className="text-[11px] uppercase tracking-wide text-faint">Vagas</p>
            <p className="num mt-1 text-sm">{period?.filled ?? 0}/{period?.total ?? 0}</p>
          </div>
          <div className="rounded-[6px] border border-line bg-sunken p-2.5">
            <p className="text-[11px] uppercase tracking-wide text-faint">Obrigatórias abertas</p>
            <p className={cn("num mt-1 text-sm", openMandatory > 0 ? "text-danger" : "text-success")}>{openMandatory}</p>
          </div>
          <div className="rounded-[6px] border border-line bg-sunken p-2.5">
            <p className="text-[11px] uppercase tracking-wide text-faint">Conflitos</p>
            <p className={cn("num mt-1 text-sm", conflicts > 0 ? "text-danger" : "text-success")}>{conflicts}</p>
          </div>
        </div>

        {openMandatory > 0 ? (
          <p className="rounded-[6px] border border-danger/30 bg-danger/10 p-2.5 text-xs text-danger">
            Existem {openMandatory} vagas obrigatórias em aberto. Preencha antes de publicar.
          </p>
        ) : null}
        {conflicts > 0 ? (
          <p className="rounded-[6px] border border-warning/30 bg-warning/10 p-2.5 text-xs text-warning">
            Há conflitos registrados. Publicar vai falhar se forem violações duras.
          </p>
        ) : null}
        {continuityWarnings.length > 0 ? (
          <div className="rounded-[6px] border border-warning/20 bg-warning/5 p-2.5 text-xs text-warning">
            <p className="font-medium">Continuidade em eventos próximos</p>
            <ul className="mt-1 space-y-0.5 text-muted">
              {continuityWarnings.slice(0, 4).map((warning) => (
                <li key={`${warning.member}-${warning.first_date}`}>
                  {warning.member}: {formatDate(warning.first_date)} e {formatDate(warning.second_date)}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[11px] text-faint">É um aviso, não um bloqueio.</p>
          </div>
        ) : null}

        <Field label="Notas da publicação" hint="Opcional. Fica no histórico da publicação.">
          <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>

        {published ? (
          <p className="rounded-[6px] border border-line bg-sunken p-2.5 text-xs text-muted">
            Editar a escala publicada atualiza o documento. Despublicar mantém a escala como rascunho e remove o status.
          </p>
        ) : null}
      </div>
    </DialogShell>
  );
}

function ExportDialog({
  open,
  onOpenChange,
  result,
  pending,
  onGenerate,
  published,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  result: ExportResult | null;
  pending: boolean;
  onGenerate: () => void;
  published: boolean;
}) {
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Exportar documento"
      description="O PDF é o documento oficial. O PNG é a mesma composição para compartilhar."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Fechar</Button>
          <Button variant="primary" onClick={onGenerate} disabled={pending}>
            {pending ? "Gerando…" : result ? "Gerar de novo" : "Gerar PDF e PNG"}
          </Button>
        </>
      }
    >
      {!published ? (
        <p className="mb-3 rounded-[6px] border border-warning/30 bg-warning/5 p-2.5 text-xs text-warning">
          Este período ainda é rascunho. Você pode exportar para conferir, mas o documento oficial é o publicado.
        </p>
      ) : null}
      {result ? (
        <div className="flex flex-col gap-2">
          <a
            href={fileUrl(result.pdf)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-[6px] border border-line bg-sunken px-3 py-2.5 text-[13px] hover:border-line-strong"
          >
            <FileText size={16} className="text-danger" />
            <span className="flex-1">Abrir PDF</span>
            <Eye size={14} className="text-faint" />
          </a>
          <a
            href={fileUrl(result.png)}
            download
            className="flex items-center gap-2 rounded-[6px] border border-line bg-sunken px-3 py-2.5 text-[13px] hover:border-line-strong"
          >
            <FileImage size={16} className="text-info" />
            <span className="flex-1">Baixar PNG</span>
            <ArrowDownToLine size={14} className="text-faint" />
          </a>
          <p className="mt-1 text-[11px] text-faint">
            {result.slots} vagas · {result.members} membros · gerado em {new Date(result.generated_at).toLocaleString("pt-BR")}
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <Unlock size={22} className="text-faint" />
          <p className="text-[13px]">Gere o PDF e o PNG do período inteiro.</p>
          <p className="text-xs text-muted">Tudo é montado a partir da escala atual no banco.</p>
        </div>
      )}
    </DialogShell>
  );
}
