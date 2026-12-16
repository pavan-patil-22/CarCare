import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, ArrowUp, Menu, X } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import { AuthShowcasePanel } from "./AuthShowcasePanel";
import { Button } from "./ui/primitives";

const links = [
    ["/", "Home", "home", "/"],
    ["/#services", "Services", "services", "/services"],
    ["/#about", "About Us", "about", "/about"],
    ["/#how-it-works", "How It Works", "how-it-works", "/how-it-works"],
    ["/#contact", "Contact Us", "contact", "/contact"],
    ["/#faq", "FAQ", "faq", "/faq"]
];

export const policyLinks = [
    ["/privacy", "Privacy Policy"], ["/terms", "Terms and Conditions"],
    ["/cancellation-refunds", "Cancellation and Refund Policy"],
    ["/service-warranty", "Service and Warranty Policy"]
];

export function Brand({ label = "CarSarthi home", compact = false, showTagline = true, inverted = false, className = "" }) {
    return (
        <Link to="/" aria-label={label} className={`inline-flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight ${className}`}>
            <span className={inverted ? "grid size-10 shrink-0 place-items-center rounded-lg bg-white/95 p-1" : "grid size-10 shrink-0 place-items-center"}>
                <img src="/logo%20carsarathi.png" alt="" className="h-9 w-auto object-contain" />
            </span>
            {!compact && (
                <span className="flex flex-col leading-tight">
                    <span>CarSarthi</span>
                    {showTagline && (
                        <span className={`text-[10px] font-medium tracking-wide ${inverted ? "text-[#c9d9f0]" : "text-muted-foreground"}`}>
                            Your car Our care
                        </span>
                    )}
                </span>
            )}
        </Link>
    );
}

function GuestLinks({ mobile = false, activeSection = "home", onSelectSection }) {
    const { pathname, hash } = useLocation();
    return links.map(([to, label, sectionId, routePath]) => {
        const currentHash = hash ? hash.slice(1) : "";
        const isCurrent = pathname === "/"
            ? (activeSection || currentHash || "home") === sectionId
            : pathname === routePath;
        const link = (
            <Link
                to={to}
                key={to}
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => onSelectSection?.(sectionId)}
                className={mobile
                    ? "flex min-h-12 items-center justify-between gap-2 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:text-primary"
                    : "guest-nav-link flex min-h-11 items-center whitespace-nowrap px-2.5 text-sm font-semibold xl:px-3"}>
                {label}
                {mobile && <ArrowRight size={15} aria-hidden="true" />}
            </Link>
        );
        return mobile ? <Dialog.Close key={to} asChild>{link}</Dialog.Close> : link;
    });
}

function GuestAccount({ mobile = false }) {
    const { user, phase } = useAuth();
    const { pathname } = useLocation();
    if (phase === "loading") return null;

    const actions = user ? [[`/${user.role}`, "Dashboard", "primary"]] :
        [["/login", "Login", "ghost"], ["/register", "Register", "primary"]];
    return actions.map(([to, label, variant]) => {
        const isCurrent = pathname === to;
        const button = (
            <Button key={to} asChild variant={variant}
                className={[
                    mobile ? "w-full" : undefined,
                    isCurrent && variant === "ghost" ? "bg-muted text-primary" : undefined
                ].filter(Boolean).join(" ") || undefined}>
                <Link to={to} aria-current={isCurrent ? "page" : undefined}>
                    {label}{variant === "primary" && <ArrowRight size={16} aria-hidden="true" />}
                </Link>
            </Button>
        );
        return mobile ? <Dialog.Close key={to} asChild>{button}</Dialog.Close> : button;
    });
}

