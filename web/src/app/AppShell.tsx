import {
  CalendarDays,
  Check,
  CircleAlert,
  History,
  LayoutGrid,
  Library,
  Lock,
  Send,
  Settings2,
  Users,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { cn, formatDate, plural } from "../lib/utils";
import { Badge } from "../components/ui";
import { useBootstrap, useSchedule } from "./queries";
import { usePeriod, type PeriodMode } from "./period-context";
import { useDraftGuard } from "./draft-guard";

type StepKey = "period" | "team" | "schedule" | "publish";

const STEPS: { to: string; label: string; icon: typeof CalendarDays; key: StepKey; end?: boolean }[] = [
  { to: "/periodo", label: "Período", icon: CalendarDays, key: "period" },
  { to: "/equipe", label: "Equipe", icon: Users, key: "team" },
  { to: "/escala", label: "Escala", icon: LayoutGrid, key: "schedule", end: true },
  { to: "/publicar", label: "Publicar", icon: Send, key: "publish" },
];

const BASE = [
  { to: "/historico", label: "Histórico", icon: History },
  { to: "/modelos", label: "Modelos", icon: Library },
  { to: "/ferramentas", label: "Ajustes", icon: Settings2 },
];

function useFlowState(mode: PeriodMode | null) {
  const { periodId } = usePeriod();
  const { data: schedule } = useSchedule(periodId);
  const { data: bootstrap } = useBootstrap();
  const members = schedule?.members ?? bootstrap?.members ?? [];
  const period = schedule?.period ?? null;
  const filled = period?.filled ?? 0;
  const total = period?.total ?? 0;
  const conflicts = (schedule?.conflicts ?? []).filter(
    (conflict) => conflict.type !== "open_mandatory",
  ).length;
  const openMandatory = (schedule?.conflicts ?? []).filter(
    (conflict) => conflict.type === "open_mandatory",
  ).length;
  const eventCount = period?.event_count ?? 0;
  const published = period?.status === "published";

  return {
    period: {
      ok: eventCount > 0,
      error: Boolean(period) && eventCount === 0,
      detail: period ? plural(eventCount, "data", "datas") : "sem período",
    },
    team: {
      ok: members.some((member) => member.active && member.roles.length > 0),
      error: Boolean(period) && !members.some((member) => member.active && member.roles.length > 0),
      detail: plural(members.length, "pessoa", "pessoas"),
    },
    schedule: {
      ok: total > 0 && openMandatory === 0 && conflicts === 0,
      error: conflicts > 0,
      detail: total > 0 ? `${filled}/${total} vagas` : "sem escala",
    },
    publish: {
      ok: published,
      error: false,
      detail:
        mode === "edit"
          ? "em edição"
          : published
            ? "publicado"
            : period
              ? "em preparação"
              : "sem publicação",
    },
  } as Record<StepKey, { ok: boolean; error: boolean; detail: string }>;
}

function useIsActive() {
  const { pathname } = useLocation();
  return (to: string, end?: boolean) => (end ? pathname === to : pathname.startsWith(to));
}

function FlowStep({
  step,
  index,
  state,
  active,
  locked,
}: {
  step: (typeof STEPS)[number];
  index: number;
  state: { ok: boolean; error: boolean; detail: string };
  active: boolean;
  locked: boolean;
}) {
  const navigate = useNavigate();
  const { guardNavigation } = useDraftGuard();
  const done = state.ok;
  return (
    <button
      type="button"
      aria-current={active ? "step" : undefined}
      aria-disabled={locked || undefined}
      disabled={locked}
      title={locked ? "Crie um período para liberar" : undefined}
      onClick={() => guardNavigation(() => navigate(step.to))}
      className={cn(
        "group flex min-w-0 flex-1 items-center gap-2 px-1 py-1.5 md:flex-none",
        locked && "cursor-not-allowed",
      )}
    >
      <span
        className={cn(
          "num flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border text-[13.5px] transition-colors",
          locked
            ? "border-line-strong text-faint"
            : cn(
                done && "border-accent bg-accent text-accent-ink",
                !done && state.error && "border-danger/70 text-danger",
                !done && !state.error && "border-line-strong text-faint",
                active && !done && !state.error && "border-accent/70 text-accent",
              ),
        )}
      >
        {locked ? (
          <Lock size={11} />
        ) : done ? (
          <Check size={12} strokeWidth={3} />
        ) : state.error ? (
          <CircleAlert size={12} />
        ) : (
          index + 1
        )}
      </span>
      <span className="flex min-w-0 flex-col text-left leading-tight">
        <span
          className={cn(
            "truncate text-[13.5px] md:text-[14.5px]",
            locked
              ? "text-faint"
              : active
                ? "font-medium text-ink"
                : "text-muted group-hover:text-ink",
          )}
        >
          {step.label}
        </span>
        <span
          className={cn(
            "hidden truncate text-[13.5px] md:block",
            state.error && !locked ? "text-danger" : "text-faint",
          )}
        >
          {locked ? "crie um período" : state.detail}
        </span>
      </span>
      <span className="sr-only">
        {locked
          ? ", bloqueada, crie um período"
          : done
            ? ", concluída"
            : state.error
              ? ", com pendência"
              : ", pendente"}
      </span>
    </button>
  );
}

function BaseLink({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: typeof CalendarDays;
}) {
  const navigate = useNavigate();
  const { guardNavigation } = useDraftGuard();
  const isActive = useIsActive();
  const active = isActive(to);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-current={active ? "page" : undefined}
      onClick={() => guardNavigation(() => navigate(to))}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-[13.5px] transition-colors",
        active ? "bg-raised text-ink" : "text-muted hover:bg-raised/70 hover:text-ink",
      )}
    >
      <Icon size={14} />
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { periodId, mode, openPeriod, closePeriod } = usePeriod();
  const { data: bootstrap, isFetching } = useBootstrap();
  const flow = useFlowState(mode);
  const isActive = useIsActive();

  useEffect(() => {
    if (!bootstrap || isFetching) return;
    const current = periodId === null
      ? null
      : bootstrap.periods.find((period) => period.id === periodId) ?? null;
    if (periodId !== null && !current) {
      closePeriod();
      return;
    }
    if (current && current.status === "published" && mode !== "edit") {
      closePeriod();
      return;
    }
    if (periodId === null) {
      const open = bootstrap.periods.find((period) => period.status !== "published");
      if (open) openPeriod(open.id, "prepare");
    }
  }, [bootstrap, isFetching, periodId, mode, openPeriod, closePeriod]);


  return (
    <div className="flex h-full min-h-0 flex-col bg-bg text-ink">
      <TopBar />
      <nav
        aria-label="Etapas"
        className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-sunken px-3 md:gap-0 md:px-4"
      >
        {STEPS.map((step, index) => (
          <div key={step.to} className="flex min-w-0 flex-1 items-center md:flex-none">
            <FlowStep
              step={step}
              index={index}
              state={flow[step.key]}
              active={isActive(step.to, step.end)}
              locked={!periodId && (step.key === "schedule" || step.key === "publish")}
            />
            {index < STEPS.length - 1 ? (
              <span
                className={cn(
                  "hidden h-px w-4 shrink-0 md:block",
                  flow[STEPS[index + 1].key].ok ? "bg-accent" : "bg-line-strong",
                )}
                aria-hidden
              />
            ) : null}
          </div>
        ))}
      </nav>
      <main className="min-h-0 flex-1 overflow-auto scroll-thin" data-route={location.pathname}>
        {children}
      </main>
    </div>
  );
}

