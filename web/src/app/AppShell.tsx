import {
  CalendarDays,
  ChevronDown,
  CircleUserRound,
  ClipboardList,
  Database,
  LayoutGrid,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Users,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { cn, formatDate, plural } from "../lib/utils";
import { useBootstrap, useSchedule } from "./queries";
import { usePeriod } from "./period-context";
import { Badge, Select } from "../components/ui";

const NAV = [
  { to: "/", label: "Escala", icon: LayoutGrid, end: true },
  { to: "/periodo", label: "Período", icon: CalendarDays },
  { to: "/equipe", label: "Equipe", icon: Users },
  { to: "/modelos", label: "Modelos", icon: Library },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();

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
          collapsed ? "w-[64px]" : "w-[208px]",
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

        <nav className="flex flex-1 flex-col gap-1 p-2">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    "flex h-9 items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] transition-colors",
                    isActive
                      ? "bg-raised text-ink [&_svg]:text-accent"
                      : "text-muted hover:bg-raised/70 hover:text-ink",
                  )
                }
              >
                <Icon size={16} className="shrink-0" />
                {!collapsed ? <span>{item.label}</span> : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="flex flex-col gap-1 border-t border-line p-2">
          <NavLink
            to="/ferramentas"
            title={collapsed ? "Ferramentas" : undefined}
            className={({ isActive }) =>
              cn(
                "flex h-9 items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] transition-colors",
                isActive ? "bg-raised text-ink [&_svg]:text-accent" : "text-muted hover:bg-raised/70 hover:text-ink",
              )
            }
          >
            <Settings2 size={16} className="shrink-0" />
            {!collapsed ? <span>Ferramentas</span> : null}
          </NavLink>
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
        <nav className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-1.5 md:hidden">
          {[...NAV, { to: "/publicacoes", label: "Publicações", icon: Database }].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] px-2 text-xs",
                    isActive ? "bg-raised text-ink" : "text-muted",
                  )
                }
              >
                <Icon size={14} />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
        <main className="min-h-0 flex-1 overflow-auto scroll-thin" data-route={location.pathname}>
          {children}
        </main>
        <StatusBar />
      </div>
    </div>
  );
}

function TopBar() {
  const { data: bootstrap } = useBootstrap();
  const { periodId, setPeriodId } = usePeriod();
  const { isFetching } = useSchedule(periodId);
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
            onChange={(event) => setPeriodId(event.target.value ? Number(event.target.value) : null)}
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
        <span className="hidden text-xs text-faint lg:inline">
          {selected ? `${formatDate(selected.start_date)} a ${formatDate(selected.end_date)}` : ""}
        </span>
        <span className={cn("hidden text-[11px] sm:inline", isFetching ? "text-info" : "text-faint")}>
          {isFetching ? "Salvando…" : "Tudo salvo"}
        </span>
        <NavLink
          to="/publicacoes"
          className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-line bg-raised px-3 text-xs font-medium text-muted hover:text-ink"
        >
          <Database size={14} />
          <span className="hidden sm:inline">Publicações</span>
        </NavLink>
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
