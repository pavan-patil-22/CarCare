import { ArrowRight, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import consultation from "@/assets/images/hero/consultation-1240.webp";
import consultationSmall from "@/assets/images/hero/consultation-640.webp";
import { Button } from "@/components/ui/primitives";

const benefits = [
    {
        title: "Doorstep inspection",
        copy: "Choose your location and time.",
        icon: <>
            <path d="m5 22 3-8q.5-2 3-2h8M6 22h26l2 4v7H4v-7l2-4ZM8 33v3h4v-3m14 0v3h4v-3M8 27h4m14 0h4M3 19l3 2" />
            <g stroke="var(--accent-dark)">
                <path d="M35 10c0 4-6 9-6 9s-6-5-6-9a6 6 0 1 1 12 0Z" />
                <circle cx="29" cy="10" r="1.6" />
            </g>
        </>
    },
    {
        title: "You approve the work",
        copy: "Review the quote before service.",
        icon: <>
            <path d="M20 3q6 4 14 5v10q0 12-14 19Q6 30 6 18V8q8-1 14-5Z" />
            <path className="approval-tick" stroke="var(--accent-dark)" strokeWidth="2.8" d="m13 19 5 5 9-10" />
        </>
    },
    {
        title: "Itemized digital invoice",
        copy: "View and download your bill.",
        icon: <>
            <path d="M8 36V5q0-2 2-2h14l8 8v25l-4-3-4 3-4-3-4 3-4-3-4 3Zm15-32v8h8M14 26h12" />
            <path stroke="var(--accent-dark)" d="M14 15h4m-4 5h12" />
        </>
    }
];

function HeroArch() {
    return (
        <figure className="hero-art" data-aos="zoom-in" data-aos-duration="900" data-aos-delay="150">
            <svg className="hero-curves" viewBox="0 0 600 540" preserveAspectRatio="none" fill="none" aria-hidden="true">
                {Array.from({ length: 7 }, (_, index) => (
                    <path key={index} d={`M-240 ${572 + index * 13} C80 ${520 - index * 14} 48 ${240 - index * 15} 360 340 S640 ${100 + index * 26} 910 ${50 + index * 46}`} />
                ))}
            </svg>
            <div className="hero-arch">
                <img src={consultation} srcSet={`${consultationSmall} 640w, ${consultation} 1240w`}
                    sizes="(min-width: 1550px) 620px, (min-width: 768px) 43vw, (min-width: 550px) 480px, 90vw"
                    alt="A CarSarthi technician and a customer reviewing an inspection report on a tablet beside a car"
                    fetchPriority="high" width={1240} height={1240} />
            </div>
        </figure>
    );
}

export function Hero({ user }) {
    const staff = user && user.role !== "customer";
    const bookTo = staff ? `/${user.role}` : "/customer/book-service";
    return (
        <section id="home" aria-labelledby="hero-title">
            <div className="hero">
                <div className="wrap hero-layout">
                    <div className="hero-content">
                        <div data-aos="fade-up" data-aos-duration="700" data-aos-delay="100">
                            <p className="hero-kicker"><MapPin aria-hidden="true" size={19} strokeWidth={2.2} /> Doorstep car service</p>
                            <h1 id="hero-title">Your car.<br /><span>Our care.
                                <svg viewBox="0 0 340 26" fill="none" aria-hidden="true">
                                    <path pathLength="1" d="M4 20 Q140 -7 334 14" strokeWidth="6" />
                                    <path pathLength="1" d="M54 20 Q196 1 324 16" strokeWidth="2.5" />
                                </svg>
                            </span></h1>
                        </div>
                        <p className="hero-description" data-aos="fade-up" data-aos-delay="200">
                            Professional car inspection and service at your doorstep. Review your quotation and approve the work before we begin.
                        </p>
                        <div className="hero-actions" data-aos="fade-up" data-aos-delay="300">
                            <Button asChild>
                                <Link to={bookTo}>{staff ? "Open dashboard" : "Book Inspection"} <ArrowRight size={20} aria-hidden="true" /></Link>
                            </Button>
                            <Button asChild variant="outline"><Link to="/#services">Explore Packages</Link></Button>
                        </div>
                    </div>
                    <HeroArch />
                </div>
            </div>
            <div className="benefit-strip">
                <ul className="wrap">
                    {benefits.map(({ title, copy, icon }) => (
                        <li key={title}>
                            <span className="benefit-icon icon-hover">
                                <svg viewBox="0 0 40 40" width="36" height="36" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" fill="none" aria-hidden="true">{icon}</svg>
                            </span>
                            <div><p>{title}</p><p>{copy}</p></div>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
