import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, Check, Pencil, Plus, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useBootstrap, useSchedule, useUnavailabilities } from "../../app/queries";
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
import { cn, formatDate } from "../../lib/utils";
import type { Member } from "../../types";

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
  const [selectedMember, setSelectedMember] = useState<number | null>(null);
  const [extraDate, setExtraDate] = useState("");

  const members = schedule?.members ?? bootstrap?.members ?? [];
  const roles = bootstrap?.roles ?? [];
  const events = schedule?.events ?? [];
  const unavailableSet = new Set((unavailabilities ?? []).map((row) => `${row.member_id}:${row.date}`));

  useEffect(() => {
    if (selectedMember === null && members.length > 0) setSelectedMember(members[0].id);
  }, [members, selectedMember]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: ["schedule"] });
    queryClient.invalidateQueries({ queryKey: ["unavailabilities"] });
  };

  const toggleMutation = useMutation({
    mutationFn: ({ memberId, date, unavailable }: { memberId: number; date: string; unavailable: boolean }) =>
      api.setUnavailability({ member_id: memberId, date, unavailable }),
    onSuccess: () => invalidate(),
    onError: (error: Error) => toast.push({ title: "Falha na indisponibilidade", description: error.message, tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteMember(id),
    onSuccess: () => {
      setDeleteTarget(null);
      invalidate();
      toast.push({ title: "Membro excluído", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Não foi possível excluir", description: error.message, tone: "error" }),
  });

  if (isLoading) return <div className="p-6"><Spinner /></div>;

  return (
    <div className="pb-10">
      <PageHeader
        title="Equipe"
        subtitle="Pessoas, papéis e indisponibilidades. O histórico e o solver usam o id do membro, então renomear é seguro."
        meta={<span>{members.length} pessoas · {roles.length} papéis</span>}
        actions={
          <>
            <Button variant="secondary" onClick={() => setRolesOpen(true)}>
              <Shield size={14} /> Papéis
            </Button>
            <Button variant="primary" onClick={() => setMemberDialog("new")}>
              <UserPlus size={14} /> Adicionar membro
            </Button>
          </>
        }
      />

      <div className="px-4 py-4 lg:px-6">
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">Membros</h2>
            <span className="text-[11px] text-faint">Carga e limite do período selecionado</span>
          </div>
          {members.length === 0 ? (
            <EmptyState
              icon={<Users size={26} />}
              title="Nenhum membro cadastrado"
              description="Adicione as pessoas que podem ser escaladas. Cada uma recebe uma cor estável no PDF."
              action={<Button variant="primary" onClick={() => setMemberDialog("new")}>Adicionar membro</Button>}
            />
          ) : (
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="bg-sunken text-[11px] uppercase tracking-wide text-faint">
                  <tr>
                    <th className="px-4 py-2 font-medium">Membro</th>
                    <th className="px-3 py-2 font-medium">Papéis</th>
                    <th className="px-3 py-2 font-medium">Carga</th>
                    <th className="px-3 py-2 font-medium">Limite</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="w-24 px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {members.map((member) => (
                    <tr key={member.id} className="hover:bg-raised/40">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-[#1f2937]"
                            style={{ background: member.color }}
                          >
                            {member.name.slice(0, 1)}
                          </span>
                          <div>
                            <p className="font-medium">{member.name}</p>
                            <p className="num text-[11px] text-faint">#{member.id}</p>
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
                        {member.load}/{member.max_shifts}
                      </td>
                      <td className="num px-3 py-2.5 text-muted">{member.max_shifts}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone={member.active ? "success" : "neutral"}>
                          {member.active ? "Ativo" : "Inativo"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" aria-label={`Editar ${member.name}`} onClick={() => setMemberDialog(member)}>
                            <Pencil size={14} />
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Excluir ${member.name}`} onClick={() => setDeleteTarget(member)}>
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="mt-4 grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <section className="panel">
            <div className="border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Indisponibilidade</h2>
              <p className="mt-0.5 text-[11px] text-faint">Clique em uma data para alternar o bloqueio.</p>
            </div>
            <div className="p-4">
              <Field label="Membro">
                <Select value={selectedMember ?? ""} onChange={(event) => setSelectedMember(Number(event.target.value))}>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="mt-3">
                <Field label="Data fora do período">
                  <div className="flex gap-2">
                    <Input
                      aria-label="Data fora do período"
                      type="date"
                      value={extraDate}
                      onChange={(event) => setExtraDate(event.target.value)}
                    />
                    <Button
                      variant="secondary"
                      aria-label="Alternar indisponibilidade nesta data"
                      disabled={!selectedMember || !extraDate}
                      onClick={() => {
                        if (!selectedMember) return;
                        const marked = unavailableSet.has(`${selectedMember}:${extraDate}`);
                        toggleMutation.mutate({ memberId: selectedMember, date: extraDate, unavailable: !marked });
                        setExtraDate("");
                      }}
                    >
                      <CalendarOff size={14} />
                    </Button>
                  </div>
                </Field>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="text-[13px] font-semibold">Calendário do período</h2>
              <span className="text-[11px] text-faint">
                {selectedMember ? members.find((member) => member.id === selectedMember)?.name : "Escolha um membro"}
              </span>
            </div>
            <div className="p-4">
              {events.length === 0 ? (
                <EmptyState title="Sem datas no período" description="Crie as datas na tela Período para marcar indisponibilidades." />
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                  {events.map((event) => {
                    const marked = selectedMember ? unavailableSet.has(`${selectedMember}:${event.date}`) : false;
                    return (
                      <button
                        key={event.id}
                        type="button"
                        disabled={!selectedMember}
                        onClick={() =>
                          selectedMember &&
                          toggleMutation.mutate({
                            memberId: selectedMember,
                            date: event.date,
                            unavailable: !marked,
                          })
                        }
                        aria-pressed={marked}
                        className={cn(
                          "flex items-center justify-between rounded-[6px] border px-2.5 py-2 text-left text-xs transition-colors",
                          marked
                            ? "border-danger/40 bg-danger/10 text-danger"
                            : "border-line bg-sunken text-muted hover:border-line-strong hover:text-ink",
                        )}
                      >
                        <span>
                          <span className="num block text-[12px]">{formatDate(event.date)}</span>
                          <span className="text-[11px] text-faint">{event.weekday} · {event.template}</span>
                        </span>
                        {marked ? <CalendarOff size={14} /> : <Check size={14} className="text-faint/50" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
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
    </div>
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
    onError: (error: Error) => toast.push({ title: "Não foi possível salvar", description: error.message, tone: "error" }),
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
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome do voluntário" />
        </Field>
        <Field label="Papéis">
          <div className="grid grid-cols-2 gap-1.5">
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
                    "flex h-8 items-center gap-2 rounded-[6px] border px-2.5 text-left text-xs",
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
          <Field label="Limite de escalas">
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
    onError: (error: Error) => toast.push({ title: "Falha ao criar papel", description: error.message, tone: "error" }),
  });

  const renameMutation = useMutation({
    mutationFn: () => (editing ? api.renameRole(editing.id, editing.name) : Promise.resolve(null)),
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
    onError: (error: Error) => toast.push({ title: "Falha ao renomear", description: error.message, tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteRole(id),
    onSuccess: () => invalidate(),
    onError: (error: Error) => toast.push({ title: "Papel em uso", description: error.message, tone: "error" }),
  });

  return (
    <DialogShell open={open} onOpenChange={onOpenChange} title="Papéis" description="Papéis são a base da demanda e da elegibilidade.">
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
                <span className="flex-1 text-[13px]">{role.name}</span>
                <Button size="icon" variant="ghost" onClick={() => setEditing({ id: role.id, name: role.name })} aria-label={`Renomear ${role.name}`}>
                  <Pencil size={14} />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(role.id)} aria-label={`Excluir ${role.name}`}>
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
