import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileImage, FileText, History, Link2, LockOpen, Table2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePublications } from "../../app/queries";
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
import { cn, contrastText, formatDate, formatDateTime, plural } from "../../lib/utils";
import type { Publication } from "../../types";

export function PublicationsPage() {
  const { data: publications, isLoading } = usePublications();
  const { setPeriodId } = usePeriod();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [detail, setDetail] = useState<Publication | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<Publication | null>(null);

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

  return (
    <div className="pb-10">
      <PageHeader
        title="Publicações"
        subtitle="O arquivo dos períodos fechados. A cadeia de publicações é o histórico que o solver usa para conectar escalas."
        meta={<span>{plural(publications?.length ?? 0, "publicação", "publicações")}</span>}
      />

      <div className="px-4 py-4 lg:px-6">
        {!publications || publications.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={<History size={26} />}
              title="Nada publicado ainda"
              description="Publique o primeiro período na tela Escala. A publicação vira o documento oficial e entra no histórico dos próximos solves."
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
                  <Button size="sm" variant="ghost" className="ml-auto text-danger" onClick={() => setUnpublishTarget(publication)}>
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
              <thead className="bg-sunken text-[11px] uppercase tracking-wide text-faint">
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
          <p className="text-[11px] text-faint">Prévia gerada a partir do banco, sem CSV intermediário.</p>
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
      <p className="text-[11px] uppercase tracking-wide text-faint">{label}</p>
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
