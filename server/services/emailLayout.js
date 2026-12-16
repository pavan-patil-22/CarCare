const HTML_ENTITIES = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
};

export const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);

export const readTemplateText = (value, field, maxLength = 150) => {
    if (
        typeof value !== "string" || value.length > maxLength || !value.trim() ||
        /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value)
    ) {
        throw new TypeError(`Invalid email template field: ${field}`);
    }

    return value.trim();
};

export const getEmailBranding = (env) => {
    const appName = readTemplateText(env.APP_NAME, "APP_NAME", 80);
    const appUrl = URL.parse(readTemplateText(env.APP_URL, "APP_URL", 2048));
    const isLocalDevelopment = env.NODE_ENV !== "production" &&
        appUrl?.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(appUrl.hostname);

    if (
        !appUrl || (appUrl.protocol !== "https:" && !isLocalDevelopment) ||
        appUrl.username || appUrl.password || appUrl.search || appUrl.hash
    ) {
        throw new TypeError("Invalid email template field: APP_URL");
    }

    return { appName, appUrl };
};

export const resolveActionUrl = (value, appUrl) => {
    const path = readTemplateText(value, "actionUrl", 2048);
    const base = new URL(appUrl);
    if (!base.pathname.endsWith("/")) {
        base.pathname += "/";
    }

    const actionUrl = URL.parse(path, base);
    if (
        !actionUrl || actionUrl.protocol !== base.protocol || actionUrl.origin !== base.origin ||
        actionUrl.username || actionUrl.password
    ) {
        throw new TypeError("Invalid email template field: actionUrl");
    }

    return actionUrl.href;
};

const renderHeader = (appName) => `
    <tr>
        <td bgcolor="#142640" style="padding:22px 24px;border-bottom:4px solid #2157ad;color:#ffffff;font-size:21px;font-weight:bold">
            ${escapeHtml(appName)}
        </td>
    </tr>`;

const renderFooter = ({ appName, appUrl }) => `
    <tr>
        <td bgcolor="#eef2f7" style="padding:18px 24px;border-top:1px solid #d8e0ea;color:#4b5c72;font-size:13px;line-height:1.5">
            This is an automated message from
            <a href="${escapeHtml(appUrl.href)}" style="color:#2157ad">${escapeHtml(appName)}</a>.
        </td>
    </tr>`;

const renderParagraph = (text) =>
    `<p style="margin:0 0 16px;overflow-wrap:anywhere">${escapeHtml(text)}</p>`;

const renderDetails = (details) => details.length === 0 ? "" : `
    <table width="100%" cellpadding="0" cellspacing="0"
        style="width:100%;margin-bottom:18px;background:#eef2f7;border-collapse:collapse;table-layout:fixed">
        ${details.map(([label, value]) => `
        <tr>
            <th scope="row" width="42%" align="left" style="padding:10px 12px;font-size:15px">
                ${escapeHtml(label)}
            </th>
            <td style="padding:10px 12px;font-size:15px;overflow-wrap:anywhere">${escapeHtml(value)}</td>
        </tr>`).join("")}
    </table>`;

const renderButton = ({ label, url }) => `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:18px">
        <tr>
            <td bgcolor="#2157ad" style="border-radius:8px;mso-padding-alt:12px 18px">
                <a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 18px;color:#ffffff;font-weight:bold;text-decoration:none">
                    ${escapeHtml(label)}
                </a>
            </td>
        </tr>
    </table>`;

export const renderEmail = (branding, {
    subject,
    name,
    paragraphs,
    details = [],
    code,
    action,
    note
}) => {
    const greeting = name === undefined ? "Hello," : `Hello ${readTemplateText(name, "name", 100)},`;

    const htmlContent = `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f6f9">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f6f9">
        <tr>
            <td align="center" style="padding:16px 8px">
                <!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
                    style="width:100%;max-width:600px;border:1px solid #d8e0ea;border-collapse:collapse;font-family:Arial,sans-serif;color:#172337">
                    ${renderHeader(branding.appName)}
                    <tr>
                        <td style="padding:24px;font-size:16px;line-height:1.6">
                            <h1 style="margin:0 0 16px;font-size:24px;line-height:1.2">${escapeHtml(subject)}</h1>
                            ${renderParagraph(greeting)}
                            ${paragraphs.map(renderParagraph).join("")}
                            ${code ? `<p style="margin:0 0 18px;padding:12px;border:1px solid #d8e0ea;border-radius:8px;background:#eef2f7;color:#142640;text-align:center;font:bold 26px/1.4 monospace;letter-spacing:0.12em">${escapeHtml(code)}</p>` : ""}
                            ${renderDetails(details)}
                            ${action ? renderButton(action) : ""}
                            ${note ? renderParagraph(note) : ""}
                        </td>
                    </tr>
                    ${renderFooter(branding)}
                </table>
                <!--[if mso]></td></tr></table><![endif]-->
            </td>
        </tr>
    </table>
</body>
</html>`;

    const textContent = [
        subject,
        greeting,
        ...paragraphs,
        code ? `Verification code: ${code}` : "",
        details.map(([label, value]) => `${label}: ${value}`).join("\n"),
        action ? `${action.label}: ${action.url}` : "",
        note,
        `This is an automated message from ${branding.appName}. ${branding.appUrl.href}`
    ].filter(Boolean).join("\n\n");

    return { subject, htmlContent, textContent };
};
