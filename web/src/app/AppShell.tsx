import {
  CalendarDays,
  ChevronDown,
  CircleUserRound,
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
import { Badge, Select } from "../components/ui";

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
      detail: period ? plural(eventCount, "data", "datas") : "sem período",
    },
    team: { ok: members.length > 0, detail: plural(members.length, "pessoa", "pessoas") },
    schedule: {
      ok: total > 0 && filled === total && conflicts === 0,
      detail: total > 0 ? `${filled}/${total} vagas` : "sem escala",
    },
    publish: { ok: published, detail: published ? "publicado" : "rascunho" },
  } as Record<StepKey, { ok: boolean; detail: string }>;
}

function useIsActive() {
  const { pathname } = useLocation();
  return (to: string, end?: boolean) => (end ? pathname === to : pathname.startsWith(to));
}

function NavItem({
  to,
  label,
  icon: Icon,
  end,
  collapsed,
  step,
}: {
  to: string;
  label: string;
  icon: typeof CalendarDays;
  end?: boolean;
  collapsed: boolean;
  step?: number;
}) {
  const navigate = useNavigate();
  const { guardNavigation } = useDraftGuard();
  const isActive = useIsActive();
  const active = isActive(to, end);
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      onClick={() => guardNavigation(() => navigate(to))}
      className={cn(
        "flex h-9 w-full items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[13px] transition-colors",
        active ? "bg-raised text-ink [&_svg]:text-accent" : "text-muted hover:bg-raised/70 hover:text-ink",
      )}
    >
      {step ? (
        <span
          className={cn(
            "num flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border text-[11px]",
            active
              ? "border-accent/50 bg-accent/10 text-accent"
              : "border-line text-faint",
          )}
        >
          {step}
        </span>
      ) : (
        <Icon size={16} className="shrink-0" />
      )}
      {!collapsed ? <span className="flex-1 truncate">{label}</span> : null}
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const flow = useFlowState();

  useEffect(() => {
    const stored = window.localStorage.getItem("escala:sidebar");
    if (stored) setCollapsed(stored === "1");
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
          collapsed ? "w-[64px]" : "w-[216px]",
        )}
      >
        <div className="flex h-14 items-center gap-2 border-b border-line px-3">
          {!collapsed ? (
            <>
              <div className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-line bg-bg">
                <ClipboardList size={15} className="text-accent" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold tracking-tight">Escala</p>
                <p className="truncate text-[11px] text-faint">gestão de cultos</p>
              </div>
            </>
          ) : (
            <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-[6px] border border-line bg-bg">
              <ClipboardList size={15} className="text-accent" />
            </div>
          )}
        </div>

        <nav aria-label="Fluxo" className="flex flex-col gap-1 p-2">
          {STEPS.map((step, index) => (
            <div key={step.to} className="flex flex-col">
              <NavItem
                to={step.to}
                label={step.label}
                icon={step.icon}
                end={step.end}
                collapsed={collapsed}
                step={index + 1}
              />
              {!collapsed ? (
                <span className="flex items-center gap-1.5 pb-1 pl-9 text-[11px] text-faint">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      flow[step.key].ok ? "bg-success" : "bg-line-strong",
                    )}
                  />
                  {flow[step.key].detail}
                </span>
              ) : null}
            </div>
          ))}
        </nav>

        <div className="flex flex-1 flex-col justify-end gap-1 border-t border-line p-2">
          {!collapsed ? (
            <p className="px-2.5 pb-1 text-[10px] uppercase tracking-wide text-faint">Base</p>
          ) : null}
          {BASE.map((item) => (
            <NavItem
              key={item.to}
              to={item.to}
              label={item.label}
              icon={item.icon}
              collapsed={collapsed}
            />
          ))}
          <button
            onClick={toggle}
            className="flex h-9 items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] text-faint hover:bg-raised/70 hover:text-ink"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            {!collapsed ? <span>Recolher</span> : null}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <nav
          aria-label="Fluxo"
          className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-1.5 md:hidden"
        >
          {[...STEPS, ...BASE].map((item, index) => (
            <MobileNavItem key={item.to} {...item} index={index < STEPS.length ? index + 1 : undefined} />
          ))}
        </nav>
        <main className="min-h-0 flex-1 overflow-auto scroll-thin" data-route={location.pathname}>
          {children}
        </main>
        <StatusBar />
      </div>
    </div>
  );
}

