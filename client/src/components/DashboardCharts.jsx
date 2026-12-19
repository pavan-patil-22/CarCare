import { Card } from "@/components/ui/primitives";

/**
 * Clean animated SVG donut chart with legend rows.
 * Expects `segments = [{ label, value, color }]`.
 */
export function DonutChartCard({ title, subtitle, totalLabel = "Total", segments = [] }) {
    const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);
    const radius = 50;
    const circumference = 2 * Math.PI * radius;

    let offsetAcc = 0;
    const arcs = total > 0
        ? segments
            .filter((s) => s.value > 0)
            .map((seg) => {
                const len = (seg.value / total) * circumference;
                const arc = {
                    ...seg,
                    dashArray: `${len} ${circumference - len}`,
                    dashOffset: -offsetAcc
                };
                offsetAcc += len;
                return arc;
            })
        : [];

    return (
        <Card className="grid content-between gap-4">
            <div>
                <h3 className="text-base font-semibold">{title}</h3>
                {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 sm:justify-between">
                <div className="relative grid size-36 shrink-0 place-items-center">
                    <svg viewBox="0 0 130 130" className="size-36 -rotate-90" role="img" aria-label={title}>
                        <circle
                            cx="65"
                            cy="65"
                            r={radius}
                            fill="none"
                            stroke="var(--border-default)"
                            strokeWidth="16"
                        />
                        {arcs.map((arc) => (
                            <circle
                                key={arc.label}
                                cx="65"
                                cy="65"
                                r={radius}
                                fill="none"
                                stroke={arc.color}
                                strokeWidth="16"
                                strokeDasharray={arc.dashArray}
                                strokeDashoffset={arc.dashOffset}
                                strokeLinecap={arcs.length === 1 ? "butt" : "butt"}
                                className="transition-all duration-500"
                            />
                        ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-2xl font-bold tabular-nums leading-none">{total}</span>
                        <span className="mt-1 text-[11px] font-medium text-muted-foreground">{totalLabel}</span>
                    </div>
                </div>

                <ul className="grid min-w-[11rem] flex-1 gap-2 text-xs">
                    {segments.map((seg) => {
                        const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
                        return (
                            <li key={seg.label} className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/20 px-2.5 py-1.5">
                                <span className="flex items-center gap-2 font-medium text-foreground">
                                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: seg.color }} aria-hidden="true" />
                                    {seg.label}
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-muted-foreground">
                                    {seg.value} <span className="text-[10px]">({pct}%)</span>
                                </span>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </Card>
    );
}

/**
 * Clean responsive SVG/CSS bar chart card.
 * Expects `bars = [{ label, value, color, hint }]`.
 */
export function BarChartCard({ title, subtitle, bars = [], emptyText = "No activity recorded yet.", valueFormatter = (v) => String(v) }) {
    const maxValue = Math.max(1, ...bars.map((b) => Number(b.value) || 0));
    const hasAnyValue = bars.some((b) => Number(b.value) > 0);

    return (
        <Card className="grid content-between gap-4">
            <div>
                <h3 className="text-base font-semibold">{title}</h3>
                {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
            </div>

            {!bars.length || !hasAnyValue ? (
                <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">
                    {emptyText}
                </div>
            ) : (
                <div className="grid gap-3 pt-1">
                    <div className="grid grid-flow-col auto-cols-fr items-end gap-3 h-36 border-b border-border pb-2 px-1">
                        {bars.map((bar) => {
                            const val = Number(bar.value) || 0;
                            const pct = val > 0 ? Math.max(10, Math.round((val / maxValue) * 100)) : 4;
                            return (
                                <div key={bar.label} className="flex h-full flex-col items-center justify-end gap-1.5">
                                    <span className="font-mono text-[11px] font-semibold tabular-nums text-foreground">
                                        {valueFormatter(val)}
                                    </span>
                                    <div
                                        className="w-full max-w-12 rounded-t-md transition-all duration-500"
                                        style={{
                                            height: `${pct}%`,
                                            backgroundColor: bar.color || "var(--primary)",
                                            opacity: val > 0 ? 1 : 0.25
                                        }}
                                        title={bar.hint || `${bar.label}: ${valueFormatter(val)}`}
                                    />
                                </div>
                            );
                        })}
                    </div>
                    <div className="grid grid-flow-col auto-cols-fr gap-3 px-1 text-center text-[11px] font-medium text-muted-foreground">
                        {bars.map((bar) => (
                            <span key={bar.label} className="truncate" title={bar.label}>{bar.label}</span>
                        ))}
                    </div>
                </div>
            )}
        </Card>
    );
}
