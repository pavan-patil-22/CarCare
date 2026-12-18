import test from "node:test";
import assert from "node:assert/strict";
import { createEmailTemplates } from "../services/emailTemplates.js";

const env = { APP_NAME: "CarSarthi", APP_URL: "https://carsarthi.example" };
const templates = createEmailTemplates(env);
const booking = {
    name: "Sam",
    bookingReference: "BOOK-123",
    actionUrl: "/bookings/BOOK-123"
};

test("renders branded HTML and plain text for each transactional event", () => {
    const cases = [
        [templates.verificationOtp({ otp: "012345", expiresInMinutes: 5 }), "012345"],
        [templates.welcome(), "Welcome to CarSarthi"],
        [templates.passwordReset({ actionUrl: "/reset?token=example" }), "Reset password"],
        [templates.passwordChangeConfirmation(), "The password for your CarSarthi account was changed."],
        [templates.staffInvitation({ role: "inspector", actionUrl: "/invite" }), "CarSarthi inspector invitation"],
        [templates.staffInvitation({ role: "technician", actionUrl: "/invite" }), "CarSarthi technician invitation"],
        [templates.bookingConfirmation({ ...booking, packageName: "Standard Service" }), "Standard Service"],
        [templates.assignmentNotification({ ...booking, role: "inspector" }), "New inspector assignment request"],
        [templates.assignmentNotification({ ...booking, role: "technician" }), "New technician assignment request"],
        [templates.inspectionReportNotification(booking), "View inspection report"],
        [templates.quotationApprovalRequest(booking), "Review quotation"],
        [templates.serviceCompletion(booking), "View completed service"],
        [templates.paymentConfirmation(booking), "View payment details"],
        [templates.invoiceDelivery({ ...booking, invoiceNumber: "INV-123" }), "INV-123"]
    ];

    for (const [message, expected] of cases) {
        assert.ok(message.subject);
        assert.ok(message.htmlContent.includes(expected));
        assert.ok(message.textContent.includes(expected));
        assert.match(message.htmlContent, /name="viewport"/);
        assert.ok(message.htmlContent.includes("This is an automated message from"));
        assert.ok(message.textContent.includes("This is an automated message from CarSarthi"));
    }
});

test("escapes branding, names, booking details and action URL attributes", () => {
    const custom = createEmailTemplates({ ...env, APP_NAME: 'CarSarthi "R&D"' });
    const message = custom.bookingConfirmation({
        ...booking,
        name: '<img src=x onerror="bad()">',
        packageName: "<b>Service & Wash</b>",
        actionUrl: "/bookings/BOOK-123?x=a&y=b"
    });

    assert.ok(message.htmlContent.includes("CarSarthi &quot;R&amp;D&quot;"));
    assert.ok(message.htmlContent.includes("&lt;img src=x onerror=&quot;bad()&quot;&gt;"));
    assert.ok(message.htmlContent.includes("&lt;b&gt;Service &amp; Wash&lt;/b&gt;"));
    assert.ok(message.htmlContent.includes('href="https://carsarthi.example/bookings/BOOK-123?x=a&amp;y=b"'));
    assert.ok(!message.htmlContent.includes("<img"));
    assert.ok(message.textContent.includes("https://carsarthi.example/bookings/BOOK-123?x=a&y=b"));
});

test("requires action links on the configured application origin", () => {
    for (const actionUrl of [
        "javascript:alert(1)", "//external.example", "https://carsarthi.example.evil.example",
        "https://user:pass@carsarthi.example/reset", "blob:https://carsarthi.example/a"
    ]) {
        assert.throws(() => templates.passwordReset({ actionUrl }), /^TypeError: Invalid email template field: actionUrl$/);
    }

    const custom = createEmailTemplates({ ...env, APP_URL: "https://carsarthi.example/app" });
    const message = custom.passwordReset({ actionUrl: "reset?token=example" });
    assert.ok(message.textContent.includes("https://carsarthi.example/app/reset?token=example"));
});

test("validates branding, staff roles and verification codes with static errors", () => {
    assert.throws(
        () => createEmailTemplates({ ...env, APP_URL: "http://localhost:3000", NODE_ENV: "production" }),
        /Invalid email template field: APP_URL/
    );
    assert.doesNotThrow(() => createEmailTemplates({ ...env, APP_URL: "http://localhost:3000" }));
    assert.throws(
        () => templates.staffInvitation({ role: "customer", actionUrl: "/invite" }),
        /Invalid email template field: role/
    );
    assert.throws(() => templates.verificationOtp({ otp: 123456, expiresInMinutes: 5 }), /Invalid email template field: otp/);
    assert.throws(() => templates.verificationOtp({ otp: "123456", expiresInMinutes: 0 }), /Invalid email template field: expiresInMinutes/);
});
