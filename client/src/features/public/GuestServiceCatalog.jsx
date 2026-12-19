import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Clock3, PackageSearch, Search, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input } from "@/components/ui/primitives";
import { formatCurrency } from "@/features/admin/constants";
import { BookingPackageDetails } from "@/features/customer/BookingPackageDetails";
import { api } from "@/lib/api";
import { resolvePackagePricing } from "@/lib/pricing";
import { ServicePhoto } from "@/components/ServicePhoto";
import { PublicCarSelector } from "./PublicCarSelector";

export function GuestServiceCatalog({ bookTo, bookLabel }) {
    const [catalog, setCatalog] = useState(null);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const [activeMakeId, setActiveMakeId] = useState("");
    const [selectedModel, setSelectedModel] = useState(null);
    const [categoryId, setCategoryId] = useState("");
    const [search, setSearch] = useState("");
    const [preview, setPreview] = useState(null);
    const previewTrigger = useRef(null);

    useEffect(() => {
        const controller = new AbortController();
        Promise.all([
            api.get("/public/services", controller.signal),
            api.get("/public/vehicles", controller.signal)
        ]).then(([services, vehicles]) => {
            if (!controller.signal.aborted) setCatalog({ ...services, ...vehicles });
        }).catch((failure) => {
            if (!controller.signal.aborted) setError(failure.message);
        });
        return () => controller.abort();
    }, [attempt]);

    if (error) return <ErrorBanner message={error} onRetry={() => {
        setError("");
        setAttempt((value) => value + 1);
    }} />;
    if (!catalog) return (
        <div role="status" className="grid gap-6">
            <span className="sr-only">Loading service packages…</span>
            <div className="skeleton h-36" />
            <div className="package-grid">
                {[0, 1, 2].map((i) => <div key={i} className="skeleton h-72" />)}
            </div>
        </div>
    );

    const query = search.trim().toLowerCase();
    const { packages = [], categories = [], makes = [], models = [] } = catalog;
    const matchingVehicle = packages.filter((pkg) => !selectedModel || pkg.vehicleCategories.includes(selectedModel.vehicleCategory));
    const visible = matchingVehicle.filter((pkg) => (
        (!categoryId || categoryId === pkg.categoryId) &&
        (!query || [pkg.name, pkg.summary, pkg.description, pkg.categoryName].some((value) => value?.toLowerCase().includes(query)))
    ));
    const filtered = Boolean(query || categoryId || selectedModel);
    const reset = () => {
        setSearch("");
        setActiveMakeId("");
        setCategoryId("");
        setSelectedModel(null);
    };

    return (
        <div className="package-catalog grid min-w-0 gap-6">
            <PublicCarSelector
                activeMakeId={activeMakeId}
                setActiveMakeId={setActiveMakeId}
                makes={makes}
                models={models}
                selectedModel={selectedModel}
                onSelectModel={(model) => {
                    setSelectedModel(model);
                    setCategoryId("");
                }}
            />
            <div className="grid min-w-0 gap-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="field w-full sm:max-w-sm" role="search">
                        <label htmlFor="guest-package-search">Search packages</label>
                        <div className="relative">
                            <Search size={17} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" aria-hidden="true" />
                            <Input id="guest-package-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)}
                                className="pl-10" placeholder="Package name or service" />
                        </div>
                    </div>
                    {filtered && <Button type="button" variant="ghost" onClick={reset}><X size={16} aria-hidden="true" /> Clear filters</Button>}
                </div>
                {categories.length > 0 && (
                    <div aria-label="Service categories" role="group" className="category-filters flex flex-wrap gap-2">
                        {[{ id: "", name: "All packages" }, ...categories].map((category) => (
                            <Button key={category.id} type="button" variant={categoryId === category.id ? "primary" : "outline"}
                                aria-pressed={categoryId === category.id} className="rounded-full px-4 text-sm" onClick={() => setCategoryId(category.id)}>
                                {category.name}
                            </Button>
                        ))}
                    </div>
                )}
            </div>
            <p className="text-sm text-muted-foreground" role="status">
                {selectedModel
                    ? <>Showing packages compatible with <strong className="text-foreground">{selectedModel.name}</strong> · {visible.length} found</>
                    : `${visible.length} service ${visible.length === 1 ? "package" : "packages"}`}
            </p>

            {visible.length ? (
                <div className="package-grid">
                    {visible.map((pkg, index) => {
                        const pricing = selectedModel ? resolvePackagePricing(pkg, selectedModel) : null;
                        const includedNames = (pkg.includedItems?.length ? pkg.includedItems.map((i) => i.name) : pkg.includedChecklist) || [];
                        return (
                            <div key={pkg.id} data-aos="fade-up" data-stagger="" style={{ "--stagger": `${(index % 3) * 80}ms` }}>
                                <Card className="guest-package-card interactive-card flex h-full min-w-0 flex-col gap-4">
                                    <ServicePhoto service={pkg} />
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="package-category">{pkg.categoryName}</p>
                                            <h3 className="mt-1 break-words text-xl font-bold leading-snug">{pkg.name}</h3>
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                            {pkg.isFeatured && <Badge variant="info">Featured</Badge>}
                                            {pkg.discountValue > 0 && (
                                                <Badge variant="success">
                                                    {pkg.discountType === "fixed"
                                                        ? `${formatCurrency(pkg.discountValue, pkg.currency)} off`
                                                        : `${pkg.discountValue}% off`}
                                                </Badge>
                                            )}
                                        </div>
                                    </div>
                                    <p className="line-clamp-3 flex-1 text-sm leading-relaxed text-muted-foreground">{pkg.summary || pkg.description}</p>
                                    {includedNames.length > 0 && (
                                        <p className="text-xs text-muted-foreground">
                                            Includes: {includedNames.slice(0, 3).join(", ")}
                                            {includedNames.length > 3 ? ` +${includedNames.length - 3} more` : ""}
                                        </p>
                                    )}
                                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-3">
                                        {pricing ? (
                                            <div className="flex flex-wrap items-baseline gap-2">
                                                <span className="text-xl font-bold tracking-tight">{formatCurrency(pricing.finalPrice, pkg.currency)}</span>
                                                {pricing.discountAmount > 0 && (
                                                    <span className="text-xs line-through text-muted-foreground">{formatCurrency(pricing.subtotal, pkg.currency)}</span>
                                                )}
                                            </div>
                                        ) : (
                                            <span className="text-xs font-semibold text-primary">Select your car above to see price</span>
                                        )}
                                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                            <Clock3 size={14} aria-hidden="true" /> {pkg.estimatedDurationMinutes} min
                                        </span>
                                    </div>
                                    <Button type="button" className="justify-between" onClick={(event) => {
                                        previewTrigger.current = event.currentTarget;
                                        setPreview(pkg);
                                    }}>
                                        View package <ArrowUpRight size={16} aria-hidden="true" />
                                    </Button>
                                </Card>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <EmptyState icon={PackageSearch} title={filtered ? "No matching packages" : "No packages available"}
                    description={filtered ? "Try another search or clear your filters to see more services." : "Published service packages will appear here."} />
            )}
            <BookingPackageDetails service={preview} vehicle={selectedModel} hidePrices={!selectedModel} onClose={() => setPreview(null)} onCloseAutoFocus={(event) => {
                if (previewTrigger.current?.isConnected) {
                    event.preventDefault();
                    previewTrigger.current.focus();
                }
            }}
                action={<Button asChild><Link to={bookTo}>{bookLabel} <ArrowUpRight size={16} aria-hidden="true" /></Link></Button>} />
        </div>
    );
}
