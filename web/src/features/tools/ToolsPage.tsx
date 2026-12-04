import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, DatabaseBackup, Download, FileUp, HardDriveDownload, RotateCcw, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { queryKeys, useBootstrap } from "../../app/queries";
import { PageHeader } from "../../components/PageHeader";
import {
  Badge,
  Button,
  ConfirmDialog,
  Field,
  Input,
  Select,
  Switch,
  useToast,
} from "../../components/ui";
import { api } from "../../lib/api";
import { formatDateTime } from "../../lib/utils";
import type { CsvPreview } from "../../types";

const TABLES = [
  ["members", "Membros"],
  ["roles", "Papéis"],
  ["templates", "Modelos"],
  ["template_rules", "Regras dos modelos"],
  ["unavailabilities", "Indisponibilidades"],
  ["periods", "Períodos"],
  ["events", "Datas"],
  ["custom_demands", "Exceções de demanda"],
  ["assignments", "Escala"],
  ["publications", "Publicações"],
];

export function ToolsPage() {
  const { data: bootstrap } = useBootstrap();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [churchName, setChurchName] = useState("");
  const [churchSubtitle, setChurchSubtitle] = useState("");
  const [fullParticipation, setFullParticipation] = useState(true);
  const [limitDays, setLimitDays] = useState(30);
  const [continuity, setContinuity] = useState("medium");

  const [table, setTable] = useState("members");
  const [kind, setKind] = useState("publication");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);

  useEffect(() => {
    const settings = bootstrap?.settings;
    if (!settings) return;
    setChurchName(settings.church_name ?? "");
    setChurchSubtitle(settings.church_subtitle ?? "");
    setFullParticipation((settings.default_full_participation ?? "true") === "true");
    setLimitDays(Number(settings.default_limit_days ?? 30));
    setContinuity(settings.default_continuity_weight ?? "medium");
  }, [bootstrap?.settings]);

  const saveSettings = useMutation({
    mutationFn: () =>
      api.saveSettings({
        church_name: churchName,
        church_subtitle: churchSubtitle,
        default_full_participation: String(fullParticipation),
        default_limit_days: String(limitDays),
        default_continuity_weight: continuity,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      toast.push({ title: "Configurações salvas", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao salvar", description: error.message, tone: "error" }),
  });

  const previewMutation = useMutation({
    mutationFn: () => api.csvPreview(file as File, kind, kind === "table" ? table : undefined),
    onSuccess: (result) => setPreview(result),
    onError: (error: Error) => toast.push({ title: "Prévia falhou", description: error.message, tone: "error" }),
  });

  const importMutation = useMutation({
    mutationFn: () => api.csvImport(file as File, kind, kind === "table" ? table : undefined),
    onSuccess: () => {
      setPreview(null);
      setFile(null);
      queryClient.invalidateQueries();
      toast.push({ title: "Importação concluída", description: "Os dados foram aplicados com backup prévio.", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Importação falhou", description: error.message, tone: "error" }),
  });

  const { data: backups } = useQuery({ queryKey: queryKeys.backups, queryFn: api.backups });

  const backupMutation = useMutation({
    mutationFn: api.createBackup,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.backups });
      toast.push({ title: "Backup criado", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha no backup", description: error.message, tone: "error" }),
  });

  const restoreMutation = useMutation({
    mutationFn: () => api.restoreBackup(restoreFile as File),
    onSuccess: () => {
      setRestoreOpen(false);
      setRestoreFile(null);
      queryClient.invalidateQueries();
      toast.push({ title: "Banco restaurado", description: "Recarregue a página se algo parecer antigo.", tone: "success" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao restaurar", description: error.message, tone: "error" }),
  });

  return (
    <div className="pb-10">
      <PageHeader
        title="Ferramentas"
        subtitle="Configuração, intercâmbio de dados e segurança. O CSV é secundário; a fonte da verdade é o SQLite local."
      />

      <div className="grid gap-4 px-4 py-4 lg:grid-cols-2 lg:px-6">
        <section className="panel">
          <div className="border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">Identidade e padrões</h2>
            <p className="mt-0.5 text-[11px] text-faint">Usados no PDF, no PNG e ao criar novos períodos.</p>
          </div>
          <div className="flex flex-col gap-3 p-4">
            <Field label="Nome da igreja">
              <Input value={churchName} onChange={(event) => setChurchName(event.target.value)} />
            </Field>
            <Field label="Subtítulo">
              <Input value={churchSubtitle} onChange={(event) => setChurchSubtitle(event.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Janela padrão (dias)">
                <Input type="number" min={0} value={limitDays} onChange={(event) => setLimitDays(Number(event.target.value))} />
              </Field>
              <Field label="Continuidade padrão">
                <Select value={continuity} onChange={(event) => setContinuity(event.target.value)}>
                  <option value="low">Baixo</option>
                  <option value="medium">Médio</option>
                  <option value="high">Alto</option>
                </Select>
              </Field>
            </div>
            <Switch checked={fullParticipation} onCheckedChange={setFullParticipation} label="Exigir participação total por padrão" />
            <Button variant="primary" className="self-start" onClick={() => saveSettings.mutate()} disabled={saveSettings.isPending}>
              <Check size={14} /> Salvar configurações
            </Button>
          </div>
        </section>

        <section className="panel">
          <div className="border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">Exportar CSV</h2>
            <p className="mt-0.5 text-[11px] text-faint">Para conferir fora do app ou levar dados para outro banco.</p>
          </div>
          <div className="flex flex-col gap-3 p-4">
            <div className="flex gap-2">
              <Select aria-label="Tabela para exportar" value={table} onChange={(event) => setTable(event.target.value)}>
                {TABLES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <a
                href={`/api/csv/table/${table}`}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border border-line bg-raised px-3 text-xs text-muted hover:text-ink"
              >
                <Download size={14} /> Baixar
              </a>
            </div>
            <a
              href="/api/csv/bundle"
              className="flex items-center gap-2 rounded-[6px] border border-line bg-sunken px-3 py-2.5 text-[13px] hover:border-line-strong"
            >
              <HardDriveDownload size={16} className="text-info" />
              <span className="flex-1">Pacote completo (ZIP)</span>
              <span className="text-[11px] text-faint">todas as tabelas</span>
            </a>
          </div>
        </section>

        <section className="panel">
          <div className="border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">Importar CSV</h2>
            <p className="mt-0.5 text-[11px] text-faint">Sempre mostra a prévia antes de aplicar. A importação roda em transação.</p>
          </div>
          <div className="flex flex-col gap-3 p-4">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Tipo">
                <Select aria-label="Tipo de importação" value={kind} onChange={(event) => { setKind(event.target.value); setPreview(null); }}>
                  <option value="publication">Publicação</option>
                  <option value="table">Tabela</option>
                </Select>
              </Field>
              {kind === "table" ? (
                <Field label="Tabela">
                  <Select aria-label="Tabela para exportar" value={table} onChange={(event) => setTable(event.target.value)}>
                    {TABLES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <div className="flex items-end pb-1 text-[11px] text-faint">
                  O arquivo precisa de period_label, datas, evento, papel e vaga.
                </div>
              )}
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-[6px] border border-dashed border-line bg-sunken px-3 py-3 text-xs text-muted hover:border-line-strong">
              <FileUp size={15} />
              <span className="flex-1 truncate">{file ? file.name : "Escolher arquivo CSV"}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setPreview(null);
                }}
              />
            </label>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={!file || previewMutation.isPending} onClick={() => previewMutation.mutate()}>
                Ver prévia
              </Button>
              <Button
                variant="primary"
                disabled={!file || !preview || importMutation.isPending}
                onClick={() => importMutation.mutate()}
              >
                <Upload size={14} /> Importar
              </Button>
            </div>

            {preview ? (
              <div className="rounded-[6px] border border-line bg-sunken p-3 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Badge tone="info">{preview.rows} linhas</Badge>
                  {preview.kind === "publication" ? (
                    <>
                      <Badge>{preview.events} datas</Badge>
                      <Badge>{preview.members} membros</Badge>
                      <Badge>{preview.assignments} vagas</Badge>
                    </>
                  ) : (
                    <Badge>{preview.table}</Badge>
                  )}
                </div>
                {preview.missing && preview.missing.length > 0 ? (
                  <p className="mt-2 text-danger">Colunas ausentes: {preview.missing.join(", ")}</p>
                ) : null}
                {preview.sample ? (
                  <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all text-[11px] text-muted scroll-thin">
                    {JSON.stringify(preview.sample, null, 2)}
                  </pre>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <div>
              <h2 className="text-[13px] font-semibold">Banco e backups</h2>
              <p className="mt-0.5 text-[11px] text-faint">Backup automático antes de publicar, importar e restaurar.</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => backupMutation.mutate()} disabled={backupMutation.isPending}>
              <DatabaseBackup size={14} /> Backup agora
            </Button>
          </div>
          <div className="p-4">
            <div className="flex max-h-56 flex-col gap-1 overflow-auto scroll-thin">
              {(backups ?? []).length === 0 ? (
                <p className="text-xs text-muted">Nenhum backup ainda.</p>
              ) : (
                (backups ?? []).map((backup) => (
                  <div key={backup.name} className="flex items-center justify-between rounded-[6px] border border-line bg-sunken px-2.5 py-2">
                    <span className="num text-[11px]">{backup.name}</span>
                    <span className="text-[11px] text-faint">
                      {(backup.size / 1024).toFixed(0)} KB · {formatDateTime(backup.modified_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-line bg-raised px-3 py-1.5 text-xs text-muted hover:text-ink">
                <RotateCcw size={13} /> Escolher banco para restaurar
                <input
                  type="file"
                  accept=".db,.sqlite,.sqlite3"
                  className="hidden"
                  onChange={(event) => {
                    setRestoreFile(event.target.files?.[0] ?? null);
                    if (event.target.files?.[0]) setRestoreOpen(true);
                  }}
                />
              </label>
              {restoreFile ? <span className="text-[11px] text-faint">{restoreFile.name}</span> : null}
            </div>
          </div>
        </section>

        <section className="panel lg:col-span-2">
          <div className="border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">Sobre</h2>
          </div>
          <div className="grid gap-2 p-4 text-xs text-muted sm:grid-cols-3">
            <p>Escala · versão 0.1.0</p>
            <p>SQLite local · {bootstrap?.periods.length ?? 0} períodos</p>
            <p>Impeccable v0.1.36 · detector local</p>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title="Restaurar banco"
        description="A restauração substitui o banco atual. Um backup do estado atual é criado antes. Continuar?"
        confirmLabel="Restaurar"
        onConfirm={() => restoreMutation.mutate()}
      />
    </div>
  );
}
