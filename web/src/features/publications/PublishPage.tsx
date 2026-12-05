import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  Check,
  CircleAlert,
  ExternalLink,
  FileImage,
  FileText,
  History,
  Link2,
  Lock,
  LockOpen,
  Table2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useBootstrap, usePublications, useSchedule } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageHeader } from "../../components/PageHeader";
import {
  Badge,
  Button,
  ConfirmDialog,
  DialogShell,
  EmptyState,
  Spinner,
  useToast,
} from "../../components/ui";
import { api } from "../../lib/api";
import { cn, contrastText, formatDate, formatDateTime, plural, useMediaQuery } from "../../lib/utils";
import type { Publication } from "../../types";

export function PublishPage() {
  const { data: publications, isLoading } = usePublications();
  const { data: bootstrap } = useBootstrap();
  const { periodId, setPeriodId } = usePeriod();
  const { data: schedule } = useSchedule(periodId);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [detail, setDetail] = useState<Publication | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<Publication | null>(null);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["publications"] });
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    queryClient.invalidateQueries({ queryKey: ["schedule"] });
  };

  const publishMutation = useMutation({
    mutationFn: () => api.publish(periodId as number),
    onSuccess: () => {
      invalidateAll();
      toast.push({ title: "Período publicado", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Publicação bloqueada", description: error.message, tone: "error" }),
  });

  const exportMutation = useMutation({
    mutationFn: () => api.exportPeriod(periodId as number),
    onSuccess: (result) => {
      invalidateAll();
      toast.push({
        title: "Documento gerado",
        description: result.png,
        tone: "success",
      });
    },
    onError: (error: Error) =>
      toast.push({ title: "Falha ao exportar", description: error.message, tone: "error" }),
  });

  const unpublishMutation = useMutation({
    mutationFn: (periodId: number) => api.unpublish(periodId),
    onSuccess: () => {
      setUnpublishTarget(null);
      queryClient.invalidateQueries({ queryKey: ["publications"] });
      queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      queryClient.invalidateQueries({ queryKey: ["schedule"] });
      toast.push({ title: "Publicação removida", description: "A escala segue como rascunho.", tone: "info" });
    },
    onError: (error: Error) => toast.push({ title: "Falha ao despublicar", description: error.message, tone: "error" }),
  });

  const openSchedule = (periodId: number) => {
    setPeriodId(periodId);
    navigate("/");
  };

  if (isLoading) return <div className="p-6"><Spinner /></div>;

  const period = schedule?.period ?? bootstrap?.periods.find((item) => item.id === periodId) ?? null;
  const filled = period?.filled ?? 0;
  const total = period?.total ?? 0;
  const openMandatory = (schedule?.conflicts ?? []).filter(
    (conflict) => conflict.type === "open_mandatory",
  ).length;
  const conflicts = (schedule?.conflicts ?? []).filter(
    (conflict) => conflict.type !== "open_mandatory",
  ).length;
  const published = period?.status === "published";
  const publication = publications?.find((item) => item.period_id === periodId) ?? null;
  const renderedAt = publication?.rendered_at ?? publication?.published_at;
  const stale = Boolean(
    published && publication?.updated_at && renderedAt && publication.updated_at > renderedAt,
  );
  const ready = Boolean(
    period && (period.event_count ?? 0) > 0 && total > 0 && openMandatory === 0 && conflicts === 0,
  );
  const checks = [
    {
      ok: Boolean(period && (period.event_count ?? 0) > 0),
      label: plural(period?.event_count ?? 0, "data no período", "datas no período"),
      to: "/periodo",
    },
    {
      ok: total > 0 && openMandatory === 0,
      label:
        total === 0
          ? "sem escala"
          : openMandatory > 0
            ? plural(openMandatory, "vaga aberta", "vagas abertas")
            : `${filled}/${total} vagas preenchidas`,
      to: "/",
    },
    {
      ok: conflicts === 0,
      label: plural(conflicts, "conflito", "conflitos"),
      to: "/",
    },
    {
      ok: published,
      label: published ? "publicado" : "ainda não publicado",
      to: "/publicar",
    },
  ];

  return (
    <div className="pb-10">
      <PageHeader
        title="Publicar"
        subtitle="Confira o que falta, publique e exporte. Publicações anteriores ajudam a distribuir as próximas escalas."
        meta={
          <>
            <span>{period?.label ?? "sem período"}</span>
            <span>·</span>
            <span>{plural(publications?.length ?? 0, "publicação", "publicações")}</span>
          </>
        }
      />

      <div className="px-4 py-4 lg:px-6">
        <section className="panel mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">Período selecionado</h2>
            <div className="flex items-center gap-2">
              {stale ? <Badge tone="warning">Desatualizado</Badge> : null}
              <Badge tone={published ? "success" : "neutral"}>
                {published ? "Publicado" : "Rascunho"}
              </Badge>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 p-4">
            <ul className="flex min-w-[240px] flex-1 flex-col gap-1.5">
              {checks.map((check) => (
                <li key={check.label} className="flex items-center gap-2 text-[12px]">
                  {check.ok ? (
                    <Check size={13} className="text-success" />
                  ) : (
                    <CircleAlert size={13} className="text-warning" />
                  )}
                  <span className={check.ok ? "text-muted" : "text-ink"}>{check.label}</span>
                  {!check.ok && check.to !== "/publicar" ? (
                    <Link to={check.to} className="text-accent hover:underline">
                      Corrigir
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={!periodId || exportMutation.isPending || !published}
                title={published ? undefined : "Publique o período para exportar"}
                onClick={() => exportMutation.mutate()}
              >
                <ArrowDownToLine size={14} /> {exportMutation.isPending ? "Gerando…" : "PDF e PNG"}
              </Button>
              {!desktop ? (
                <span className="self-center text-[11px] text-faint">
                  Publicar e despublicar no desktop
                </span>
              ) : published ? (
                <Button
                  variant="danger"
                  disabled={!periodId || unpublishMutation.isPending}
                  onClick={() =>
                    period &&
                    setUnpublishTarget(
                      publications?.find((item) => item.period_id === period.id) ?? null,
                    )
                  }
                >
                  <LockOpen size={14} /> Despublicar
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={!periodId || publishMutation.isPending || !ready}
                  title={ready ? undefined : "Resolva os itens pendentes antes de publicar"}
                  onClick={() => publishMutation.mutate()}
                >
                  <Lock size={14} /> {publishMutation.isPending ? "Publicando…" : "Publicar"}
                </Button>
              )}
            </div>
          </div>
        </section>

        {stale ? (
          <p className="mb-3 text-[11px] text-warning">
            A escala mudou depois da publicação. Gere o PDF e o PNG de novo antes de compartilhar.
          </p>
        ) : null}

        <div className="flex items-center justify-between pb-2">
          <h2 className="text-[13px] font-semibold">Períodos publicados</h2>
          <span className="text-[11px] text-faint">PDF, PNG e CSV de cada um</span>
        </div>
        {!publications || publications.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={<History size={26} />}
              title="Nada publicado ainda"
              description="Publique o período atual. Ele vira o documento oficial e entra no histórico."
            />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {publications.map((publication) => (
              <article key={publication.period_id} className="panel p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold">{publication.label}</h2>
                      <Badge tone="success">Publicado</Badge>
                      <span className="num text-[11px] text-faint">
                        {formatDate(publication.start_date)} a {formatDate(publication.end_date)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Publicado em {formatDateTime(publication.published_at)}
                      {publication.updated_at && publication.updated_at !== publication.published_at
                        ? ` · atualizado em ${formatDateTime(publication.updated_at)}`
                        : ""}
                    </p>
                    {publication.previous ? (
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] text-faint">
                        <Link2 size={11} />
                        Continua {publication.previous.label} (última data {formatDate(publication.previous.last_event_date)})
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="num rounded-[4px] border border-line bg-sunken px-2 py-1 text-[11px] text-muted">
                      {publication.filled}/{publication.total} vagas
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => openSchedule(publication.period_id)}>
                      Editar escala
                    </Button>
                  </div>
                </div>

                {publication.notes ? (
                  <p className="mt-3 rounded-[6px] border border-line bg-sunken px-3 py-2 text-xs text-muted">
                    {publication.notes}
                  </p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {publication.pdf_path ? (
                    <a
                      href={`/api/publications/${publication.period_id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-line bg-raised px-2.5 text-xs text-muted hover:text-ink"
                    >
                      <FileText size={13} /> PDF
                    </a>
                  ) : (
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-line/60 px-2.5 text-xs text-faint" title="Gere no editor da escala">
                      <FileText size={13} /> PDF não gerado
                    </span>
                  )}
                  {publication.png_path ? (
                    <a
                      href={`/api/publications/${publication.period_id}/png`}
                      className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-line bg-raised px-2.5 text-xs text-muted hover:text-ink"
                    >
                      <FileImage size={13} /> PNG
                    </a>
                  ) : null}
                  <a
                    href={`/api/csv/publication/${publication.period_id}`}
                    className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-line bg-raised px-2.5 text-xs text-muted hover:text-ink"
                  >
                    <Table2 size={13} /> CSV
                  </a>
                  <Button size="sm" variant="ghost" onClick={() => setDetail(publication)}>
                    <ExternalLink size={13} /> Detalhes
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto text-danger"
                    disabled={!desktop}
                    onClick={() => setUnpublishTarget(publication)}
                  >
                    <LockOpen size={13} /> Despublicar
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <PublicationDetail publication={detail} onOpenChange={(open) => !open && setDetail(null)} />

      <ConfirmDialog
        open={Boolean(unpublishTarget)}
        onOpenChange={(open) => !open && setUnpublishTarget(null)}
        title="Despublicar período"
        description={
          unpublishTarget
            ? `Despublicar “${unpublishTarget.label}” remove o status e os links de PDF/PNG. A escala continua como rascunho e pode ser republicada.`
            : ""
        }
        confirmLabel="Despublicar"
        onConfirm={() => unpublishTarget && unpublishMutation.mutate(unpublishTarget.period_id)}
      />
    </div>
  );
}

function PublicationDetail({
  publication,
  onOpenChange,
}: {
  publication: Publication | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { data } = useDetail(publication);
  return (
    <DialogShell
      open={Boolean(publication)}
      onOpenChange={onOpenChange}
      title={publication?.label ?? "Publicação"}
      description={publication ? `${formatDate(publication.start_date)} a ${formatDate(publication.end_date)}` : undefined}
      width="xl"
    >
      {data ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Vagas" value={`${publication?.filled}/${publication?.total}`} />
            <Stat label="Eventos" value={String(data.events.length)} />
            <Stat label="Publicado" value={formatDateTime(publication?.published_at)} />
            <Stat label="Atualizado" value={formatDateTime(publication?.updated_at)} />
          </div>
          <div className="overflow-auto rounded-[6px] border border-line scroll-thin">
            <table className="w-full min-w-[640px] text-left text-[11px]">
              <thead className="bg-sunken text-[11px] text-faint">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Data</th>
                  <th className="px-2 py-1.5 font-medium">Evento</th>
                  <th className="px-2 py-1.5 font-medium">Escala</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.events.map((event) => (
                  <tr key={event.id}>
                    <td className="num whitespace-nowrap px-2 py-2">{formatDate(event.date)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-muted">{event.template}</td>
                    <td className="px-2 py-2">
                      <div className="flex flex-wrap gap-1">
                        {event.slots
                          .filter((slot) => slot.member)
                          .map((slot) => (
                            <span
                              key={slot.id}
                              className="rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium"
                              style={{
                                background: slot.member_color ?? undefined,
                                color: slot.member_color ? contrastText(slot.member_color) : undefined,
                              }}
                              title={slot.role}
                            >
                              {slot.role} {slot.slot_index}: {slot.member}
                            </span>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-faint">Prévia gerada a partir do banco.</p>
        </div>
      ) : (
        <Spinner />
      )}
    </DialogShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={cn("rounded-[6px] border border-line bg-sunken p-2.5")}>
      <p className="text-[11px] text-faint">{label}</p>
      <p className="num mt-0.5 text-[12px]">{value}</p>
    </div>
  );
}

function useDetail(publication: Publication | null) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.publication>> | null>(null);

  useEffect(() => {
    if (!publication) {
      setData(null);
      return;
    }
    let alive = true;
    setData(null);
    api
      .publication(publication.period_id)
      .then((result) => alive && setData(result))
      .catch(() => alive && setData(null));
    return () => {
      alive = false;
    };
  }, [publication?.period_id]);

  return { data };
}
