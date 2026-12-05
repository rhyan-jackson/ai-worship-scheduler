import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Eye,
  FileImage,
  FileText,
  History,
  LockOpen,
  Pencil,
  Table2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useBootstrap, usePublications } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageContainer } from "../../components/PageContainer";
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

export function HistoryPage() {
  const { data: publications, isLoading } = usePublications();
  const { data: bootstrap } = useBootstrap();
  const { periodId, mode, openPeriod, closePeriod } = usePeriod();
  useEffect(() => {
    if (mode === "edit") closePeriod();
    // A edição termina ao chegar numa página fora do fluxo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [detail, setDetail] = useState<Publication | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<Publication | null>(null);
  const [editTarget, setEditTarget] = useState<Publication | null>(null);

  const openPeriodInfo = bootstrap?.periods.find((item) => item.id === periodId) ?? null;

  const editMutation = useMutation({
    mutationFn: async (publication: Publication) => {
      if (periodId && periodId !== publication.period_id && mode === "prepare") {
        await api.deletePeriod(periodId);
        queryClient.removeQueries({ queryKey: ["schedule", periodId] });
        await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      }
      return publication;
    },
    onSuccess: (publication) => {
      setEditTarget(null);
      setDetail(null);
      openPeriod(publication.period_id, "edit");
      navigate("/escala");
    },
    onError: (error: Error) =>
      toast.push({ title: "Não foi possível editar", description: error.message, tone: "error" }),
  });

  const unpublishMutation = useMutation({
    mutationFn: async (publication: Publication) => {
      if (periodId && periodId !== publication.period_id && mode === "prepare") {
        await api.deletePeriod(periodId);
        queryClient.removeQueries({ queryKey: ["schedule", periodId] });
      }
      await api.unpublish(publication.period_id);
      return publication;
    },
    onSuccess: async (publication) => {
      setUnpublishTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["publications"] });
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      await queryClient.invalidateQueries({ queryKey: ["schedule"] });
      openPeriod(publication.period_id, "prepare");
      toast.push({ title: "Publicação removida", tone: "info" });
      navigate("/periodo");
    },
    onError: (error: Error) =>
      toast.push({ title: "Falha ao despublicar", description: error.message, tone: "error" }),
  });

  if (isLoading) return <div className="p-6"><Spinner /></div>;

  const requestEdit = (publication: Publication) => {
    if (periodId && periodId !== publication.period_id) setEditTarget(publication);
    else editMutation.mutate(publication);
  };

  const unpublishRemovesOpen =
    Boolean(periodId && mode === "prepare" && unpublishTarget) &&
    periodId !== unpublishTarget?.period_id;

  return (
    <PageContainer>
      <PageHeader
        title="Histórico"
        subtitle="Escalas publicadas, com documentos e edição."
        meta={<span>{plural(publications?.length ?? 0, "publicação", "publicações")}</span>}
      />

      <div className="py-5">
        {!publications || publications.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={<History size={26} />}
              title="Nada publicado ainda"
              description="Publique um período para ele aparecer aqui, com PDF, PNG e CSV."
            />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {publications.map((publication) => {
              const updated = Boolean(
                publication.updated_at &&
                  publication.published_at &&
                  new Date(publication.updated_at) > new Date(publication.published_at),
              );
              return (
                <article key={publication.period_id} className="panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[16.5px] font-semibold">{publication.label}</h2>
                        <Badge tone="success">Publicado</Badge>
                        <span className="num text-[13.5px] text-faint">
                          {formatDate(publication.start_date)} a {formatDate(publication.end_date)}
                        </span>
                      </div>
                      <p className="mt-1 text-[13.5px] text-muted">
                        Publicado em {formatDateTime(publication.published_at)}.
                        {updated && publication.updated_at
                          ? ` Atualizada em ${formatDateTime(publication.updated_at)}.`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="num rounded-[4px] border border-line bg-sunken px-2 py-1 text-[13.5px] text-muted">
                        {publication.filled}/{publication.total} vagas
                      </span>
                      <Button size="sm" variant="secondary" onClick={() => setDetail(publication)}>
                        <Eye size={13} /> Ver escala publicada
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/publications/${publication.period_id}/pdf`}
                      download
                      className="inline-flex h-8 items-center gap-2 rounded-[6px] border border-line bg-raised px-2.5 text-[13.5px] text-muted hover:text-ink"
                    >
                      <FileText size={13} /> PDF
                    </a>
                    <a
                      href={`/api/publications/${publication.period_id}/png`}
                      download
                      className="inline-flex h-8 items-center gap-2 rounded-[6px] border border-line bg-raised px-2.5 text-[13.5px] text-muted hover:text-ink"
                    >
                      <FileImage size={13} /> PNG
                    </a>
                    <a
                      href={`/api/csv/publication/${publication.period_id}`}
                      download
                      className="inline-flex h-8 items-center gap-2 rounded-[6px] border border-line bg-raised px-2.5 text-[13.5px] text-muted hover:text-ink"
                    >
                      <Table2 size={13} /> CSV
                    </a>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-danger"
                      onClick={() => setUnpublishTarget(publication)}
                    >
                      <LockOpen size={13} /> Despublicar
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <PublicationDetail
        publication={detail}
        onOpenChange={(open) => !open && setDetail(null)}
        onEdit={requestEdit}
      />

      <ConfirmDialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => !open && setEditTarget(null)}
        title="Abrir publicação para edição"
        description={
          mode === "prepare"
            ? `O período em preparação “${openPeriodInfo?.label ?? "atual"}” será excluído para abrir “${editTarget?.label ?? ""}”. Não dá para desfazer.`
            : `A edição atual será encerrada e a publicação mantida. Abrir “${editTarget?.label ?? ""}” para editar?`
        }
        confirmLabel={mode === "prepare" ? "Excluir e editar" : "Editar"}
        tone={mode === "prepare" ? "danger" : "primary"}
        onConfirm={() => editTarget && editMutation.mutate(editTarget)}
      />

      <ConfirmDialog
        open={Boolean(unpublishTarget)}
        onOpenChange={(open) => !open && setUnpublishTarget(null)}
        title="Despublicar período"
        description={
          unpublishTarget
            ? `Despublicar “${unpublishTarget.label}” remove o status e o documento oficial. A escala volta como período em preparação.${
                unpublishRemovesOpen
                  ? ` O período em preparação “${openPeriodInfo?.label ?? "atual"}” será excluído.`
                  : ""
              }`
            : ""
        }
        confirmLabel="Despublicar"
        onConfirm={() => unpublishTarget && unpublishMutation.mutate(unpublishTarget)}
      />
    </PageContainer>
  );
}

function PublicationDetail({
  publication,
  onOpenChange,
  onEdit,
}: {
  publication: Publication | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (publication: Publication) => void;
}) {
  const { data } = useDetail(publication);
  return (
    <DialogShell
      open={Boolean(publication)}
      onOpenChange={onOpenChange}
      title="Escala publicada"
      description={
        publication
          ? `${publication.label} · ${formatDate(publication.start_date)} a ${formatDate(publication.end_date)}`
          : undefined
      }
      width="xl"
      footer={
        publication ? (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button variant="primary" onClick={() => onEdit(publication)}>
              <Pencil size={13} /> Editar escala
            </Button>
          </>
        ) : null
      }
    >
      {data ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="Vagas" value={`${publication?.filled}/${publication?.total}`} />
            <Stat label="Eventos" value={String(data.events.length)} />
            <Stat label="Publicado" value={formatDateTime(publication?.published_at)} />
          </div>
          <div className="overflow-auto rounded-[6px] border border-line scroll-thin">
            <table className="w-full min-w-[640px] text-left text-[13.5px]">
              <thead className="bg-sunken text-[13.5px] text-faint">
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
                    <td className="whitespace-nowrap px-2 py-2 text-muted">
                      {event.name ?? event.template ?? "Sem modelo"}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex flex-wrap gap-1">
                        {event.slots
                          .filter((slot) => slot.member)
                          .map((slot) => (
                            <span
                              key={slot.id}
                              className="rounded-[4px] px-1.5 py-0.5 text-[13.5px] font-medium"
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
          <p className="text-[13.5px] text-faint">Prévia gerada a partir do banco.</p>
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
      <p className="text-[13.5px] text-faint">{label}</p>
      <p className="num mt-0.5 text-[13.5px]">{value}</p>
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
