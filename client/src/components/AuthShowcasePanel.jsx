import { CheckCircle2, ShieldCheck } from "lucide-react";

function SecurityShieldSvg() {
    return (
        <svg viewBox="0 0 360 245" className="w-full max-w-[340px]" role="img" aria-label="Account protection and verification illustration">
            <rect x="12" y="14" width="336" height="216" rx="18" fill="var(--text-white)" stroke="var(--border-default)" strokeWidth="1.5" />
            <path d="M 32 122 H 328" stroke="var(--primary)" strokeOpacity="0.2" strokeWidth="2" strokeDasharray="6 6" className="animate-cc-dash" />
            <g transform="translate(180, 118)">
                <circle cx="0" cy="0" r="64" fill="var(--accent-dark)" opacity="0.14" className="animate-cc-pulse-ring" />
                <g className="animate-cc-float">
                    <path d="M 0 -54 L 46 -35 L 46 6 C 46 38 24 56 0 66 C -24 56 -46 38 -46 6 L -46 -35 Z"
                        fill="var(--background-ivory)" stroke="var(--primary)" strokeWidth="2.5" />
                    <path d="M -14 4 L -3 15 L 18 -10" fill="none" stroke="var(--success)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
                </g>
            </g>
        </svg>
    );
}

export function AuthShowcasePanel() {
    const highlights = [
        [ShieldCheck, "Single-use verification links and codes"],
        [CheckCircle2, "Instant access restoration to your dashboard"]
    ];

    return (
        <aside className="auth-showcase flex flex-col justify-center bg-cream px-6 py-10 text-foreground sm:px-10 lg:px-16">
            <div className="mx-auto grid w-full max-w-lg gap-8">
                <div className="grid gap-3">
                    <span className="eyeline">
                        Protected Account Access
                    </span>
                    <h2 className="section-title">
                        Verified identity for every CarSarthi visit.
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                        CarSarthi verifies email invitations, one-time codes, and password resets before granting access to bookings and bills.
                    </p>
                </div>

                <div className="hidden sm:flex justify-center">
                    <SecurityShieldSvg />
                </div>

                <ul className="grid gap-3 text-sm text-foreground">
                    {highlights.map(([Icon, text]) => (
                        <li key={text} className="flex items-center gap-3">
                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ivory text-primary">
                                <Icon size={16} aria-hidden="true" />
                            </span>
                            <span>{text}</span>
                        </li>
                    ))}
                </ul>
            </div>
        </aside>
    );
}
