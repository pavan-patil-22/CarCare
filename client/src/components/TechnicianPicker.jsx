import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Search, ShieldCheck, Wrench } from "lucide-react";
import { Badge, Input } from "@/components/ui/primitives";

function TechAvatar({ tech }) {
    if (tech?.profilePhotoUrl) {
        return <img src={tech.profilePhotoUrl} alt={tech.name} className="size-10 shrink-0 rounded-full border border-border object-cover" />;
    }
    return (
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#eef4fd] text-primary">
            <Wrench size={17} aria-hidden="true" />
        </span>
    );
}

export function TechnicianPicker({
    id = "technician-picker",
    label = "Select technician",
    technicians = [],
    value = "",
    onChange,
    allowAuto = true,
    autoLabel = "Auto-assign nearest available technician"
}) {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState("");

    const selected = technicians.find((t) => t.id === value) || null;
    const filtered = useMemo(() => {
        const query = q.trim().toLowerCase();
        if (!query) return technicians;
        return technicians.filter((t) => (
            t.name?.toLowerCase().includes(query) ||
            t.employeeId?.toLowerCase().includes(query) ||
            (t.skills || []).some((s) => s.toLowerCase().includes(query))
        ));
    }, [technicians, q]);

    return (
        <div className="grid gap-2">
            {label && (
                <label htmlFor={id} className="text-sm font-semibold text-foreground">{label}</label>
            )}
            <button
                id={id}
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-input bg-card px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/60"
            >
                {selected ? (
                    <span className="flex min-w-0 items-center gap-3">
                        <TechAvatar tech={selected} />
                        <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                                <span className="truncate">{selected.name}</span>
                                {selected.employeeId && <Badge variant="info">{selected.employeeId}</Badge>}
                                <Badge variant={selected.activeCasesCount > 0 ? "warning" : "success"}>
                                    {selected.activeCasesCount ?? 0} active case(s)
                                </Badge>
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                {selected.yearsOfExperience ?? 0} yr(s) exp · {(selected.skills || []).join(", ") || "General service"}
                            </span>
                        </span>
                    </span>
                ) : (
                    <span className="flex items-center gap-2.5 text-muted-foreground">
                        <span className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
                            <Wrench size={15} aria-hidden="true" />
                        </span>
                        <span>{allowAuto ? autoLabel : "Choose a technician…"}</span>
                    </span>
                )}
                {open ? <ChevronUp size={16} className="shrink-0 text-muted-foreground" /> : <ChevronDown size={16} className="shrink-0 text-muted-foreground" />}
            </button>

            {open && (
                <div className="grid gap-2 rounded-lg border border-border bg-card p-3 shadow-sm">
                    <div className="relative">
                        <Search size={15} className="pointer-events-none absolute left-3 top-3 text-muted-foreground" aria-hidden="true" />
                        <Input
                            className="h-9 pl-9 text-xs"
                            placeholder="Search technician by name, ID, or skill…"
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                        />
                    </div>
                    <div className="grid max-h-60 gap-1.5 overflow-y-auto pr-1" role="listbox" aria-label="Available technicians">
                        {allowAuto && (
                            <button
                                type="button"
                                role="option"
                                aria-selected={!value}
                                onClick={() => {
                                    onChange("");
                                    setOpen(false);
                                }}
                                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs ${!value ? "border-primary bg-[#f2f6ff] font-semibold text-primary" : "border-border hover:bg-muted/40"}`}
                            >
                                <span>{autoLabel}</span>
                                {!value && <Check size={14} />}
                            </button>
                        )}
                        {filtered.length === 0 ? (
                            <p className="px-2 py-3 text-center text-xs text-muted-foreground">No matching active technicians found.</p>
                        ) : (
                            filtered.map((tech) => {
                                const isSelected = value === tech.id;
                                return (
                                    <button
                                        key={tech.id}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => {
                                            onChange(tech.id);
                                            setOpen(false);
                                        }}
                                        className={`flex items-start justify-between gap-3 rounded-lg border p-2.5 text-left text-xs transition-colors ${isSelected ? "border-primary bg-[#f2f6ff]" : "border-border bg-white hover:bg-muted/40"}`}
                                    >
                                        <span className="flex min-w-0 items-start gap-2.5">
                                            <TechAvatar tech={tech} />
                                            <span className="min-w-0 grid gap-1">
                                                <span className="flex flex-wrap items-center gap-1.5">
                                                    <strong className="text-sm text-foreground">{tech.name}</strong>
                                                    {tech.employeeId && <Badge variant="info">{tech.employeeId}</Badge>}
                                                    <Badge variant={tech.availabilityStatus === "available" ? "success" : "warning"}>
                                                        {tech.availabilityStatus || "available"}
                                                    </Badge>
                                                    <Badge variant={tech.activeCasesCount > 0 ? "warning" : "neutral"}>
                                                        {tech.activeCasesCount ?? 0} active
                                                    </Badge>
                                                </span>
                                                <span className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                                                    <ShieldCheck size={12} className="text-[#176439]" aria-hidden="true" />
                                                    <span>{tech.yearsOfExperience ?? 0} yr(s) exp</span>
                                                    {(tech.skills || []).length > 0 && (
                                                        <span>· Skills: {(tech.skills || []).join(", ")}</span>
                                                    )}
                                                </span>
                                            </span>
                                        </span>
                                        {isSelected && <Check size={15} className="mt-1 shrink-0 text-primary" />}
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
