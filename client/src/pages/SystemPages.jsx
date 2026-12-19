import { AlertCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/primitives";

const pages = {
    suspended: ["Account suspended", "This account is currently suspended. Contact CarSarthi if you need help accessing it.", "/contact", "Contact Us"],
    expired: ["Session expired", "Your session ended. Sign in again to continue.", "/login", "Back to login"],
    unauthorized: ["403 · Access denied", "Your account does not have permission to open this page.", "/", "Back to home"],
    missing: ["404 · Page not found", "This page may have moved or the address may be incorrect.", "/", "Back to home"]
};

function StatusPanel({ title, description, children }) {
    return (
        <section className="wrap py-16 sm:py-24">
            <div className="max-w-2xl rounded-r-2xl border-l-4 border-gold bg-cream p-6 sm:p-10">
                <AlertCircle className="mb-4 text-primary" size={26} aria-hidden="true" />
                <h1 className="section-title">{title}</h1>
                <p className="copy mb-5 mt-3">{description}</p>
                {children}
            </div>
        </section>
    );
}

export function SystemPage({ page }) {
    const [title, description, to, label] = pages[page];
    return <StatusPanel title={title} description={description}><Button asChild><Link to={to}>{label}</Link></Button></StatusPanel>;
}

export function ErrorPage({ retry }) {
    return (
        <StatusPanel title="Something went wrong" description="CarSarthi could not load this page. Try again in a moment.">
            {retry ? <Button onClick={retry}>Try again</Button> : <Button asChild><Link to="/">Back to home</Link></Button>}
        </StatusPanel>
    );
}
