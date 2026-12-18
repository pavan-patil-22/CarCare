import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { createEmailService } from "../services/emailService.js";

const env = {
    BREVO_API_KEY: "mock-api-key",
    BREVO_SENDER_EMAIL: "service@example.com",
    BREVO_SENDER_NAME: "CarSarthi"
};

const message = {
    recipient: { email: "customer@example.com", name: "Customer" },
    subject: "Service invoice",
    htmlContent: "<p>Your invoice is attached.</p>",
    textContent: "Your invoice is attached."
};

const accept = () => Response.json({ messageId: "<123@relay.example>" }, { status: 201 });

test("sends both formats and base64 attachments to Brevo and reports acceptance", async () => {
    const calls = [];
    const content = Buffer.from("%PDF-test");
    const sendEmail = createEmailService({
        env,
        fetchImpl: async (...args) => {
            calls.push(args);
            return accept();
        }
    });
    const delivery = await sendEmail({
        ...message,
        attachments: [{ name: "invoice.pdf", content }]
    });

    assert.deepEqual(delivery, {
        provider: "brevo",
        status: "accepted",
        code: null,
        providerStatus: 201,
        messageId: "<123@relay.example>"
    });
    assert.equal(calls.length, 1);
    const [[url, request]] = calls;
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.headers["api-key"], env.BREVO_API_KEY);
    assert.equal(request.headers["content-type"], "application/json");
    assert.ok(request.signal instanceof AbortSignal);
    assert.deepEqual(JSON.parse(request.body), {
        sender: { email: "service@example.com", name: "CarSarthi" },
        to: [message.recipient],
        subject: message.subject,
        htmlContent: message.htmlContent,
        textContent: message.textContent,
        attachment: [{ name: "invoice.pdf", content: content.toString("base64") }]
    });
});

test("supports a bare recipient address and an accepted response without a message ID", async () => {
    const sendEmail = createEmailService({
        env,
        fetchImpl: async (url, request) => {
            const payload = JSON.parse(request.body);
            assert.deepEqual(payload.to, [{ email: "customer@example.com" }]);
            assert.equal(payload.attachment, undefined);
            return new Response("unparseable response", { status: 201 });
        }
    });

    const delivery = await sendEmail({ ...message, recipient: "customer@example.com" });
    assert.equal(delivery.status, "accepted");
    assert.equal(delivery.messageId, null);
});

test("rejects invalid inputs without a provider request", async () => {
    let calls = 0;
    const sendEmail = createEmailService({ env, fetchImpl: async () => { calls++; } });
    const file = { name: "invoice.pdf", content: Buffer.from("invoice") };
    const cases = [
        [{ recipient: "Customer <customer@example.com>" }, "INVALID_RECIPIENT"],
        [{ recipient: "customer@example.com\n" }, "INVALID_RECIPIENT"],
        [{ recipient: "customer@-example.com" }, "INVALID_RECIPIENT"],
        [{ recipient: { ...message.recipient, name: "Name\r\nBcc: bad@example.com" } }, "INVALID_RECIPIENT"],
        [{ subject: "Subject\r\nBcc: bad@example.com" }, "INVALID_CONTENT"],
        [{ htmlContent: "" }, "INVALID_CONTENT"],
        [{ textContent: "\0" }, "INVALID_CONTENT"],
        [{ textContent: "€".repeat(400_000) }, "INVALID_CONTENT"],
        [{ attachments: null }, "INVALID_ATTACHMENTS"],
        [{ attachments: [{ ...file, name: "../invoice.pdf" }] }, "INVALID_ATTACHMENTS"],
        [{ attachments: [{ ...file, name: "invoice.exe" }] }, "INVALID_ATTACHMENTS"],
        [{ attachments: [{ ...file, content: "arbitrary file URL" }] }, "INVALID_ATTACHMENTS"],
        [{ attachments: [{ ...file, content: Buffer.alloc(0) }] }, "INVALID_ATTACHMENTS"],
        [{ attachments: Array(11).fill(file) }, "INVALID_ATTACHMENTS"],
        [{ attachments: Array(2).fill({ ...file, content: Buffer.alloc(7_000_000) }) }, "INVALID_ATTACHMENTS"]
    ];

    for (const [overrides, code] of cases) {
        const delivery = await sendEmail({ ...message, ...overrides });
        assert.equal(delivery.status, "invalid_input");
        assert.equal(delivery.code, code);
    }

    assert.equal(calls, 0);
});

test("reports invalid configuration without sending or exposing values", async () => {
    let calls = 0;
    const sendEmail = createEmailService({
        env: { ...env, BREVO_API_KEY: "fake-secret\r\n" },
        fetchImpl: async () => { calls++; }
    });

    assert.deepEqual(await sendEmail(message), {
        provider: "brevo",
        status: "configuration_error",
        code: "INVALID_BREVO_CONFIGURATION",
        providerStatus: null,
        messageId: null
    });
    assert.equal(calls, 0);
});

test("sanitizes provider errors and never retries rejections or ambiguous statuses", async () => {
    const cases = [
        [400, "rejected", "PROVIDER_REJECTED"],
        [401, "rejected", "PROVIDER_AUTHORIZATION_ERROR"],
        [408, "unknown", "UNEXPECTED_PROVIDER_STATUS"],
        [429, "rejected", "PROVIDER_RATE_LIMITED"],
        [503, "unknown", "UNEXPECTED_PROVIDER_STATUS"]
    ];

    for (const [providerStatus, status, code] of cases) {
        let calls = 0;
        const sendEmail = createEmailService({
            env,
            fetchImpl: async () => {
                calls++;
                return Response.json({ message: "mock-api-key + confidential message" }, { status: providerStatus });
            }
        });

        assert.deepEqual(await sendEmail(message), {
            provider: "brevo", status, code, providerStatus, messageId: null
        });
        assert.equal(calls, 1);
    }
});

test("sanitizes transport errors and leaves acceptance unknown", async () => {
    let calls = 0;
    const sendEmail = createEmailService({
        env,
        fetchImpl: async () => {
            calls++;
            throw new Error("mock-api-key + confidential message");
        }
    });

    assert.deepEqual(await sendEmail(message), {
        provider: "brevo",
        status: "unknown",
        code: "TRANSPORT_ERROR",
        providerStatus: null,
        messageId: null
    });
    assert.equal(calls, 1);
});

test("aborts a timed-out request without retrying", async () => {
    let calls = 0;
    let requestSignal;
    const sendEmail = createEmailService({
        env,
        timeoutMs: 10,
        fetchImpl: async (url, { signal }) => {
            calls++;
            requestSignal = signal;
            await delay(250, undefined, { signal });
            return accept();
        }
    });

    const delivery = await sendEmail(message);
    assert.equal(delivery.status, "unknown");
    assert.equal(delivery.code, "REQUEST_TIMEOUT");
    assert.equal(requestSignal.aborted, true);
    assert.equal(calls, 1);
});

test("preserves known acceptance if the response body times out", async () => {
    const sendEmail = createEmailService({
        env,
        timeoutMs: 10,
        fetchImpl: async (url, { signal }) => ({
            status: 201,
            json: () => delay(250, undefined, { signal })
        })
    });

    const delivery = await sendEmail(message);
    assert.equal(delivery.status, "accepted");
    assert.equal(delivery.messageId, null);
});
