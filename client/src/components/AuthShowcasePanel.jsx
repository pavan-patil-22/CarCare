import { CarFront, CheckCircle2, FileCheck2, MapPin, ShieldCheck } from "lucide-react";

function LoginCarSvg() {
    return (
        <svg viewBox="0 0 360 245" className="w-full max-w-[340px]" role="img" aria-label="CarSarthi doorstep service illustration">
            <defs>
                <linearGradient id="cc-car-body" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="var(--primary-light)" />
                    <stop offset="100%" stopColor="var(--primary-dark)" />
                </linearGradient>
            </defs>

            {/* White backdrop canvas */}
            <rect x="12" y="14" width="336" height="216" rx="18" fill="var(--text-white)" stroke="var(--border-default)" strokeWidth="1.5" />

            {/* Subtle light grid lines */}
            <path d="M 32 54 H 328 M 32 104 H 328 M 32 154 H 328 M 82 28 V 214 M 180 28 V 214 M 278 28 V 214"
                stroke="var(--primary)" strokeOpacity="0.07" strokeWidth="1" />

            {/* Route path from dispatch bay to customer location */}
            <path d="M 52 178 Q 112 72 192 108 T 298 62"
                fill="none" stroke="var(--primary)" strokeOpacity="0.45" strokeWidth="2.5" strokeDasharray="6 6" className="animate-cc-dash" />

            {/* Origin service badge */}
            <g transform="translate(52, 178)">
                <circle cx="0" cy="0" r="14" fill="var(--background-ivory)" stroke="var(--primary)" strokeWidth="1.5" />
                <path d="M -5 1 L -1 5 L 6 -4" fill="none" stroke="var(--primary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </g>

            {/* Pulsing doorstep location pin */}
            <g transform="translate(298, 62)">
                <circle cx="0" cy="0" r="22" fill="var(--accent-dark)" opacity="0.16" className="animate-cc-pulse-ring" />
                <path d="M 0 -22 C -11 -22 -18 -13 -18 -3 C -18 9 0 24 0 24 C 0 24 18 9 18 -3 C 18 -13 11 -22 0 -22 Z"
                    fill="var(--accent-dark)" stroke="var(--text-white)" strokeWidth="1.5" />
                <circle cx="0" cy="-4" r="6" fill="var(--text-white)" />
            </g>

            {/* Stylized modern car silhouette */}
            <g transform="translate(76, 128)">
                <ellipse cx="104" cy="64" rx="92" ry="9" fill="var(--border-default)" opacity="0.7" />
                {/* Body & roof */}
                <path d="M 14 48 L 22 30 Q 26 24 38 22 L 62 7 Q 72 2 92 2 L 132 2 Q 150 2 162 17 L 184 23 Q 198 26 200 38 L 200 48 Q 200 54 192 54 L 22 54 Q 14 54 14 48 Z"
                    fill="url(#cc-car-body)" stroke="var(--primary-dark)" strokeWidth="1.4" />
                {/* Side windows */}
                <path d="M 66 9 L 94 9 L 94 24 L 50 24 Z" fill="var(--background-ivory)" />
                <path d="M 101 9 L 130 9 Q 142 9 152 24 L 101 24 Z" fill="var(--background-ivory)" />
                {/* Accent door stripe & lights */}
                <path d="M 38 35 H 168" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
                <rect x="184" y="31" width="12" height="7" rx="3" fill="var(--text-white)" />
                <rect x="18" y="33" width="9" height="6" rx="2" fill="var(--accent-light)" />
                {/* Wheels */}
                <g transform="translate(52, 54)">
                    <circle cx="0" cy="0" r="15" fill="var(--primary-dark)" stroke="var(--text-white)" strokeWidth="2" />
                    <circle cx="0" cy="0" r="7" fill="var(--accent-light)" />
                    <circle cx="0" cy="0" r="3" fill="var(--primary-dark)" />
                </g>
                <g transform="translate(158, 54)">
                    <circle cx="0" cy="0" r="15" fill="var(--primary-dark)" stroke="var(--text-white)" strokeWidth="2" />
                    <circle cx="0" cy="0" r="7" fill="var(--accent-light)" />
                    <circle cx="0" cy="0" r="3" fill="var(--primary-dark)" />
                </g>
            </g>

            {/* Floating verified inspection card */}
            <g transform="translate(30, 32)" className="animate-cc-float">
                <rect x="0" y="0" width="150" height="52" rx="10" fill="var(--text-white)" stroke="var(--border-default)" strokeWidth="1.5" />
                <circle cx="24" cy="26" r="12" fill="var(--success-soft)" />
                <path d="M 19 26 L 23 30 L 30 22" fill="none" stroke="var(--success)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="44" y="14" width="68" height="7" rx="3.5" fill="var(--primary-dark)" />
                <rect x="44" y="28" width="90" height="5.5" rx="2.75" fill="var(--border-default)" />
            </g>
        </svg>
    );
}

