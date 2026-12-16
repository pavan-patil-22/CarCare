import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { getBookingQuote } from "./bookingQuote.js";

const LOGO_PATH = fileURLToPath(new URL("../assets/carsarthi-logo.png", import.meta.url));
const MARGIN = 40;
const COLORS = {
    navy: "#142640", blue: "#2157ad", ink: "#172337", muted: "#4b5c72",
    border: "#d8e0ea", panel: "#f4f6f9", light: "#ffffff", headerText: "#c9d9f0"
};
const DATE = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"
});
const AMOUNT = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STATUS_LABELS = {
    inspector_offered: "Finding an inspector",
    inspector_assigned: "Inspector assigned",
    no_inspector_available: "No inspector available",
    awaiting_customer_approval: "Awaiting quote approval",
    quotation_rejected: "Quote declined",
    inspection_completed: "Inspection complete",
    technician_offered: "Finding a technician",
    technician_assigned: "Technician assigned",
    no_technician_available: "No technician available",
    completed: "Completed",
    cancelled: "Cancelled"
};

const money = (amount, currency = "INR") => `${currency} ${AMOUNT.format(amount ?? 0)}`;
const dateTime = (value) => value && Number.isFinite(new Date(value).getTime()) ? DATE.format(new Date(value)) : "";
const vehicleName = (vehicle) => [vehicle?.makeName, vehicle?.modelName].filter(Boolean).join(" ");
const withDetail = (value, detail) => [value, detail].filter(Boolean).join(" · ");
const cell = (value, detail) => [String(value || ""), ...(detail ? [String(detail)] : [])];
const person = (name, id, fallback = "Unassigned") => cell(name || (id ? "Name unavailable" : fallback), id);

function getCaseServices(item, invoice, quote) {
    const packageLine = invoice?.packageLineItem;
    const quotedServices = item.inspectionReport?.addedCustomServices ?? [];
    const extraServices = invoice ? invoice.customServicesLineItems ?? []
        : item.inspectionReport?.planModified ? quotedServices : [];

    return [
        {
            name: packageLine?.name || item.package?.name || "Service package",
            id: packageLine?.code || item.package?.code || item.packageId,
            price: invoice?.packageAmount ?? quote?.packageAmount ?? item.package?.basePrice
        },
        ...extraServices.map((service, index) => {
            const quoted = quotedServices[index];
            return {
                name: service.name,
                id: service.catalogItemId || (quoted?.name === service.name ? quoted?.catalogItemId : null),
                price: service.amount ?? service.estimatedCost
            };
        })
    ];
}

