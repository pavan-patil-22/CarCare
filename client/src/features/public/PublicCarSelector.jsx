import { useState } from "react";
import { CarFront, Check } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";

const selectionStyle = (active) => active
    ? "border-primary bg-[#eef4fd] text-primary shadow-sm"
    : "border-border bg-card hover:border-primary/40 hover:bg-muted/40";

export function PublicCarSelector({ makes, models, selectedModel, onSelectModel }) {
    const [activeMakeId, setActiveMakeId] = useState("");
    const activeMake = makes.find((make) => make.id === activeMakeId);
    const visibleModels = models.filter((model) => model.makeId === activeMakeId);

    const chooseMake = (make) => {
        setActiveMakeId(make.id);
        onSelectModel(null);
    };

    return (
        <Card className="grid gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-lg font-semibold">Select your vehicle</h2>
                    <p className="text-sm text-muted-foreground">Choose a car company and model to see compatible service packages.</p>
                </div>
                {selectedModel && (
                    <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => onSelectModel(null)}>
                        Clear car selection
                    </Button>
                )}
            </div>

            {makes.length ? (
                <div className="grid gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Car company</span>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
                        {makes.map((make) => {
                            const active = activeMakeId === make.id;
                            return (
                                <button key={make.id} type="button" aria-pressed={active} onClick={() => chooseMake(make)}
                                    className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center transition-colors ${selectionStyle(active)}`}>
                                    {active && <span className="absolute right-2 top-2 rounded-full bg-primary p-0.5 text-white"><Check size={11} aria-hidden="true" /></span>}
                                    {make.logoUrl
                                        ? <img src={make.logoUrl} alt="" className="h-10 w-16 object-contain" />
                                        : <CarFront size={24} className="text-muted-foreground" aria-hidden="true" />}
                                    <span className="text-xs font-semibold leading-tight">{make.name}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            ) : <p className="text-sm text-muted-foreground">Browse all service packages while the vehicle catalog is being updated.</p>}

            {activeMake && (
                <div className="grid gap-2.5 border-t border-border pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Car model ({activeMake.name})</span>
                        <span className="text-xs text-muted-foreground">{visibleModels.length} models</span>
                    </div>
                    {visibleModels.length ? (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                            {visibleModels.map((model) => {
                                const selected = selectedModel?.id === model.id;
                                return (
                                    <button key={model.id} type="button" aria-pressed={selected} onClick={() => onSelectModel(model)}
                                        className={`relative flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition-colors ${selectionStyle(selected)}`}>
                                        {selected && <span className="absolute right-2 top-2 rounded-full bg-primary p-0.5 text-white"><Check size={12} aria-hidden="true" /></span>}
                                        <div className="flex h-20 w-full items-center justify-center overflow-hidden rounded-lg bg-muted/25 p-1.5">
                                            {model.imageUrl
                                                ? <img src={model.imageUrl} alt="" className="h-full w-full object-contain" />
                                                : <CarFront size={30} className="text-muted-foreground" aria-hidden="true" />}
                                        </div>
                                        <span className="text-xs font-semibold leading-tight">{model.name}</span>
                                        <Badge variant="neutral" className="text-[10px] uppercase">{model.vehicleCategory}</Badge>
                                    </button>
                                );
                            })}
                        </div>
                    ) : <p className="text-sm text-muted-foreground">This company has no published models yet.</p>}
                </div>
            )}

            {selectedModel && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted p-3 text-sm">
                    <span className="font-medium">{activeMake?.name} {selectedModel.name}</span>
                    <Badge variant="info">Selected car</Badge>
                </div>
            )}
        </Card>
    );
}

