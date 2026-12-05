import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  LayoutGrid,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Settings2,
  Users,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { cn, formatDate, plural } from "../lib/utils";
import { useBootstrap, useSchedule } from "./queries";
import { usePeriod } from "./period-context";
import { useDraftGuard } from "./draft-guard";
import { Select } from "../components/ui";

type StepKey = "period" | "team" | "schedule" | "publish";

const STEPS: { to: string; label: string; icon: typeof CalendarDays; key: StepKey; end?: boolean }[] = [
  { to: "/periodo", label: "Período", icon: CalendarDays, key: "period" },
  { to: "/equipe", label: "Equipe", icon: Users, key: "team" },
  { to: "/", label: "Escala", icon: LayoutGrid, key: "schedule", end: true },
  { to: "/publicar", label: "Publicar", icon: Send, key: "publish" },
];

const BASE = [
  { to: "/modelos", label: "Modelos", icon: Library },
  { to: "/ferramentas", label: "Ferramentas", icon: Settings2 },
];

function useFlowState() {
  const { periodId } = usePeriod();
  const { data: schedule } = useSchedule(periodId);
  const { data: bootstrap } = useBootstrap();
  const members = schedule?.members ?? bootstrap?.members ?? [];
  const period = schedule?.period ?? null;
  const filled = period?.filled ?? 0;
  const total = period?.total ?? 0;
  const conflicts = schedule?.conflicts?.length ?? 0;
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
      ok: total > 0 && conflicts === 0,
      error: conflicts > 0,
      detail: total > 0 ? `${filled}/${total} vagas` : "sem escala",
    },
    publish: { ok: published, error: false, detail: published ? "publicado" : "rascunho" },
  } as Record<StepKey, { ok: boolean; error: boolean; detail: string }>;
}

function useIsActive() {
  const { pathname } = useLocation();
  return (to: string, end?: boolean) => (end ? pathname === to : pathname.startsWith(to));
}

function BaseItem({
  to,
  label,
  icon: Icon,
  collapsed,
}: {
  to: string;
  label: string;
  icon: typeof CalendarDays;
  collapsed: boolean;
}) {
  const navigate = useNavigate();
  const { guardNavigation } = useDraftGuard();
  const isActive = useIsActive();
  const active = isActive(to);
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      aria-label={label}
      title={collapsed ? label : undefined}
      onClick={() => guardNavigation(() => navigate(to))}
      className={cn(
        "flex h-9 w-full items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[13px] transition-colors",
        active ? "bg-raised text-ink" : "text-muted hover:bg-raised/70 hover:text-ink",
      )}
    >
      <Icon size={16} className={cn("shrink-0", active && "text-accent")} />
      {!collapsed ? <span className="flex-1 truncate">{label}</span> : null}
    </button>
  );
}