function MobileNavItem({
  to,
  label,
  end,
  index,
}: {
  to: string;
  label: string;
  end?: boolean;
  index?: number;
}) {
  const navigate = useNavigate();
  const { guardNavigation } = useDraftGuard();
  const isActive = useIsActive();
  const active = isActive(to, end);
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={() => guardNavigation(() => navigate(to))}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] px-2 text-xs",
        active ? "bg-raised text-ink" : "text-muted",
      )}
    >
      {index ? <span className="num text-[10px] text-faint">{index}</span> : null}
      {label}
    </button>
  );
}

function TopBar() {
  const { data: bootstrap } = useBootstrap();
  const { periodId, setPeriodId } = usePeriod();
  const { isFetching } = useSchedule(periodId);
  const { guardNavigation } = useDraftGuard();
  const navigate = useNavigate();
  const periods = bootstrap?.periods ?? [];
  const selected = periods.find((period) => period.id === periodId) ?? null;

  useEffect(() => {
    if (!periodId && periods.length > 0) {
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
            className="h-8 min-w-[140px] appearance-none pr-7 font-medium sm:min-w-[170px]"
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
          <span className="hidden sm:inline-flex">
            <Badge tone={selected.status === "published" ? "success" : "neutral"}>
              {selected.status === "published" ? "Publicado" : "Rascunho"}
            </Badge>
          </span>
        ) : null}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span className="num hidden text-xs text-faint lg:inline">
          {selected ? `${formatDate(selected.start_date)} a ${formatDate(selected.end_date)}` : ""}
        </span>
        {isFetching ? <span className="hidden text-[11px] text-info sm:inline">Carregando…</span> : null}
        <button
          type="button"
          onClick={() => guardNavigation(() => navigate("/publicar"))}
          aria-label="Ir para publicar"
          className="hidden h-8 items-center gap-1.5 rounded-[6px] border border-line bg-raised px-3 text-xs font-medium text-muted hover:text-ink sm:inline-flex"
        >
          <Send size={14} />
          <span className="hidden sm:inline">Publicar</span>
        </button>
        <div className="hidden h-7 w-7 items-center justify-center rounded-full border border-line bg-raised text-faint sm:flex">
          <CircleUserRound size={15} />
        </div>
      </div>
    </header>
  );
}

function StatusBar() {
  const { periodId } = usePeriod();
  const { data: schedule } = useSchedule(periodId);
  const period = schedule?.period;
  const conflicts = schedule?.conflicts?.length ?? 0;
  const filled = period?.filled ?? 0;
  const total = period?.total ?? 0;
  const missing = Math.max(0, total - filled);

  return (
    <footer className="flex h-9 shrink-0 items-center gap-4 overflow-x-auto border-t border-line bg-sunken px-4 text-[11px] text-faint">
      <span className="flex items-center gap-1.5">
        <span className={cn("h-1.5 w-1.5 rounded-full", missing > 0 ? "bg-warning" : "bg-success")} />
        {filled}/{total} vagas
      </span>
      <span className="flex items-center gap-1.5">
        <span className={cn("h-1.5 w-1.5 rounded-full", conflicts > 0 ? "bg-danger" : "bg-success")} />
        {plural(conflicts, "conflito", "conflitos")}
      </span>
      <span className="hidden sm:inline">
        {period?.status === "published" ? "Período publicado" : "Rascunho local"}
      </span>
      <span className="ml-auto hidden font-mono sm:inline">v0.1.0</span>
    </footer>
  );
}
