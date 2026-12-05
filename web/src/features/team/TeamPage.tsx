import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarOff, Check, Pencil, Plus, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useBootstrap, useSchedule, useUnavailabilities } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageContainer } from "../../components/PageContainer";
import { PageHeader } from "../../components/PageHeader";
import {
  Badge,
  Button,
  ConfirmDialog,
  DatePicker,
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
import { cn, contrastText, formatDate, isoDate, rangeDays } from "../../lib/utils";
import type { Member } from "../../types";

const WEEKDAY_LABEL = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

function weekdayIndex(iso: string) {
  return (new Date(`${iso}T12:00:00`).getDay() + 6) % 7;
}

export function TeamPage() {
  const { periodId } = usePeriod();
  const { data: bootstrap, isLoading } = useBootstrap();
  const { data: schedule } = useSchedule(periodId);
  const { data: unavailabilities } = useUnavailabilities();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [memberDialog, setMemberDialog] = useState<Member | "new" | null>(null);
  const [rolesOpen, setRolesOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [formMember, setFormMember] = useState<number | "">("");
  const [formDate, setFormDate] = useState("");
  const [formReason, setFormReason] = useState("");
  const [showPast, setShowPast] = useState(false);
  const [showOutside, setShowOutside] = useState(false);

  const members = schedule?.members ?? bootstrap?.members ?? [];
  const roles = bootstrap?.roles ?? [];
  const period = schedule?.period ?? null;
  const today = isoDate(new Date());
  const navigate = useNavigate();

  const unavailabilityRows = useMemo(
    () => unavailabilities ?? [],
    [unavailabilities],
  );
  const unavailableSet = useMemo(
    () => new Set(unavailabilityRows.map((row) => `${row.member_id}:${row.date}`)),
    [unavailabilityRows],
  );

  useEffect(() => {
    if (formMember === "" && members.length > 0) setFormMember(members[0].id);
  }, [members, formMember]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: ["schedule"] });
    queryClient.invalidateQueries({ queryKey: ["unavailabilities"] });
  };

  const toggleMutation = useMutation({
    mutationFn: ({
      memberId,
      date,
      unavailable,
      reason,
    }: {
      memberId: number;
      date: string;
      unavailable: boolean;
      reason?: string;
    }) => api.setUnavailability({ member_id: memberId, date, unavailable, reason }),
    onSuccess: () => invalidate(),
    onError: (error: Error) =>
      toast.push({ title: "Falha na indisponibilidade", description: error.message, tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteMember(id),
    onSuccess: () => {
      setDeleteTarget(null);
      invalidate();
      toast.push({ title: "Membro excluído", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível excluir", description: error.message, tone: "error" }),
  });

  const days = useMemo(() => {
    if (!period) return [];
    const all = rangeDays(period.start_date, period.end_date);
    return showPast ? all : all.filter((day) => day >= today);
  }, [period, showPast, today]);

  const outsideRows = useMemo(() => {
    if (!period) return [];
    return unavailabilityRows.filter(
      (row) => row.date < period.start_date || row.date > period.end_date,
    );
  }, [unavailabilityRows, period]);

  if (isLoading) return <div className="p-6"><Spinner /></div>;

  const addUnavailability = () => {
    if (formMember === "" || !formDate) return;
    if (formDate < today) {
      toast.push({ title: "Data no passado", description: "Escolha hoje ou uma data futura.", tone: "error" });
      return;
    }
    toggleMutation.mutate(
      {
        memberId: Number(formMember),
        date: formDate,
        unavailable: true,
        reason: formReason.trim() || undefined,
      },
      {
        onSuccess: () => {
          setFormDate("");
          setFormReason("");
          if (period && (formDate < period.start_date || formDate > period.end_date)) {
            setShowOutside(true);
          }
        },
      },
    );
  };

  return (
    <PageContainer>
      <PageHeader
        title="Equipe"
        subtitle="Pessoas, papéis e indisponibilidade."
        meta={
          <>
            <span>{members.length} pessoas</span>
            <span>·</span>
            <span>{roles.length} papéis</span>
            {period ? (
              <>
                <span>·</span>
                <span className="num">
                  {formatDate(period.start_date)} a {formatDate(period.end_date)}
                </span>
              </>
            ) : null}
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setRolesOpen(true)}>
              <Shield size={14} /> Papéis
            </Button>
            <Button variant="primary" onClick={() => setMemberDialog("new")}>
              <UserPlus size={14} /> Adicionar membro
            </Button>
            <Button variant="secondary" onClick={() => navigate("/escala")}>
              Próximo: Escala <ArrowRight size={14} />
            </Button>
          </>
        }
      />

      <div className="py-4">
        <section className="panel mb-4 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 className="text-[14.5px] font-semibold">Membros</h2>
            <span className="text-[13.5px] text-faint">Carga em qualquer janela de 30 dias</span>
          </div>
          {members.length === 0 ? (
            <EmptyState
              icon={<Users size={26} />}
              title="Nenhum membro cadastrado"
              description="Adicione as pessoas que podem ser escaladas. Cada uma recebe uma cor estável no PDF."
              action={
                <Button variant="primary" onClick={() => setMemberDialog("new")}>
                  Adicionar membro
                </Button>
              }
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto scroll-thin md:block">
              <table className="w-full min-w-[720px] text-left text-[14.5px]">
                <thead className="bg-sunken text-[13.5px] text-faint">
                  <tr>
                    <th className="px-4 py-2 font-medium">Membro</th>
                    <th className="px-3 py-2 font-medium">Papéis</th>
                    <th className="px-3 py-2 font-medium">Carga em 30 dias</th>
                    <th className="w-24 px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {members.map((member) => (
                    <tr key={member.id} className="hover:bg-raised/40">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13.5px] font-semibold"
                            style={{ background: member.color, color: contrastText(member.color) }}
                          >
                            {member.name.slice(0, 1)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium">{member.name}</p>
                            {!member.active ? (
                              <p className="text-[13.5px] text-faint">inativo</p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {member.roles.length > 0 ? (
                            member.roles.map((role) => <Badge key={role.id}>{role.name}</Badge>)
                          ) : (
                            <span className="text-faint">sem papel</span>
                          )}
                        </div>
                      </td>
                      <td className="num px-3 py-2.5">
                        {member.window_load ?? member.load}/{member.max_shifts}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Editar ${member.name}`}
                           
                            onClick={() => setMemberDialog(member)}
                          >
                            <Pencil size={14} />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Excluir ${member.name}`}
                           
                            onClick={() => setDeleteTarget(member)}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-line md:hidden">
              {members.map((member) => (
                <div key={member.id} className="flex items-start gap-3 px-4 py-3">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold"
                    style={{ background: member.color, color: contrastText(member.color) }}
                  >
                    {member.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{member.name}</p>
                        {!member.active ? <p className="text-[13.5px] text-faint">inativo</p> : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Editar ${member.name}`}
                          onClick={() => setMemberDialog(member)}
                        >
                          <Pencil size={14} />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Excluir ${member.name}`}
                          onClick={() => setDeleteTarget(member)}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {member.roles.length > 0 ? (
                        member.roles.map((role) => <Badge key={role.id}>{role.name}</Badge>)
                      ) : (
                        <span className="text-[13.5px] text-faint">sem papel</span>
                      )}
                    </div>
                    <p className="num mt-1 text-[13.5px] text-faint">
                      {member.window_load ?? member.load}/{member.max_shifts} em 30 dias
                    </p>
                  </div>
                </div>
              ))}
            </div>
            </>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <div>
              <h2 className="text-[14.5px] font-semibold">Indisponibilidade</h2>
              <p className="mt-0.5 text-[13.5px] text-faint">
                Marque quem não pode em cada dia do período, ou adicione uma data fora dele.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {unavailableSet.size > 0 ? (
                <button
                  type="button"
                  aria-pressed={showOutside}
                  onClick={() => setShowOutside((current) => !current)}
                  className={cn(
                    "inline-flex h-8 items-center gap-2 rounded-[4px] border px-2 text-[13.5px]",
                    showOutside
                      ? "border-info/40 bg-info/10 text-info"
                      : "border-line text-muted hover:text-ink",
                  )}
                >
                  Fora do período ({outsideRows.length})
                </button>
              ) : null}
              <label className="flex items-center gap-2 text-[13.5px] text-muted">
                <input
                  type="checkbox"
                  checked={showPast}
                  onChange={(event) => setShowPast(event.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                />
                Mostrar dias passados
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2 border-b border-line bg-sunken/40 px-4 py-3">
            <Field label="Membro" className="w-full sm:w-[180px]">
              <Select
                value={formMember}
                onChange={(event) => setFormMember(Number(event.target.value))}
              >
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Data" className="w-full sm:w-[190px]">
              <DatePicker value={formDate} onChange={setFormDate} min={today} />
            </Field>
            <Field label="Motivo (opcional)" className="w-full sm:w-[220px]">
              <Input
                value={formReason}
                onChange={(event) => setFormReason(event.target.value)}
                placeholder="Viagem, trabalho"
              />
            </Field>
            <Button
              variant="secondary"
              onClick={addUnavailability}
              disabled={formMember === "" || !formDate || toggleMutation.isPending}
            >
              <Plus size={14} /> Adicionar
            </Button>
          </div>

          {showOutside && outsideRows.length > 0 ? (
            <div className="border-b border-info/20 bg-info/5 px-4 py-3">
              <p className="text-[13.5px] font-medium text-info">Fora do período</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {outsideRows.map((row) => {
                  const member = members.find((item) => item.id === row.member_id);
                  return (
                    <span
                      key={row.id}
                      className="inline-flex items-center gap-2 rounded-[4px] border border-info/30 bg-surface px-2 py-1 text-[13.5px]"
                    >
                      <span className="num">{formatDate(row.date)}</span>
                      <span className="text-muted">{member?.name ?? `#${row.member_id}`}</span>
                      <button
                        type="button"
                        aria-label={`Remover indisponibilidade de ${member?.name ?? row.member_id} em ${formatDate(row.date)}`}
                        className="text-faint hover:text-danger"
                       
                        onClick={() =>
                          toggleMutation.mutate({
                            memberId: row.member_id,
                            date: row.date,
                            unavailable: false,
                          })
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          ) : null}

          {!period ? (
            <EmptyState
              title="Sem período selecionado"
              description="Escolha um período na aba Período para ver os dias."
              icon={<CalendarOff size={24} />}
            />
          ) : days.length === 0 ? (
            <EmptyState
              title="Nenhum dia à frente neste período"
              description="Ligue “Mostrar dias passados” para conferir o que já foi marcado."
            />
          ) : (
            <div className="max-h-[56vh] overflow-auto scroll-thin">
              <table className="w-full min-w-[1012px] table-fixed border-separate border-spacing-0 text-[13.5px]">
                <colgroup>
                  <col style={{ width: 180 }} />
                  {days.map((day) => (
                    <col key={day} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th className="sticky left-0 top-0 z-30 border-b border-r border-line bg-sunken px-3 py-2 text-left font-medium text-faint">
                      Membro
                    </th>
                    {days.map((day) => (
                      <th
                        key={day}
                        className={cn(
                          "sticky top-0 z-20 border-b border-r border-line bg-sunken py-1.5 text-center font-normal",
                          weekdayIndex(day) >= 5 ? "text-muted" : "text-faint",
                          day.endsWith("-01") && "border-l border-l-line-strong",
                        )}
                        title={formatDate(day)}
                      >
                        <span className="block text-[13.5px]">{WEEKDAY_LABEL[weekdayIndex(day)]}</span>
                        <span className="num block text-[13.5px]">{day.slice(8, 10)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.id}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-b border-r border-line bg-surface px-3 py-1 text-left font-normal"
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: member.color }}
                          />
                          <span className="truncate text-[13.5px]">{member.name}</span>
                        </span>
                      </th>
                      {days.map((day) => {
                        const marked = unavailableSet.has(`${member.id}:${day}`);
                        const past = day < today;
                        const disabled = past && !marked;
                        return (
                          <td
                            key={day}
                            className={cn(
                              "border-b border-r border-line p-0",
                              day.endsWith("-01") && "border-l border-l-line-strong",
                            )}
                          >
                            <button
                              type="button"
                              aria-label={`${member.name} em ${formatDate(day)}`}
                              aria-pressed={marked}
                              disabled={disabled}
                              onClick={() =>
                                toggleMutation.mutate({
                                  memberId: member.id,
                                  date: day,
                                  unavailable: !marked,
                                })
                              }
                              className={cn(
                                "flex h-8 w-full items-center justify-center transition-colors",
                                marked && "bg-danger/25 text-danger hover:bg-danger/35",
                                !marked && !disabled && "text-transparent hover:bg-raised hover:text-faint",
                                disabled && "cursor-not-allowed text-transparent",
                              )}
                            >
                              {marked ? <CalendarOff size={12} /> : <Check size={12} />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <MemberDialog
        open={memberDialog !== null}
        onOpenChange={(open) => !open && setMemberDialog(null)}
        member={memberDialog === "new" ? null : memberDialog}
        roles={roles}
        onSaved={() => {
          invalidate();
          setMemberDialog(null);
          toast.push({ title: "Membro salvo", tone: "success" });
        }}
      />

      <RolesDialog open={rolesOpen} onOpenChange={setRolesOpen} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Excluir membro"
        description={
          deleteTarget
            ? `Excluir “${deleteTarget.name}” remove a pessoa da equipe. Se ela já tiver escala, o app bloqueia e sugere desativar.`
            : ""
        }
        confirmLabel="Excluir"
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </PageContainer>
  );
}

function MemberDialog({
  open,
  onOpenChange,
  member,
  roles,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: Member | null;
  roles: { id: number; name: string }[];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [roleIds, setRoleIds] = useState<number[]>([]);
  const [maxShifts, setMaxShifts] = useState(4);
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (!open) return;
    setName(member?.name ?? "");
    setRoleIds(member?.roles.map((role) => role.id) ?? []);
    setMaxShifts(member?.max_shifts ?? 4);
    setActive(member?.active ?? true);
  }, [open, member]);

  const mutation = useMutation({
    mutationFn: () =>
      member
        ? api.updateMember(member.id, { name, role_ids: roleIds, max_shifts: maxShifts, active })
        : api.createMember({ name, role_ids: roleIds, max_shifts: maxShifts, active }),
    onSuccess: onSaved,
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível salvar", description: error.message, tone: "error" }),
  });

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={member ? "Editar membro" : "Novo membro"}
      description="O id é a identidade; o nome pode mudar sem quebrar o histórico."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => mutation.mutate()} disabled={!name || mutation.isPending}>
            {mutation.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nome do voluntário"
          />
        </Field>
        <Field label="Papéis">
          <div className="grid grid-cols-2 gap-2">
            {roles.map((role) => {
              const checked = roleIds.includes(role.id);
              return (
                <button
                  key={role.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() =>
                    setRoleIds((current) =>
                      checked ? current.filter((id) => id !== role.id) : [...current, role.id],
                    )
                  }
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-[6px] border px-2.5 text-left text-[13.5px]",
                    checked ? "border-accent/50 bg-accent/10 text-ink" : "border-line bg-sunken text-muted",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border",
                      checked ? "border-accent bg-accent text-accent-ink" : "border-line-strong",
                    )}
                  >
                    {checked ? <Check size={10} /> : null}
                  </span>
                  {role.name}
                </button>
              );
            })}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Limite a cada 30 dias">
            <Input
              type="number"
              min={0}
              value={maxShifts}
              onChange={(event) => setMaxShifts(Number(event.target.value))}
            />
          </Field>
          <div className="flex items-end pb-1">
            <Switch checked={active} onCheckedChange={setActive} label="Membro ativo" />
          </div>
        </div>
      </div>
    </DialogShell>
  );
}

function RolesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: bootstrap } = useBootstrap();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);

  const roles = bootstrap?.roles ?? [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: ["templates"] });
  };

  const addMutation = useMutation({
    mutationFn: () => api.createRole(name),
    onSuccess: () => {
      setName("");
      invalidate();
    },
    onError: (error: Error) =>
      toast.push({ title: "Falha ao criar papel", description: error.message, tone: "error" }),
  });

  const renameMutation = useMutation({
    mutationFn: () => (editing ? api.renameRole(editing.id, editing.name) : Promise.resolve(null)),
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
    onError: (error: Error) =>
      toast.push({ title: "Falha ao renomear", description: error.message, tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteRole(id),
    onSuccess: () => invalidate(),
    onError: (error: Error) =>
      toast.push({ title: "Papel em uso", description: error.message, tone: "error" }),
  });

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Papéis"
      description="Papéis são a base da demanda e da elegibilidade."
    >
      <div className="flex flex-col gap-2">
        {roles.map((role) => (
          <div key={role.id} className="flex items-center gap-2 rounded-[6px] border border-line px-3 py-2">
            {editing?.id === role.id ? (
              <>
                <Input
                  aria-label="Nome do papel"
                  value={editing.name}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                />
                <Button size="icon" variant="ghost" onClick={() => renameMutation.mutate()} aria-label="Salvar nome">
                  <Check size={14} />
                </Button>
              </>
            ) : (
              <>
                <span className="flex-1 text-[14.5px]">{role.name}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setEditing({ id: role.id, name: role.name })}
                  aria-label={`Renomear ${role.name}`}
                >
                  <Pencil size={14} />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => deleteMutation.mutate(role.id)}
                  aria-label={`Excluir ${role.name}`}
                >
                  <Trash2 size={14} />
                </Button>
              </>
            )}
          </div>
        ))}
        <div className="mt-2 flex gap-2">
          <Input
            aria-label="Nome do novo papel"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Novo papel"
          />
          <Button variant="secondary" onClick={() => addMutation.mutate()} disabled={!name}>
            <Plus size={14} /> Adicionar
          </Button>
        </div>
      </div>
    </DialogShell>
  );
}
