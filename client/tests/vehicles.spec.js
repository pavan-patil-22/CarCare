import { expect } from "@playwright/test";
import { browserEmail, dismissSuccess, password, test } from "./fixtures.js";

const login = async (page, email, value = password) => {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(value);
    await page.getByRole("button", { name: "Sign in" }).click();
};

test("guests browse listed cars, customers request unlisted cars and manage their garage", async ({ page, browser, carSarthi }) => {
    test.setTimeout(90_000);
    // 1. Admin creates category, service package, company, and car model
    await page.goto(carSarthi.origin + "/login");
    await login(page, browserEmail("admin"));
    await expect(page).toHaveURL(carSarthi.origin + "/admin");

    await page.getByRole("link", { name: "Service Packages", exact: true }).first().click();
    await page.getByRole("button", { name: "Add Category" }).click();
    await page.getByLabel("Category name").fill("AC & Cooling");
    await page.getByRole("button", { name: "Save category" }).click();
    await expect(page.getByText("Service category created.")).toBeVisible();
    await dismissSuccess(page);

    await page.getByRole("button", { name: "Add Package" }).click();
    await page.getByLabel("Package name").fill("Doorstep AC Gas Refill");
    await page.getByLabel("Detailed description").fill("Complete AC inspection, leak test, and refrigerant top-up at your location.");
    await page.getByRole("button", { name: "Save package" }).click();
    await dismissSuccess(page);
    await expect(page.getByText("Doorstep AC Gas Refill")).toBeVisible();

    await page.getByRole("link", { name: "Car Catalog", exact: true }).first().click();
    await page.getByRole("button", { name: "Add Company" }).click();
    await page.getByLabel("Company name").fill("Hyundai");
    await page.getByRole("button", { name: "Save company" }).click();
    await dismissSuccess(page);
    await expect(page.getByText("Hyundai")).toBeVisible();

    await page.getByRole("button", { name: "Add Car Model" }).click();
    await page.getByLabel("Car company").selectOption({ label: "Hyundai" });
    await page.getByLabel("Car model name").fill("Creta");
    await page.getByRole("button", { name: "Save car model" }).click();
    await dismissSuccess(page);
    await expect(page.getByText("Creta")).toBeVisible();

    // 2. Guests browse listed cars on Home and Services
    const guestContext = await browser.newContext();
    await guestContext.route("**/*", (route) => {
        const origin = new URL(route.request().url()).origin;
        return origin === carSarthi.origin ? route.continue() : route.abort();
    });
    const guestPage = await guestContext.newPage();
    await guestPage.goto(carSarthi.origin + "/");
    await expect(guestPage.getByText("Doorstep AC Gas Refill")).toBeVisible();
    await expect(guestPage.getByText("How CarSarthi Works")).toBeVisible();
    const brand = guestPage.getByRole("button", { name: "Hyundai", exact: true });
    const model = guestPage.getByRole("button", { name: /Creta/ });
    const picker = guestPage.locator(".vehicle-chooser");
    await picker.scrollIntoViewIfNeeded();
    const rowTop = (option) => option.evaluate((element) =>
        element.parentElement.getBoundingClientRect().top - element.closest(".vehicle-chooser").getBoundingClientRect().top
    );
    await guestPage.evaluate(() => document.fonts.ready);
    const brandTop = await rowTop(brand);
    await brand.press("Enter");
    await expect(model).toBeVisible();
    await expect(brand).toHaveCount(0);
    expect(Math.abs(await rowTop(model) - brandTop)).toBeLessThan(2);
    const back = guestPage.getByRole("button", { name: "All brands" });
    await expect(back).toBeFocused();
    await back.press("Enter");
    await expect(brand).toBeFocused();
    await expect(model).toHaveCount(0);
    await guestPage.getByRole("tab", { name: "Review and Approve Quotation" }).click();
    await expect(guestPage.getByText("Quote includes package, parts and labour")).toBeVisible();
    await guestPage.goto(carSarthi.origin + "/services");
    await expect(guestPage.getByText("Doorstep AC Gas Refill")).toBeVisible();
    await guestPage.getByRole("button", { name: "Hyundai" }).click();
    await expect(guestPage.getByRole("button", { name: /Creta/ })).toBeVisible();
    await expect(guestPage.getByRole("button", { name: /Other Company|Other \/ Not Listed/ })).toHaveCount(0);
    await guestPage.getByRole("button", { name: /Creta/ }).click();
    await expect(guestPage.getByText(/Showing packages compatible with Creta/)).toBeVisible();
    await guestPage.getByRole("searchbox", { name: "Search packages" }).fill("no matching service");
    await expect(guestPage.getByText("No matching packages")).toBeVisible();
    await guestPage.getByRole("button", { name: "Clear filters" }).click();
    await expect(brand).toBeVisible();
    await expect(model).toHaveCount(0);
    await guestPage.getByRole("button", { name: "View package" }).first().click();
    const preview = guestPage.getByRole("dialog", { name: "Doorstep AC Gas Refill" });
    await expect(preview.getByText(/Complete AC inspection, leak test/)).toBeVisible();
    await expect(preview.getByRole("link", { name: "Create account to book" })).toHaveAttribute("href", "/register");
    await guestPage.keyboard.press("Escape");
    await expect(guestPage.getByRole("button", { name: "View package" }).first()).toBeFocused();
    await guestContext.close();

    // 3. A customer requests a missing model from My Vehicles
    const custContext = await browser.newContext();
    await custContext.route("**/*", (route) => {
        const origin = new URL(route.request().url()).origin;
        return origin === carSarthi.origin ? route.continue() : route.abort();
    });
    const custPage = await custContext.newPage();
    await custPage.goto(carSarthi.origin + "/login");
    await login(custPage, browserEmail("customer"));
    await expect(custPage.getByRole("link", { name: "My Vehicles" })).toHaveCount(0);
    await custPage.getByRole("link", { name: "Book Service" }).click();
    await expect(custPage).toHaveURL(carSarthi.origin + "/customer/book-service");
    await expect(custPage.getByRole("heading", { name: "My Cars" })).toBeVisible();

    await custPage.getByRole("button", { name: /Add Vehicle/ }).click();
    await custPage.getByRole("button", { name: "Other / Car not listed" }).click();
    await custPage.getByLabel("Car company").fill("Hyundai");
    await custPage.getByLabel("Car model name").fill("Alcazar");
    await custPage.getByLabel("Registration number").fill("MH12AB1001");
    await custPage.getByRole("button", { name: "Save vehicle" }).click();
    await dismissSuccess(custPage);
    await expect(custPage.getByText("MH12AB1001").first()).toBeVisible();

    await page.getByRole("button", { name: /New Car Requests/ }).click();
    await expect(page.getByText(/New car name: Hyundai Alcazar/)).toBeVisible();
    await page.getByRole("button", { name: /Accept & Add Car/ }).click();
    await page.getByRole("button", { name: "Approve & Add Car" }).click();
    await expect(page.getByText(/Hyundai Alcazar added/)).toBeVisible();

    // 4. Customer adds a second vehicle
    await custPage.getByRole("button", { name: /Add Vehicle/ }).click();
    const secondVehDialog = custPage.getByRole("dialog", { name: "Add Vehicle" });
    await secondVehDialog.getByRole("button", { name: "Hyundai" }).click();
    await secondVehDialog.getByRole("button", { name: /Creta/ }).click();
    await secondVehDialog.getByLabel("Registration number").fill("MH12CD2002");
    await secondVehDialog.getByLabel("Ownership").selectOption("family");
    await secondVehDialog.getByRole("button", { name: "Save vehicle" }).click();
    await dismissSuccess(custPage);
    await expect(custPage.getByText("MH12CD2002").first()).toBeVisible();
    await expect(custPage.getByText("Own / Primary", { exact: true })).toHaveCount(1);
    await expect(custPage.getByRole("button", { name: "Set as Own / Primary" }).first()).toBeVisible();
    await custContext.close();
});
