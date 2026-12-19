import { useId, useState } from "react";
import { CalendarClock, ChevronRight, Clock3, Mail, MapPin, Phone, Plus, Wrench } from "lucide-react";
import { Link } from "react-router-dom";
import inspection from "@/assets/images/about/inspection-1040.webp";
import inspectionSmall from "@/assets/images/about/inspection-560.webp";
import serviceVan from "@/assets/images/services/van.webp";
import { SystemWorkflowSvgShowcase } from "@/components/WorkflowIllustrations";
import { Card } from "@/components/ui/primitives";
import { useAuth } from "@/features/auth/AuthProvider";
import { ContactEnquiryForm } from "@/features/public/ContactEnquiryForm";
import { GuestServiceCatalog } from "@/features/public/GuestServiceCatalog";
import { Hero } from "@/features/public/Hero";

const aboutWorkshop = "Established in 2007, CarSarthi is an automobile workshop in Marol, Andheri East, Mumbai. The team handles routine maintenance, mechanical and accident repairs, bodywork and painting, air-conditioning repairs, and vehicle inspections.";

function Catalog({ user }) {
    const bookTo = user ? (user.role === "customer" ? "/customer/book-service" : `/${user.role}`) : "/register";
    const bookLabel = user ? (user.role === "customer" ? "Continue to booking" : "Open dashboard") : "Create account to book";
    return <GuestServiceCatalog bookTo={bookTo} bookLabel={bookLabel} />;
}

function AboutWorkshop({ embedded = false }) {
    return (
        <div className="about-workshop">
            <div className="about-photos" data-aos="fade-right">
                <svg viewBox="0 0 160 160" fill="none" aria-hidden="true">
                    {[50, 60, 70, 80].map((r) => <circle key={r} cx="80" cy="80" r={r} />)}
                </svg>
                <div className="image-zoom">
                    <img src={inspection} srcSet={`${inspectionSmall} 560w, ${inspection} 1040w`}
                        sizes="(min-width: 900px) 36vw, 80vw" width={1040} height={780} loading="lazy"
                        alt="A vehicle inspector checking a car in a residential driveway" />
                </div>
                <img src={serviceVan} alt="A technician taking tools from a service van" width={554} height={458} loading="lazy" />
            </div>
            <div data-aos="fade-left">
                <p className="eyeline">Marol, Mumbai</p>
                <h2 className="section-title" id="home-about">{embedded ? "Our workshop" : "About Us"}</h2>
                <p className="copy mt-4">{aboutWorkshop}</p>
                <div className="visit-detail">
                    <CalendarClock aria-hidden="true" />
                    <div>
                        <h3>The first visit</h3>
                        <p className="copy">An inspector checks your vehicle and prepares a report with recommended work and estimated costs.</p>
                    </div>
                </div>
                <div className="visit-detail">
                    <Wrench aria-hidden="true" />
                    <div>
                        <h3>The second visit</h3>
                        <p className="copy">Once you approve the quote, a technician visits to perform the approved work.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}

function ContactGrid() {
    return (
        <div className="contact-grid grid gap-6 lg:grid-cols-[1.05fr_1fr]">
            <ContactEnquiryForm />
            <Card className="flex flex-col overflow-hidden p-0">
                <div className="border-b border-border bg-cream p-6">
                    <p className="flex items-center gap-2 font-bold text-primary">
                        <MapPin size={17} className="text-primary" aria-hidden="true" /> Visit or reach our Mumbai hub
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                        CTS No. 308, Atul Compound, Military Road, opposite Deepti Wine Shop, Marol, Andheri East, Mumbai 400059
                    </p>
                    <p className="mt-3 flex items-center gap-2 text-sm"><Clock3 size={16} aria-hidden="true" /> Monday–Saturday, 9 am–9 pm</p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        <a className="text-link inline-flex min-h-11 items-center gap-2" href="tel:+917992158647"><Phone size={16} aria-hidden="true" />+91 79921 58647</a>
                        <a className="text-link inline-flex min-h-11 items-center gap-2" href="mailto:jmdautogarage@gmail.com"><Mail size={16} aria-hidden="true" />jmdautogarage@gmail.com</a>
                    </div>
                </div>
                <iframe
                    title="CarSarthi location map — Military Rd, Mumbai, Maharashtra 400059"
                    src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3583.2503783028833!2d72.8836778!3d19.1174917!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3be7c810e46dc3cb%3A0x849bac6a580aa36e!2sMilitary%20Rd%2C%20Mumbai%2C%20Maharashtra%20400059!5e1!3m2!1sen!2sin!4v1796839177682!5m2!1sen!2sin"
                    className="min-h-72 w-full flex-1 border-0 sm:min-h-80"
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

function Question({ question, answer }) {
    const [open, setOpen] = useState(false);
    const id = useId();
    return (
        <div className="question">
            <h3>
                <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
                    {question}<Plus size={22} aria-hidden="true" />
                </button>
            </h3>
            <div className="answer" id={id} aria-hidden={!open} inert={!open}>
                <div><p className="copy pb-6">{answer}</p></div>
            </div>
        </div>
    );
}

function FaqAccordion() {
    return (
        <div>
            {questions.map(([question, answer]) => <Question key={question} question={question} answer={answer} />)}
        </div>
    );
}

export function HomePage() {
    const { user } = useAuth();
    return (
        <>
            <Hero user={user} />

            <section id="services" className="wrap section-space grid gap-8" aria-labelledby="home-packages">
                <div className="section-intro" data-aos="fade-up" data-aos-duration="600">
                    <p className="eyeline">Choose your package</p>
                    <h2 className="section-title" id="home-packages">Services</h2>
                    <p className="copy mt-2">Choose your car model to view compatible packages or browse the full catalogue.</p>
                </div>
                <Catalog user={user} />
            </section>

            <section id="about" className="section-space overflow-clip bg-cream" aria-labelledby="home-about">
                <div className="wrap"><AboutWorkshop /></div>
            </section>

            <div id="how-it-works" className="scroll-mt-20">
                <SystemWorkflowSvgShowcase />
            </div>

            <section id="contact" className="wrap section-space grid gap-8 border-t border-border" aria-labelledby="home-contact">
                <div data-aos="fade-up" data-aos-duration="600">
                    <p className="eyeline">Get in touch</p>
                    <h2 className="section-title" id="home-contact">Contact Us</h2>
                    <p className="copy mt-2">Have a question about a service or booking? Send an enquiry or find our Mumbai hub below.</p>
                </div>
                <ContactGrid />
            </section>

            <section id="faq" className="section-space bg-cream" aria-labelledby="home-faq">
                <div className="wrap grid items-start gap-8 lg:grid-cols-[.8fr_1.2fr] lg:gap-16">
                    <div data-aos="fade-up" data-aos-duration="600">
                        <p className="eyeline">FAQ</p>
                        <h2 className="section-title" id="home-faq">Frequently Asked Questions</h2>
                        <p className="copy mt-4">Find answers about inspections, quotations, verification codes and invoices.</p>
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
            <section className="bg-ivory">
                <div className="wrap guest-enter py-7 sm:py-11">
                    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        <Link to="/" className="hover:text-primary hover:underline">Home</Link>
                        <ChevronRight size={14} aria-hidden="true" />
                        <span aria-current="page">{title}</span>
                    </nav>
                    <h1 className="section-title mt-3">{title}</h1>
                    {intro && <p className="copy mt-3">{intro}</p>}
                </div>
            </section>
            <section className="wrap py-10 sm:py-16">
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
        <ContentPage title="About Us" wide>
            <AboutWorkshop embedded />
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

