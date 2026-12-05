import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileImage,
  FileText,
  Lock,
  Table2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useBootstrap, usePublications, useSchedule } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageContainer } from "../../components/PageContainer";
import { PageHeader } from "../../components/PageHeader";
import { Badge, Button, Spinner, useToast } from "../../components/ui";
import { api } from "../../lib/api";
import { formatDate, plural } from "../../lib/utils";

export function PublishPage() {
  const { data: publications, isLoading } = usePublications();
  const { data: bootstrap } = useBootstrap();
  const { periodId } = usePeriod();
  const { data: schedule } = useSchedule(periodId);
  const queryClient = useQueryClient();
  const toast = useToast();

  const publishMutation = useMutation({
    mutationFn: () => api.publish(periodId as number),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["publications"] });
      queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      queryClient.invalidateQueries({ queryKey: ["schedule"] });
      toast.push({ title: "Período publicado", tone: "success" });
    },
    onError: (error: Error) =>
      toast.push({ title: "Publicação bloqueada", description: error.message, tone: "error" }),
  });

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
  const publishedOverlap = (bootstrap?.periods ?? []).find(
    (item) =>
      item.status === "published" &&
      item.id !== periodId &&
      period &&
      item.start_date <= period.end_date &&
      item.end_date >= period.start_date,
  );
  const ready = Boolean(
    period &&
      (period.event_count ?? 0) > 0 &&
      total > 0 &&
      openMandatory === 0 &&
      conflicts === 0 &&
      !publishedOverlap,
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
      to: "/escala",
    },
    {
      ok: conflicts === 0,
      label: plural(conflicts, "conflito", "conflitos"),
      to: "/escala",
    },
    {
      ok: !publishedOverlap,
      label: publishedOverlap
        ? `Sobreposição com ${publishedOverlap.label} (${formatDate(publishedOverlap.start_date)} a ${formatDate(publishedOverlap.end_date)})`
        : "Sem sobreposição publicada",
      to: "/periodo",
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Publicar"
        subtitle="Conferir, publicar e baixar o documento oficial."
        meta={
          <>
            <span>{period ? "Período atual" : "sem período"}</span>
            {stale ? <Badge tone="warning">Desatualizado</Badge> : null}
          </>
        }
      />

      <div className="flex flex-col gap-4 py-5">
        <section className="panel">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="text-[15px] font-semibold">Antes de publicar</h2>
          </div>
          <ul className="flex flex-col gap-2 p-5">
            {checks.map((check) => (
              <li key={check.label} className="flex items-center gap-3 text-[14.5px]">
                {check.ok ? (
                  <Check size={15} className="text-success" />
                ) : (
                  <CircleAlert size={15} className="text-warning" />
                )}
                <span className={check.ok ? "text-muted" : "text-ink"}>{check.label}</span>
                {!check.ok ? (
                  <Link to={check.to} className="ml-auto text-[13.5px] text-accent hover:underline">
                    Corrigir
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            {published ? (
              <>
                <div className="min-w-0">
                  <p className="text-[14.5px] font-medium text-success">Período publicado.</p>
                  <p className="mt-0.5 text-[13.5px] text-faint">O documento fica disponível abaixo.</p>
                </div>
                <Link
                  to="/publicacoes"
                  className="inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised px-3 text-[14.5px] text-muted hover:text-ink"
                >
                  Ver publicações <ArrowRight size={13} />
                </Link>
              </>
            ) : (
              <>
                <div className="min-w-0">
                  <p className="text-[14.5px] font-medium">
                    {ready
                      ? "Tudo pronto para publicar."
                      : "Resolva os itens pendentes para liberar a publicação."}
                  </p>
                  <p className="mt-0.5 text-[13.5px] text-faint">
                    Publicar congela o período, entra no histórico e libera o documento.
                  </p>
                </div>
                <Button
                  variant="primary"
                  className="shrink-0"
                  disabled={!periodId || publishMutation.isPending || !ready}
                  title={ready ? undefined : "Resolva os itens pendentes antes de publicar"}
                  onClick={() => publishMutation.mutate()}
                >
                  <Lock size={14} /> {publishMutation.isPending ? "Publicando…" : "Publicar"}
                </Button>
              </>
            )}
          </div>
        </section>

        {published ? (
          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 className="text-[15px] font-semibold">Documento</h2>
              <span className="text-[13.5px] text-faint">Gerado a partir do banco</span>
            </div>
            <div className="flex flex-col gap-4 p-5">
              {stale ? (
                <p className="text-[13.5px] text-warning">
                  A escala mudou depois da última geração. Baixe de novo para levar a versão atual.
                </p>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-3">
                <a
                  href={`/api/publications/${periodId}/pdf`}
                  download
                  className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised text-[14.5px] text-muted hover:text-ink"
                >
                  <FileText size={15} /> Baixar PDF
                </a>
                <a
                  href={`/api/publications/${periodId}/png`}
                  download
                  className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised text-[14.5px] text-muted hover:text-ink"
                >
                  <FileImage size={15} /> Baixar PNG
                </a>
                <a
                  href={`/api/csv/publication/${periodId}`}
                  download
                  className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised text-[14.5px] text-muted hover:text-ink"
                >
                  <Table2 size={15} /> Baixar CSV
                </a>
              </div>
              <p className="text-[13.5px] text-faint">
                {publication
                  ? `Publicado em ${formatDate(publication.published_at?.slice(0, 10))}.`
                  : "Documento pronto para download."}
              </p>
            </div>
          </section>
        ) : (
          <p className="px-1 text-[13.5px] text-faint">
            Depois de publicar, o PDF, o PNG e o CSV aparecem aqui para download.
          </p>
        )}
      </div>
    </PageContainer>
  );
}
