import { ROLES, STAFF_ROLES } from "../middleware/role.js";
import { getEmailBranding, readTemplateText, renderEmail, resolveActionUrl } from "./emailLayout.js";

const staffRoleLabel = (role) => {
    if (!STAFF_ROLES.includes(role)) {
        throw new TypeError("Invalid email template field: role");
    }

    return role === ROLES.INSPECTOR ? "inspector" : "technician";
};

const bookingDetails = (bookingReference) => [
    ["Booking reference", readTemplateText(bookingReference, "bookingReference")]
];

export const createEmailTemplates = (env = process.env) => {
    const branding = getEmailBranding(env);
    const render = (content) => renderEmail(branding, content);
    const button = (label, value) => ({ label, url: resolveActionUrl(value, branding.appUrl) });

    return {
        enquiryReply({ name, subject, message }) {
            return render({
                subject: `Re: ${readTemplateText(subject, "subject", 120)}`,
                name,
                paragraphs: message.split(/\r?\n/).filter((line) => line.trim())
            });
        },

        verificationOtp({ name, otp, expiresInMinutes }) {
            if (typeof otp !== "string" || !/^[a-z\d]{4,12}$/i.test(otp) || otp !== otp.trim()) {
                throw new TypeError("Invalid email template field: otp");
            }

            if (!Number.isSafeInteger(expiresInMinutes) || expiresInMinutes < 1) {
                throw new TypeError("Invalid email template field: expiresInMinutes");
            }

            return render({
                subject: "Verify your email address",
                name,
                paragraphs: [`Enter this code in ${branding.appName} to verify your email address.`],
                code: otp,
                note: `This code expires in ${expiresInMinutes} ${expiresInMinutes === 1 ? "minute" : "minutes"}. Keep it private. If you didn’t request it, you can ignore this email.`
            });
        },

        welcome({ name } = {}) {
            return render({
                subject: `Welcome to ${branding.appName}`,
                name,
                paragraphs: ["Your account is ready. Explore available doorstep vehicle service packages when you’re ready to book."],
                action: button(`Visit ${branding.appName}`, branding.appUrl.href)
            });
        },

        passwordReset({ name, actionUrl }) {
            return render({
                subject: "Reset your password",
                name,
                paragraphs: [`We received a request to reset the password for your ${branding.appName} account.`],
                action: button("Reset password", actionUrl),
                note: "If you didn’t request a reset, you can ignore this email."
            });
        },

        passwordChangeConfirmation({ name } = {}) {
            return render({
                subject: "Your password was changed",
                name,
                paragraphs: [`The password for your ${branding.appName} account was changed.`],
                note: "If you didn’t make this change, contact support promptly."
            });
        },

        staffInvitation({ name, role, actionUrl }) {
            const label = staffRoleLabel(role);
            return render({
                subject: `${branding.appName} ${label} invitation`,
                name,
                paragraphs: [`You’ve been invited to join ${branding.appName} as a vehicle ${label}. Open the link below to set your password and activate your account.`],
                action: button("Review invitation", actionUrl),
                note: "This invitation expires in 72 hours and is single-use. Keep the link private."
            });
        },

        emailChangeVerification({ name, newEmail, actionUrl }) {
            return render({
                subject: "Confirm your new email address",
                name,
                paragraphs: [`We received a request to change your ${branding.appName} email address to ${readTemplateText(newEmail, "newEmail", 254)}.`],
                action: button("Confirm new email", actionUrl),
                note: "This confirmation link expires in 30 minutes. If you didn’t request this change, secure your account immediately."
            });
        },

        emailChangeNotice({ name, newEmail, stage }) {
            const isCompleted = stage === "completed";
            return render({
                subject: isCompleted ? "Your email address was changed" : "Email change requested",
                name,
                paragraphs: [
                    isCompleted
                        ? `The email address on your ${branding.appName} account was updated to ${readTemplateText(newEmail, "newEmail", 254)}.`
                        : `A request was made to change the email address on your ${branding.appName} account to ${readTemplateText(newEmail, "newEmail", 254)}.`
                ],
                note: "If you did not authorize this change, revoke your active sessions and update your password immediately."
            });
        },

        mfaSecurityNotice({ name, actionText }) {
            return render({
                subject: `Security alert: ${readTemplateText(actionText, "actionText", 80)}`,
                name,
                paragraphs: [`A multi-factor authentication change occurred on your ${branding.appName} administrator account: ${readTemplateText(actionText, "actionText", 120)}.`],
                note: "If you did not perform this action, revoke all sessions and rotate your password immediately."
            });
        },

        bookingConfirmation({ name, bookingReference, packageName, actionUrl }) {
            return render({
                subject: "Your service request is confirmed",
                name,
                paragraphs: ["We’ve received your service request. We’ll update your booking when an inspector is assigned."],
                details: [...bookingDetails(bookingReference), ["Service package", readTemplateText(packageName, "packageName")]],
                action: button("View booking", actionUrl)
            });
        },

        assignmentNotification({ name, role, bookingReference, actionUrl }) {
            const label = staffRoleLabel(role);
            return render({
                subject: `New ${label} assignment request`,
                name,
                paragraphs: ["A service request is available. Open the assignment to review the details and respond."],
                details: bookingDetails(bookingReference),
                action: button("Review assignment", actionUrl)
            });
        },

        inspectionReportNotification({ name, bookingReference, actionUrl }) {
            return render({
                subject: "Your inspection report is ready",
                name,
                paragraphs: ["Your inspector has submitted the vehicle inspection report. Open your booking to review the findings and recommendations."],
                details: bookingDetails(bookingReference),
                action: button("View inspection report", actionUrl)
            });
        },

        quotationApprovalRequest({ name, bookingReference, actionUrl }) {
            return render({
                subject: "Review your service quotation",
                name,
                paragraphs: ["Your service quotation is ready. Review the proposed work and estimated costs to decide whether to approve it."],
                details: bookingDetails(bookingReference),
                action: button("Review quotation", actionUrl)
            });
        },

        serviceCompletion({ name, bookingReference, actionUrl }) {
            return render({
                subject: "Your vehicle service is complete",
                name,
                paragraphs: ["Your technician has completed the approved work. Open your booking to review the service summary and payment details."],
                details: bookingDetails(bookingReference),
                action: button("View completed service", actionUrl)
            });
        },

        paymentConfirmation({ name, bookingReference, actionUrl }) {
            return render({
                subject: "Your payment is confirmed",
                name,
                paragraphs: ["We’ve verified your payment for the vehicle service. Thank you for choosing us."],
                details: bookingDetails(bookingReference),
                action: button("View payment details", actionUrl)
            });
        },

        invoiceDelivery({ name, bookingReference, invoiceNumber }) {
            return render({
                subject: "Your service invoice is attached",
                name,
                paragraphs: ["Your invoice for the completed vehicle service is attached. Keep it for your records."],
                details: [...bookingDetails(bookingReference), ["Invoice number", readTemplateText(invoiceNumber, "invoiceNumber")]]
            });
        }
    };
};
