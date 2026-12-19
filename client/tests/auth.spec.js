import { expect } from "@playwright/test";
import { AuthSession } from "../../server/models/auth.js";
import User from "../../server/models/User.js";
import { browserEmail, dismissSuccess, password, test } from "./fixtures.js";

const login = async (page, email, value = password) => {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(value);
    await page.getByRole("button", { name: "Sign in" }).click();
};

for (const role of ["admin", "customer", "inspector", "technician"]) {
    test(`${role} signs in, restores the session and cannot open a different dashboard`, async ({ page, carSarthi }) => {
        const roleRequests = [];
        page.on("request", (request) => {
            const path = new URL(request.url()).pathname;
            if (path.startsWith("/api/dashboard/")) roleRequests.push(path);
        });
        await page.goto(carSarthi.origin + "/login");
        await login(page, browserEmail(role));
        await expect(page).toHaveURL(carSarthi.origin + "/" + role);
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
        await page.goto(carSarthi.origin + "/" + other);
        await expect(page.getByRole("heading", { name: "403 · Access denied" })).toBeVisible();
        await expect(page).toHaveURL(carSarthi.origin + "/unauthorized");
        expect(roleRequests).toEqual([]);
    });
}

test("customer registration, OTP entry, and logout use actual API routes", async ({ page, carSarthi }) => {
    const email = "new@browser.example.test";
    await page.goto(carSarthi.origin + "/register");
    await page.getByLabel("Full name").fill("New Customer");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Phone number").fill("+12025550124");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByLabel("I agree to the terms and privacy policy.").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
    const otp = carSarthi.messages.find((message) => message.recipient === email).textContent.match(/Verification code: (\d{6})/)[1];
    const otpInput = page.getByLabel("Verification code");
    await otpInput.focus();
    await otpInput.pressSequentially(otp);
    await page.getByRole("button", { name: "Verify email" }).click();
    await expect(page).toHaveURL(carSarthi.origin + "/login");
    await dismissSuccess(page);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await login(page, email);
    await expect(page.getByRole("heading", { name: "Welcome, New Customer" })).toBeVisible();
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(carSarthi.origin + "/login");
    await page.goto(carSarthi.origin + "/customer");
    await expect(page).toHaveURL(carSarthi.origin + "/login");
});

test("password reset uses the emailed fragment and removes it from the browser URL", async ({ page, carSarthi }) => {
    const email = "recovery@browser.example.test";
    const nextPassword = "Updated test account password!";
    await page.goto(carSarthi.origin + "/forgot-password");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("If the account is eligible");
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to login" })).toHaveAttribute("href", "/login");
    const message = carSarthi.messages.find((item) => item.recipient === email);
    const url = message.textContent.match(/https?:\/\/\S+\/reset-password#\S+/)[0];
    await page.goto(url);
    await expect(page).toHaveURL(carSarthi.origin + "/reset-password");
    await page.getByLabel("New password").fill(nextPassword);
    await page.getByLabel("Confirm password").fill(nextPassword);
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page).toHaveURL(carSarthi.origin + "/login");
    await dismissSuccess(page);
    await login(page, email, nextPassword);
    await expect(page.getByRole("heading", { name: "Welcome, Recovery test" })).toBeVisible();
});

test("guest and staff navigation fit a mobile viewport and revoked sessions show the expiry screen", async ({ page, carSarthi }) => {
    await page.setViewportSize({ width: 375, height: 780 });
    await page.goto(carSarthi.origin);
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Services" }).click();
    await expect(page.getByRole("heading", { name: "Services", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto(carSarthi.origin + "/technician");
    await expect(page).toHaveURL(carSarthi.origin + "/login");
    await login(page, browserEmail("technician"));
    await page.getByRole("button", { name: "Open dashboard menu" }).click();
    await page.getByRole("link", { name: "Assigned Services" }).click();
    await expect(page.getByRole("heading", { name: "Assigned Services" })).toBeVisible();
    await expect(page.getByText("No assigned services yet")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    const user = await User.findOne({ email: browserEmail("technician") });
    await AuthSession.updateMany({ userId: user._id }, { expiresAt: new Date(0) });
    await page.reload();
    await expect(page).toHaveURL(carSarthi.origin + "/session-expired");
    await expect(page.getByRole("heading", { name: "Session expired" })).toBeVisible();
});

test("mobile account forms keep labels, errors and password controls usable", async ({ page, carSarthi }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(carSarthi.origin + "/login");
    const main = page.getByRole("main");
    await main.getByRole("button", { name: "Sign in" }).click();
    await expect(main.getByLabel("Email address")).toHaveAccessibleDescription("Enter a valid email address.");
    await expect(main.getByLabel("Password", { exact: true })).toHaveAccessibleDescription("Enter your password.");
    await main.getByRole("link", { name: "Create account" }).click();
    const confirmation = main.getByLabel("Confirm password", { exact: true });
    await confirmation.fill("test value");
    await main.getByRole("button", { name: "Show password confirmation" }).click();
    await expect(confirmation).toHaveAttribute("type", "text");
    await expect(main.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
    await main.getByRole("button", { name: "Hide password confirmation" }).click();
    await expect(confirmation).toHaveAttribute("type", "password");
    await main.getByRole("button", { name: "Create account" }).click();
    await expect(main.getByRole("checkbox")).toHaveAccessibleDescription("Agree to the terms and privacy policy to continue.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