function SiteHeader() {
    const [menuOpen, setMenuOpen] = useState(false);
    const { pathname } = useLocation();
    const [activeSection, setActiveSection] = useState("home");

    useEffect(() => {
        const desktop = window.matchMedia("(min-width: 64rem)");
        const onChange = ({ matches }) => {
            if (matches) setMenuOpen(false);
        };
        desktop.addEventListener("change", onChange);
        return () => desktop.removeEventListener("change", onChange);
    }, []);

    useEffect(() => {
        if (pathname !== "/") return undefined;
        const sectionIds = links.map(([, , sectionId]) => sectionId);
        const visibleRatio = new Map();
        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    visibleRatio.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
                }
                if (window.scrollY < 40) {
                    setActiveSection("home");
                    return;
                }
                let bestId = null;
                let bestRatio = 0;
                for (const id of sectionIds) {
                    const ratio = visibleRatio.get(id) ?? 0;
                    if (ratio > bestRatio) {
                        bestRatio = ratio;
                        bestId = id;
                    }
                }
                if (bestId) setActiveSection(bestId);
            },
            { rootMargin: "-80px 0px -45% 0px", threshold: [0, 0.15, 0.35, 0.6] }
        );
        for (const id of sectionIds) {
            const el = document.getElementById(id);
            if (el) observer.observe(el);
        }
        return () => observer.disconnect();
    }, [pathname]);

    const scrollToSection = (sectionId) => {
        if (pathname !== "/") return;
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (sectionId === "home") {
            setActiveSection("home");
            window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
            return;
        }
        const el = document.getElementById(sectionId);
        if (el) {
            setActiveSection(sectionId);
            el.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
        }
    };

    return (
        <header id="site-header" tabIndex={-1} className="sticky top-0 z-40 border-b border-border bg-card shadow-xs">
            <div className="wrap flex min-h-[4.5rem] min-w-0 items-center justify-between gap-3">
                <Brand />
                <nav aria-label="Main navigation" className="hidden items-center lg:flex">
                    <GuestLinks activeSection={activeSection} onSelectSection={scrollToSection} />
                </nav>
                <div className="hidden min-w-39 items-center justify-end gap-1 lg:flex"><GuestAccount /></div>
                <div className="lg:hidden">
                    <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
                        <Dialog.Trigger asChild>
                            <Button variant="outline" type="button" aria-label="Open menu" className="gap-2 px-3">
                                <Menu size={19} aria-hidden="true" /><span className="hidden min-[330px]:inline">Menu</span>
                            </Button>
                        </Dialog.Trigger>
                        <Dialog.Portal>
                            <Dialog.Overlay className="guest-menu-overlay fixed inset-0 z-50 bg-[#142640]/55" />
                            <Dialog.Content className="guest-menu-panel fixed inset-y-0 right-0 z-60 flex w-[min(100%,22rem)] flex-col overflow-y-auto border-l border-border bg-card p-5 shadow-xl">
                                <div className="mb-4 flex items-center justify-between border-b border-border pb-4">
                                    <Dialog.Title className="font-semibold">CarSarthi menu</Dialog.Title>
                                    <Dialog.Close asChild><Button type="button" variant="ghost" aria-label="Close menu"><X size={20} aria-hidden="true" /></Button></Dialog.Close>
                                </div>
                                <Dialog.Description className="sr-only">Browse the CarSarthi website.</Dialog.Description>
                                <nav aria-label="Mobile navigation" className="grid gap-1">
                                    <GuestLinks mobile activeSection={activeSection} onSelectSection={scrollToSection} />
                                </nav>
                                <div className="mt-5 grid gap-2 border-t border-border pt-4"><GuestAccount mobile /></div>
                            </Dialog.Content>
                        </Dialog.Portal>
                    </Dialog.Root>
                </div>
            </div>
        </header>
    );
}

export function SiteFooter() {
    return (
        <footer className="bg-[#142640] text-white">
            <div className="wrap grid gap-x-6 gap-y-8 py-12 sm:grid-cols-2 lg:grid-cols-[1.25fr_1fr_1fr_auto]">
                <div>
                    <Brand inverted className="focus-visible:outline-white" />
                    <p className="mt-3 max-w-xs text-sm text-[#c9d9f0]">Your car Our care · Doorstep vehicle inspection and service.</p>
                </div>
                <div>
                    <h2 className="mb-3 text-sm font-semibold">Explore</h2>
                    <ul className="grid gap-2.5 text-sm text-[#c9d9f0]">
                        {links.slice(1).map(([to, label]) => <li key={to}><Link className="hover:text-white hover:underline focus-visible:outline-white" to={to}>{label}</Link></li>)}
                    </ul>
                </div>
                <div>
                    <h2 className="mb-3 text-sm font-semibold">Policies</h2>
                    <ul className="grid gap-2.5 text-sm text-[#c9d9f0]">
                        {policyLinks.map(([to, label]) => <li key={to}><Link className="hover:text-white hover:underline focus-visible:outline-white" to={to}>{label}</Link></li>)}
                    </ul>
                </div>
                <div>
                    <a href="#site-top" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/30 px-3 text-sm font-medium hover:bg-white/10 focus-visible:outline-white">
                        <ArrowUp size={15} aria-hidden="true" /> Back to top
                    </a>
                </div>
            </div>
        </footer>
    );
}

export function SiteShell() {
    return (
        <div id="site-top" className="guest-shell flex min-h-screen flex-col">
            <a className="skip-link button button-primary" href="#main-content">Skip to content</a>
            <SiteHeader />
            <main className="flex-1 scroll-mt-20" id="main-content" tabIndex={-1}><Outlet /></main>
            <SiteFooter />
        </div>
    );
}

export function AuthLayout() {
    const { pathname } = useLocation();
    return (
        <section className="grid min-h-[calc(100vh-4.5rem)] w-full lg:grid-cols-2">
            <AuthShowcasePanel pathname={pathname} />
            <div className="flex flex-col justify-center bg-card px-5 py-10 sm:px-10 lg:px-16">
                <div key={pathname} className="guest-enter mx-auto w-full max-w-md">
                    <Outlet />
                </div>
            </div>
        </section>
    );
}
