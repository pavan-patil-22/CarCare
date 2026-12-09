import { Buffer } from "node:buffer";

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const REQUEST_TIMEOUT_MS = 10_000;
// Leave room below Brevo's 20 MB message limit for MIME headers and encoding.
const MAX_ESTIMATED_MESSAGE_BYTES = 18_000_000;
const MAX_BODY_BYTES = 1_000_000;
const MAX_ATTACHMENTS = 10;
const ATTACHMENT_EXTENSIONS = new Set(
    "xlsx xls ods docx docm doc csv pdf txt gif jpg jpeg png tif tiff rtf bmp cgm css shtml html htm zip xml ppt pptx tar ez ics mobi msg pub eps odt mp3 m4a m4v wma ogg flac wav aif aifc aiff mp4 mov avi mkv mpeg mpg wmv pkpass xlsm".split(" ")
);
const EMAIL_LOCAL_PART = /^[a-z\d!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z\d!#$%&'*+/=?^_`{|}~-]+)*$/i;
const EMAIL_DOMAIN = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;

const isEmailAddress = (value) => {
    if (typeof value !== "string" || value.length > 254 || CONTROL_CHARACTERS.test(value)) {
        return false;
    }

    const [local, domain, extra] = value.split("@");

    return extra === undefined && Boolean(domain) &&
        local.length <= 64 && EMAIL_LOCAL_PART.test(local) && EMAIL_DOMAIN.test(domain);
};

const isHeaderText = (value, maxLength) =>
    typeof value === "string" && value.length <= maxLength &&
    value.trim().length > 0 && !CONTROL_CHARACTERS.test(value);

const isBody = (value) =>
    typeof value === "string" && value.length <= MAX_BODY_BYTES &&
    Buffer.byteLength(value) <= MAX_BODY_BYTES &&
    !value.includes("\0") && value.trim().length > 0;

const result = (status, code = null, providerStatus = null, messageId = null) => ({
    provider: "brevo",
    status,
    code,
    providerStatus,
    messageId
});

const getSender = (env) => {
    const { BREVO_API_KEY: apiKey, BREVO_SENDER_EMAIL: email, BREVO_SENDER_NAME: name } = env;

    if (
        typeof apiKey !== "string" || !/^[\x21-\x7e]{1,1024}$/.test(apiKey) || CONTROL_CHARACTERS.test(apiKey) ||
        !isEmailAddress(email) || !isHeaderText(name, 100)
    ) {
        return null;
    }

    return { apiKey, sender: { email, name: name.trim() } };
};

const validateAttachments = (attachments, bodyBytes) => {
    if (!Array.isArray(attachments) || attachments.length > MAX_ATTACHMENTS) {
        return false;
    }

    // Account for body transfer encoding and wrapped base64 attachment content.
    let estimatedBytes = bodyBytes * 3;

    for (const attachment of attachments) {
        const { name, content } = attachment ?? {};
        if (
            !isHeaderText(name, 150) || name !== name.trim() ||
            /[/\\:]/.test(name) || !name.includes(".") ||
            !ATTACHMENT_EXTENSIONS.has(name.split(".").pop().toLowerCase()) ||
            !Buffer.isBuffer(content) || content.length === 0
        ) {
            return false;
        }

        const base64Bytes = 4 * Math.ceil(content.length / 3);
        estimatedBytes += base64Bytes + 2 * Math.ceil(base64Bytes / 76) + 1024;
        if (estimatedBytes > MAX_ESTIMATED_MESSAGE_BYTES) {
            return false;
        }
    }

    return true;
};

const getRejectionCode = (status) => {
    if (status === 401 || status === 403) {
        return "PROVIDER_AUTHORIZATION_ERROR";
    }

    return status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_REJECTED";
};

const readMessageId = async (response) => {
    try {
        const data = await response.json();
        const id = data?.messageId ?? data?.messageIds?.[0];

        return typeof id === "string" && id.length <= 255 &&
            /^[\x21-\x7e]+$/.test(id) && !CONTROL_CHARACTERS.test(id) ? id : null;
    } catch {
        // HTTP 201 already establishes acceptance even if the ID cannot be read.
        return null;
    }
};

export const createEmailService = ({
    env = process.env,
    fetchImpl = globalThis.fetch,
    timeoutMs = REQUEST_TIMEOUT_MS
} = {}) => async (message) => {
    const { recipient, subject, htmlContent, textContent, attachments = [] } = message ?? {};
    const { email, name } = typeof recipient === "string" ? { email: recipient } : recipient ?? {};

    if (!isEmailAddress(email) || (name !== undefined && !isHeaderText(name, 100))) {
        return result("invalid_input", "INVALID_RECIPIENT");
    }

    if (!isHeaderText(subject, 200) || !isBody(htmlContent) || !isBody(textContent)) {
        return result("invalid_input", "INVALID_CONTENT");
    }

    if (!validateAttachments(attachments, Buffer.byteLength(htmlContent) + Buffer.byteLength(textContent))) {
        return result("invalid_input", "INVALID_ATTACHMENTS");
    }

    const configuration = getSender(env);
    if (!configuration) {
        return result("configuration_error", "INVALID_BREVO_CONFIGURATION");
    }

    const payload = {
        sender: configuration.sender,
        to: [name === undefined ? { email } : { email, name: name.trim() }],
        subject: subject.trim(),
        htmlContent,
        textContent
    };

    if (attachments.length > 0) {
        payload.attachment = attachments.map(({ name, content }) => ({
            name,
            content: content.toString("base64")
        }));
    }

    const signal = AbortSignal.timeout(timeoutMs);
    let response;

    try {
        response = await fetchImpl(BREVO_URL, {
            method: "POST",
            redirect: "error",
            headers: {
                accept: "application/json",
                "content-type": "application/json",
                "api-key": configuration.apiKey
            },
            body: JSON.stringify(payload),
            signal
        });
    } catch {
        return result("unknown", signal.aborted ? "REQUEST_TIMEOUT" : "TRANSPORT_ERROR");
    }

    if (response.status === 201) {
        const messageId = await readMessageId(response);
        return result("accepted", null, response.status, messageId);
    }

    // Do not read provider error bodies, which can echo confidential inputs.
    await response.body?.cancel().catch(() => {});
    if (response.status >= 400 && response.status < 500 && response.status !== 408) {
        return result("rejected", getRejectionCode(response.status), response.status);
    }

    return result("unknown", "UNEXPECTED_PROVIDER_STATUS", response.status);
};

export const sendEmail = createEmailService();
