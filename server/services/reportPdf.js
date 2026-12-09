import PDFDocument from "pdfkit";

const money = (amount, currency = "INR") => {
    const val = Number(amount || 0).toFixed(2);
    return currency === "USD" ? `$${val}` : `INR ${val}`;
};

const fmtDateTime = (val) => {
    if (!val) return "—";
    try {
        return new Date(val).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
    } catch {
        return String(val);
    }
};

/**
 * Generates a consolidated multi-page A4 PDF operational & billing report
 * containing period KPIs, all bills, customer details, inspector checks/reports,
 * and technician visits.
 */
export const buildAdminReportPdfBuffer = ({ range, summary, bills, cases }) =>
    new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margin: 40 });
        const chunks = [];
        doc.on("data", (chunk) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        const pageWidth = doc.page.width;
        const contentWidth = pageWidth - 80;
        const currency = summary?.currency || "INR";

        const drawHeader = () => {
            doc.rect(0, 0, pageWidth, 84).fill("#142640");
            doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(19).text("CarCare", 40, 22);
            doc.font("Helvetica").fontSize(9.5).fillColor("#c9d9f0")
                .text("Operational Activity, Staff Visits & Billing Report", 40, 47);
            doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(13)
                .text(range?.label || "Report", 280, 24, { align: "right", width: contentWidth - 240 });
            doc.font("Helvetica").fontSize(8.5).fillColor("#c9d9f0")
                .text(`Generated: ${fmtDateTime(new Date())}`, 280, 44, { align: "right", width: contentWidth - 240 });
            if (range?.q) {
                doc.text(`Search filter: "${range.q}"`, 280, 58, { align: "right", width: contentWidth - 240 });
            }
        };

        const ensureSpace = (needed = 90) => {
            if (y + needed > doc.page.height - 52) {
                doc.addPage();
                y = 44;
            }
        };

        drawHeader();
        let y = 100;

        // Executive Summary Grid
        doc.roundedRect(40, y, contentWidth, 64, 6).fillAndStroke("#f4f6f9", "#d8e0ea");
        const kpis = [
            ["Total Cases", String(summary?.totalCases ?? 0)],
            ["Inspector Checks", String(summary?.inspectionsDone ?? 0)],
            ["Technician Visits", String(summary?.technicianVisits ?? 0)],
            ["Bills Issued", String(summary?.billsCount ?? 0)],
            ["Total Billed", money(summary?.totalRevenue ?? 0, currency)]
        ];
        const colW = contentWidth / kpis.length;
        kpis.forEach(([label, val], idx) => {
            const x = 48 + idx * colW;
            doc.fillColor("#4b5c72").font("Helvetica").fontSize(8).text(label, x, y + 12, { width: colW - 10 });
            doc.fillColor("#142640").font("Helvetica-Bold").fontSize(12).text(val, x, y + 26, { width: colW - 10 });
        });
        doc.fillColor("#4b5c72").font("Helvetica").fontSize(8).text(
            `Revenue Breakdown — Package: ${money(summary?.packageRevenue, currency)} · Labor: ${money(summary?.laborRevenue, currency)} · Parts: ${money(summary?.partsRevenue, currency)}`,
            48,
            y + 47,
            { width: contentWidth - 16 }
        );
        y += 80;

        // Section 1: All Bills
        doc.fillColor("#142640").font("Helvetica-Bold").fontSize(12).text(`1. All Generated Bills (${bills.length})`, 40, y);
        y += 18;

        if (bills.length === 0) {
            doc.fillColor("#4b5c72").font("Helvetica").fontSize(9.5).text("No bills issued in this selected period.", 40, y);
            y += 22;
        } else {
            const drawBillsHeader = () => {
                doc.rect(40, y, contentWidth, 22).fill("#eef2f7");
                doc.fillColor("#172337").font("Helvetica-Bold").fontSize(8);
                doc.text("Invoice / Ref", 46, y + 7, { width: 82 });
                doc.text("Customer", 130, y + 7, { width: 96 });
                doc.text("Vehicle", 228, y + 7, { width: 88 });
                doc.text("Inspector", 318, y + 7, { width: 78 });
                doc.text("Technician", 398, y + 7, { width: 78 });
                doc.text("Total", 478, y + 7, { width: 72, align: "right" });
                y += 24;
            };
            drawBillsHeader();

            for (const inv of bills) {
                if (y + 34 > doc.page.height - 48) {
                    doc.addPage();
                    y = 44;
                    drawBillsHeader();
                }
                const c = inv.customerSnapshot || {};
                const v = inv.vehicleSnapshot || {};
                const insp = inv.inspectorSnapshot || {};
                const tech = inv.technicianSnapshot || {};
                doc.fillColor("#172337").font("Helvetica-Bold").fontSize(8)
                    .text(inv.invoiceNumber, 46, y, { width: 82 });
                doc.font("Helvetica").fontSize(7.5).fillColor("#4b5c72")
                    .text(inv.bookingReference, 46, y + 10, { width: 82 });

                doc.fillColor("#172337").fontSize(8).text(c.name || "—", 130, y, { width: 96 });
                doc.fillColor("#4b5c72").fontSize(7.2).text(c.phone || c.email || "", 130, y + 10, { width: 96 });

                doc.fillColor("#172337").fontSize(8).text(`${v.makeName || ""} ${v.modelName || ""}`.trim() || "—", 228, y, { width: 88 });
                doc.fillColor("#4b5c72").fontSize(7.2).text(v.registrationNumber || v.vehicleCategory || "", 228, y + 10, { width: 88 });

                doc.fillColor("#172337").fontSize(8).text(insp.name || "—", 318, y, { width: 78 });
                doc.fillColor("#4b5c72").fontSize(7.2).text(insp.employeeId || "", 318, y + 10, { width: 78 });

                doc.fillColor("#172337").fontSize(8).text(tech.name || "—", 398, y, { width: 78 });
                doc.fillColor("#4b5c72").fontSize(7.2).text(tech.employeeId || "", 398, y + 10, { width: 78 });

                doc.fillColor("#142640").font("Helvetica-Bold").fontSize(8.5)
                    .text(money(inv.totalAmount, inv.currency), 478, y, { width: 72, align: "right" });
                doc.font("Helvetica").fontSize(7).fillColor("#4b5c72")
                    .text(fmtDateTime(inv.issuedAt), 478, y + 10, { width: 72, align: "right" });

                y += 26;
                doc.moveTo(40, y - 3).lineTo(pageWidth - 40, y - 3).strokeColor("#e5eaf1").lineWidth(0.6).stroke();
            }
            y += 10;
        }

        // Section 2: Inspector Checks, Technician Visits & Full Case Data
        ensureSpace(60);
        doc.fillColor("#142640").font("Helvetica-Bold").fontSize(12)
            .text(`2. Inspector Checks, Technician Visits & Participant Details (${cases.length})`, 40, y);
        y += 18;

        if (cases.length === 0) {
            doc.fillColor("#4b5c72").font("Helvetica").fontSize(9.5).text("No booking activity found in this selected period.", 40, y);
        } else {
            for (const item of cases) {
                const findings = item.inspectionReport?.findings || "No inspection report submitted yet.";
                const partsText = item.inspectionReport?.requiresParts && item.inspectionReport?.requiredParts?.length
                    ? item.inspectionReport.requiredParts.map((p) => `${p.name} x${p.quantity} (${money(p.estimatedUnitCost, item.package?.currency)})`).join(", ")
                    : "None";
                const estimatedBlockHeight = 132 + (findings.length > 90 ? 18 : 0) + (partsText.length > 80 ? 14 : 0);
                ensureSpace(estimatedBlockHeight);

                const boxTop = y;
                doc.roundedRect(40, boxTop, contentWidth, estimatedBlockHeight - 10, 6).fillAndStroke("#ffffff", "#d8e0ea");
                doc.rect(40, boxTop, contentWidth, 22).fill("#f4f6f9");

                doc.fillColor("#142640").font("Helvetica-Bold").fontSize(9)
                    .text(`${item.bookingReference} — ${item.package?.name || "Service"} (${String(item.status || "").replaceAll("_", " ").toUpperCase()})`, 48, boxTop + 7, { width: 340 });
                doc.font("Helvetica").fontSize(8).fillColor("#4b5c72")
                    .text(`Slot: ${item.scheduledDate} ${item.timeSlot}`, 390, boxTop + 7, { width: 155, align: "right" });

                let cy = boxTop + 28;
                const cust = item.customer || {};
                const v = item.vehicle || {};
                doc.fillColor("#172337").font("Helvetica-Bold").fontSize(8).text("Customer & Vehicle:", 48, cy);
                doc.font("Helvetica").fontSize(8).fillColor("#334155").text(
                    `${cust.name || "—"} | ${cust.email || "—"} | ${cust.phone || "—"} | ${v.makeName || ""} ${v.modelName || ""} (${v.registrationNumber || "No plate"}, ${v.fuelType || ""})`,
                    138,
                    cy,
                    { width: contentWidth - 106 }
                );
                cy += 14;

                const insp = item.assignedInspector;
                doc.fillColor("#172337").font("Helvetica-Bold").fontSize(8).text("Inspector Check:", 48, cy);
                doc.font("Helvetica").fontSize(8).fillColor("#334155").text(
                    insp
                        ? `${insp.name} (${insp.employeeId}) | ${insp.email} | ${insp.phone || "—"} | Checked: ${fmtDateTime(item.inspectionCompletedAt)} | Quote: ${item.quotationDecision?.decision || "pending"}`
                        : "Not assigned yet",
                    138,
                    cy,
                    { width: contentWidth - 106 }
                );
                cy += 14;

                doc.fillColor("#172337").font("Helvetica-Bold").fontSize(8).text("Findings & Parts:", 48, cy);
                doc.font("Helvetica").fontSize(7.8).fillColor("#475569").text(
                    `${findings} | Parts: ${partsText}`,
                    138,
                    cy,
                    { width: contentWidth - 106 }
                );
                cy += findings.length > 90 || partsText.length > 80 ? 28 : 16;

                const tech = item.assignedTechnician;
                doc.fillColor("#172337").font("Helvetica-Bold").fontSize(8).text("Technician Visit:", 48, cy);
                doc.font("Helvetica").fontSize(8).fillColor("#334155").text(
                    tech
                        ? `${tech.name} (${tech.employeeId}) | ${tech.email} | ${tech.phone || "—"} | Completed: ${fmtDateTime(item.completedAt)}${item.serviceNotes ? ` | Notes: ${item.serviceNotes}` : ""}`
                        : "Not assigned / not completed",
                    138,
                    cy,
                    { width: contentWidth - 106 }
                );
                cy += 16;

                doc.fillColor("#172337").font("Helvetica-Bold").fontSize(8).text("Bill Status:", 48, cy);
                doc.font("Helvetica-Bold").fontSize(8).fillColor(item.invoice ? "#176439" : "#64748b").text(
                    item.invoice
                        ? `${item.invoice.invoiceNumber} — Total ${money(item.invoice.totalAmount, item.invoice.currency)} (Pkg ${money(item.invoice.packageAmount, item.invoice.currency)} + Labor ${money(item.invoice.laborAmount, item.invoice.currency)} + Parts ${money(item.invoice.partsAmount, item.invoice.currency)})`
                        : "No bill generated yet",
                    138,
                    cy,
                    { width: contentWidth - 106 }
                );

                y = boxTop + estimatedBlockHeight;
            }
        }

        doc.end();
    });
