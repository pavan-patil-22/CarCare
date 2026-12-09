import { parseArgs } from "node:util";
import { getEmailBranding, renderEmail } from "../services/emailLayout.js";
import { sendEmail } from "../services/emailService.js";

const sendTestEmail = async () => {
    let recipient;
    try {
        const { tokens } = parseArgs({
            options: { to: { type: "string" } },
            tokens: true
        });

        if (tokens.length !== 1 || tokens[0].name !== "to" || !tokens[0].value) {
            throw new Error("Missing explicit recipient");
        }

        recipient = tokens[0].value;
    } catch {
        console.error("Usage: node --env-file=.env scripts/sendTestEmail.js --to <email>");
        process.exitCode = 1;
        return;
    }

    let branding;
    try {
        branding = getEmailBranding(process.env);
    } catch {
        console.error("Email branding configuration is invalid. Check APP_NAME and APP_URL.");
        process.exitCode = 1;
        return;
    }

    const message = renderEmail(branding, {
        subject: `${branding.appName} transactional email test`,
        paragraphs: ["This message tests the transactional email configuration."]
    });
    const result = await sendEmail({ recipient, ...message });

    if (result.status === "accepted") {
        console.log("Brevo accepted the test email. Check Transactional > Logs to confirm delivery.");
        if (result.messageId) {
            console.log("Brevo message ID", result.messageId);
        }
        return;
    }

    console.error("Test email result", result.status, result.code, result.providerStatus ?? "");
    process.exitCode = 1;
};

await sendTestEmail();
