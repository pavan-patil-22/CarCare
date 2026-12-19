import { expect } from "@playwright/test";
import { test } from "./fixtures.js";

test("guest navigation stays accessible across viewport sizes and service stages support the keyboard", async ({ page, carSarthi }) => {
    await page.goto(carSarthi.origin);
    const desktop = page.getByRole("navigation", { name: "Main navigation" });
    await expect(desktop.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
    const photo = page.getByRole("img", { name: /reviewing an inspection report on a tablet/ });
    await expect.poll(() => photo.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);

    const header = page.locator("#site-header");
    await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect.poll(async () => (await header.boundingBox()).y).toBe(0);
    await page.getByRole("link", { name: "Back to top" }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

    await desktop.getByRole("link", { name: "How It Works" }).click();
    const first = page.getByRole("tab", { name: "Book an Inspection" });
    await first.focus();
    await page.keyboard.press("ArrowDown");
    const second = page.getByRole("tab", { name: "Doorstep Vehicle Inspection" });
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
    await page.locator("#site-header").getByRole("link", { name: "Sign In", exact: true }).click();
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

test("hero and booking links fit every supported viewport with reduced motion", async ({ page, carSarthi }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(carSarthi.origin);
    const booking = page.getByRole("link", { name: "Book Inspection" });
    const packages = page.getByRole("link", { name: "Explore Packages" });
    await expect(booking).toHaveAttribute("href", "/customer/book-service");
    await expect(packages).toHaveAttribute("href", "/#services");
    await expect(page.locator("#hero-title path").first()).toHaveCSS("animation-name", "none");
    await page.evaluate(() => document.fonts.ready);

    for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(booking).toBeInViewport({ ratio: 1 });
        await expect(packages).toBeInViewport({ ratio: 1 });
        expect((await booking.boundingBox()).height).toBeGreaterThanOrEqual(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await packages.click();
    await expect(page.locator("#home-packages")).toBeInViewport();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home" }).click();
    await booking.click();
    await expect(page).toHaveURL(carSarthi.origin + "/login");
});
