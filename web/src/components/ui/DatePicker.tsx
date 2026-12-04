import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cn, isoDate } from "../../lib/utils";

const WEEKDAY_SHORT = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function parseIso(value: string | null | undefined): Date | null {
  if (!value) return null;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day, 12);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

function parseText(value: string): Date | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 8) return null;
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  return parseIso(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
}

function formatText(date: Date | null): string {
  if (!date) return "";
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

function sameDay(a: Date | null, b: Date | null) {
  return Boolean(
    a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(),
  );
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 12);
}

function addDays(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount, 12);
}

function addMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1, 12);
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  id,
  placeholder = "dd/mm/aaaa",
  disabled,
  className,
  ariaLabel,
}: {
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const selected = parseIso(value);
  const minDate = parseIso(min);
  const maxDate = parseIso(max);
  const [text, setText] = useState(() => formatText(selected));
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => startOfMonth(selected ?? new Date()));
  const [focusDay, setFocusDay] = useState<Date>(selected ?? new Date());
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(formatText(parseIso(value)));
    setInvalid(false);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const base = parseIso(value) ?? new Date();
    setView(startOfMonth(base));
    setFocusDay(base);
    window.setTimeout(() => gridRef.current?.focus(), 0);
  }, [open, value]);

  const blocked = (date: Date) =>
    Boolean((minDate && date < minDate) || (maxDate && date > maxDate));

  const choose = (date: Date) => {
    if (blocked(date)) return;
    onChange(isoDate(date));
    setText(formatText(date));
    setOpen(false);
  };

  const commitText = (raw: string) => {
    const parsed = parseText(raw);
    if (!parsed) {
      setInvalid(raw.trim().length > 0);
      if (!raw.trim()) onChange("");
      return;
    }
    if (blocked(parsed)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onChange(isoDate(parsed));
  };

  const days = useMemo(() => {
    const first = startOfMonth(view);
    const offset = (first.getDay() + 6) % 7;
    const start = addDays(first, -offset);
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [view]);

  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (event.key in moves) {
      event.preventDefault();
      const next = addDays(focusDay, moves[event.key]);
      setFocusDay(next);
      if (next.getMonth() !== view.getMonth() || next.getFullYear() !== view.getFullYear()) {
        setView(startOfMonth(next));
      }
      return;
    }
    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      const next = addMonths(focusDay, event.key === "PageUp" ? -1 : 1);
      setFocusDay(next);
      setView(startOfMonth(next));
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const offset = (focusDay.getDay() + 6) % 7;
      const next = addDays(focusDay, event.key === "Home" ? -offset : 6 - offset);
      setFocusDay(next);
      setView(startOfMonth(next));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(focusDay);
      return;
    }
    if (event.key === "t" || event.key === "T") {
      event.preventDefault();
      const today = new Date();
      setFocusDay(today);
      setView(startOfMonth(today));
    }
  };

  const rangeHint =
    min || max
      ? `${min ? formatText(parseIso(min)) : "…"} a ${max ? formatText(parseIso(max)) : "…"}`
      : "";

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label="Abrir calendário"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-line text-muted transition-colors hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:text-faint"
          >
            <CalendarDays size={14} />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            sideOffset={6}
            align="start"
            className="z-50 w-[268px] rounded-[8px] border border-line bg-raised p-2 shadow-xl outline-none"
          >
            <div className="flex items-center justify-between pb-1.5">
              <button
                type="button"
                aria-label="Mês anterior"
                className="flex h-7 w-7 items-center justify-center rounded-[4px] text-muted hover:bg-surface hover:text-ink"
                onClick={() => setView(addMonths(view, -1))}
              >
                <ChevronLeft size={14} />
              </button>
              <span aria-live="polite" className="text-[13px] font-semibold capitalize">
                {MONTHS[view.getMonth()]} {view.getFullYear()}
              </span>
              <button
                type="button"
                aria-label="Próximo mês"
                className="flex h-7 w-7 items-center justify-center rounded-[4px] text-muted hover:bg-surface hover:text-ink"
                onClick={() => setView(addMonths(view, 1))}
              >
                <ChevronRight size={14} />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-y-1 pb-1 text-center text-[10px] uppercase tracking-wide text-faint">
              {WEEKDAY_SHORT.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div
              ref={gridRef}
              role="group"
              aria-label="Calendário"
              tabIndex={0}
              onKeyDown={onGridKeyDown}
              className="grid grid-cols-7 gap-y-0.5 outline-none focus-visible:outline-2 focus-visible:outline-accent"
            >
              {days.map((day) => {
                const outside = day.getMonth() !== view.getMonth();
                const isSelected = sameDay(day, selected);
                const isToday = sameDay(day, new Date());
                const isFocus = sameDay(day, focusDay);
                const disabledDay = blocked(day);
                return (
                  <button
                    key={isoDate(day)}
                    type="button"
                    tabIndex={-1}
                    aria-pressed={isSelected}
                    aria-disabled={disabledDay}
                    aria-current={isToday ? "date" : undefined}
                    onClick={() => choose(day)}
                    className={cn(
                      "num relative mx-auto flex h-8 w-8 items-center justify-center rounded-[4px] text-[12px] transition-colors",
                      disabledDay && "cursor-not-allowed text-faint/40",
                      !disabledDay && outside && "text-faint hover:bg-surface",
                      !disabledDay && !outside && "text-ink hover:bg-surface",
                      isSelected && "bg-accent font-semibold text-accent-ink hover:bg-accent",
                      isFocus && !isSelected && "ring-1 ring-inset ring-line-strong",
                    )}
                  >
                    {day.getDate()}
                    {isToday && !isSelected ? (
                      <span className="absolute bottom-1 h-1 w-1 rounded-full bg-accent" />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center justify-between border-t border-line pt-1.5 text-[11px] text-faint">
              <button
                type="button"
                className="rounded-[4px] px-1.5 py-0.5 text-muted hover:bg-surface hover:text-ink"
                onClick={() => {
                  const today = new Date();
                  setFocusDay(today);
                  setView(startOfMonth(today));
                  choose(today);
                }}
              >
                Hoje
              </button>
              <span className="num">{rangeHint}</span>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <input
        id={inputId}
        aria-label={ariaLabel}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        aria-invalid={invalid}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          setInvalid(false);
          if (next.replace(/\D/g, "").length === 8) {
            const parsed = parseText(next);
            if (parsed && !blocked(parsed)) onChange(isoDate(parsed));
          }
        }}
        onBlur={() => commitText(text)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commitText(text);
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "num h-8 w-full min-w-0 rounded-[6px] px-2.5 text-[13px] placeholder:text-faint",
          invalid && "border-danger",
        )}
      />
    </div>
  );
}
