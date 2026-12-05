import { ArrowRight, Check, FileImage, FileText, Table2 } from "lucide-react";
import { useEffect } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { usePeriod } from "../../app/period-context";
import { usePublications } from "../../app/queries";
import { Button, Spinner } from "../../components/ui";
import { formatDate, formatDateTime, plural } from "../../lib/utils";

export function ReceiptPage() {
  const { periodId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data: publications, isLoading } = usePublications();
  const { closePeriod } = usePeriod();
  const updated = params.get("atualizada") === "1";

  useEffect(() => {
    closePeriod();
  }, [closePeriod]);
  const id = Number(periodId);
  const publication = publications?.find((item) => item.period_id === id) ?? null;

  if (isLoading) {
    return (
      <div className="flex min-h-full items-center justify-center bg-bg p-6">
        <Spinner />
      </div>
    );
  }

  if (!publication) return <Navigate to="/historico" replace />;

  return (
    <div className="flex min-h-full items-center justify-center bg-bg px-5 py-12">
      <div className="w-full max-w-lg">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-accent/40 bg-accent/10">
          <Check size={28} strokeWidth={3} className="text-accent" />
        </div>

        <p className="mt-6 text-center text-[13.5px] font-medium text-accent">
          {updated ? "Publicação atualizada" : "Escala publicada"}
        </p>
        <h1 className="display mt-1 text-center text-[32px] font-semibold leading-tight tracking-tight">
          {publication.label}
        </h1>
        <p className="num mt-2 text-center text-[14.5px] text-muted">
          {formatDate(publication.start_date)} a {formatDate(publication.end_date)}
        </p>
        <p className="mt-1 text-center text-[13.5px] text-faint">
          {plural(publication.filled, "vaga preenchida", "vagas preenchidas")} de{" "}
          {publication.total}. Publicada em {formatDateTime(publication.published_at)}.
        </p>

        <div className="panel mt-8 p-4">
          <div className="grid gap-2 sm:grid-cols-3">
            <a
              href={`/api/publications/${publication.period_id}/pdf`}
              download
              className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised text-[14.5px] text-muted hover:text-ink"
            >
              <FileText size={15} /> PDF
            </a>
            <a
              href={`/api/publications/${publication.period_id}/png`}
              download
              className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised text-[14.5px] text-muted hover:text-ink"
            >
              <FileImage size={15} /> PNG
            </a>
            <a
              href={`/api/csv/publication/${publication.period_id}`}
              download
              className="flex h-10 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised text-[14.5px] text-muted hover:text-ink"
            >
              <Table2 size={15} /> CSV
            </a>
          </div>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <Link
            to="/historico"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[6px] border border-line bg-raised text-[14.5px] text-muted hover:text-ink"
          >
            Ver publicações <ArrowRight size={14} />
          </Link>
          <Button variant="primary" className="h-11" onClick={() => navigate("/periodo")}>
            Concluir
          </Button>
        </div>
      </div>
    </div>
  );
}