function FlowStep({
  step,
  index,
  state,
  active,
}: {
  step: (typeof STEPS)[number];
  index: number;
  state: { ok: boolean; error: boolean; detail: string };
  active: boolean;
}) {
  const navigate = useNavigate();
  const { guardNavigation } = useDraftGuard();
  const done = state.ok;
  return (
    <button
      type="button"
      aria-current={active ? "step" : undefined}
      onClick={() => guardNavigation(() => navigate(step.to))}
      className="group flex min-w-0 flex-1 items-center gap-2 px-1 py-1.5 md:flex-none"
    >
      <span
        className={cn(
          "num flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border text-[11px] transition-colors",
          done && "border-accent bg-accent text-accent-ink",
          !done && state.error && "border-danger/70 text-danger",
          !done && !state.error && "border-line-strong text-faint",
          active && !done && !state.error && "border-accent/70 text-accent",
        )}
      >
        {done ? <Check size={12} strokeWidth={3} /> : state.error ? <CircleAlert size={12} /> : index + 1}
      </span>
      <span className="flex min-w-0 flex-col text-left leading-tight">
        <span
          className={cn(
            "truncate text-[12px] md:text-[13px]",
            active ? "font-medium text-ink" : "text-muted group-hover:text-ink",
          )}
        >
          {step.label}
        </span>
        <span
          className={cn(
            "hidden truncate text-[11px] md:block",
            state.error ? "text-danger" : "text-faint",
          )}
        >
          {state.detail}
        </span>
      </span>
      <span className="sr-only">
        {done ? ", concluída" : state.error ? ", com pendência" : ", pendente"}
      </span>
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(true);
  const location = useLocation();
  const flow = useFlowState();
  const isActive = useIsActive();

  useEffect(() => {
    const stored = window.localStorage.getItem("escala:sidebar");
    if (stored === "1" || stored === "0") setCollapsed(stored === "1");
  }, []);

  const toggle = () => {
    setCollapsed((current) => {
      window.localStorage.setItem("escala:sidebar", current ? "0" : "1");
      return !current;
    });
  };

  return (
    <div className="flex h-full min-h-0 bg-bg text-ink">
      <aside
        className={cn(
          "hidden shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150 md:flex",
          collapsed ? "w-[64px]" : "w-[200px]",
        )}
      >
        <div className="flex h-12 items-center gap-2 border-b border-line px-3">
          <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-[6px] border border-line bg-bg">
            <ClipboardList size={15} className="text-accent" />
          </div>
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold tracking-tight">Escala</p>
              <p className="truncate text-[11px] text-faint">gestão de cultos</p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col justify-end gap-1 p-2">
          {!collapsed ? (
            <p className="px-2.5 pb-1 text-[11px] text-faint">Base</p>
          ) : null}
          {BASE.map((item) => (
            <BaseItem key={item.to} {...item} collapsed={collapsed} />
          ))}
          <button
            onClick={toggle}
            className="flex h-9 items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] text-faint hover:bg-raised/70 hover:text-ink"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            {!collapsed ? <span>Recolher</span> : null}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <nav
          aria-label="Etapas"
          className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-sunken px-3 md:gap-0 md:px-4"
        >
          {STEPS.map((step, index) => (
            <div key={step.to} className="flex min-w-0 flex-1 items-center md:flex-none">
              <FlowStep step={step} index={index} state={flow[step.key]} active={isActive(step.to, step.end)} />
              {index < STEPS.length - 1 ? (
                <span className="hidden h-px w-4 shrink-0 bg-line-strong md:block" aria-hidden />
              ) : null}
            </div>
          ))}
        </nav>
        <main className="min-h-0 flex-1 overflow-auto scroll-thin" data-route={location.pathname}>
          {children}
        </main>
      </div>
    </div>
  );
}

function TopBar() {
  const { data: bootstrap } = useBootstrap();
  const { periodId, setPeriodId } = usePeriod();
  const { data: schedule, isFetching } = useSchedule(periodId);
  const { guardNavigation } = useDraftGuard();
  const navigate = useNavigate();
  const periods = bootstrap?.periods ?? [];
  const selected = periods.find((period) => period.id === periodId) ?? null;
  const filled = schedule?.period.filled ?? 0;
  const total = schedule?.period.total ?? 0;
  const conflicts = schedule?.conflicts?.length ?? 0;

  useEffect(() => {
    if (periods.length === 0) {
      if (periodId !== null) setPeriodId(null);
      return;
    }
    if (!periodId || !periods.some((period) => period.id === periodId)) {
      setPeriodId(periods[0].id);
    }
  }, [periodId, periods, setPeriodId]);

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
      <div className="flex min-w-0 items-center gap-2">
        <span className="hidden text-[11px] text-faint sm:inline">Período</span>
        <div className="relative">
          <Select
            aria-label="Período"
            className="h-8 min-w-[140px] appearance-none pr-7 font-medium sm:min-w-[180px]"
            value={periodId ?? ""}
            onChange={(event) => {
              const next = event.target.value ? Number(event.target.value) : null;
              guardNavigation(() => setPeriodId(next));
            }}
          >
            {periods.length === 0 ? <option value="">Nenhum período</option> : null}
            {periods.map((period) => (
              <option key={period.id} value={period.id}>
                {period.label}
              </option>
            ))}
          </Select>
          <ChevronDown size={14} className="pointer-events-none absolute right-2 top-2 text-faint" />
        </div>
        {selected ? (
          <span className="num hidden text-[11px] text-faint lg:inline">
            {formatDate(selected.start_date)} a {formatDate(selected.end_date)}
          </span>
        ) : null}
        {isFetching ? <span className="hidden text-[11px] text-info sm:inline">Carregando…</span> : null}
      </div>

      <div className="ml-auto flex items-center gap-3">
        <span className="hidden items-center gap-1.5 text-[11px] text-faint sm:flex">
          <span className={cn("h-1.5 w-1.5 rounded-full", total > 0 && filled === total ? "bg-success" : "bg-warning")} />
          <span className="num">{filled}/{total} vagas</span>
        </span>
        <span className="hidden items-center gap-1.5 text-[11px] text-faint sm:flex">
          <span className={cn("h-1.5 w-1.5 rounded-full", conflicts > 0 ? "bg-danger" : "bg-success")} />
          <span className="num">{conflicts}</span>
          <span>{plural(conflicts, "conflito", "conflitos")}</span>
        </span>
        <button
          type="button"
          aria-label="Modelos"
          onClick={() => guardNavigation(() => navigate("/modelos"))}
          className="flex h-8 w-8 items-center justify-center rounded-[6px] text-muted hover:bg-raised hover:text-ink md:hidden"
        >
          <Library size={16} />
        </button>
        <button
          type="button"
          aria-label="Ferramentas"
          onClick={() => guardNavigation(() => navigate("/ferramentas"))}
          className="flex h-8 w-8 items-center justify-center rounded-[6px] text-muted hover:bg-raised hover:text-ink md:hidden"
        >
          <Settings2 size={16} />
        </button>
      </div>
    </header>
  );
}
