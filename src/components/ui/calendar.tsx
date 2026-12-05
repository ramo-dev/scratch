"use client";

import {
  RiArrowDownSLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiCheckLine,
} from "@remixicon/react";
import {
  createContext,
  memo,
  type MouseEvent,
  type ReactNode,
  useContext,
  useMemo,
} from "react";
import { cn } from "../../lib/utils";
import { useCalendarStore, type CalendarMonth } from "../../stores/calendarStore";

/**
 * Month view primitives used by the notes calendar. Month/year state lives in
 * the zustand calendar store so the calendar, toolbar and note preview stay in
 * sync without a provider tree. Colours use Scratch theme tokens instead of
 * the shadcn defaults.
 */

export type CalendarState = {
  month: CalendarMonth;
  year: number;
};

export const useCalendarMonth = (): [
  CalendarMonth,
  (month: CalendarMonth) => void,
] => {
  const month = useCalendarStore((state) => state.month);
  const setMonth = useCalendarStore((state) => state.setMonth);
  return [month, setMonth];
};

export const useCalendarYear = (): [number, (year: number) => void] => {
  const year = useCalendarStore((state) => state.year);
  const setYear = useCalendarStore((state) => state.setYear);
  return [year, setYear];
};

type CalendarContextProps = {
  locale: Intl.LocalesArgument;
  startDay: number;
};

const CalendarContext = createContext<CalendarContextProps>({
  locale: "en-US",
  startDay: 0,
});

export type Status = {
  id: string;
  name: string;
  color: string;
};

export type Feature = {
  id: string;
  name: string;
  startAt: Date;
  endAt: Date;
  status: Status;
};

const getDaysInMonth = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

const getDay = (date: Date) => date.getDay();

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export const monthsForLocale = (
  localeName: Intl.LocalesArgument,
  monthFormat: Intl.DateTimeFormatOptions["month"] = "long",
) => {
  const format = new Intl.DateTimeFormat(localeName, {
    month: monthFormat,
  }).format;

  return [...new Array(12).keys()].map((month) =>
    format(new Date(Date.UTC(2021, month, 2))),
  );
};

export const daysForLocale = (
  locale: Intl.LocalesArgument,
  startDay: number,
) => {
  const weekdays: string[] = [];
  const baseDate = new Date(2024, 0, startDay);

  for (let i = 0; i < 7; i += 1) {
    weekdays.push(
      new Intl.DateTimeFormat(locale, { weekday: "short" }).format(baseDate),
    );
    baseDate.setDate(baseDate.getDate() + 1);
  }

  return weekdays;
};

type BoundsDayProps = {
  day: number;
};

const OutOfBoundsDay = ({ day }: BoundsDayProps) => (
  <div
    aria-hidden="true"
    className="flex min-h-24 w-full flex-col items-end bg-bg-muted/25 p-1.5 text-xs text-text-muted/45"
  >
    {day}
  </div>
);

export type CalendarBodyProps = {
  features: Feature[];
  children: (props: { feature: Feature }) => ReactNode;
};

export const CalendarBody = ({ features, children }: CalendarBodyProps) => {
  const [month] = useCalendarMonth();
  const [year] = useCalendarYear();
  const { startDay } = useContext(CalendarContext);

  const currentMonthDate = useMemo(
    () => new Date(year, month, 1),
    [month, year],
  );
  const daysInMonth = useMemo(
    () => getDaysInMonth(currentMonthDate),
    [currentMonthDate],
  );
  const firstDay = useMemo(
    () => (getDay(currentMonthDate) - startDay + 7) % 7,
    [currentMonthDate, startDay],
  );

  const previousMonthDays = useMemo(() => {
    const previousMonth = month === 0 ? 11 : month - 1;
    const previousYear = month === 0 ? year - 1 : year;
    return getDaysInMonth(new Date(previousYear, previousMonth, 1));
  }, [month, year]);

  const featuresByDay = useMemo(() => {
    const result: Record<number, Feature[]> = {};
    for (let day = 1; day <= daysInMonth; day += 1) {
      result[day] = features.filter((feature) =>
        isSameDay(feature.endAt, new Date(year, month, day)),
      );
    }
    return result;
  }, [daysInMonth, features, month, year]);

  const cells: ReactNode[] = [];

  for (let index = 0; index < firstDay; index += 1) {
    const day = previousMonthDays - firstDay + index + 1;
    cells.push(<OutOfBoundsDay day={day} key={`previous-${index}`} />);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dayFeatures = featuresByDay[day] ?? [];
    cells.push(
      <div
        className="flex min-h-24 min-w-0 flex-col gap-1 border-b border-r border-border p-1.5 last:border-r-0"
        key={day}
      >
        <span className="text-right text-xs font-medium text-text-muted">
          {day}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          {dayFeatures.slice(0, 3).map((feature) => children({ feature }))}
        </div>
        {dayFeatures.length > 3 && (
          <span className="pl-1 text-[11px] text-text-muted/70">
            +{dayFeatures.length - 3} more
          </span>
        )}
      </div>,
    );
  }

  const remainingDays = (7 - ((firstDay + daysInMonth) % 7)) % 7;
  for (let index = 0; index < remainingDays; index += 1) {
    cells.push(<OutOfBoundsDay day={index + 1} key={`next-${index}`} />);
  }

  return (
    <div className="grid grid-cols-7 overflow-hidden rounded-lg border border-border bg-bg">
      {cells}
    </div>
  );
};

export type CalendarItemProps = {
  feature: Feature;
  className?: string;
  onClick?: (feature: Feature, event: MouseEvent<HTMLButtonElement>) => void;
};

