import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button, Card, ErrorBanner, Input, RequiredMark, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";

export function ContactEnquiryForm() {
    const busy = useRef(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const submit = async (event) => {
        event.preventDefault();
        if (busy.current) return;
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form));
        const phone = values.phone.replace(/[\s().-]/g, "");
        setNotice("");
        if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
            setError("Enter a WhatsApp number with its country code, or leave it blank.");
            return;
        }

        busy.current = true;
        setSending(true);
        setError("");
        try {
            const result = await api.post("/public/enquiries", { ...values, phone });
            form.reset();
            setNotice(result.message);
        } catch (failure) {
            setError(failure.message);
        } finally {
            busy.current = false;
            setSending(false);
        }
    };

    return (
        <Card className="grid content-center">
            <form className="grid gap-5" onSubmit={submit}>
                <fieldset disabled={sending} className="min-w-0 grid gap-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="enquiry-name">Name<RequiredMark /></label>
                            <Input id="enquiry-name" name="name" autoComplete="name" required minLength={2} maxLength={100} />
                        </div>
                        <div className="field">
                            <label htmlFor="enquiry-email">Email address<RequiredMark /></label>
                            <Input id="enquiry-email" name="email" type="email" autoComplete="email" required maxLength={254} />
                        </div>
                    </div>
                    <div className="field">
                        <label htmlFor="enquiry-phone">WhatsApp number (optional)</label>
                        <Input id="enquiry-phone" name="phone" type="tel" autoComplete="tel" maxLength={30} placeholder="+91 98765 43210" aria-describedby="enquiry-phone-help" />
                        <p id="enquiry-phone-help" className="text-xs text-muted-foreground">Include your country code if you’d like a WhatsApp reply.</p>
                    </div>
                    <div className="field">
                        <label htmlFor="enquiry-subject">Subject<RequiredMark /></label>
                        <Input id="enquiry-subject" name="subject" required minLength={3} maxLength={120} />
                    </div>
                    <div className="field">
                        <label htmlFor="enquiry-message">Your message<RequiredMark /></label>
                        <Textarea id="enquiry-message" name="message" required maxLength={2500} rows={5} />
                    </div>
                    <Button type="submit" className="sm:justify-self-start">
                        <Send size={16} aria-hidden="true" /> {sending ? "Sending…" : "Send enquiry"}
                    </Button>
                </fieldset>
                <ErrorBanner message={error} />
                {notice && <p role="status" className="notice">{notice}</p>}
            </form>
        </Card>
    );
}
