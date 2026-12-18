import { expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import User from "../../server/models/User.js";
import { CustomerAddress } from "../../server/models/CustomerAddress.js";
import { updateServiceCoverage } from "../../server/models/ServiceSettings.js";
import { StaffProfile } from "../../server/models/StaffProfile.js";
import { ServiceCategory } from "../../server/models/ServiceCategory.js";
import { ServicePackage } from "../../server/models/ServicePackage.js";
import { VehicleMake } from "../../server/models/VehicleMake.js";
import { inspectionSchedule } from "../../server/utills/bookingSchedule.js";
import { hashPassword } from "../../server/utills/password.js";
import { browserEmail, dismissSuccess, password, test } from "./fixtures.js";

const login = async (page, email, value = password) => {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(value);
    await page.getByRole("button", { name: "Sign in" }).click();
};

const assertInvoiceDownload = async (page) => {
    const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Download PDF" }).click()
    ]);
    expect(download.suggestedFilename()).toMatch(/^CC-INV-\d+\.pdf$/);
    expect(await download.failure()).toBeNull();
    const pdf = await readFile(await download.path());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.subarray(-16).toString()).toContain("%%EOF");
};

test("customer books service, shares OTP for inspector report with parts, technician completes, and timeline shows full flow", async ({ browser, carSarthi }) => {
    test.setTimeout(120_000);
    const inspectorUser = await User.findOne({ email: browserEmail("inspector") }).lean();
    const techUser = await User.findOne({ email: browserEmail("technician") }).lean();

    await StaffProfile.updateOne(
        { userId: inspectorUser._id },
        {
            $setOnInsert: {
                userId: inspectorUser._id,
                role: "inspector",
                employeeId: "CC-INS-9001",
                yearsOfExperience: 5,
                skills: ["OBD Diagnostics", "Full Vehicle Audit"],
                supportedVehicleCategories: ["sedan", "suv", "hatchback"],
                serviceAreas: ["Bengaluru"],
                employmentStatus: "active",
                availabilityStatus: "offline"
            }
        },
        { upsert: true }
    );

    await StaffProfile.updateOne(
        { userId: techUser._id },
        {
            $setOnInsert: {
                userId: techUser._id,
                role: "technician",
                employeeId: "CC-TEC-9001",
                yearsOfExperience: 6,
                skills: ["Brake Service", "Engine Maintenance"],
                supportedVehicleCategories: ["sedan", "suv", "hatchback"],
                serviceAreas: ["Bengaluru"],
                employmentStatus: "active",
                availabilityStatus: "offline"
            }
        },
        { upsert: true }
    );

    const cat = await ServiceCategory.create({ name: "Doorstep Inspection", slug: "doorstep-inspection-e2e", isActive: true });
    await ServicePackage.create({
        code: "CC-PKG-9001",
        name: "30-Point Doorstep Check",
        slug: "30-point-doorstep-check-e2e",
        categoryId: cat._id,
        description: "Full mechanical, electrical, and brake check right at your home.",
        includedChecklist: ["Brake pad inspection", "Battery health test"],
        warrantyDays: 30,
        vehicleCategories: ["sedan", "suv", "hatchback"],
        basePrice: 1499,
        currency: "INR",
        estimatedDurationMinutes: 90,
        isActive: true
    });
    const make = await VehicleMake.create({ name: "Honda", slug: "honda-e2e", isActive: true });

    const newContext = async () => {
        const ctx = await browser.newContext();
        await ctx.route("**/*", (route) => {
            const origin = new URL(route.request().url()).origin;
            return origin === carSarthi.origin ? route.continue() : route.abort();
        });
        return ctx;
    };

    // Admin uploads Car Catalog image for Honda City before booking
    const adminContext = await newContext();
    const adminPage = await adminContext.newPage();
    await adminPage.goto(carSarthi.origin + "/login");
    await login(adminPage, browserEmail("admin"));
    await adminPage.getByRole("link", { name: "Car Catalog", exact: true }).first().click();
    await adminPage.getByRole("button", { name: "Add Car Model" }).click();
    await adminPage.getByLabel("Car company").selectOption({ label: "Honda" });
    await adminPage.getByLabel("Car model name").fill("City");
    await adminPage.getByLabel("Vehicle category").selectOption("sedan");
    const pngBuffer = Buffer.from(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
        "hex"
    );
    await adminPage.getByLabel(/Car image/i).setInputFiles({ name: "city.png", mimeType: "image/png", buffer: pngBuffer });
    await adminPage.getByRole("button", { name: "Save car model" }).click();
    await dismissSuccess(adminPage);
    await expect(adminPage.getByText("City")).toBeVisible();

    // 1. Inspector & Technician go Available
    const inspContext = await newContext();
    const inspPage = await inspContext.newPage();
    await inspPage.goto(carSarthi.origin + "/login");
    await login(inspPage, browserEmail("inspector"));
    await inspPage.getByRole("link", { name: "Availability", exact: true }).click();
    await inspPage.getByLabel("Availability status").selectOption("available");
    await inspPage.getByLabel("Current area label").fill("Koramangala");
    await inspPage.getByRole("button", { name: /Update availability/ }).click();
    await expect(inspPage.getByText("Availability and location updated.")).toBeVisible();
    await dismissSuccess(inspPage);

    const techContext = await newContext();
    const techPage = await techContext.newPage();
    await techPage.goto(carSarthi.origin + "/login");
    await login(techPage, browserEmail("technician"));
    await techPage.getByRole("link", { name: "Availability", exact: true }).click();
    await techPage.getByLabel("Availability status").selectOption("available");
    await techPage.getByLabel("Current area label").fill("Indiranagar");
    await techPage.getByRole("button", { name: /Update availability/ }).click();
    await expect(techPage.getByText("Availability and location updated.")).toBeVisible();
    await dismissSuccess(techPage);

    // 2. Customer adds vehicle inside Book Service and books service
    const customer = await User.findOne({ email: browserEmail("customer") }).lean();
    const outsideAddress = await CustomerAddress.create({
        userId: customer._id, label: "Office", formattedAddress: "Airport Road, Bengaluru",
        lat: 13.1986, lng: 77.7066, isDefault: true
    });
    await updateServiceCoverage({ serviceCenter: { lat: 12.9716, lng: 77.5946 }, maxServiceRadiusKm: 5 });
    const custContext = await newContext();
    const custPage = await custContext.newPage();
    // Live assignment updates can arrive while the other roles are working.
    await custPage.addLocatorHandler(custPage.getByRole("dialog", { name: "Update", exact: true }), async (dialog) => {
        await dialog.getByRole("button", { name: "Close" }).click();
    });
    await custPage.goto(carSarthi.origin + "/login");
    await login(custPage, browserEmail("customer"));
    await expect(custPage.getByRole("link", { name: "My Vehicles" })).toHaveCount(0);
    await custPage.getByRole("link", { name: "Book Service" }).click();
    await custPage.getByRole("button", { name: /Add Vehicle/ }).click();
    const addVehDialog = custPage.getByRole("dialog", { name: "Add Vehicle" });
    await addVehDialog.getByRole("button", { name: "Honda" }).click();
    await addVehDialog.getByRole("button", { name: /City/ }).click();
    await addVehDialog.getByLabel("Registration number").fill("KA01HM2026");
    await addVehDialog.getByRole("button", { name: "Save vehicle" }).click();
    await dismissSuccess(custPage);
    await expect(custPage.getByText("KA01HM2026").first()).toBeVisible();

    await custPage.getByRole("button", { name: /View full package: 30-Point Doorstep Check/ }).click();
    const packageDialog = custPage.getByRole("dialog", { name: "30-Point Doorstep Check" });
    await expect(packageDialog.getByText("Brake pad inspection")).toBeVisible();
    await expect(packageDialog.getByText("30 days")).toBeVisible();
    await packageDialog.getByRole("button", { name: "Close dialog" }).click();
    await custPage.getByRole("radio", { name: "30-Point Doorstep Check" }).check();
    await custPage.getByRole("button", { name: "Continue" }).click();
    const outsideAlert = custPage.getByRole("alert").filter({ hasText: "Sorry, we don’t serve this area yet." });
    const next = custPage.getByRole("button", { name: "Continue" });
    await expect(outsideAlert).toContainText("We hope to be here soon.");
    await expect(next).toBeDisabled();
    await custPage.getByLabel("Saved address").selectOption("");
    await custPage.getByLabel("Full street address").fill("101 Residency Road, Bengaluru");
    await custPage.getByLabel("Latitude").fill("13.1986");
    await custPage.getByLabel("Longitude").fill("77.6008");
    await expect(outsideAlert).toBeVisible();
    await expect(next).toBeDisabled();
    await custPage.getByLabel("Latitude").fill("12.9752");
    await expect(custPage.getByText("We serve this location.")).toBeVisible();
    await expect(outsideAlert).toHaveCount(0);
    await expect(next).toBeEnabled();
    await outsideAddress.deleteOne();
    await custPage.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); });
    const sidebar = custPage.locator("#dashboard-sidebar");
    await expect.poll(() => custPage.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect.poll(async () => (await sidebar.boundingBox()).y).toBe(0);
    await custPage.setViewportSize({ width: 375, height: 780 });
    await custPage.getByRole("button", { name: "Continue" }).click();
    const futureDate = inspectionSchedule(undefined, new Date(Date.now() + 86_400_000)).date;
    const reqMarkContent = await custPage.locator('label[for="bk-date"] [data-required-mark="true"]').evaluate((el) => getComputedStyle(el, "::after").content);
    expect(reqMarkContent).toContain("*");
    await custPage.getByLabel("Preferred inspection date").fill(futureDate);
    await custPage.getByRole("radio", { name: /Early afternoon/ }).check();
    await expect(custPage.getByRole("button", { name: "View full package" })).toBeVisible();
    await custPage.getByLabel("Additional notes for the inspector (optional)").fill("Gate 3 parking near security desk");
    await custPage.getByRole("button", { name: "Continue" }).click();
    await expect(custPage.getByText("12:00 PM – 3:00 PM IST")).toBeVisible();
    await expect(custPage.getByText("101 Residency Road, Bengaluru")).toBeVisible();
    expect(await custPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await custPage.getByRole("button", { name: "Confirm Booking" }).click();
    await expect(custPage).toHaveURL(carSarthi.origin + "/customer/my-bookings");
    await dismissSuccess(custPage);
    await updateServiceCoverage({ serviceCenter: null, maxServiceRadiusKm: null });
    await custPage.setViewportSize({ width: 1280, height: 720 });
    await expect(custPage.getByLabel("Booking progress")).toBeVisible();
    await expect(custPage.getByRole("button", { name: /^Closed/ })).toHaveCount(0);
    await custPage.getByRole("button", { name: "View package details" }).click();
    await expect(packageDialog.getByText("Battery health test")).toBeVisible();
    await packageDialog.getByRole("button", { name: "Close dialog" }).click();

    // 3. Admin checks pending assignment before acceptance -> Inspector accepts & customizes customer plan -> Customer approves
    await adminPage.getByRole("link", { name: "Assignments" }).click();
    await expect(adminPage.getByText("Pending Acceptance").first()).toBeVisible();
    await expect(adminPage.getByText("CC-INS-9001").first()).toBeVisible();

    await inspPage.getByRole("link", { name: "Incoming Requests" }).click();
    await expect(inspPage.getByText("Gate 3 parking near security desk")).toBeVisible();
    await inspPage.getByRole("button", { name: "Accept Inspection" }).click();
    await expect(inspPage.getByText(/Inspection accepted!/)).toBeVisible();
    await dismissSuccess(inspPage);

    await custPage.getByRole("button", { name: "Refresh" }).click();
    await expect(custPage.getByText("Inspector assigned")).toBeVisible();
    await expect(custPage.getByText("CC-INS-9001")).toBeVisible();
    await expect(custPage.getByText(/Distance:/)).toBeVisible();
    await expect(custPage.locator("svg.leaflet-zoom-animated path").first()).toBeVisible();
    const otpText = await custPage.locator("span.font-mono.tracking-\\[0\\.2em\\]").first().textContent();
    const inspectionOtp = otpText.trim();

    await inspPage.getByRole("link", { name: "Assigned Inspections" }).click();
    await expect(inspPage.getByText(/Distance:/)).toBeVisible();
    await expect(inspPage.getByRole("link", { name: "Search in Google Maps" })).toHaveAttribute("href", /maps\/search\/\?api=1&query=12\.9752%2C77\.6008/);
    await expect(inspPage.getByRole("link", { name: "Start Directions" })).toHaveAttribute("href", /maps\/dir\/\?api=1.*destination=12\.9752%2C77\.6008/);
    await inspPage.getByRole("button", { name: /Submit Report & Verify OTP/ }).click();
    await inspPage.getByLabel("Customer 6-digit verification OTP").fill(inspectionOtp);
    await inspPage.getByLabel("Inspection findings").fill("Front brake pads are worn out and need replacement.");
    await inspPage.getByLabel("Parts replacement required").check();
    await expect(inspPage.getByText(/ask about the part or price to admin/i)).toBeVisible();
    await inspPage.getByPlaceholder("Brake pad set").fill("Front Brake Pad Kit");
    await inspPage.locator("#insp-preferred-tech").click();
    await inspPage.getByRole("option", { name: /CC-TEC-9001/ }).click();
    await inspPage.getByRole("button", { name: /Verify OTP & Submit Report/ }).click();
    await expect(inspPage.getByText(/sent to the customer for approval/i)).toBeVisible();
    await dismissSuccess(inspPage);

    // Admin sees Inspector's manual item request under Parts & Prices -> New Item Requests and can edit & accept it
    await adminPage.getByRole("link", { name: "Parts & Prices", exact: true }).first().click();
    await adminPage.getByRole("button", { name: /New Item Requests/ }).click();
    await expect(adminPage.getByText("Front Brake Pad Kit")).toBeVisible();
    await adminPage.getByRole("button", { name: /Edit & Accept/ }).first().click();
    await adminPage.getByLabel("Default price").fill("2650");
    await adminPage.getByRole("button", { name: /Approve & Add to Catalog/ }).click();
    await expect(adminPage.getByText(/added to the Parts & Services catalog/i)).toBeVisible();
    await dismissSuccess(adminPage);

    // 4. Customer reviews report & clicks Approve Quotation -> Request goes to inspector-selected technician -> Admin checks selection & Change Technician UI
    await custPage.getByRole("button", { name: "Refresh" }).click();
    await expect(custPage.getByText("Front Brake Pad Kit")).toBeVisible();
    await custPage.getByRole("button", { name: /Approve Quotation & Dispatch Technician/ }).click();
    await expect(custPage.getByText(/sent to the selected technician \(Test technician\)/i)).toBeVisible();
    await dismissSuccess(custPage);

    await adminPage.getByRole("link", { name: "Assignments", exact: true }).first().click();
    await adminPage.getByRole("button", { name: "Refresh" }).click();
    await expect(adminPage.getByText("Selected by Inspector").first()).toBeVisible();
    await expect(adminPage.getByRole("button", { name: "Change Technician" }).first()).toBeVisible();
    await expect(adminPage.getByText("CC-TEC-9001").first()).toBeVisible();

    await techPage.getByRole("link", { name: "Incoming Requests" }).click();
    await expect(techPage.getByText("Front Brake Pad Kit")).toBeVisible();
    await techPage.getByRole("button", { name: "Accept Service Job" }).click();
    await expect(techPage.getByText(/Service job accepted!/)).toBeVisible();
    await dismissSuccess(techPage);

    await custPage.getByRole("button", { name: "Refresh" }).click();
    await expect(custPage.getByText("CC-TEC-9001")).toBeVisible();
    const techOtp = (await custPage.locator("span.font-mono.tracking-\\[0\\.2em\\]").first().textContent()).trim();

    // Admin checks Assignments page while booking is non-completed (default tab)
    await adminPage.getByRole("link", { name: "Assignments" }).click();
    await expect(adminPage.getByRole("tab", { name: /Non-Completed \(1\)/ })).toHaveAttribute("aria-selected", "true");
    await expect(adminPage.getByText("Test customer")).toBeVisible();
    await expect(adminPage.getByText("CC-INS-9001")).toBeVisible();
    await expect(adminPage.getByText("CC-TEC-9001")).toBeVisible();
    await adminPage.getByRole("button", { name: /View Case & Profiles/ }).click();
    await expect(adminPage.getByText("Offer Dispatch Log")).toBeVisible();
    await adminPage.getByRole("button", { name: "Close dialog" }).click();

    await techPage.getByRole("link", { name: "Assigned Services" }).click();
    await expect(techPage.getByRole("link", { name: "Search in Google Maps" })).toHaveAttribute("href", /maps\/search\/\?api=1&query=12\.9752%2C77\.6008/);
    await expect(techPage.getByRole("link", { name: "Start Directions" })).toHaveAttribute("href", /maps\/dir\/\?api=1.*destination=12\.9752%2C77\.6008/);

    // Technician edits parts & package live without bouncing back to customer approval
    await techPage.getByRole("button", { name: "Edit Parts & Package" }).click();
    await techPage.getByLabel("Modify selected package plan for this customer").check();
    await techPage.getByRole("button", { name: /Add Manual Service/ }).click();
    await techPage.getByPlaceholder("e.g. Underbody anti-rust wash").fill("Wheel Alignment Check");
    await techPage.locator("#tech-edit-labor").fill("450");
    await expect(techPage.getByText(/ask about the part or price to admin/i).first()).toBeVisible();
    await techPage.getByRole("button", { name: "Save Parts & Package" }).click();
    await expect(techPage.getByText(/customer approval not required/i)).toBeVisible();
    await dismissSuccess(techPage);
    await expect(techPage.getByText("Wheel Alignment Check")).toBeVisible();

    await custPage.getByRole("button", { name: "Refresh" }).click();
    await expect(custPage.getByText("Wheel Alignment Check")).toBeVisible();
    await expect(custPage.getByRole("button", { name: /Approve Quotation/ })).toHaveCount(0);

    await techPage.getByRole("button", { name: /Complete Service & Verify OTP/ }).click();
    await techPage.getByLabel("Customer 6-digit completion OTP").fill(techOtp);
    await techPage.getByLabel("Service completion notes (optional)").fill("Installed OEM front brake pad kit.");
    await techPage.getByRole("button", { name: /Verify OTP & Complete/ }).click();
    await expect(techPage.getByText(/PDF invoice CC-INV-/i)).toBeVisible();
    await dismissSuccess(techPage);
    await techPage.getByRole("button", { name: "View Bill" }).first().click();
    await assertInvoiceDownload(techPage);
    await expect(techPage.getByText("Service Invoice")).toBeVisible();
    await expect(techPage.getByText("Inspected By")).toBeVisible();
    await expect(techPage.getByText("Serviced By (Technician)")).toBeVisible();
    await techPage.getByRole("button", { name: "Close dialog" }).click();

    await custPage.getByRole("button", { name: "Refresh" }).click();
    await expect(custPage.getByText("Service completed").first()).toBeVisible();
    await custPage.getByRole("button", { name: "View Bill" }).first().click();
    await assertInvoiceDownload(custPage);
    const billImg = custPage.locator('.invoice-sheet img[alt*="City"]');
    await expect(billImg).toBeVisible();
    await expect(billImg).toHaveAttribute("src", /\/api\/uploads\/models\/.+\.png$/);
    await expect(custPage.locator(".invoice-sheet").getByText("Test inspector (CC-INS-9001)")).toBeVisible();
    await expect(custPage.locator(".invoice-sheet").getByText("Test technician (CC-TEC-9001)")).toBeVisible();
    await expect(custPage.getByText("KA01HM2026").last()).toBeVisible();
    await expect(custPage.getByText("Front Brake Pad Kit").last()).toBeVisible();
    await expect(custPage.locator(".invoice-sheet").getByText(/Wheel Alignment Check/)).toBeVisible();
    await custPage.evaluate(() => {
        window.print = () => { document.body.dataset.printRequested = "true"; };
    });
    await custPage.getByRole("button", { name: "Print" }).click();
    await expect(custPage.locator("body")).toHaveAttribute("data-print-requested", "true");
    await custPage.emulateMedia({ media: "print" });
    await expect(custPage.locator(".invoice-sheet").getByText("Total Amount")).toBeVisible();
    await expect(custPage.locator(".invoice-sheet").getByText("Part: Front Brake Pad Kit")).toBeVisible();
    await expect(custPage.locator("#dashboard-main")).toBeHidden();
    await expect(custPage.getByRole("button", { name: "Print" })).toBeHidden();
    const printout = await custPage.pdf({ format: "A4" });
    expect(printout.subarray(0, 5).toString()).toBe("%PDF-");
    await custPage.emulateMedia({ media: "screen" });
    await custPage.getByRole("button", { name: "Close dialog" }).click();

    const dashboardRequests = [];
    const recordCustomerRequest = (request) => dashboardRequests.push(new URL(request.url()).pathname);
    custPage.on("request", recordCustomerRequest);
    await custPage.getByRole("link", { name: "Dashboard", exact: true }).first().click();
    await custPage.getByRole("button", { name: "View Bill" }).first().click();
    await expect(custPage.locator(".invoice-sheet").getByText("Part: Front Brake Pad Kit")).toBeVisible();
    custPage.off("request", recordCustomerRequest);
    expect(dashboardRequests).toContain("/api/customer/dashboard");
    expect(dashboardRequests).not.toContain("/api/customer/invoices");
    expect(dashboardRequests).not.toContain("/api/customer/bookings");
    await custPage.getByRole("button", { name: "Close dialog" }).click();

    // 5. Admin views complete history and searches across customer, inspector report, technician & invoice
    await adminPage.getByRole("link", { name: "Service Requests" }).click();
    await adminPage.getByLabel("Search history").fill("Front Brake Pad Kit");
    await adminPage.getByRole("button", { name: "Search" }).click();
    await expect(adminPage.getByText("KA01HM2026")).toBeVisible();
    await expect(adminPage.getByText("CC-INS-9001")).toBeVisible();
    await expect(adminPage.getByText("CC-TEC-9001")).toBeVisible();
    await adminPage.getByRole("button", { name: "View Bill" }).first().click();
    await assertInvoiceDownload(adminPage);
    await expect(adminPage.locator('.invoice-sheet img[alt*="City"]')).toBeVisible();
    await adminPage.getByRole("button", { name: "Close dialog" }).click();

    await adminPage.getByRole("link", { name: "Assignments" }).click();
    await adminPage.getByRole("tab", { name: /All Cases \(1\)/ }).click();
    await expect(adminPage.getByText("Test customer")).toBeVisible();
    await expect(adminPage.getByText("CC-INS-9001")).toBeVisible();
    await expect(adminPage.getByText("CC-TEC-9001")).toBeVisible();

    // 5b. Admin views Operational Reports, filters by Week/Month, inspects bill/staff data & downloads consolidated PDF
    await adminPage.getByRole("link", { name: "Reports", exact: true }).click();
    await expect(adminPage.getByText("Operational & Billing Reports")).toBeVisible();
    await expect(adminPage.getByText(/Section 1 — All Bills in Period \(1\)/)).toBeVisible();
    await expect(adminPage.getByText("KA01HM2026").first()).toBeVisible();
    await expect(adminPage.getByText("CC-INS-9001").first()).toBeVisible();
    await expect(adminPage.getByText("CC-TEC-9001").first()).toBeVisible();
    await expect(adminPage.getByText("Front Brake Pad Kit").first()).toBeVisible();

    await adminPage.getByRole("button", { name: "Week", exact: true }).click();
    await expect(adminPage.getByText(/Section 1 — All Bills in Period \(1\)/)).toBeVisible();
    await adminPage.getByRole("button", { name: "Month", exact: true }).click();
    await expect(adminPage.getByText(/Section 1 — All Bills in Period \(1\)/)).toBeVisible();

    const [reportDownload] = await Promise.all([
        adminPage.waitForEvent("download"),
        adminPage.getByRole("button", { name: "Download PDF Report" }).click()
    ]);
    expect(reportDownload.suggestedFilename()).toMatch(/^CarSarthi-Report-.*\.pdf$/);
    expect(await reportDownload.failure()).toBeNull();
    const reportPdf = await readFile(await reportDownload.path());
    expect(reportPdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(reportPdf.subarray(-32).toString()).toContain("%%EOF");

    const [excelDownload] = await Promise.all([
        adminPage.waitForEvent("download"),
        adminPage.getByRole("button", { name: "Export Excel" }).click()
    ]);
    expect(excelDownload.suggestedFilename()).toMatch(/^CarSarthi-Report-.*\.xlsx$/);
    expect(await excelDownload.failure()).toBeNull();
    const reportXlsx = await readFile(await excelDownload.path());
    expect(reportXlsx.subarray(0, 2).toString("ascii")).toBe("PK");

    // 5c. Admin Dashboard shows Inspector Performance (accepted & rejected booking counts)
    await adminPage.locator('a[href="/admin"]').first().click();
    await expect(adminPage.getByRole("heading", { name: "Inspector Performance" })).toBeVisible();
    await expect(adminPage.getByRole("region", { name: "Dashboard filters" })).toBeVisible();
    await adminPage.getByRole("button", { name: "Specific Date" }).click();
    await adminPage.getByLabel("Filter by specific date").fill("2020-01-01");
    await expect(adminPage.getByText(/Showing: Date \(2020-01-01\)/)).toBeVisible();
    await adminPage.getByRole("button", { name: "Reset filters" }).click();
    await expect(adminPage.getByText(/Showing: All Time/)).toBeVisible();
    const inspPerfRow = adminPage.locator('tr[data-inspector-id="CC-INS-9001"]');
    await expect(inspPerfRow).toBeVisible();
    await expect(inspPerfRow.getByText("1 accepted")).toBeVisible();
    await expect(inspPerfRow.getByText("0 rejected")).toBeVisible();

    await adminPage.getByRole("link", { name: "Inspectors", exact: true }).first().click();
    await expect(adminPage.getByRole("columnheader", { name: "Performance" })).toHaveCount(0);
    await expect(adminPage.getByRole("button", { name: /Performance.*1 accepted/ })).toBeVisible();
    await adminPage.getByRole("row", { name: /CC-INS-9001/ })
        .getByRole("button", { name: "View", exact: true }).click();
    const viewDialog = adminPage.getByRole("dialog", { name: /CC-INS-9001/ });
    await expect(viewDialog.getByText("Booking Performance & Job History")).toBeVisible();
    await expect(viewDialog.getByText("100% acceptance rate")).toBeVisible();
    await viewDialog.getByRole("button", { name: "Close dialog" }).click();

    await adminPage.getByRole("button", { name: /Performance/ }).click();
    const perfDialog = adminPage.getByRole("dialog", { name: "Inspector Performance" });
    await expect(perfDialog.getByText("Total Accepted: 1")).toBeVisible();
    await perfDialog.getByLabel("Search inspector performance").fill("CC-INS-9001");
    await expect(perfDialog.getByText("CC-INS-9001")).toBeVisible();
    await perfDialog.getByLabel("Filter performance by activity").selectOption("rejected");
    await expect(perfDialog.getByText("No inspectors match these filters")).toBeVisible();
    await perfDialog.getByRole("button", { name: "Clear performance filters" }).click();
    await expect(perfDialog.getByText("CC-INS-9001")).toBeVisible();
    await perfDialog.getByRole("button", { name: "Close dialog" }).click();

    // 6. Customer, Inspector, and Technician overview dashboards + sidebar counts + Email OTP password change
    await custPage.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(custPage.getByText("Booking Pipeline Breakdown")).toBeVisible();
    await expect(custPage.getByText("Recent Invoice Totals")).toBeVisible();
    await custPage.getByRole("button", { name: "Today" }).click();
    await custPage.getByLabel("Filter dashboard by booking stage").selectOption("completed");
    await expect(custPage.getByRole("button", { name: "Reset filters" })).toBeVisible();
    await custPage.getByRole("button", { name: "Reset filters" }).click();
    const shortcuts = custPage.getByRole("group", { name: "Dashboard shortcuts" });
    await expect(shortcuts.getByRole("link", { name: "View Bookings 1" })).toBeVisible();
    await expect(shortcuts.getByRole("link", { name: "Manage Vehicles 1" })).toBeVisible();
    await expect(custPage.locator("#dashboard-sidebar").getByRole("link", { name: "My Bookings", exact: true })).toBeVisible();

    // Notifications center opens cleanly
    await custPage.getByRole("button", { name: "Notifications" }).click();
    await expect(custPage.getByText("Notifications", { exact: true })).toBeVisible();
    await custPage.keyboard.press("Escape");

    // Logged-in customer verifies email OTP to change password (min 5 chars)
    await custPage.getByRole("link", { name: "Profile", exact: true }).click();
    await custPage.getByRole("button", { name: /Send Email OTP/ }).click();
    await expect(custPage.getByRole("status")).toContainText(/6-digit verification code was sent/i);
    const custOtpMail = carSarthi.messages.filter((m) => m.recipient === browserEmail("customer") && m.subject === "Verify your email address").at(-1);
    const pwdChangeOtp = custOtpMail.textContent.match(/Verification code: (\d{6})/)[1];
    await custPage.getByLabel("Email verification OTP").fill(pwdChangeOtp);
    await custPage.getByLabel("New password", { exact: true }).fill("New55!");
    await custPage.getByLabel("Confirm new password").fill("New55!");
    await custPage.getByRole("button", { name: /Verify OTP & Change Password/ }).click();
    await expect(custPage.getByRole("status")).toHaveText("Password updated successfully.");
    await User.updateOne({ email: browserEmail("customer") }, { $set: { passwordHash: await hashPassword(password) } });

    await inspPage.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(inspPage.getByText("Case Queue Breakdown")).toBeVisible();
    await inspPage.getByLabel("Filter by vehicle type").selectOption("sedan");
    await expect(inspPage.getByRole("tab", { name: /Completed \(1\)/ })).toBeVisible();
    await inspPage.getByRole("button", { name: "Reset filters" }).click();

    await techPage.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(techPage.getByText("Case Queue Breakdown")).toBeVisible();
    await techPage.getByRole("button", { name: "This Week" }).click();
    await techPage.getByRole("tab", { name: /Completed \(1\)/ }).click();
    await expect(techPage.getByRole("button", { name: "View Bill" }).first()).toBeVisible();

    await adminContext.close();
    await inspContext.close();
    await techContext.close();
    await custContext.close();
});
