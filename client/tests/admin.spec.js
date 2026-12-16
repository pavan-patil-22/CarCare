import { expect } from "@playwright/test";
import { browserEmail, password, test } from "./fixtures.js";

const login = async (page, email, value = password) => {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(value);
    await page.getByRole("button", { name: "Sign in" }).click();
};

test("admin manages categories, packages, staff invitation onboarding, and settings", async ({ page, browser, carcare }) => {
    await page.goto(carcare.origin + "/login");
    await login(page, browserEmail("admin"));
    await expect(page).toHaveURL(carcare.origin + "/admin");
    await expect(page.getByRole("heading", { name: "Welcome, Test admin" })).toBeVisible();
    await expect(page.getByText("Modules Pending Implementation")).toBeVisible();

    // Create category and service package
    await page.getByRole("link", { name: "Service Packages", exact: true }).first().click();
    await expect(page).toHaveURL(carcare.origin + "/admin/service-packages");
    await page.getByRole("button", { name: "Add Category" }).click();
    await page.getByLabel("Category name").fill("Periodic Maintenance");
    await page.getByRole("button", { name: "Save category" }).click();
    await expect(page.getByText("Service category created.")).toBeVisible();

    await page.getByRole("button", { name: "Add Package" }).click();
    await page.getByLabel("Package name").fill("Standard Doorstep Service");
    await page.getByLabel("Detailed description").fill("Oil change, filter check, and 30-point vehicle inspection at your doorstep.");
    await page.getByRole("button", { name: "Save package" }).click();
    await expect(page.getByText("Standard Doorstep Service")).toBeVisible();

    // Invite inspector via UI and complete onboarding in a fresh incognito-like context page
    await page.getByRole("link", { name: "Inspectors", exact: true }).first().click();
    await expect(page).toHaveURL(carcare.origin + "/admin/inspectors");
    await page.getByRole("button", { name: "Invite Inspector" }).click();
    const invitedEmail = "invited.inspector@browser.example.test";
    await page.getByLabel("Full name").fill("Invited Inspector");
    await page.getByLabel("Email address").fill(invitedEmail);
    await page.getByLabel("Phone number").fill("+919876543210");
    await page.getByLabel("Assigned service areas").fill("Bengaluru South");
    await page.getByRole("button", { name: "Send Inspector Invitation" }).click();
    await expect(page.getByText("Invited Inspector")).toBeVisible();

    const inviteMail = carcare.messages.find((m) => m.recipient === invitedEmail);
    const inviteUrl = inviteMail.textContent.match(/https?:\/\/\S+\/accept-invitation#\S+/)[0];

    const staffContext = await browser.newContext();
    await staffContext.route("**/*", (route) => {
        const origin = new URL(route.request().url()).origin;
        return origin === carcare.origin ? route.continue() : route.abort();
    });
    const staffPage = await staffContext.newPage();
    await staffPage.goto(inviteUrl);
    await expect(staffPage.getByRole("heading", { name: "Complete your staff account" })).toBeVisible();
    const staffPassword = "NewInspectorPassword!2026";
    await staffPage.getByLabel("Create password").fill(staffPassword);
    await staffPage.getByLabel("Confirm password").fill(staffPassword);
    await staffPage.getByRole("button", { name: "Activate account" }).click();
    await expect(staffPage).toHaveURL(carcare.origin + "/login");
    await login(staffPage, invitedEmail, staffPassword);
    await expect(staffPage).toHaveURL(carcare.origin + "/inspector");
    await expect(staffPage.getByRole("heading", { name: "Welcome, Invited Inspector" })).toBeVisible();
    await staffContext.close();

    // Manage Parts & Prices catalog and verify package builder computes total while letting admin override final price
    await page.getByRole("link", { name: "Parts & Prices", exact: true }).first().click();
    await expect(page).toHaveURL(carcare.origin + "/admin/parts");
    await page.getByRole("button", { name: /Add Part \/ Service/ }).click();
    await page.getByLabel("Item name").fill("Synthetic Engine Oil");
    await page.getByLabel("Price per unit").fill("2400");
    await page.getByRole("button", { name: "Save item" }).click();
    await expect(page.getByText("Catalog item added.")).toBeVisible();

    await page.getByRole("link", { name: "Service Packages", exact: true }).first().click();
    await page.getByRole("button", { name: "Add Package" }).click();
    await page.getByLabel("Package name").fill("Oil Care Package");
    await page.getByLabel("Detailed description").fill("Includes synthetic engine oil selected directly from parts catalog.");
    await page.getByLabel(/Synthetic Engine Oil/).check();
    await expect(page.getByLabel("Base price")).toHaveValue("2400");
    await page.getByLabel("Base price").fill("2199");
    await page.getByRole("button", { name: "Save package" }).click();
    await expect(page.getByText("Oil Care Package")).toBeVisible();
    await page.getByRole("link", { name: "Parts & Prices", exact: true }).first().click();
    await expect(page.getByText(/2,400\.00/)).toBeVisible();

    // Admin settings & sessions check
    await page.getByRole("link", { name: "Settings", exact: true }).first().click();
    await expect(page).toHaveURL(carcare.origin + "/admin/settings");
    await expect(page.getByRole("heading", { name: "Administrator Profile" })).toBeVisible();
    await page.getByRole("button", { name: /Sessions/ }).click();
    await expect(page.getByText("Current session")).toBeVisible();
});
