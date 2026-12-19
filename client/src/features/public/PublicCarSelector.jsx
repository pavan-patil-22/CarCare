import { useMemo, useState } from "react";
import { Car, CarFront, Check, Search } from "lucide-react";
import { Badge, Button, Card, Input, RequiredMark } from "@/components/ui/primitives";

const selectionStyle = (active) => active
    ? "border-primary bg-ivory text-primary shadow-sm ring-1 ring-primary/30"
    : "border-border bg-card hover:border-gold-border hover:bg-cream";

export function CarCatalogSelector({
    makes = [],
    models = [],
    selectedMakeId,
    selectedModelId,
    onSelectMake,
    onSelectModel,
    required = false,
    columnsClass = "grid-cols-2 sm:grid-cols-4 md:grid-cols-6",
    modelColumnsClass = "grid-cols-2 sm:grid-cols-3 md:grid-cols-5"
}) {
    const [internalMakeId, setInternalMakeId] = useState("");
    const [query, setQuery] = useState("");

    const activeMakeId = selectedMakeId !== undefined ? selectedMakeId : internalMakeId;
    const activeMake = makes.find((make) => make.id === activeMakeId) || null;
    const selectedModel = models.find((model) => model.id === selectedModelId) || null;

    const search = query.trim().toLowerCase();
    const visibleMakes = useMemo(() => {
        if (!search) return makes;
        return makes.filter((make) => {
            if (make.name.toLowerCase().includes(search)) return true;
            return models.some((m) => m.makeId === make.id && m.name.toLowerCase().includes(search));
        });
    }, [makes, models, search]);

    const visibleModels = useMemo(() => {
        if (!activeMakeId) return [];
        return models.filter((model) => (
            model.makeId === activeMakeId &&
            (!search || model.name.toLowerCase().includes(search) || activeMake?.name.toLowerCase().includes(search))
        ));
    }, [models, activeMakeId, activeMake, search]);

    const handleChooseMake = (make) => {
        if (selectedMakeId === undefined) setInternalMakeId(make.id);
        onSelectMake?.(make);
        if (!onSelectMake) onSelectModel?.(null);
    };

    const handleChooseModel = (model) => {
        onSelectModel?.(model);
    };

    return (
        <div className="grid gap-4">
            {makes.length > 0 && (
                <div className="relative">
                    <Search size={15} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" aria-hidden="true" />
                    <Input
                        type="search"
                        aria-label="Search car brand or model"
                        className="pl-9 text-sm"
                        placeholder="Search car company or model…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                </div>
            )}

            {visibleMakes.length ? (
                <div className="grid gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Select brand{required && <RequiredMark />}
                    </span>
                    <div className={`grid gap-2.5 ${columnsClass}`}>
                        {visibleMakes.map((make) => {
                            const active = activeMakeId === make.id;
                            return (
                                <button
                                    key={make.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => handleChooseMake(make)}
                                    className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center transition-all ${selectionStyle(active)}`}
                                >
                                    {active && (
                                        <span className="absolute right-1.5 top-1.5 rounded-full bg-primary p-0.5 text-white">
                                            <Check size={11} aria-hidden="true" />
                                        </span>
                                    )}
                                    <div className="flex h-11 w-16 items-center justify-center rounded-lg border border-border/60 bg-white p-1">
                                        {make.logoUrl
                                            ? <img loading="lazy" decoding="async" src={make.logoUrl} alt="" className="h-full w-full object-contain" />
                                            : <CarFront size={22} className="text-muted-foreground" aria-hidden="true" />}
                                    </div>
                                    <span className="text-xs font-semibold leading-tight">{make.name}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            ) : makes.length > 0 ? (
                <p className="text-xs text-muted-foreground">No car companies or models match &ldquo;{query}&rdquo;.</p>
            ) : (
                <p className="text-sm text-muted-foreground">Browse all service packages while the vehicle catalog is being updated.</p>
            )}

            {activeMake && (
                <div className="grid gap-2.5 border-t border-border pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Select model ({activeMake.name}){required && <RequiredMark />}
                        </span>
                        <span className="text-xs text-muted-foreground">{visibleModels.length} model(s)</span>
                    </div>
                    {visibleModels.length ? (
                        <div className={`grid gap-2.5 ${modelColumnsClass}`}>
                            {visibleModels.map((model) => {
                                const selected = selectedModel?.id === model.id;
                                return (
                                    <button
                                        key={model.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => handleChooseModel(model)}
                                        className={`relative flex flex-col items-center gap-2 rounded-xl border p-2.5 text-center transition-all ${selectionStyle(selected)}`}
                                    >
                                        {selected && (
                                            <span className="absolute right-1.5 top-1.5 rounded-full bg-primary p-0.5 text-white">
                                                <Check size={12} aria-hidden="true" />
                                            </span>
                                        )}
                                        <div className="flex h-16 w-full items-center justify-center overflow-hidden rounded-lg bg-white p-1 border border-border/60">
                                            {model.imageUrl
                                                ? <img loading="lazy" decoding="async" src={model.imageUrl} alt="" className="h-full w-full object-contain" />
                                                : <CarFront size={28} className="text-muted-foreground" aria-hidden="true" />}
                                        </div>
                                        <span className="text-xs font-semibold leading-tight">{model.name}</span>
                                        <Badge variant="neutral" className="text-[10px] uppercase">{model.vehicleCategory}</Badge>
                                    </button>
                                );
                            })}
                        </div>
                    ) : <p className="text-sm text-muted-foreground">No matching models published for {activeMake.name}.</p>}
                </div>
            )}

            {selectedModel && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-3 py-2 text-xs sm:text-sm">
                    <div className="flex items-center gap-2.5 font-medium">
                        {activeMake?.logoUrl && (
                            <img loading="lazy" decoding="async" src={activeMake.logoUrl} alt="" className="h-6 w-8 rounded bg-white p-0.5 object-contain border border-border" />
                        )}
                        <span>{activeMake?.name} {selectedModel.name}</span>
                    </div>
                    <Badge variant="info">Selected car</Badge>
                </div>
            )}
        </div>
    );
}

export function PublicCarSelector({ makes, models, selectedModel, onSelectModel }) {
    const [activeMakeId, setActiveMakeId] = useState("");

    return (
        <Card className="vehicle-chooser grid gap-5 border-gold-border bg-cream">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="mb-1 flex items-center gap-2 text-xl font-bold"><Car size={23} aria-hidden="true" /> Select your vehicle</h3>
                    <p className="text-sm text-muted-foreground">Choose a brand and model to see prices for your car.</p>
                </div>
                {selectedModel && (
                    <Button
                        type="button"
                        variant="outline"
                        className="px-3 text-sm"
                        onClick={() => {
                            setActiveMakeId("");
                            onSelectModel(null);
                        }}
                    >
                        Clear car selection
                    </Button>
                )}
            </div>

            <CarCatalogSelector
                makes={makes}
                models={models}
                selectedMakeId={activeMakeId}
                selectedModelId={selectedModel?.id || ""}
                onSelectMake={(make) => {
                    setActiveMakeId(make.id);
                    onSelectModel(null);
                }}
                onSelectModel={(model) => onSelectModel(model)}
            />
        </Card>
    );
}
