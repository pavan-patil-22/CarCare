import { ArrowRight, CalendarClock, ChevronRight, FileCheck2, MapPin, Plus, ShieldCheck, Wrench } from "lucide-react";
import { Link } from "react-router-dom";
import doorstepPhoto from "@/assets/doorstep-inspection-hero.jpg";
import { SystemWorkflowSvgShowcase } from "@/components/WorkflowIllustrations";
import { Button, Card } from "@/components/ui/primitives";
import { useAuth } from "@/features/auth/AuthProvider";
import { ContactEnquiryForm } from "@/features/public/ContactEnquiryForm";
import { GuestServiceCatalog } from "@/features/public/GuestServiceCatalog";

const benefits = [
    [MapPin, "Doorstep inspection", "Choose a location and preferred visit window."],
    [ShieldCheck, "You approve the work", "See the report and estimated costs before service."],
    [FileCheck2, "Itemized digital invoice", "View and download your bill after the service."]
];

const aboutWorkshop = "Established in 2007, CarSarthi is an automobile workshop in Marol, Andheri East, Mumbai. The team handles routine maintenance, mechanical and accident repairs, bodywork and painting, air-conditioning repairs, and vehicle inspections.";

function Catalog({ user }) {
    const bookTo = user ? (user.role === "customer" ? "/customer/book-service" : `/${user.role}`) : "/register";
    const bookLabel = user ? (user.role === "customer" ? "Continue to booking" : "Open dashboard") : "Create account to book";
    return <GuestServiceCatalog bookTo={bookTo} bookLabel={bookLabel} />;
}

function AboutCards() {
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            <Card className="grid gap-2">
                <CalendarClock size={22} className="text-primary" aria-hidden="true" />
                <h3 className="font-semibold">The first visit</h3>
                <p className="copy text-sm">An inspector checks your vehicle and prepares a report with recommended work and estimated costs.</p>
            </Card>
            <Card className="grid gap-2">
                <Wrench size={22} className="text-primary" aria-hidden="true" />
                <h3 className="font-semibold">The second visit</h3>
                <p className="copy text-sm">Once you approve the quote, a technician visits to perform the approved work.</p>
            </Card>
        </div>
    );
}

function ContactGrid() {
    return (
        <div className="grid items-start gap-6 lg:grid-cols-[1.05fr_1fr]">
            <ContactEnquiryForm />
            <Card className="overflow-hidden p-0">
                <div className="border-b border-border px-5 py-4">
                    <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <MapPin size={17} className="text-primary" aria-hidden="true" /> Visit or reach our Mumbai hub
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        CTS No. 308, Atul Compound, Military Road, opposite Deepti Wine Shop, Marol, Andheri East, Mumbai 400059
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">Monday–Saturday, 9 am–9 pm</p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        <a className="text-link" href="tel:+917992158647">+91 79921 58647</a>
                        <a className="text-link" href="mailto:jmdautogarage@gmail.com">jmdautogarage@gmail.com</a>
                    </div>
                </div>
                <iframe
                    title="CarSarthi location map — Military Rd, Mumbai, Maharashtra 400059"
                    src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3583.2503783028833!2d72.8836778!3d19.1174917!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3be7c810e46dc3cb%3A0x849bac6a580aa36e!2sMilitary%20Rd%2C%20Mumbai%2C%20Maharashtra%20400059!5e1!3m2!1sen!2sin!4v1796839177682!5m2!1sen!2sin"
                    className="h-[360px] w-full border-0 sm:h-[450px]"
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="strict-origin-when-cross-origin"
                />
            </Card>
        </div>
    );
}

const questions = [
    ["Why are there two visits?", "The first visit covers inspection and a quotation for any work. A technician visits after you review and approve the quotation."],
    ["Can I book a service now?", "Browse packages on the Services page. Sign in to add a vehicle, pin your address, and choose an inspection window."],
    ["How do OTP verification and PDF bills work?", "You receive a six-digit code to verify the inspector visit and a second code to confirm the technician’s work. You can view and download your invoice after completion."],
    ["How do I verify my email?", "Enter the six-digit code sent to you in the same browser you used to register. You can request a new code if it expires."]
];

function FaqAccordion() {
    return (
        <div className="divide-y divide-border rounded-xl border border-border bg-card px-4 sm:px-6">
            {questions.map(([question, answer]) => (
                <details className="group py-1" key={question}>
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-md font-semibold hover:text-primary [&::-webkit-details-marker]:hidden">
                        {question}
                        <Plus size={19} className="shrink-0 text-primary motion-safe:transition-transform group-open:rotate-45" aria-hidden="true" />
                    </summary>
                    <p className="copy pb-5 text-sm">{answer}</p>
                </details>
            ))}
        </div>
    );
}

