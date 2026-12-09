import { expect } from "@playwright/test";
import { AuthSession } from "../../server/models/auth.js";
import User from "../../server/models/User.js";
import { browserEmail, password, test } from "./fixtures.js";

const login = async (page, email, value = password) => {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(value);
    await page.getByRole("button", { name: "Sign in" }).click();
};

for (const role of ["admin", "customer", "inspector", "technician"]) {
    test(`${role} signs in, restores the session and cannot open a different dashboard`, async ({ page, carcare }) => {
        await page.goto(carcare.origin + "/login");
        await login(page, browserEmail(role));
        await expect(page).toHaveURL(carcare.origin + "/" + role);
        await expect(page.getByRole("heading", { name: `Welcome, Test ${role}` })).toBeVisible();
        await page.getByRole("button", { name: "Collapse sidebar" }).click();
        await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
        await expect(page.getByRole("navigation", { name: `${role} dashboard navigation` })
            .getByRole("link", { name: "Dashboard", exact: true })).toBeVisible();
        await page.reload();
        await expect(page.getByRole("heading", { name: `Welcome, Test ${role}` })).toBeVisible();
        await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
        await page.getByRole("button", { name: "Expand sidebar" }).click();
        await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();

        const other = role === "admin" ? "customer" : role === "inspector" ? "technician" : "admin";
        await page.goto(carcare.origin + "/" + other);
        await expect(page.getByRole("heading", { name: "403 · Access denied" })).toBeVisible();
        await expect(page).toHaveURL(carcare.origin + "/unauthorized");
    });
}

test("customer registration, OTP entry, and logout use actual API routes", async ({ page, carcare }) => {
    const email = "new@browser.example.test";
    await page.goto(carcare.origin + "/register");
    await page.getByLabel("Full name").fill("New Customer");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Phone number").fill("+12025550124");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByLabel("I agree to the terms and privacy policy.").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
    const otp = carcare.messages.find((message) => message.recipient === email).textContent.match(/Verification code: (\d{6})/)[1];
    const otpInput = page.getByLabel("Verification code");
    await otpInput.focus();
    await otpInput.pressSequentially(otp);
    await page.getByRole("button", { name: "Verify email" }).click();
    await expect(page).toHaveURL(carcare.origin + "/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await login(page, email);
    await expect(page.getByRole("heading", { name: "Welcome, New Customer" })).toBeVisible();
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(carcare.origin + "/login");
    await page.goto(carcare.origin + "/customer");
    await expect(page).toHaveURL(carcare.origin + "/login");
});

test("password reset uses the emailed fragment and removes it from the browser URL", async ({ page, carcare }) => {
    const email = "recovery@browser.example.test";
    const nextPassword = "Updated test account password!";
    await page.goto(carcare.origin + "/forgot-password");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("If the account is eligible");
    const message = carcare.messages.find((item) => item.recipient === email);
    const url = message.textContent.match(/https?:\/\/\S+\/reset-password#\S+/)[0];
    await page.goto(url);
    await expect(page).toHaveURL(carcare.origin + "/reset-password");
    await page.getByLabel("New password").fill(nextPassword);
    await page.getByLabel("Confirm password").fill(nextPassword);
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page).toHaveURL(carcare.origin + "/login");
    await login(page, email, nextPassword);
    await expect(page.getByRole("heading", { name: "Welcome, Recovery test" })).toBeVisible();
});

test("guest and staff navigation fit a mobile viewport and revoked sessions show the expiry screen", async ({ page, carcare }) => {
    await page.setViewportSize({ width: 375, height: 780 });
    await page.goto(carcare.origin);
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Services" }).click();
    await expect(page.getByRole("heading", { name: "Services", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto(carcare.origin + "/technician");
    await expect(page).toHaveURL(carcare.origin + "/login");
    await login(page, browserEmail("technician"));
    await page.getByRole("button", { name: "Open dashboard menu" }).click();
    await page.getByRole("link", { name: "Assigned Services" }).click();
    await expect(page.getByRole("heading", { name: "Assigned Services" })).toBeVisible();
    await expect(page.getByText("No assigned services yet")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    const user = await User.findOne({ email: browserEmail("technician") });
    await AuthSession.updateMany({ userId: user._id }, { expiresAt: new Date(0) });
    await page.reload();
    await expect(page).toHaveURL(carcare.origin + "/session-expired");
    await expect(page.getByRole("heading", { name: "Session expired" })).toBeVisible();
});
