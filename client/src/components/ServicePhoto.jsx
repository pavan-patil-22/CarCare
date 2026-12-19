import ac from "@/assets/images/services/ac.webp";
import battery from "@/assets/images/services/battery.webp";
import brakes from "@/assets/images/services/brakes.webp";
import engine from "@/assets/images/services/engine.webp";
import oil from "@/assets/images/services/oil.webp";
import van from "@/assets/images/services/van.webp";
import inspection from "@/assets/images/about/inspection-560.webp";

// Illustrate packages that have no uploaded photo. Pricing and contents always come from the catalog.
const photos = [
    [/\b(ac|a\/c|air[ -]?con\w*)\b/i, ac, "Pressure gauges for car air conditioning service"],
    [/batter/i, battery, "A technician connecting a car battery"],
    [/brake/i, brakes, "A brake disc and caliper under inspection"],
    [/\boil\b/i, oil, "Fresh oil being poured into an engine"],
    [/inspect|diagnos|check[ -]?up/i, inspection, "A vehicle inspector checking a car in a residential driveway"],
    [/engine|maintenan|periodic|general|tune[ -]?up/i, engine, "A mechanic working on a car engine"]
];
const mobileService = [null, van, "Technician preparing tools at a doorstep service van"];

export function ServicePhoto({ service }) {
    const [, fallback, description] = photos.find(([match]) => match.test(service.name) || match.test(service.categoryName)) ?? mobileService;
    const hasPhoto = Boolean(service.imageUrl);
    return (
        <div className="service-photo image-zoom" data-portrait={!hasPhoto && (fallback === inspection || fallback === engine)}>
            <img src={service.imageUrl || fallback} alt={hasPhoto ? service.name : description} loading="lazy"
                decoding="async" width={554} height={458} onError={hasPhoto ? (event) => {
                    const image = event.currentTarget;
                    if (image.getAttribute("src") !== fallback) {
                        image.alt = description;
                        image.src = fallback;
                    }
                } : undefined} />
        </div>
    );
}
