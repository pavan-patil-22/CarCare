import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Inbox, Mail, Phone, RefreshCw, Search } from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, RequiredMark, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { formatDate } from "./constants";

const emailLabels = {
    sending: ["neutral", "Email in progress"],
    accepted: ["success", "Email accepted"],
    unconfirmed: ["warning", "Email unconfirmed"]
};

export function AdminEnquiriesPage() {
    const [items, setItems] = useState([]);
    const [counts, setCounts] = useState({ total: 0, pending: 0, replied: 0 });
    const [cursor, setCursor] = useState(null);
    const [selectedId, setSelectedId] = useState(null);
    const [statusFilter, setStatusFilter] = useState("all");
    const [searchInput, setSearchInput] = useState("");
    const [query, setQuery] = useState("");
    const [draft, setDraft] = useState("");
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [replyError, setReplyError] = useState("");
    const [notice, setNotice] = useState("");
    const busy = useRef(false);
    const selected = items.find((item) => item.id === selectedId) ?? items[0];

    const load = useCallback(async (before = null) => {
        setLoading(true);
        setError("");
        try {
            const params = {};
            if (before) params.before = before;
            if (statusFilter !== "all") params.status = statusFilter;
            if (query) params.q = query;
            const result = await api.get("/admin/enquiries", {
                params: Object.keys(params).length ? params : undefined
            });
            setItems((previous) => before ? [...previous, ...result.items] : result.items);
            if (result.counts) setCounts(result.counts);
            setCursor(result.nextCursor);
        } catch (failure) {
            setError(failure.message);
        } finally {
            setLoading(false);
        }
    }, [query, statusFilter]);

    useEffect(() => { void load(); }, [load]);

    const select = (id) => {
        setSelectedId(id);
        setDraft("");
        setReplyError("");
        setNotice("");
    };

    const refresh = () => {
        select(null);
        void load();
    };

    const onSearchSubmit = (e) => {
        e.preventDefault();
        select(null);
        setQuery(searchInput.trim());
    };

    const setReply = (id, emailReply) => setItems((previous) =>
        previous.map((item) => item.id === id ? { ...item, emailReply } : item));

    const sendEmailReply = async (event) => {
        event.preventDefault();
        const message = draft.trim();
        if (!message || !selected || busy.current) return;
        busy.current = true;
        setSending(true);
        setReplyError("");
        setNotice("");
        try {
            const response = await api.post(`/admin/enquiries/${selected.id}/reply-email`, { message });
            setReply(selected.id, response.emailReply);
            setCounts((prev) => ({
                ...prev,
                pending: selected.emailReply ? prev.pending : Math.max(0, prev.pending - 1),
                replied: selected.emailReply?.status === "accepted" ? prev.replied : prev.replied + 1
            }));
            setDraft("");
            setNotice(response.message);
        } catch (failure) {
            const unconfirmed = failure.code === "EMAIL_UNCONFIRMED";
            if (unconfirmed) setReply(selected.id, { status: "unconfirmed", message, at: new Date().toISOString() });
            setReplyError(unconfirmed ? "Brevo did not confirm acceptance. Check the delivery status before sending again." : failure.message);
        } finally {
            busy.current = false;
            setSending(false);
        }
    };

    if (loading && !items.length && !query && statusFilter === "all") return <Loading label="Loading enquiries…" />;
    const whatsappHref = selected?.phone
        ? `https://wa.me/${selected.phone.slice(1)}${draft.trim() ? `?text=${encodeURIComponent(draft.trim())}` : ""}`
        : null;

    return (
        <div className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="copy text-sm">Read messages sent from the Contact Us page and reply to the sender.</p>
                <Button type="button" variant="outline" disabled={loading || sending} onClick={refresh}>
                    <RefreshCw size={16} aria-hidden="true" /> Refresh
                </Button>
            </div>

            <Card className="grid gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Enquiry status filter">
                        {[
                            ["all", `All (${counts.total})`],
                            ["new", `Pending Reply (${counts.pending})`],
                            ["accepted", `Replied (${counts.replied})`]
                        ].map(([val, label]) => (
                            <Button
                                key={val}
                                type="button"
                                role="tab"
                                aria-selected={statusFilter === val}
                                variant={statusFilter === val ? "primary" : "outline"}
                                className="min-h-9 px-3 text-xs"
                                onClick={() => {
                                    select(null);
                                    setStatusFilter(val);
                                }}
                            >
                                {label}
                            </Button>
                        ))}
                    </div>

                    <form className="flex flex-wrap items-center gap-2" onSubmit={onSearchSubmit}>
                        <div className="relative min-w-56">
                            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                            <Input
                                aria-label="Search enquiries"
                                className="min-h-9 pl-9 text-sm"
                                placeholder="Search sender, email, subject…"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                            />
                        </div>
                        <Button type="submit" className="min-h-9 px-3 text-xs">Search</Button>
                        {(query || statusFilter !== "all") && (
                            <Button
                                type="button"
                                variant="outline"
                                className="min-h-9 px-3 text-xs"
                                onClick={() => {
                                    setSearchInput("");
                                    setQuery("");
                                    setStatusFilter("all");
                                    select(null);
                                }}
                            >
                                Clear
                            </Button>
                        )}
                    </form>
                </div>
            </Card>

            <ErrorBanner message={error} onRetry={refresh} />
            {!selected && !error && !loading && (
                <EmptyState
                    icon={Inbox}
                    title={query || statusFilter !== "all" ? "No enquiries match this filter" : "No enquiries yet"}
                    description={query || statusFilter !== "all" ? "Try clearing the search or switching status tabs." : "New guest messages will appear here."}
                />
            )}
            {selected && (
                <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
                    <Card className="grid min-w-0 content-start gap-2 p-3 sm:p-4">
                        <h2 className="px-2 py-1 text-sm font-semibold">Inbox</h2>
                        {items.map((item) => {
                            const active = item.id === selected.id;
                            const [variant, label] = emailLabels[item.emailReply?.status] ?? ["info", "New"];
                            return (
                                <button key={item.id} type="button" aria-pressed={active} disabled={sending} onClick={() => select(item.id)}
                                    className={`min-w-0 rounded-lg border p-3 text-left ${active ? "border-primary bg-[#eef4fd]" : "border-border hover:bg-muted"}`}>
                                    <span className="block break-words font-semibold">{item.subject}</span>
                                    <span className="mb-2 block break-words text-xs text-muted-foreground">{item.name} · {formatDate(item.createdAt)}</span>
                                    <Badge variant={variant}>{label}</Badge>
                                </button>
                            );
                        })}
                        {cursor && <Button type="button" variant="outline" disabled={loading || sending} onClick={() => void load(cursor)}>Load older enquiries</Button>}
                    </Card>
                    <Card className="grid min-w-0 content-start gap-4">
                        <section>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                    <h2 className="text-lg font-semibold break-words">{selected.subject}</h2>
                                    <p className="mt-1 text-sm text-muted-foreground break-words">
                                        {selected.name} ·{" "}
                                        <a href={`mailto:${selected.email}`} className="text-primary hover:underline">{selected.email}</a>
                                    </p>
                                    {selected.phone && (
                                        <p className="mt-0.5 text-sm text-muted-foreground">
                                            <a href={`tel:${selected.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                                                <Phone size={13} aria-hidden="true" /> {selected.phone}
                                            </a>
                                        </p>
                                    )}
                                </div>
                                <Badge variant={(emailLabels[selected.emailReply?.status] ?? ["info", "New"])[0]}>
                                    {(emailLabels[selected.emailReply?.status] ?? ["info", "New"])[1]}
                                </Badge>
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">{formatDate(selected.createdAt, true)}</p>
                            <p className="mt-4 rounded-lg bg-muted px-4 py-3 text-sm whitespace-pre-wrap wrap-anywhere">{selected.message}</p>
                        </section>
                        {selected.emailReply && (
                            <section className="rounded-lg border border-border px-4 py-3">
                                <h3 className="text-sm font-semibold">Latest email reply</h3>
                                <p className="mt-1 text-xs text-muted-foreground">{emailLabels[selected.emailReply.status]?.[1]} · {formatDate(selected.emailReply.at, true)}</p>
                                <p className="mt-2 text-sm whitespace-pre-wrap wrap-anywhere">{selected.emailReply.message}</p>
                            </section>
                        )}
                        <form onSubmit={sendEmailReply} className="grid gap-3 border-t border-border pt-4">
                            <div className="field">
                                <label htmlFor="enquiry-reply">Write a reply<RequiredMark /></label>
                                <Textarea id="enquiry-reply" value={draft} maxLength={2500} rows={4} disabled={sending}
                                    onChange={(event) => setDraft(event.target.value)} />
                            </div>
                            <ErrorBanner message={replyError} />
                            {notice && <p role="status" className="notice">{notice}</p>}
                            <div className="flex flex-wrap gap-2">
                                <Button type="submit" disabled={sending || !draft.trim()}><Mail size={16} aria-hidden="true" />{sending ? "Sending…" : "Send email reply"}</Button>
                                {whatsappHref && (
                                    <Button asChild variant="outline">
                                        <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                                            Open WhatsApp <ExternalLink size={15} aria-hidden="true" />
                                        </a>
                                    </Button>
                                )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {whatsappHref ? "WhatsApp opens in a new tab. Send the draft from WhatsApp Web." : "The guest did not provide a WhatsApp number."}
                            </p>
                        </form>
                    </Card>
                </div>
            )}
        </div>
    );
}
