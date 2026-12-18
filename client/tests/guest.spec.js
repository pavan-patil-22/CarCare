import { expect } from "@playwright/test";
import { test } from "./fixtures.js";

test("guest navigation stays accessible across viewport sizes and service stages support the keyboard", async ({ page, carSarthi }) => {
    await page.goto(carSarthi.origin);
    const desktop = page.getByRole("navigation", { name: "Main navigation" });
    await expect(desktop.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
    const photo = page.getByRole("img", { name: /vehicle inspector checking a car/ });
    await expect.poll(() => photo.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);

    const header = page.locator("#site-header");
    await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect.poll(async () => (await header.boundingBox()).y).toBe(0);
    await page.getByRole("link", { name: "Back to top" }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

    await desktop.getByRole("link", { name: "How It Works" }).click();
    const first = page.getByRole("tab", { name: "Book an inspection" });
    await first.focus();
    await page.keyboard.press("ArrowDown");
    const second = page.getByRole("tab", { name: "Meet your inspector" });
    await expect(second).toBeFocused();
    await expect(second).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText("Inspector profile after assignment");

    // Verify all 6 continuous landing sections appear in order on a single page
    const sectionOrder = await page.locator("#home, #services, #about, #how-it-works, #contact, #faq")
        .evaluateAll((els) => els.map((el) => el.id));
    expect(sectionOrder).toEqual(["home", "services", "about", "how-it-works", "contact", "faq"]);
    await desktop.getByRole("link", { name: "Contact Us" }).click();
    await expect(page.getByTitle(/CarSarthi location map/i)).toBeVisible();

    await page.setViewportSize({ width: 320, height: 780 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const menu = page.getByRole("button", { name: "Open menu" });
    await menu.click();
    const drawer = page.getByRole("dialog", { name: "CarSarthi menu" });
    await expect(drawer).toHaveCSS("animation-name", "none");
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(menu).toBeFocused();
    await menu.click();
    await drawer.getByRole("link", { name: "FAQ", exact: true }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Frequently Asked Questions" })).toBeVisible();
    await page.getByText("Why are there two visits?", { exact: true }).click();
    await expect(page.getByText(/The first visit covers inspection and a quotation/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    // Verify split-screen Login & Register keep the exact home navbar and SVGs across mobile and desktop
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator("#site-header").getByRole("link", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL(carSarthi.origin + "/login");
    await expect(desktop.getByRole("link", { name: "Services", exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "CarSarthi doorstep service illustration" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    const loginSection = page.locator("#main-content > section");
    const loginBox = await loginSection.boundingBox();
    expect(loginBox.width).toBeGreaterThanOrEqual(1260);
    expect(loginBox.height).toBeGreaterThanOrEqual(700);

    await page.locator("#site-header").getByRole("link", { name: "Register", exact: true }).click();
    await expect(page).toHaveURL(carSarthi.origin + "/register");
    await expect(desktop.getByRole("link", { name: "Home", exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "Customer registration and vehicle setup illustration" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Create a customer account" })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 780 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