export const CalendarItem = memo(
  ({ feature, className, onClick }: CalendarItemProps) => (
    <button
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5 rounded px-1 py-0.5 text-left text-[11px] leading-tight text-text transition-colors",
        onClick && "cursor-pointer hover:bg-accent/10",
        className,
      )}
      onClick={onClick ? (event) => onClick(feature, event) : undefined}
      title={`${feature.name} · ${feature.status.name}`}
      type="button"
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: feature.status.color }}
      />
      <span className="truncate">{feature.name}</span>
    </button>
  ),
);

CalendarItem.displayName = "CalendarItem";

export type CalendarProviderProps = {
  locale?: Intl.LocalesArgument;
  startDay?: number;
  children: ReactNode;
  className?: string;
};

export const CalendarProvider = ({
  locale = "en-US",
  startDay = 0,
  children,
  className,
}: CalendarProviderProps) => (
  <CalendarContext.Provider value={{ locale, startDay }}>
    <div className={cn("relative flex min-w-0 flex-col", className)}>
      {children}
    </div>
  </CalendarContext.Provider>
);

export type CalendarDatePickerProps = {
  className?: string;
  children: ReactNode;
};

export const CalendarDatePicker = ({
  className,
  children,
}: CalendarDatePickerProps) => (
  <div className={cn("flex items-center gap-1", className)}>{children}</div>
);

const pickerClass =
  "h-8 min-w-0 appearance-none rounded-md border border-border bg-bg pl-2.5 pr-7 text-sm text-text transition-colors hover:bg-bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

export type CalendarMonthPickerProps = {
  className?: string;
};

export const CalendarMonthPicker = ({
  className,
}: CalendarMonthPickerProps) => {
  const [month, setMonth] = useCalendarMonth();
  const { locale } = useContext(CalendarContext);
  const monthData = useMemo(() => monthsForLocale(locale), [locale]);

  return (
    <div className={cn("relative", className)}>
      <label className="sr-only" htmlFor="notes-calendar-month">
        Month
      </label>
      <select
        className={pickerClass}
        id="notes-calendar-month"
        onChange={(event) =>
          setMonth(Number.parseInt(event.target.value, 10) as CalendarMonth)
        }
        value={month.toString()}
      >
        {monthData.map((label, index) => (
          <option key={label} value={index}>
            {label}
          </option>
        ))}
      </select>
      <RiArrowDownSLine
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-text-muted"
      />
    </div>
  );
};

export type CalendarYearPickerProps = {
  className?: string;
  start: number;
  end: number;
};

export const CalendarYearPicker = ({
  className,
  start,
  end,
}: CalendarYearPickerProps) => {
  const [year, setYear] = useCalendarYear();
  const years = useMemo(
    () => Array.from({ length: end - start + 1 }, (_, index) => start + index),
    [end, start],
  );

  return (
    <div className={cn("relative", className)}>
      <label className="sr-only" htmlFor="notes-calendar-year">
        Year
      </label>
      <select
        className={pickerClass}
        id="notes-calendar-year"
        onChange={(event) => setYear(Number.parseInt(event.target.value, 10))}
        value={year}
      >
        {years.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
      <RiArrowDownSLine
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-text-muted"
      />
    </div>
  );
};

export type CalendarDatePaginationProps = {
  className?: string;
};

export const CalendarDatePagination = ({
  className,
}: CalendarDatePaginationProps) => {
  const goToPreviousMonth = useCalendarStore(
    (state) => state.goToPreviousMonth,
  );
  const goToNextMonth = useCalendarStore((state) => state.goToNextMonth);

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <button
        aria-label="Previous month"
        className="flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-muted hover:text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        onClick={goToPreviousMonth}
        type="button"
      >
        <RiArrowLeftSLine className="size-5" />
      </button>
      <button
        aria-label="Next month"
        className="flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-muted hover:text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        onClick={goToNextMonth}
        type="button"
      >
        <RiArrowRightSLine className="size-5" />
      </button>
    </div>
  );
};

export type CalendarDateProps = {
  children: ReactNode;
};

export const CalendarDate = ({ children }: CalendarDateProps) => (
  <div className="flex items-center justify-between gap-3">{children}</div>
);

export type CalendarHeaderProps = {
  className?: string;
};

export const CalendarHeader = ({ className }: CalendarHeaderProps) => {
  const { locale, startDay } = useContext(CalendarContext);
  const daysData = useMemo(
    () => daysForLocale(locale, startDay),
    [locale, startDay],
  );

  return (
    <div
      className={cn(
        "grid grid-cols-7 border-b border-border bg-bg-muted/35",
        className,
      )}
    >
      {daysData.map((day) => (
        <div
          className="px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wide text-text-muted"
          key={day}
        >
          {day}
        </div>
      ))}
    </div>
  );
};

export type CalendarToolbarProps = {
  className?: string;
};

export const CalendarToolbar = ({ className }: CalendarToolbarProps) => {
  const [year] = useCalendarYear();
  const thisYear = new Date().getFullYear();

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 px-0.5",
        className,
      )}
    >
      <CalendarDatePagination />
      <div className="flex items-center gap-2">
        <CalendarMonthPicker />
        <CalendarYearPicker
          end={Math.max(thisYear + 5, year + 2)}
          start={Math.min(thisYear - 10, year - 2)}
        />
      </div>
    </div>
  );
};

export const CalendarCheck = ({ className }: { className?: string }) => (
  <RiCheckLine className={className} />
);