function TopBar() {
  const { periodId, mode } = usePeriod();
  const { data: bootstrap } = useBootstrap();
  const { data: schedule } = useSchedule(periodId);
  const periods = bootstrap?.periods ?? [];
  const selected = periods.find((period) => period.id === periodId) ?? null;
  const filled = schedule?.period.filled ?? 0;
  const total = schedule?.period.total ?? 0;
  const conflicts = (schedule?.conflicts ?? []).filter(
    (conflict) => conflict.type !== "open_mandatory",
  ).length;

  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border border-accent/30 bg-accent/10">
          <span className="display text-[16.5px] font-semibold text-accent">E</span>
        </div>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <p className="display truncate text-[16.5px] font-semibold leading-tight">
              {selected?.label ?? "Nenhum período"}
            </p>
            {selected && mode === "edit" ? <Badge tone="warning">Em edição</Badge> : null}
            {selected && mode === "prepare" ? <Badge tone="neutral">Em preparação</Badge> : null}
          </div>
          <p className="num truncate text-[13.5px] leading-tight text-faint">
            {selected
              ? `${formatDate(selected.start_date)} a ${formatDate(selected.end_date)}`
              : "Crie um período para começar"}
          </p>
        </div>
      </div>

      {selected ? (
        <div className="ml-auto hidden items-center gap-3 text-[13.5px] md:flex">
          <span className="num text-muted">
            {filled}/{total} <span className="font-sans text-faint">vagas</span>
          </span>
          <span className="hidden h-3 w-px bg-line md:block" />
          <span className={cn("num", conflicts > 0 ? "text-danger" : "text-muted")}>
            {conflicts} <span className="font-sans text-faint">conflitos</span>
          </span>
        </div>
      ) : null}
      <nav aria-label="Base" className="ml-auto flex items-center gap-0.5">
        {BASE.map((item) => (
          <BaseLink key={item.to} {...item} />
        ))}
      </nav>
    </header>
  );
}
