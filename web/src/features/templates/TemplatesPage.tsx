import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, Library, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { queryKeys, useBootstrap } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageContainer } from "../../components/PageContainer";
import { PageHeader } from "../../components/PageHeader";
import {
  Button,
  ConfirmDialog,
  DialogShell,
  EmptyState,
  Field,
  Input,
  Select,
  Spinner,
  useToast,
} from "../../components/ui";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";

export function TemplatesPage() {
  const { data: bootstrap, isLoading } = useBootstrap();
  const { mode, closePeriod } = usePeriod();
  useEffect(() => {
    if (mode === "edit") closePeriod();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const queryClient = useQueryClient();
  const toast = useToast();
  const templates = bootstrap?.templates ?? [];
  const roles = bootstrap?.roles ?? [];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [rules, setRules] = useState<{ role_id: number; min_qty: number; max_qty: number }[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data: warnings } = useQuery({ queryKey: queryKeys.warnings, queryFn: api.templateWarnings });
  const selected = templates.find((template) => template.id === selectedId) ?? templates[0] ?? null;

  useEffect(() => {
    if (!selectedId && templates.length > 0) setSelectedId(templates[0].id);
  }, [selectedId, templates]);

  useEffect(() => {
    if (!selected) return;
    setName(selected.name);
    setRules(
      selected.rules.map((rule) => ({
        role_id: rule.role_id,
        min_qty: rule.min_qty,
        max_qty: rule.max_qty,
      })),
    );
  }, [selected?.id, selected?.name, selected?.rules]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: queryKeys.warnings });
    queryClient.invalidateQueries({ queryKey: ["schedule"] });
  };

  const saveMutation = useMutation({
    mutationFn: () => api.updateTemplate(selectedId as number, { name, rules }),
    onSuccess: () => {
      invalidate();
      toast.push({ title: "Modelo salvo", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Não foi possível salvar", description: error.message, tone: "error" }),
  });

  const createMutation = useMutation({
    mutationFn: () => api.createTemplate({ name: newName, rules: [] }),
    onSuccess: async (result) => {
      setCreateOpen(false);
      setNewName("");
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      setSelectedId(result.id);
      toast.push({ title: "Modelo criado", description: "Adicione os papéis e quantidades.", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao criar", description: error.message, tone: "error" }),
  });

  const duplicateMutation = useMutation({
    mutationFn: () => api.duplicateTemplate(selectedId as number),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      setSelectedId(result.id);
      toast.push({ title: "Modelo duplicado", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao duplicar", description: error.message, tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteTemplate(selectedId as number),
    onSuccess: async () => {
      setDeleteOpen(false);
      const remaining = templates.filter((template) => template.id !== selectedId);
      setSelectedId(remaining[0]?.id ?? null);
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      toast.push({ title: "Modelo excluído", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Não foi possível excluir", description: error.message, tone: "error" }),
  });

  const warningsForSelected = useMemo(
    () => (warnings ?? []).filter((warning) => warning.template === selected?.name),
    [warnings, selected?.name],
  );

  if (isLoading) return <div className="p-6"><Spinner /></div>;

  return (
    <PageContainer>
      <PageHeader
        title="Modelos"
        subtitle="A demanda base de cada tipo de culto. Exceções por data moram no Período."
        meta={<span>{templates.length} modelos · {roles.length} papéis</span>}
        actions={
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> Novo modelo
          </Button>
        }
      />

      <div className="grid gap-4 py-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <section className="panel h-fit overflow-hidden">
          <div className="border-b border-line px-4 py-2.5">
            <h2 className="text-[14.5px] font-semibold">Modelos</h2>
          </div>
          {templates.length === 0 ? (
            <EmptyState icon={<Library size={24} />} title="Nenhum modelo" description="Crie um modelo para cada tipo de culto." />
          ) : (
            <div className="flex flex-col p-1.5">
              {templates.map((template) => (
                <button
                  key={template.id}
                  onClick={() => setSelectedId(template.id)}
                  className={cn(
                    "flex items-center justify-between rounded-[6px] px-2.5 py-2 text-left text-[14.5px]",
                    selected?.id === template.id ? "bg-raised text-ink" : "text-muted hover:bg-raised/60 hover:text-ink",
                  )}
                >
                  <span>{template.name}</span>
                  <span className="text-[13.5px] text-faint">{template.usage} usos</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {selected ? (
          <div className="flex min-w-0 flex-col gap-4">
            {warningsForSelected.length > 0 ? (
              <div className="panel border-warning/30 bg-warning/5 p-4">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />
                  <div>
                    <p className="text-[14.5px] font-medium text-warning">Capacidade da equipe</p>
                    <ul className="mt-1 space-y-1 text-[13.5px] text-muted">
                      {warningsForSelected.map((warning) => (
                        <li key={warning.role}>
                          {warning.role}: o modelo pede {warning.required}, mas só há {warning.available} pessoa(s) ativa(s) com o papel.
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : null}

            <section className="panel">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
                <h2 className="text-[14.5px] font-semibold">Editor</h2>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => duplicateMutation.mutate()}>
                    <Copy size={14} /> Duplicar
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setDeleteOpen(true)}>
                    <Trash2 size={14} /> Excluir
                  </Button>
                </div>
              </div>
              <div className="flex flex-col gap-4 p-4">
                <Field label="Nome do modelo">
                  <Input value={name} onChange={(event) => setName(event.target.value)} />
                </Field>

                <div className="overflow-hidden rounded-[6px] border border-line">
                  <div className="hidden grid-cols-[1fr_90px_90px_40px] items-center bg-sunken px-3 py-2 text-[13.5px] text-faint sm:grid">
                    <span>Papel</span>
                    <span>Mínimo</span>
                    <span>Máximo</span>
                    <span />
                  </div>
                  {rules.length === 0 ? (
                    <div className="px-3 py-6 text-center text-[13.5px] text-muted">
                      Nenhum papel. Adicione a primeira linha de demanda.
                    </div>
                  ) : (
                    rules.map((rule, index) => (
                      <div
                        key={`${rule.role_id}-${index}`}
                        className="grid grid-cols-[1fr_1fr_40px] items-end gap-2 border-t border-line px-3 py-2 sm:grid-cols-[1fr_90px_90px_40px] sm:items-center"
                      >
                        <div className="col-span-3 sm:col-span-1">
                          <Select
                            aria-label="Papel"
                            value={rule.role_id}
                            onChange={(event) =>
                              setRules((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, role_id: Number(event.target.value) } : item,
                                ),
                              )
                            }
                          >
                            {roles.map((role) => (
                              <option key={role.id} value={role.id}>
                                {role.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="flex flex-col gap-1 sm:block">
                          <span className="text-[12.5px] text-faint sm:hidden">Mínimo</span>
                          <Input
                            aria-label="Mínimo"
                            type="number"
                            min={0}
                            value={rule.min_qty}
                            onChange={(event) =>
                              setRules((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, min_qty: Number(event.target.value) } : item,
                                ),
                              )
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1 sm:block">
                          <span className="text-[12.5px] text-faint sm:hidden">Máximo</span>
                          <Input
                            aria-label="Máximo"
                            type="number"
                            min={0}
                            value={rule.max_qty}
                            onChange={(event) =>
                              setRules((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, max_qty: Number(event.target.value) } : item,
                                ),
                              )
                            }
                          />
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="justify-self-end"
                          aria-label="Remover papel"
                          onClick={() => setRules((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    ))
                  )}
                  <div className="border-t border-line p-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const available = roles.find((role) => !rules.some((rule) => rule.role_id === role.id));
                        if (available) setRules((current) => [...current, { role_id: available.id, min_qty: 1, max_qty: 1 }]);
                      }}
                    >
                      <Plus size={14} /> Adicionar papel
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] text-faint">
                    {selected.usage > 0 ? `Usado em ${selected.usage} data(s)` : "Não usado em nenhuma data"}
                  </span>
                  <Button variant="primary" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                    <Check size={14} /> {saveMutation.isPending ? "Salvando…" : "Salvar modelo"}
                  </Button>
                </div>
              </div>
            </section>
          </div>
        ) : (
          <EmptyState icon={<Library size={24} />} title="Selecione um modelo" description="Crie ou escolha um modelo para editar as regras." />
        )}
      </div>

      <DialogShell
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Novo modelo"
        description="Depois de criar, adicione papéis e quantidades."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button variant="primary" onClick={() => createMutation.mutate()} disabled={!newName || createMutation.isPending}>
              Criar
            </Button>
          </>
        }
      >
        <Field label="Nome">
          <Input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Culto de oração" />
        </Field>
      </DialogShell>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Excluir modelo"
        description={`Excluir “${selected?.name ?? ""}” só funciona se ele não estiver em uso em nenhuma data.`}
        confirmLabel="Excluir"
        onConfirm={() => deleteMutation.mutate()}
      />
    </PageContainer>
  );
}
