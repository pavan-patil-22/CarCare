import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import technician from "@/assets/images/technicians/auth.webp";
import mark from "@/assets/images/brand-mark.webp";
import { ArrowRight, ArrowUp, ChevronDown, CircleUserRound, LayoutDashboard, Mail, MapPin, Phone, UserRound, X } from "lucide-react";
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
        <Link to="/" aria-label={label} className={`brand shrink-0 ${inverted ? "brand-inverted" : ""} ${className}`}>
            <img src={mark} alt="" width={180} height={125} />
            {!compact && (
                <span className="flex flex-col">
                    <span>CarSarthi</span>
                    {showTagline && <span className="brand-tagline">Your car. Our care.</span>}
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

    if (user && !mobile) {
        return (
            <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                    <Button variant="outline" aria-label="Account menu"><CircleUserRound size={18} /><span className="max-w-28 truncate">{user.name}</span><ChevronDown size={15} /></Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                    <DropdownMenu.Content align="end" sideOffset={8} className="menu-popover">
                        <DropdownMenu.Item asChild><Link className="menu-item" to={`/${user.role}`}><LayoutDashboard size={16} /> Dashboard</Link></DropdownMenu.Item>
                        <DropdownMenu.Item asChild><Link className="menu-item" to={user.role === "admin" ? "/admin/settings" : `/${user.role}/profile`}>
                            <UserRound size={16} /> {user.role === "admin" ? "Settings" : "Profile"}
                        </Link></DropdownMenu.Item>
                    </DropdownMenu.Content>
                </DropdownMenu.Portal>
            </DropdownMenu.Root>
        );
    }

    const actions = user ? [[`/${user.role}`, "Dashboard", "primary"]] :
        [["/login", "Sign In", "outline"], ["/register", "Register", "primary"]];
    return actions.map(([to, label, variant]) => {
        const button = (
            <Button key={to} asChild variant={variant}>
                <Link to={to} aria-current={pathname === to ? "page" : undefined}>
                    {variant === "outline" && <UserRound size={17} aria-hidden="true" />}
                    {label}{variant === "primary" && <ArrowRight size={17} aria-hidden="true" />}
                </Link>
            </Button>
        );
        return mobile ? <Dialog.Close key={to} asChild>{button}</Dialog.Close> : button;
    });
}

function SiteHeader() {
    const [scrolled, setScrolled] = useState(false);
    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 8);
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);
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
        <header id="site-header" tabIndex={-1} data-scrolled={scrolled} className="site-header sticky top-0 z-40">
            <div className="header-row wrap flex min-w-0 items-center justify-between gap-2" data-aos="fade-down" data-aos-duration="500">
                <Brand showTagline={false} />
                <nav aria-label="Main navigation" className="hidden items-center lg:flex">
                    <GuestLinks activeSection={activeSection} onSelectSection={scrollToSection} />
                </nav>
                <div className="header-actions hidden items-center justify-end gap-3 lg:flex"><GuestAccount /></div>
                <div className="lg:hidden">
                    <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
                        <Dialog.Trigger asChild>
                            <Button variant="ghost" type="button" aria-label="Open menu" className="hamburger">
                                <span aria-hidden="true" />
                            </Button>
                        </Dialog.Trigger>
                        <Dialog.Portal>
                            <Dialog.Overlay className="guest-menu-overlay fixed inset-0 z-50 bg-navy-dark/55" />
                            <Dialog.Content className="guest-menu-panel fixed inset-y-0 right-0 z-60 flex w-[min(92%,22rem)] flex-col overflow-y-auto border-l border-border bg-card p-5 shadow-xl">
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
        <footer className="site-footer bg-navy-dark text-white">
            <div className="wrap grid gap-x-6 gap-y-8 py-12 sm:grid-cols-2 lg:grid-cols-[1.2fr_.8fr_1fr_1.2fr]" data-aos="fade-up" data-aos-duration="600">
                <div>
                    <Brand inverted />
                    <p className="mt-4 max-w-60 text-sm leading-relaxed text-inverse">Doorstep vehicle inspection and service in Mumbai.</p>
                </div>
                <div>
                    <h2>Explore</h2>
                    <ul>{links.slice(1).map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul>
                </div>
                <div>
                    <h2>Policies</h2>
                    <ul>{policyLinks.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul>
                </div>
                <div>
                    <h2>Contact Us</h2>
                    <ul>
                        <li><a href="tel:+917992158647"><Phone /> +91 79921 58647</a></li>
                        <li><a href="mailto:jmdautogarage@gmail.com"><Mail /> jmdautogarage@gmail.com</a></li>
                        <li><Link to="/#contact"><MapPin /> Marol, Andheri East, Mumbai</Link></li>
                    </ul>
                    <a href="#site-top" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/30 px-4 text-sm font-medium hover:bg-white/10">
                        Back to top <ArrowUp size={16} aria-hidden="true" />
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
    if (["/login", "/register", "/forgot-password"].includes(pathname.replace(/\/+$/, "").toLowerCase())) {
        return (
            <section className="auth-layout account-layout">
                <div className="account-inner">
                    <div className="auth-form account-form">
                        <div className="account-brand" aria-hidden="true">
                            <svg viewBox="0 0 170 33" width="170" fill="currentColor">
                                <path d="M1 31c10-6 23-9 38-10C56 10 66 2 87 2c22 0 31 8 45 16 13 1 26 5 37 12-14-4-27-6-40-7C112 14 105 8 86 8 68 8 58 15 41 26c-14 0-28 2-40 5Z" />
                            </svg>
                            CarSarthi
                        </div>
                        <div key={pathname} className="guest-enter">
                            <Outlet />
                        </div>
                    </div>
                    <div className="account-scene">
                        <img src={technician} width={1100} height={1375} alt="CarSarthi technician standing beside a white SUV" fetchPriority="high" />
                    </div>
                </div>
            </section>
        );
    }
    return (
        <section className="auth-layout grid w-full lg:grid-cols-2">
            <AuthShowcasePanel />
            <div className="auth-form flex min-w-0 flex-col justify-center bg-card px-5 py-10 sm:px-10 lg:px-16">
                <div key={pathname} className="guest-enter mx-auto w-full max-w-md">
                    <Outlet />
                </div>
            </div>
        </section>
    );
}
