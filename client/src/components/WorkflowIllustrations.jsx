import { useId, useRef, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";

const WORKFLOW_STEPS = [
    {
        step: "01",
        title: "Book an inspection",
        summary: "Choose a service package compatible with your car model, pin your address on the map, add notes, and pick your slot.",
        highlights: ["Compatible packages for your vehicle", "Map pin and address notes", "Preferred inspection time"],
        renderSvg: () => (
            <svg viewBox="0 0 180 130" className="h-32 w-44" aria-hidden="true">
                <rect x="14" y="18" width="152" height="94" rx="12" fill="#eef4fd" stroke="#bed6fa" strokeWidth="1.5" />
                <path d="M 26 88 Q 70 50 112 76 T 156 52" fill="none" stroke="#9fc1f7" strokeWidth="2" strokeDasharray="4 4" className="animate-cc-dash" />
                <g transform="translate(88, 56)">
                    <circle cx="0" cy="0" r="18" fill="#2157ad" opacity="0.2" className="animate-cc-pulse-ring" />
                    <path d="M 0 -18 C -9 -18 -15 -11 -15 -3 C -15 7 0 21 0 21 C 0 21 15 7 15 -3 C 15 -11 9 -18 0 -18 Z" fill="#2157ad" />
                    <circle cx="0" cy="-4" r="5" fill="#ffffff" />
                </g>
                <rect x="26" y="28" width="48" height="16" rx="5" fill="#ffffff" stroke="#d8e0ea" />
                <rect x="33" y="34" width="34" height="4" rx="2" fill="#2157ad" />
            </svg>
        )
    },
    {
        step: "02",
        title: "Meet your inspector",
        summary: "The nearest available inspector visits your vehicle, completes the inspection, verifies your 6-digit OTP, and lists required parts.",
        highlights: ["Inspector profile after assignment", "6-digit customer OTP verifies visit", "Detailed findings & parts quotation"],
        renderSvg: () => (
            <svg viewBox="0 0 180 130" className="h-32 w-44" aria-hidden="true">
                <rect x="22" y="16" width="96" height="98" rx="10" fill="#ffffff" stroke="#bed6fa" strokeWidth="1.5" />
                <rect x="34" y="28" width="52" height="7" rx="3.5" fill="#2157ad" />
                <circle cx="40" cy="52" r="5" fill="#176439" />
                <rect x="52" y="49" width="52" height="5" rx="2.5" fill="#cbd8ea" />
                <circle cx="40" cy="70" r="5" fill="#176439" />
                <rect x="52" y="67" width="44" height="5" rx="2.5" fill="#cbd8ea" />
                <circle cx="40" cy="88" r="5" fill="#2157ad" />
                <rect x="52" y="85" width="48" height="5" rx="2.5" fill="#cbd8ea" />
                <g transform="translate(132, 64)">
                    <g className="animate-cc-float">
                        <path d="M 0 -24 L 22 -15 L 22 4 C 22 18 11 26 0 30 C -11 26 -22 18 -22 4 L -22 -15 Z" fill="#142640" stroke="#7fb0ff" strokeWidth="1.5" />
                        <text x="0" y="6" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="700" fontFamily="monospace">OTP</text>
                    </g>
                </g>
            </svg>
        )
    },
    {
        step: "03",
        title: "Review your quote",
        summary: "You inspect the findings, required parts, and estimated labor cost first. Only after you approve does CarSarthi dispatch a technician.",
        highlights: ["Quote includes package, parts and labour", "Approve or decline the quotation", "Email prompt for pending approval"],
        renderSvg: () => (
            <svg viewBox="0 0 180 130" className="h-32 w-44" aria-hidden="true">
                <rect x="20" y="18" width="140" height="94" rx="12" fill="#fffaf0" stroke="#f0d59b" strokeWidth="1.5" />
                <rect x="34" y="30" width="76" height="8" rx="4" fill="#142640" />
                <rect x="34" y="46" width="112" height="6" rx="3" fill="#e5d7b8" />
                <rect x="34" y="58" width="90" height="6" rx="3" fill="#e5d7b8" />
                <rect x="34" y="76" width="66" height="22" rx="7" fill="#176439" className="animate-cc-float" />
                <text x="67" y="90" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="700">APPROVE</text>
                <rect x="108" y="76" width="38" height="22" rx="7" fill="#ffffff" stroke="#ebc9ce" />
                <path d="M 122 83 L 132 91 M 132 83 L 122 91" stroke="#a3222e" strokeWidth="2" strokeLinecap="round" />
            </svg>
        )
    },
    {
        step: "04",
        title: "Get the approved service",
        summary: "The nearest qualified technician arrives with the full inspection report and parts list, completes the job, and verifies the completion OTP.",
        highlights: ["Technician gets full parts & report brief", "Confirm completion with your code", "View assignment status in your account"],
        renderSvg: () => (
            <svg viewBox="0 0 180 130" className="h-32 w-44" aria-hidden="true">
                <rect x="16" y="18" width="148" height="94" rx="12" fill="#eef4fd" stroke="#bed6fa" strokeWidth="1.5" />
                <g transform="translate(68, 65)">
                    <g className="animate-cc-spin-slow">
                        <circle cx="0" cy="0" r="24" fill="none" stroke="#2157ad" strokeWidth="7" strokeDasharray="10 6" />
                        <circle cx="0" cy="0" r="14" fill="#ffffff" stroke="#2157ad" strokeWidth="3" />
                    </g>
                    <circle cx="0" cy="0" r="5" fill="#2157ad" />
                </g>
                <g transform="translate(122, 65)">
                    <g className="animate-cc-float">
                        <rect x="-18" y="-14" width="36" height="28" rx="8" fill="#142640" />
                        <path d="M -8 -1 L -2 5 L 9 -6" fill="none" stroke="#4fe398" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                    </g>
                </g>
            </svg>
        )
    },
    {
        step: "05",
        title: "View your invoice",
        summary: "Upon completion, CarSarthi generates your itemized bill with car photo, inspector & technician names, opens it in-page, and emails the PDF.",
        highlights: ["View, print, or download PDF in-page", "Car catalog image & team details included", "Automatic PDF attachment sent to email"],
        renderSvg: () => (
            <svg viewBox="0 0 180 130" className="h-32 w-44" aria-hidden="true">
                <rect x="26" y="14" width="88" height="102" rx="8" fill="#ffffff" stroke="#bed6fa" strokeWidth="1.5" />
                <rect x="26" y="14" width="88" height="22" rx="8" fill="#142640" />
                <rect x="26" y="28" width="88" height="8" fill="#142640" />
                <text x="36" y="29" fill="#ffffff" fontSize="8.5" fontWeight="700">CARSARTHI BILL</text>
                <rect x="36" y="44" width="34" height="22" rx="4" fill="#eef4fd" stroke="#bed6fa" />
                <rect x="76" y="46" width="28" height="5" rx="2.5" fill="#cbd8ea" />
                <rect x="76" y="55" width="22" height="5" rx="2.5" fill="#cbd8ea" />
                <rect x="36" y="76" width="68" height="5" rx="2.5" fill="#dbe6f6" />
                <rect x="36" y="88" width="44" height="5" rx="2.5" fill="#dbe6f6" />
                <rect x="36" y="99" width="68" height="10" rx="4" fill="#eefaf2" />
                <g transform="translate(132, 62)">
                    <g className="animate-cc-float">
                        <rect x="-22" y="-15" width="44" height="30" rx="6" fill="#2157ad" />
                        <path d="M -20 -13 L 0 2 L 20 -13" fill="none" stroke="#ffffff" strokeWidth="2.2" />
                        <circle cx="16" cy="-14" r="9" fill="#176439" />
                        <text x="16" y="-11" textAnchor="middle" fill="#ffffff" fontSize="7" fontWeight="700">PDF</text>
                    </g>
                </g>
            </svg>
        )
    }
];

export function SystemWorkflowSvgShowcase({ heading = "How CarSarthi Works", embedded = false }) {
    const [activeIndex, setActiveIndex] = useState(0);
    const tabs = useRef([]);
    const id = useId();
    const activeStep = WORKFLOW_STEPS[activeIndex];

    const handleKey = (event) => {
        const count = WORKFLOW_STEPS.length;
        let next;
        if (event.key === "Home") next = 0;
        else if (event.key === "End") next = count - 1;
        else if (event.key === "ArrowDown") next = (activeIndex + 1) % count;
        else if (event.key === "ArrowUp") next = (activeIndex - 1 + count) % count;
        else return;

        event.preventDefault();
        setActiveIndex(next);
        tabs.current[next]?.focus();
    };

    return (
        <section className={embedded ? undefined : "border-y border-border bg-card py-10 sm:py-16"} aria-labelledby={`${id}-title`}>
            <div className={`${embedded ? "" : "wrap "}grid gap-5 sm:gap-7`}>
                <h2 className="section-title" id={`${id}-title`}>{heading}</h2>
                <div className="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(12rem,.7fr)_minmax(0,1.6fr)]">
                    <div role="tablist" aria-label="Service stages" aria-orientation="vertical" className="grid gap-1 rounded-xl border border-border bg-card p-2">
                        {WORKFLOW_STEPS.map(({ step, title }, index) => (
                            <button key={step} id={`${id}-tab-${index}`} type="button" role="tab"
                                ref={(tab) => { tabs.current[index] = tab; }}
                                tabIndex={activeIndex === index ? 0 : -1} aria-selected={activeIndex === index} aria-controls={`${id}-panel`}
                                onKeyDown={handleKey} onClick={() => setActiveIndex(index)}
                                className="guest-step-tab flex min-h-12 min-w-0 items-center gap-2.5 rounded-md px-2.5 text-left text-sm font-semibold sm:px-3">
                                <span className="grid size-7 shrink-0 place-items-center rounded-md border border-border bg-card text-xs tabular-nums text-primary" aria-hidden="true">{step}</span>
                                <span className="flex-1">{title}</span>
                                {activeIndex === index && <ArrowRight size={16} className="shrink-0" aria-hidden="true" />}
                            </button>
                        ))}
                    </div>

                    <div id={`${id}-panel`} role="tabpanel" tabIndex={0} aria-labelledby={`${id}-tab-${activeIndex}`}
                        className="min-w-0 rounded-xl border border-border bg-muted/50">
                        <div key={activeStep.step} className="guest-enter grid min-w-0 items-center gap-4 p-4 sm:grid-cols-[1fr_auto] sm:gap-6 sm:p-6">
                            <div>
                                <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">{activeStep.title}</h3>
                                <p className="copy mt-2 text-sm sm:text-base">{activeStep.summary}</p>
                                <ul className="mt-4 grid gap-2">
                                    {activeStep.highlights.map((point) => (
                                        <li key={point} className="flex items-start gap-2 text-sm">
                                            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                                            <span>{point}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div className="grid min-w-0 place-items-center overflow-hidden rounded-lg border border-border bg-card p-3 sm:w-46">
                                {activeStep.renderSvg()}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