function RegisterGarageSvg() {
    return (
        <svg viewBox="0 0 360 245" className="w-full max-w-[340px]" role="img" aria-label="Customer registration and vehicle setup illustration">
            <rect x="12" y="14" width="336" height="216" rx="18" fill="var(--text-white)" stroke="var(--border-default)" strokeWidth="1.5" />

            {/* Subtle rotating mechanical gear top-left */}
            <g transform="translate(56, 58)" opacity="0.45">
                <g className="animate-cc-spin-slow">
                    <circle cx="0" cy="0" r="24" fill="none" stroke="var(--accent-light)" strokeWidth="7" strokeDasharray="9 5" />
                    <circle cx="0" cy="0" r="13" fill="none" stroke="var(--primary)" strokeWidth="2.5" />
                </g>
            </g>

            {/* Light service bay arch */}
            <path d="M 48 188 V 78 Q 48 64 62 64 H 214 Q 228 64 228 78 V 188"
                fill="var(--background-muted)" stroke="var(--accent-light)" strokeWidth="2" />
            <rect x="64" y="76" width="148" height="12" rx="4" fill="var(--accent-dark)" />

            {/* Diagnostic vehicle profile in bay */}
            <g transform="translate(66, 128)">
                <ellipse cx="72" cy="56" rx="64" ry="7" fill="var(--border-default)" opacity="0.7" />
                <path d="M 8 42 L 16 25 Q 20 19 30 18 L 48 5 Q 56 0 74 0 L 104 0 Q 120 0 130 14 L 146 20 Q 154 24 154 34 L 154 42 Q 154 47 148 47 L 14 47 Q 8 47 8 42 Z"
                    fill="var(--accent-dark)" stroke="var(--primary-dark)" strokeWidth="1.4" />
                <path d="M 52 7 L 76 7 L 76 20 L 38 20 Z" fill="var(--background-ivory)" />
                <path d="M 82 7 L 106 7 Q 116 7 123 20 L 82 20 Z" fill="var(--background-ivory)" />
                <circle cx="38" cy="47" r="12" fill="var(--primary-dark)" stroke="var(--text-white)" strokeWidth="2" />
                <circle cx="38" cy="47" r="5" fill="var(--accent-light)" />
                <circle cx="122" cy="47" r="12" fill="var(--primary-dark)" stroke="var(--text-white)" strokeWidth="2" />
                <circle cx="122" cy="47" r="5" fill="var(--accent-light)" />
            </g>

            {/* Floating Service Quote & OTP Shield Card */}
            <g transform="translate(198, 34)" className="animate-cc-float">
                <rect x="0" y="0" width="134" height="132" rx="12" fill="var(--text-white)" stroke="var(--border-default)" strokeWidth="1.5" />
                <rect x="14" y="14" width="66" height="8" rx="4" fill="var(--primary-dark)" />
                <circle cx="20" cy="38" r="5.5" fill="var(--success)" />
                <rect x="32" y="35" width="84" height="5.5" rx="2.75" fill="var(--border-default)" />
                <circle cx="20" cy="56" r="5.5" fill="var(--success)" />
                <rect x="32" y="53" width="70" height="5.5" rx="2.75" fill="var(--border-default)" />
                <circle cx="20" cy="74" r="5.5" fill="var(--accent-dark)" />
                <rect x="32" y="71" width="76" height="5.5" rx="2.75" fill="var(--border-default)" />
                <rect x="14" y="92" width="106" height="24" rx="6" fill="var(--accent-dark)" />
                <text x="67" y="108" textAnchor="middle" fill="var(--text-white)" fontSize="9.5" fontWeight="700">BOOK DOORSTEP</text>
            </g>
        </svg>
    );
}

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

const SHOWCASE_CONTENT = {
    login: {
        eyebrow: "Doorstep car service",
        title: "Your car. Our care.",
        description: "Manage your bookings, review inspection reports and approve work before your technician arrives.",
        highlights: [
            [MapPin, "Live inspector & technician doorstep tracking"],
            [ShieldCheck, "OTP-protected inspection and service completion"],
            [FileCheck2, "Instant digital quotes and invoice downloads"]
        ],
        Illustration: LoginCarSvg
    },
    register: {
        eyebrow: "Customer registration",
        title: "One account for every vehicle you own.",
        description: "Add your cars, choose tailored maintenance packages, and get doorstep inspections without waiting at a workshop.",
        highlights: [
            [CarFront, "Save personal, family, or company vehicles"],
            [CheckCircle2, "Approve inspection parts & labor before work starts"],
            [FileCheck2, "Verified 6-digit email OTP account security"]
        ],
        Illustration: RegisterGarageSvg
    },
    security: {
        eyebrow: "Protected Account Access",
        title: "Verified identity for every CarSarthi visit.",
        description: "CarSarthi verifies email invitations, one-time codes, and password resets before granting access to bookings and bills.",
        highlights: [
            [ShieldCheck, "Single-use verification links and codes"],
            [CheckCircle2, "Instant access restoration to your dashboard"]
        ],
        Illustration: SecurityShieldSvg
    }
};

export function AuthShowcasePanel({ pathname = "/login" }) {
    const mode = pathname.startsWith("/register")
        ? "register"
        : pathname.startsWith("/login")
            ? "login"
            : "security";
    const { eyebrow, title, description, highlights, Illustration } = SHOWCASE_CONTENT[mode];

    return (
        <aside className="auth-showcase flex flex-col justify-center bg-cream px-6 py-10 text-foreground sm:px-10 lg:px-16">
            <div className="mx-auto grid w-full max-w-lg gap-8">
                <div className="grid gap-3">
                    <span className="eyeline">
                        {eyebrow}
                    </span>
                    <h2 className="section-title">
                        {title}
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                        {description}
                    </p>
                </div>

                <div className="hidden sm:flex justify-center">
                    <Illustration />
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
