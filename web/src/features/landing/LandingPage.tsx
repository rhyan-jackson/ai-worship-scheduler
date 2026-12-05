import { useNavigate } from "react-router-dom";
import { ArrowRight, CalendarDays } from "lucide-react";
import { Button } from "../../components/ui";

export function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-full items-center justify-center bg-bg px-6 py-16 text-center">
      <div className="w-full max-w-2xl">
        <div className="mx-auto mb-10 flex h-[72px] w-[72px] items-center justify-center rounded-[14px] border border-accent/30 bg-accent/10">
          <CalendarDays size={34} className="text-accent" />
        </div>
        <h1 className="display text-[40px] leading-[1.1] tracking-tight text-ink md:text-[56px]">
          Escala
        </h1>
        <p className="mx-auto mt-5 max-w-md text-[16px] leading-relaxed text-muted md:text-[17px]">
          Organize os voluntários dos cultos em minutos, com equilíbrio de carga e documentos
          prontos para impressão.
        </p>
        <div className="mt-10">
          <Button
            variant="primary"
            className="h-12 px-8 text-[16px]"
            onClick={() => navigate("/periodo")}
          >
            Começar <ArrowRight size={16} />
          </Button>
        </div>
        <p className="mt-16 text-[13px] text-faint">Versão 0.1.0 · Escala de voluntários</p>
      </div>
    </div>
  );
}
