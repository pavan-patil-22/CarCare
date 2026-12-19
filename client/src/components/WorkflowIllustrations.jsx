import { useId, useRef, useState } from "react";
import { CheckCircle2, Pause, Play } from "lucide-react";
import van from "@/assets/images/services/doorstep-van.webp";
import { JourneyBridge } from "./JourneyBridge";

const steps = [
    {
        title: "Book an Inspection",
        vehicle: "bike",
        description: "Choose a package, address and inspection time.",
        summary: "Select a package that fits your car, pin your location on the map and add any notes for the inspector.",
        highlights: ["Compatible packages for your vehicle", "Map pin and address notes", "Preferred inspection time"],
        icon: <>
            <rect x="6" y="10" width="36" height="33" rx="5" />
            <path d="M15 5v10M33 5v10M6 20h36" />
            <path className="gold-stroke" d="m16 31 5 5 11-11" />
        </>
    },
    {
        title: "Doorstep Vehicle Inspection",
        description: "An inspector checks your car and records the findings.",
        summary: "Meet your inspector at the vehicle. Confirm the visit with your six-digit code and review the inspection report and parts list.",
        highlights: ["Inspector profile after assignment", "6-digit customer OTP verifies visit", "Detailed findings & parts quotation"],
        icon: <>
            <path d="M18 9h-6q-3 0-3 3v29q0 3 3 3h24q3 0 3-3V12q0-3-3-3h-6M25 23h7M25 34h7" />
            <rect x="18" y="5" width="12" height="9" rx="3" />
            <path className="gold-stroke" d="m14 22 2 2 5-5m-7 14 2 2 5-5" />
        </>
    },
    {
        title: "Review and Approve Quotation",
        description: "Review the costs. Work starts only after your approval.",
        summary: "Check the findings, parts and estimated labour costs. CarSarthi sends a technician only after you approve the quotation.",
        highlights: ["Quote includes package, parts and labour", "Approve or decline the quotation", "Email prompt for pending approval"],
        icon: <>
            <path d="M20 42H8V6h23l7 7v7M15 16h12M15 23h7M15 30h3" />
            <circle cx="34" cy="33" r="11" />
            <path className="gold-stroke" d="m29 33 4 4 6-8" />
        </>
    },
    {
        title: "Technician Service",
        vehicle: "van",
        description: "A technician returns to complete the approved work.",
        summary: "Your technician arrives with the inspection report and parts list. Confirm completion with your second verification code.",
        highlights: ["Technician gets full parts & report brief", "Confirm completion with your code", "View assignment status in your account"],
        icon: <>
            <g>
                <path d="M10 36H3V13h25v23H18m10-18h9l7 9v9h-4m-8 0h-4m5-16v7h10" />
                <circle cx="14" cy="36" r="4" /><circle cx="36" cy="36" r="4" />
                <path className="gold-stroke" d="M10 23h11m-5.5-5.5v11" />
            </g>
        </>
    },
    {
        title: "Receive Digital Invoice",
        description: "View your itemized invoice or download the PDF.",
        summary: "Your bill includes a vehicle photo and your inspector’s and technician’s names. You can open it in your account and receive a PDF by email.",
        highlights: ["View, print, or download PDF in-page", "Car catalog image & team details included", "Automatic PDF attachment sent to email"],
        icon: <>
            <path d="M10 5h28v38l-5-4-5 4-4-4-4 4-5-4-5 4Z" />
            <path d="M17 27h14m-14 6h9" />
            <path className="gold-stroke" d="M17 11h10m-10 4h10m-7-4c5 0 5 7 0 7h-3l6 5" />
        </>
    }
];

export function SystemWorkflowSvgShowcase({ heading = "How CarSarthi Works", embedded = false }) {
    const [paused, setPaused] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const tabs = useRef([]);
    const id = useId();
    const activeStep = steps[activeIndex];

    const handleKey = (event) => {
        const count = steps.length;
        let next;
        if (event.key === "Home") next = 0;
        else if (event.key === "End") next = count - 1;
        else if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (activeIndex + 1) % count;
        else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (activeIndex - 1 + count) % count;
        else return;

        event.preventDefault();
        setActiveIndex(next);
        tabs.current[next]?.focus();
    };

    return (
        <section className={embedded ? "journey" : "journey wrap section-space"} aria-labelledby={`${id}-title`}>
            <div className="journey-heading" data-aos="fade-up" data-aos-duration="600">
                <div>
                    <p className="eyeline">From booking to billing</p>
                    <h2 className="section-title" id={`${id}-title`}>{heading}</h2>
                </div>
                <button className="journey-playback" type="button" onClick={() => setPaused(!paused)}
                    aria-label={paused ? "Play vehicle animations" : "Pause vehicle animations"}>
                    {paused ? <Play size={17} /> : <Pause size={17} />}
                </button>
            </div>
            <div className="journey-steps" data-paused={paused} role="tablist" aria-label="Service stages">
                {steps.map(({ icon, title, description, vehicle }, index) => (
                    <div key={title} className="journey-stop" role="presentation" data-aos="fade-up" data-stagger="" style={{ "--stagger": `${index * 80}ms` }}>
                        {index < steps.length - 1 && <JourneyBridge vehicle={vehicle} reverse={index === 1 || index === 2} />}
                        <button id={`${id}-tab-${index}`} type="button" role="tab" className="journey-step"
                            ref={(tab) => { tabs.current[index] = tab; }}
                            tabIndex={activeIndex === index ? 0 : -1} aria-selected={activeIndex === index} aria-controls={`${id}-panel`}
                            onKeyDown={handleKey} onClick={() => setActiveIndex(index)}>
                            <span className="journey-icon">
                                <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.3" aria-hidden="true">{icon}</svg>
                            </span>
                            <span className="step-number">Step 0{index + 1}</span>
                            <span className="step-title">{title}</span>
                            <span className="step-summary">{description}</span>
                        </button>
                    </div>
                ))}
            </div>
            <div id={`${id}-panel`} role="tabpanel" tabIndex={0} aria-labelledby={`${id}-tab-${activeIndex}`} className="journey-panel">
                <div key={activeStep.title} className="guest-enter grid content-center gap-5">
                    <div>
                        <h3 className="text-xl font-bold">{activeStep.title}</h3>
                        <p className="copy mt-2">{activeStep.summary}</p>
                    </div>
                    <ul className="grid gap-2.5">
                        {activeStep.highlights.map((point) => (
                            <li key={point} className="flex items-start gap-2 text-sm">
                                <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
                                {point}
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="journey-feature">
                    <p>We come to <span>you
                        <svg viewBox="0 0 100 12" aria-hidden="true">
                            <path d="M3 9Q38 1 97 5" />
                        </svg>
                    </span></p>
                    <img src={van} alt="CarSarthi doorstep service van" width={960} height={640} loading="lazy" decoding="async" />
                </div>
            </div>
        </section>
    );
}