export function HomePage() {
    const { user } = useAuth();
    const staff = user && user.role !== "customer";
    const bookTo = staff ? `/${user.role}` : "/customer/book-service";

    return (
        <>
            <section id="home" className="scroll-mt-20 border-b border-border bg-card">
                <div className="wrap grid min-w-0 items-center gap-8 py-9 sm:gap-10 sm:py-14 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:gap-14 lg:py-16">
                    <div className="guest-enter min-w-0">
                        <p className="eyeline text-primary"><MapPin size={16} aria-hidden="true" /> At your doorstep</p>
                        <h1 className="mt-4 text-[clamp(2.3rem,5vw,3.45rem)] leading-[1.06] font-bold tracking-[-.045em]">
                            Vehicle care, <span className="block text-balance text-primary">right where you are.</span>
                        </h1>
                        <p className="copy mt-5 max-w-[46ch] text-base sm:text-lg">
                            Book an inspection at your location. Review the quote before a technician returns for the work you approve.
                        </p>
                        <div className="mt-7 flex flex-wrap gap-3">
                            <Button asChild className="gap-3">
                                <Link to={bookTo}>{staff ? "Open dashboard" : "Book a service"} <ArrowRight size={17} aria-hidden="true" /></Link>
                            </Button>
                            <Button asChild variant="outline"><Link to="/#services">Browse packages</Link></Button>
                        </div>
                    </div>

                    <figure className="guest-enter guest-hero-frame min-w-0 overflow-hidden rounded-2xl border border-border bg-muted">
                        <div className="aspect-[4/3] overflow-hidden bg-muted">
                            <img src={doorstepPhoto} alt="A vehicle inspector checking a car in a residential driveway"
                                width={1448} height={1086} fetchPriority="high" className="guest-hero-image h-full w-full object-cover" />
                        </div>
                        <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-[#142640] px-4 py-3.5 text-sm text-white sm:px-5">
                            <span className="font-medium">Two visits, one service request</span>
                            <Link to="/#how-it-works" className="inline-flex min-h-8 items-center gap-2 text-[#c9d9f0] underline-offset-4 hover:text-white hover:underline focus-visible:outline-white">
                                See how it works <ArrowRight size={15} aria-hidden="true" />
                            </Link>
                        </figcaption>
                    </figure>
                </div>

                <div className="border-t border-border bg-card">
                    <ul className="wrap grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                        {benefits.map(([Icon, title, description]) => (
                            <li key={title} className="flex gap-3 py-4 sm:px-5 sm:py-5 first:pl-0">
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-primary"><Icon size={19} aria-hidden="true" /></span>
                                <div>
                                    <p className="font-semibold">{title}</p>
                                    <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section id="services" className="wrap grid scroll-mt-20 gap-6 py-10 sm:py-16" aria-labelledby="home-packages">
                <div>
                    <h2 className="section-title" id="home-packages">Services</h2>
                    <p className="copy mt-2">Choose your car model to view compatible packages or browse the full catalogue.</p>
                </div>
                <Catalog user={user} />
            </section>

            <section id="about" className="scroll-mt-20 border-t border-border bg-card py-10 sm:py-16" aria-labelledby="home-about">
                <div className="wrap grid gap-6">
                    <div>
                        <h2 className="section-title" id="home-about">About Us</h2>
                        <p className="copy mt-2">{aboutWorkshop}</p>
                    </div>
                    <AboutCards />
                </div>
            </section>

            <div id="how-it-works" className="scroll-mt-20">
                <SystemWorkflowSvgShowcase />
            </div>

            <section id="contact" className="wrap grid scroll-mt-20 gap-6 py-10 sm:py-16" aria-labelledby="home-contact">
                <div>
                    <h2 className="section-title" id="home-contact">Contact Us</h2>
                    <p className="copy mt-2">Have a question about a service or booking? Send an enquiry or find our Mumbai hub below.</p>
                </div>
                <ContactGrid />
            </section>

            <section id="faq" className="scroll-mt-20 border-t border-border bg-card py-10 sm:py-16" aria-labelledby="home-faq">
                <div className="wrap grid gap-6">
                    <div>
                        <h2 className="section-title" id="home-faq">Frequently Asked Questions</h2>
                        <p className="copy mt-2">Everything you need to know about inspections, approvals, OTP security, and invoices.</p>
                    </div>
                    <FaqAccordion />
                </div>
            </section>
        </>
    );
}

function ContentPage({ title, wide = false, intro, children }) {
    return (
        <>
            <section className="border-b border-border bg-card">
                <div className="wrap guest-enter py-7 sm:py-11">
                    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        <Link to="/" className="hover:text-primary hover:underline">Home</Link>
                        <ChevronRight size={14} aria-hidden="true" />
                        <span aria-current="page">{title}</span>
                    </nav>
                    <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">{title}</h1>
                    {intro && <p className="copy mt-3">{intro}</p>}
                </div>
            </section>
            <section className="wrap py-8 sm:py-12">
                <div className={wide ? "w-full" : "max-w-4xl"}>{children}</div>
            </section>
        </>
    );
}

export function ServicesPage() {
    const { user } = useAuth();
    return (
        <ContentPage title="Services" wide intro="Choose your car to see compatible inspection and service packages, or search by service name.">
            <Catalog user={user} />
        </ContentPage>
    );
}

export function AboutPage() {
    return (
        <ContentPage title="About Us" intro={aboutWorkshop}>
            <AboutCards />
        </ContentPage>
    );
}

export function HowItWorksPage() {
    return (
        <ContentPage title="How It Works" wide intro="Follow your booking from the first inspection to the completed service.">
            <SystemWorkflowSvgShowcase heading="Your service journey" embedded />
        </ContentPage>
    );
}

export function ContactPage() {
    return (
        <ContentPage title="Contact Us" wide intro="Have a question about a service or booking? Send an enquiry and CarSarthi can reply by email or WhatsApp.">
            <ContactGrid />
        </ContentPage>
    );
}

export function FaqPage() {
    return (
        <ContentPage title="Frequently Asked Questions">
            <FaqAccordion />
        </ContentPage>
    );
}

export function PolicyPage({ title, topics }) {
    return (
        <ContentPage title={title}>
            <p className="notice mb-5"><strong>Draft placeholder.</strong> This page requires business and legal approval before production use.</p>
            <p className="copy">{topics}</p>
        </ContentPage>
    );
}