export const buildAdminReportPdfBuffer = ({ range, summary, bills, cases, billingCases = [] }) =>
    new Promise((resolve, reject) => {
        const doc = new PDFDocument({
            size: "A4",
            layout: "landscape",
            margin: MARGIN,
            info: { Title: "CarSarthi Service & Billing Report", Author: "CarSarthi" }
        });
        const chunks = [];
        doc.on("data", (chunk) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        const width = doc.page.width - MARGIN * 2;
        const bottom = doc.page.height - 58;
        const generated = dateTime(new Date());
        const useFont = (size, bold) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
        const measure = (value, columnWidth, size = 10, bold = false) =>
            useFont(size, bold).heightOfString(value, { width: columnWidth, lineGap: 2 });
        const write = (value, x, y, columnWidth, { size = 10, bold = false, color = COLORS.ink, ...options } = {}) =>
            useFont(size, bold).fillColor(color).text(value, x, y, { width: columnWidth, lineGap: 2, ...options });
        const panel = (x, y, w, h, fill = COLORS.light) =>
            doc.roundedRect(x, y, w, h, 8).fillAndStroke(fill, COLORS.border);

        let pageNumber = 1;
        let y;
        const drawPage = () => {
            const pageWidth = doc.page.width;
            doc.rect(0, 0, pageWidth, 90).fill(COLORS.navy);
            doc.rect(0, 90, pageWidth, 4).fill(COLORS.blue);
            doc.roundedRect(MARGIN, 22, 48, 48, 8).fill(COLORS.light);
            doc.image(LOGO_PATH, MARGIN + 3, 25, { fit: [42, 42], align: "center", valign: "center" });
            write("CarSarthi", 100, 23, width - 60, { size: 13, bold: true, color: COLORS.headerText });
            write("Service & Billing Report", 100, 43, width - 60, { size: 23, bold: true, color: COLORS.light });

            const footerY = doc.page.height - 40;
            doc.moveTo(MARGIN, footerY).lineTo(pageWidth - MARGIN, footerY).strokeColor(COLORS.border).stroke();
            const pageLabel = `Page ${pageNumber}`;
            useFont(8, false).fillColor(COLORS.muted)
                .text(`CarSarthi  ·  ${range?.label || "Service report"}`, MARGIN, footerY + 10, { lineBreak: false });
            doc.text(pageLabel, pageWidth - MARGIN - doc.widthOfString(pageLabel), footerY + 10, { lineBreak: false });
            y = 111;
        };
        const nextPage = () => {
            doc.addPage();
            pageNumber += 1;
            drawPage();
        };
        const section = (name, count, continued = false) => {
            write(continued ? `${name} (continued)` : `${name} (${count})`, MARGIN, y, width, {
                size: 15, bold: true, color: COLORS.navy
            });
            y += 26;
        };

        drawPage();
        write(range?.label || "Reporting period", MARGIN, y, width - 165, { size: 14, bold: true });
        write(`Generated ${generated} IST`, MARGIN + width - 165, y + 3, 165, { size: 8, align: "right", color: COLORS.muted });
        y += 26;
        if (range?.q) {
            const search = `Applied search · ${range.q.replace(/\s+/g, " ").slice(0, 160)}${range.q.length > 160 ? "…" : ""}`;
            write(search, MARGIN, y, width, { size: 9, color: COLORS.muted });
            y += measure(search, width, 9) + 10;
        }

        const invoiceTotals = new Map();
        for (const invoice of bills) {
            const currency = invoice.currency || "INR";
            invoiceTotals.set(currency, (invoiceTotals.get(currency) ?? 0) + Number(invoice.totalAmount ?? 0));
        }

        const figures = [
            ["Service cases", [String(summary?.totalCases ?? cases.length)]],
            ["Completed cases", [String(summary?.completedServices ?? 0)]],
            ["Invoices issued", [String(bills.length)]],
            ["Total billed", invoiceTotals.size
                ? [...invoiceTotals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, total]) => money(total, currency))
                : [money(0, summary?.currency)]]
        ];
        const tileWidth = (width - 30) / figures.length;
        for (const [index, [label, amounts]] of figures.entries()) {
            const x = MARGIN + index * (tileWidth + 10);
            panel(x, y, tileWidth, 61, COLORS.panel);
            write(label, x + 12, y + 8, tileWidth - 24, { size: 9, color: COLORS.muted });
            for (const [line, amount] of amounts.entries()) {
                write(amount, x + 12, y + 23 + line * 16, tileWidth - 24, {
                    size: amounts.length > 1 ? 12 : 15, bold: true, color: COLORS.navy
                });
            }
        }
        y += 78;

        const caseIds = new Set(cases.map(({ id }) => id));
        const linkedBookings = new Map(billingCases.map((booking) => [String(booking._id), booking]));
        const reportCases = [...cases];
        for (const invoice of bills) {
            if (caseIds.has(invoice.serviceRequestId)) continue;
            const booking = linkedBookings.get(invoice.serviceRequestId);
            reportCases.push({
                bookingReference: invoice.bookingReference,
                package: booking?.packageSnapshot,
                packageId: booking?.packageId,
                inspectionReport: booking?.inspectionReport,
                status: booking?.status,
                scheduledDate: booking?.scheduledDate,
                invoice
            });
        }

        const columns = [
            ["Case / status", 0.106],
            ["Customer / ID", 0.133],
            ["Vehicle", 0.125],
            ["Inspector / ID", 0.112],
            ["Technician / ID", 0.112],
            ["Service / ID", 0.17],
            ["Price", 0.08, "right"],
            ["Invoice no.", 0.082],
            ["Total", 0.08, "right"]
        ].map(([label, portion, align]) => ({ label, width: width * portion, align }));
        let left = MARGIN;
        for (const column of columns) {
            column.x = left;
            left += column.width;
        }
        const horizontalRule = (at) =>
            doc.moveTo(MARGIN, at).lineTo(MARGIN + width, at).strokeColor(COLORS.border).lineWidth(0.5).stroke();
        const drawTableHeader = (continued = false) => {
            section("Service & invoice details", reportCases.length, continued);
            doc.rect(MARGIN, y, width, 23).fill(COLORS.navy);
            for (const { label, x, width: columnWidth, align } of columns) {
                write(label, x + 6, y + 6, columnWidth - 12, { size: 8, bold: true, color: COLORS.light, align });
            }
            y += 23;
        };
        const layoutCells = (cells) => cells.map((lines, index) => {
            const columnWidth = columns[index].width - 12;
            return lines.map((text, line) => {
                const bold = line === 0;
                let size = bold ? 8.5 : 7.5;
                if (/^[a-f\d]{24}$/i.test(text) || /^CC-(BK|INV)-\d+$/i.test(text) || /^(INR|USD) /.test(text)) {
                    const textWidth = useFont(size, bold).widthOfString(text);
                    if (textWidth > columnWidth) size *= (columnWidth - 0.5) / textWidth;
                }
                return { text, bold, size, height: measure(text, columnWidth, size, bold) };
            });
        });
        const rowHeight = (layout) => Math.max(...layout.map((lines) =>
            lines.reduce((height, entry) => height + entry.height, 0)
        )) + 14;

        drawTableHeader();
        if (!reportCases.length) {
            write("No cases or invoices match this report.", MARGIN, y + 12, width, { color: COLORS.muted });
        }
        for (const [index, item] of reportCases.entries()) {
            const invoice = item.invoice;
            const quote = invoice ? null : getBookingQuote(item.package, item.inspectionReport);
            const currency = (invoice ?? quote)?.currency || item.package?.currency || "INR";
            const total = (invoice ?? quote)?.totalAmount ?? item.package?.basePrice;
            const vehicle = invoice?.vehicleSnapshot ?? item.vehicle;
            const bookingReference = item.bookingReference || item.id || "";
            const inspector = invoice?.inspectorSnapshot;
            const technician = invoice?.technicianSnapshot;
            const services = getCaseServices(item, invoice, quote);

            for (const [serviceIndex, service] of services.entries()) {
                const first = serviceIndex === 0;
                const cells = [
                    first ? cell(bookingReference, STATUS_LABELS[item.status] || (invoice ? "Invoiced" : "")) : [],
                    first ? person(invoice?.customerSnapshot?.name || item.customer?.name,
                        invoice?.customerId || item.customerId || item.customer?.id, "Unavailable") : [],
                    first ? cell(vehicleName(vehicle) || "Unavailable",
                        withDetail(vehicle?.registrationNumber, withDetail(vehicle?.year, vehicle?.fuelType))) : [],
                    first ? person(inspector?.name || item.assignedInspector?.name,
                        inspector?.employeeId || item.assignedInspector?.employeeId || invoice?.inspectorId || item.inspectorId) : [],
                    first ? person(technician?.name || item.assignedTechnician?.name,
                        technician?.employeeId || item.assignedTechnician?.employeeId || invoice?.technicianId || item.technicianId) : [],
                    cell(service.name, service.id || (first ? "ID unavailable" : "No catalog ID")),
                    service.price == null ? [] : cell(money(service.price, currency)),
                    first ? cell(invoice?.invoiceNumber || "Not issued") : [],
                    first && total != null ? cell(money(total, currency), invoice ? "Invoiced" : quote ? "Estimated" : "Package only") : []
                ];
                let layout = layoutCells(cells);
                let height = rowHeight(layout);
                if (y + height > bottom) {
                    nextPage();
                    drawTableHeader(true);
                    if (!first) {
                        cells[0] = cell(bookingReference, "Continued");
                        layout = layoutCells(cells);
                        height = rowHeight(layout);
                    }
                }

                if (index % 2) doc.rect(MARGIN, y, width, height).fill(COLORS.panel);
                if (first) horizontalRule(y);
                else doc.moveTo(columns[5].x, y).lineTo(columns[7].x, y).strokeColor(COLORS.border).stroke();

                for (const [columnIndex, lines] of layout.entries()) {
                    const { x, width: columnWidth, align } = columns[columnIndex];
                    let top = y + 7;
                    for (const line of lines) {
                        write(line.text, x + 6, top, columnWidth - 12,
                            { size: line.size, bold: line.bold, align, color: line.bold ? COLORS.ink : COLORS.muted });
                        top += line.height;
                    }
                }
                y += height;
            }
        }

        if (reportCases.length) {
            horizontalRule(y);
            const note = "Case totals include all applicable charges.";
            if (y + 24 > bottom) {
                write(note, MARGIN, bottom + 4, width, { size: 8, color: COLORS.muted });
            } else {
                write(note, MARGIN, y + 10, width, { size: 8, color: COLORS.muted });
            }
        }

        doc.end();
    });
