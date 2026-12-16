import { expect } from "@playwright/test";
import { browserEmail, password, test } from "./fixtures.js";

test("guest can send an enquiry and admin can reply and update service coverage", async ({ page, carcare }) => {
    test.setTimeout(90_000);
    await page.goto(carcare.origin + "/contact");
    const contactMap = page.getByTitle(/CarSarthi location map/i);
    await expect(contactMap).toBeVisible();
    await expect(contactMap).toHaveAttribute("src", /Military%20Rd/);
    await page.getByLabel("Name", { exact: true }).fill("Enquiry Guest");
    await page.getByLabel("Email address").fill("contact-guest@example.test");
    await page.getByLabel("WhatsApp number", { exact: false }).fill("+91 98765 43210");
    await page.getByLabel("Subject").fill("Sunday inspection");
    await page.getByLabel("Your message").fill("Can you inspect my car on Sunday?");
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect(page.getByRole("status")).toHaveText("Your enquiry has been sent to CarSarthi.");

    await page.goto(carcare.origin + "/login");
    await page.getByLabel("Email address").fill(browserEmail("admin"));
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("link", { name: "Enquiries", exact: true }).click();
    await expect(page.getByText("Can you inspect my car on Sunday?")).toBeVisible();
    await page.getByLabel("Write a reply").fill("Please share your preferred area.");
    const whatsapp = new URL(await page.getByRole("link", { name: "Open WhatsApp" }).getAttribute("href"));
    expect(whatsapp.origin + whatsapp.pathname).toBe("https://wa.me/919876543210");
    expect(whatsapp.searchParams.get("text")).toBe("Please share your preferred area.");
    await page.getByRole("button", { name: "Send email reply" }).click();
    await expect(page.getByRole("status")).toHaveText("Email reply accepted for delivery.");
    await page.getByRole("tab", { name: /Replied \(1\)/ }).click();
    await expect(page.getByText("Sunday inspection").first()).toBeVisible();
    await page.getByLabel("Search enquiries").fill("Sunday");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("Can you inspect my car on Sunday?")).toBeVisible();
    expect(carcare.messages.some((message) => message.recipient === "contact-guest@example.test" && message.subject === "Re: Sunday inspection")).toBe(true);

    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Service Coverage", exact: true }).click();
    await page.getByLabel("Maximum service distance (km)").fill("15");
    await page.getByRole("button", { name: "Save service coverage" }).click();
    await expect(page.getByRole("status")).toHaveText("Service coverage updated.");
    await page.reload();
    await page.getByRole("button", { name: "Service Coverage", exact: true }).click();
    await expect(page.getByLabel("Maximum service distance (km)")).toHaveValue("15");
});
