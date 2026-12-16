import ExcelJS from "exceljs";
import { getBookingQuote } from "./bookingQuote.js";

const fmtDateTime = (val) => {
    if (!val) return "";
    try {
        return new Date(val).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
    } catch {
        return String(val);
    }
};

const styleHeaderRow = (row) => {
    row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF142640" } };
    row.alignment = { vertical: "middle", horizontal: "left" };
    row.height = 24;
};

/**
 * Generates a formatted Excel (.xlsx) operational & billing report workbook
 * across Summary, Generated Bills, and Service Cases & Visits sheets.
 */
export const buildAdminReportExcelBuffer = async ({ range, summary, bills, cases }) => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "CarSarthi";
    workbook.created = new Date();

    // Sheet 1: Summary
    const summarySheet = workbook.addWorksheet("Summary");
    summarySheet.columns = [
        { header: "Metric", key: "metric", width: 32 },
        { header: "Value", key: "value", width: 42 }
    ];
    styleHeaderRow(summarySheet.getRow(1));
    summarySheet.addRows([
        { metric: "Company", value: "CarSarthi — Your car Our care" },
        { metric: "Report Period", value: range?.label || "Report" },
        { metric: "Search Filter", value: range?.q || "None" },
        { metric: "Generated At", value: fmtDateTime(new Date()) },
        { metric: "Total Cases", value: Number(summary?.totalCases ?? 0) },
        { metric: "Inspector Checks", value: Number(summary?.inspectionsDone ?? 0) },
        { metric: "Technician Visits", value: Number(summary?.technicianVisits ?? 0) },
        { metric: "Completed Services", value: Number(summary?.completedServices ?? 0) },
        { metric: "Bills Issued", value: Number(summary?.billsCount ?? 0) },
        { metric: `Package Revenue (${summary?.currency || "INR"})`, value: Number(summary?.packageRevenue ?? 0) },
        { metric: `Labor Revenue (${summary?.currency || "INR"})`, value: Number(summary?.laborRevenue ?? 0) },
        { metric: `Parts Revenue (${summary?.currency || "INR"})`, value: Number(summary?.partsRevenue ?? 0) },
        { metric: `Total Billed Revenue (${summary?.currency || "INR"})`, value: Number(summary?.totalRevenue ?? 0) }
    ]);

    // Sheet 2: Bills
    const billsSheet = workbook.addWorksheet("Bills");
    billsSheet.columns = [
        { header: "Invoice Number", key: "invoiceNumber", width: 18 },
        { header: "Booking Reference", key: "bookingReference", width: 18 },
        { header: "Issued Date", key: "issuedAt", width: 22 },
        { header: "Customer Name", key: "customerName", width: 22 },
        { header: "Customer Phone", key: "customerPhone", width: 18 },
        { header: "Customer Email", key: "customerEmail", width: 26 },
        { header: "Vehicle", key: "vehicle", width: 24 },
        { header: "Registration", key: "registration", width: 16 },
        { header: "Inspector", key: "inspector", width: 24 },
        { header: "Technician", key: "technician", width: 24 },
        { header: "Package Amount", key: "packageAmount", width: 16 },
        { header: "Custom Services Amount", key: "customServicesAmount", width: 22 },
        { header: "Labor Amount", key: "laborAmount", width: 16 },
        { header: "Parts Amount", key: "partsAmount", width: 16 },
        { header: "Total Amount", key: "totalAmount", width: 16 },
        { header: "Currency", key: "currency", width: 10 },
        { header: "Email Status", key: "emailStatus", width: 14 }
    ];
    styleHeaderRow(billsSheet.getRow(1));
    for (const inv of bills) {
        const c = inv.customerSnapshot || {};
        const v = inv.vehicleSnapshot || {};
        const insp = inv.inspectorSnapshot || {};
        const tech = inv.technicianSnapshot || {};
        billsSheet.addRow({
            invoiceNumber: inv.invoiceNumber,
            bookingReference: inv.bookingReference,
            issuedAt: fmtDateTime(inv.issuedAt),
            customerName: c.name || "",
            customerPhone: c.phone || "",
            customerEmail: c.email || "",
            vehicle: `${v.makeName || ""} ${v.modelName || ""}`.trim(),
            registration: v.registrationNumber || "",
            inspector: insp.name ? `${insp.name}${insp.employeeId ? ` (${insp.employeeId})` : ""}` : "Unassigned",
            technician: tech.name ? `${tech.name}${tech.employeeId ? ` (${tech.employeeId})` : ""}` : "Unassigned",
            packageAmount: Number(inv.packageAmount || 0),
            customServicesAmount: Number(inv.customServicesAmount || 0),
            laborAmount: Number(inv.laborAmount || 0),
            partsAmount: Number(inv.partsAmount || 0),
            totalAmount: Number(inv.totalAmount || 0),
            currency: inv.currency || "INR",
            emailStatus: inv.emailDeliveryStatus || "pending"
        });
    }

    // Sheet 3: Cases & Visits
    const casesSheet = workbook.addWorksheet("Cases & Visits");
    casesSheet.columns = [
        { header: "Case ID", key: "bookingReference", width: 18 },
        { header: "Status", key: "status", width: 22 },
        { header: "Scheduled Date", key: "scheduledDate", width: 14 },
        { header: "Time Slot", key: "timeSlot", width: 14 },
        { header: "Customer Name", key: "customerName", width: 20 },
        { header: "Customer ID", key: "customerId", width: 27 },
        { header: "Customer Email", key: "customerEmail", width: 26 },
        { header: "Customer Phone", key: "customerPhone", width: 18 },
        { header: "Vehicle", key: "vehicle", width: 24 },
        { header: "Registration", key: "registration", width: 16 },
        { header: "Selected Package", key: "packageName", width: 26 },
        { header: "Original Package Price", key: "originalPackageAmount", width: 22 },
        { header: "Package Price", key: "packageAmount", width: 18 },
        { header: "Plan Customized", key: "planModified", width: 16 },
        { header: "Additional Services", key: "customServices", width: 32 },
        { header: "Additional Services Price", key: "customServicesAmount", width: 24 },
        { header: "Parts", key: "parts", width: 32 },
        { header: "Parts Price", key: "partsAmount", width: 16 },
        { header: "Labor Price", key: "laborAmount", width: 16 },
        { header: "Inspector", key: "inspector", width: 24 },
        { header: "Inspector ID", key: "inspectorId", width: 20 },
        { header: "Inspection Findings", key: "findings", width: 36 },
        { header: "Quotation Decision", key: "quotationDecision", width: 18 },
        { header: "Technician", key: "technician", width: 24 },
        { header: "Technician ID", key: "technicianId", width: 20 },
        { header: "Completed At", key: "completedAt", width: 22 },
        { header: "Visit Notes", key: "serviceNotes", width: 32 },
        { header: "Invoice Number", key: "invoiceNumber", width: 18 },
        { header: "Total", key: "totalAmount", width: 16 },
        { header: "Total Type", key: "totalType", width: 18 },
        { header: "Currency", key: "currency", width: 12 },
        { header: "Invoice Total", key: "invoiceTotal", width: 15 }
    ];
    casesSheet.views = [{ state: "frozen", ySplit: 1 }];
    casesSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: casesSheet.columns.length } };
    for (const key of ["originalPackageAmount", "packageAmount", "customServicesAmount", "partsAmount", "laborAmount", "totalAmount", "invoiceTotal"]) {
        casesSheet.getColumn(key).numFmt = "#,##0.00";
    }
    styleHeaderRow(casesSheet.getRow(1));
    for (const item of cases) {
        const invoice = item.invoice;
        const c = invoice?.customerSnapshot || item.customer || {};
        const v = item.vehicle || {};
        const insp = item.assignedInspector;
        const tech = item.assignedTechnician;
        const report = item.inspectionReport;
        const quote = getBookingQuote(item.package, report);
        const amounts = invoice ?? quote;
        const services = invoice
            ? invoice.customServicesLineItems
            : report?.planModified ? report.addedCustomServices : [];
        const parts = invoice ? invoice.partsLineItems : report?.requiredParts;
        const partDetails = (parts ?? []).map((part) => {
            const amount = part.total ?? Number((part.quantity * (part.unitCost ?? part.estimatedUnitCost)).toFixed(2));
            return `${part.name} × ${part.quantity} (${amount})`;
        });
        casesSheet.addRow({
            bookingReference: item.bookingReference,
            status: String(item.status || "").replaceAll("_", " "),
            scheduledDate: item.scheduledDate || "",
            timeSlot: item.timeSlot || "",
            customerName: c.name || "",
            customerId: item.customerId || item.customer?.id || "",
            customerEmail: c.email || "",
            customerPhone: c.phone || "",
            vehicle: `${v.makeName || ""} ${v.modelName || ""}`.trim(),
            registration: v.registrationNumber || "",
            packageName: invoice?.packageLineItem?.name || item.package?.name || "",
            originalPackageAmount: item.package?.basePrice ?? "",
            packageAmount: amounts?.packageAmount ?? item.package?.basePrice ?? "",
            planModified: report?.planModified ? "Yes" : "No",
            customServices: (services ?? []).map((service) => `${service.name} (${service.amount ?? service.estimatedCost})`).join(", "),
            customServicesAmount: amounts?.customServicesAmount ?? "",
            parts: partDetails.join(", "),
            partsAmount: amounts?.partsAmount ?? "",
            laborAmount: amounts?.laborAmount ?? "",
            inspector: invoice?.inspectorSnapshot?.name || insp?.name || "",
            inspectorId: invoice?.inspectorSnapshot?.employeeId || insp?.employeeId || item.inspectorId || "",
            findings: report?.findings || "",
            quotationDecision: item.quotationDecision?.decision || "pending",
            technician: invoice?.technicianSnapshot?.name || tech?.name || "",
            technicianId: invoice?.technicianSnapshot?.employeeId || tech?.employeeId || item.technicianId || "",
            completedAt: fmtDateTime(item.completedAt),
            serviceNotes: item.serviceNotes || "",
            invoiceNumber: invoice?.invoiceNumber || "",
            totalAmount: amounts?.totalAmount ?? item.package?.basePrice ?? "",
            totalType: invoice ? "Invoiced" : quote ? "Estimated" : "Package only",
            currency: amounts?.currency || item.package?.currency || "",
            invoiceTotal: invoice?.totalAmount ?? ""
        });
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
};
