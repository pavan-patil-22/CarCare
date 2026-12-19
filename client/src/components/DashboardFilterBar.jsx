import { CalendarDays, RotateCcw, Search } from "lucide-react";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { DASHBOARD_PERIODS } from "@/lib/dashboardFilter";

export function DashboardFilterBar({
    period,
    date,
    month,
    q = "",
    onPeriodChange,
    onDateChange,
    onMonthChange,
    onQueryChange,
    searchPlaceholder = "Search…",
    searchAriaLabel = "Search dashboard",
    selects = [],
    hasActiveFilters = false,
    onReset,
    periodLabel = "All Time"
}) {
    return (
        <Card className="grid gap-3 p-4 sm:p-5" role="region" aria-label="Dashboard filters">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Day and period filter">
                    <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <CalendarDays size={14} className="text-primary" aria-hidden="true" /> Period:
                    </span>
                    {DASHBOARD_PERIODS.map(([val, label]) => (
                        <Button
                            key={val}
                            type="button"
                            variant={period === val ? "primary" : "outline"}
                            aria-pressed={period === val}
                            className="min-h-8 px-3 text-xs"
                            onClick={() => onPeriodChange(val)}
                        >
                            {label}
                        </Button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info" className="text-xs">Showing: {periodLabel}</Badge>
                    {hasActiveFilters && onReset && (
                        <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={onReset}>
                            <RotateCcw size={13} aria-hidden="true" /> Reset filters
                        </Button>
                    )}
                </div>
            </div>

            {(period === "date" || period === "month" || onQueryChange || selects.length > 0) && (
                <div className="dashboard-fields flex flex-wrap items-center gap-2.5 border-t border-border pt-3">
                    {period === "date" && (
                        <Input
                            type="date"
                            aria-label="Filter by specific date"
                            className="min-h-11 w-auto text-sm"
                            value={date}
                            onChange={(e) => onDateChange?.(e.target.value)}
                        />
                    )}
                    {period === "month" && (
                        <Input
                            type="month"
                            aria-label="Filter by specific month"
                            className="min-h-11 w-auto text-sm"
                            value={month}
                            onChange={(e) => onMonthChange?.(e.target.value)}
                        />
                    )}
                    {onQueryChange && (
                        <div className="relative min-w-[13rem] flex-1">
                            <Search size={14} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" aria-hidden="true" />
                            <Input
                                aria-label={searchAriaLabel}
                                className="min-h-11 pl-9 text-sm"
                                placeholder={searchPlaceholder}
                                value={q}
                                onChange={(e) => onQueryChange(e.target.value)}
                            />
                        </div>
                    )}
                    {selects.map((sel) => (
                        <Select
                            key={sel.id}
                            aria-label={sel.ariaLabel || sel.label}
                            className="min-h-11 w-auto min-w-[10.5rem] text-sm"
                            value={sel.value}
                            onChange={(e) => sel.onChange(e.target.value)}
                        >
                            {sel.options.map(([optVal, optLabel]) => (
                                <option key={optVal} value={optVal}>{optLabel}</option>
                            ))}
                        </Select>
                    ))}
                </div>
            )}
        </Card>
    );
}
