import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useBootstrap, useSchedule } from "../../app/queries";
import { usePeriod } from "../../app/period-context";
import { PageContainer } from "../../components/PageContainer";
import { PageHeader } from "../../components/PageHeader";
import { Button, Spinner, useToast } from "../../components/ui";
import { api } from "../../lib/api";
import { cn, formatDate, plural } from "../../lib/utils";

export function PublishPage() {
  const { data: bootstrap } = useBootstrap();
  const { periodId, mode } = usePeriod();
  const { data: schedule, isLoading } = useSchedule(periodId);
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const editing = mode === "edit";

  const publishMutation = useMutation({
    mutationFn: () => api.publish(periodId as number),
    onSuccess: async () => {
      const id = periodId as number;
      await queryClient.invalidateQueries({ queryKey: ["publications"] });
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      await queryClient.invalidateQueries({ queryKey: ["schedule"] });
      navigate(`/publicado/${id}${editing ? "?atualizada=1" : ""}`, { replace: true });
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
            : `${filled} de ${total} vagas preenchidas`,
      to: "/escala",
    },
    {
      ok: conflicts === 0,
      label: conflicts === 0 ? "Nenhum conflito" : plural(conflicts, "conflito", "conflitos"),
      to: "/escala",
    },
    {
      ok: !publishedOverlap,
      label: publishedOverlap
        ? `Sobreposição com ${publishedOverlap.label} (${formatDate(publishedOverlap.start_date)} a ${formatDate(publishedOverlap.end_date)})`
        : "Não se sobrepõe a um período publicado",
      to: "/periodo",
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title={editing ? "Atualizar publicação" : "Publicar"}
        subtitle={
          editing
            ? "Conferir e atualizar o documento oficial."
            : "Conferir e publicar a escala."
        }
        meta={<span>{editing ? "Publicação em edição" : "Período em preparação"}</span>}
      />

      <div className="flex flex-col gap-4 py-5">
        <section className="panel">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="text-[15px] font-semibold">
              {editing ? "Antes de atualizar" : "Antes de publicar"}
            </h2>
          </div>
          <ul className="flex flex-col gap-2 p-5">
            {checks.map((check) => (
              <li key={check.label} className="flex items-center gap-3 text-[14.5px]">
                <span
                  aria-hidden
                  className={cn(
                    "h-2.5 w-2.5 shrink-0 rounded-full",
                    check.ok ? "bg-accent" : "bg-danger",
                  )}
                />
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
            <div className="min-w-0">
              <p className="text-[14.5px] font-medium">
                {editing
                  ? "As alterações substituem o documento oficial."
                  : ready
                    ? "Tudo pronto para publicar."
                    : "Resolva os itens pendentes para liberar a publicação."}
              </p>
              <p className="mt-0.5 text-[13.5px] text-faint">
                {editing
                  ? "O período continua publicado, com a escala atual."
                  : "Publicar fecha este período e o guarda no histórico."}
              </p>
            </div>
            <Button
              variant="primary"
              className="shrink-0"
              disabled={!periodId || publishMutation.isPending || !ready}
              title={ready ? undefined : "Resolva os itens pendentes antes de continuar"}
              onClick={() => publishMutation.mutate()}
            >
              <Lock size={14} />{" "}
              {publishMutation.isPending
                ? editing
                  ? "Atualizando…"
                  : "Publicando…"
                : editing
                  ? "Atualizar publicação"
                  : "Publicar"}
            </Button>
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
