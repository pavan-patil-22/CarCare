import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ServiceRequest } from "../models/ServiceRequest.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { condition } from "../utills/auth.js";

const formatMoney = (amount, currency = "INR") => {
    const num = Number(amount || 0).toFixed(2);
    return currency === "USD" ? `$${num}` : `INR ${num}`;
};

const readLocalPdfImage = (uploadsDir, publicUrl) => {
    if (!uploadsDir || typeof publicUrl !== "string" || !publicUrl.startsWith("/api/uploads/")) return null;
    const relative = publicUrl.slice("/api/uploads/".length);
    const [folder, filename, extra] = relative.split("/");
    if (extra !== undefined || !["makes", "models"].includes(folder) || !/^[a-f\d-]+\.(png|jpg)$/i.test(filename)) {
        return null;
    }
    const target = path.resolve(uploadsDir, folder, filename);
    const base = path.resolve(uploadsDir, folder);
    if (!target.startsWith(base + path.sep) || !fs.existsSync(target)) return null;
    return fs.readFileSync(target);
};

const isPdfKitImage = (buf) => (
    Buffer.isBuffer(buf) &&
    buf.length >= 12 &&
    ((buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) ||
     (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff))
);

const readRemotePdfImage = async (publicUrl) => {
    if (typeof publicUrl !== "string" || !publicUrl.startsWith("https://res.cloudinary.com/")) return null;
    const deliveryUrl = /\.webp(\?|$)/i.test(publicUrl)
        ? publicUrl.replace("/image/upload/", "/image/upload/f_jpg,q_auto/")
        : publicUrl;
    try {
        const res = await fetch(deliveryUrl, { signal: AbortSignal.timeout(4000) });
        if (!res.ok) return null;
        const len = Number(res.headers.get("content-length") || 0);
        if (len > 4 * 1024 * 1024) return null;
        const buffer = Buffer.from(await res.arrayBuffer());
        return buffer.length <= 4 * 1024 * 1024 && isPdfKitImage(buffer) ? buffer : null;
    } catch {
        return null;
    }
};

const resolvePdfImageBuffer = async (uploadsDir, publicUrl) => {
    try {
        return readLocalPdfImage(uploadsDir, publicUrl) || await readRemotePdfImage(publicUrl);
    } catch {
        return null;
    }
};

export const buildInvoicePdfBuffer = async (invoice, uploadsDir = "") => {
    const v = invoice.vehicleSnapshot || {};
    const imgBuffer =
        (await resolvePdfImageBuffer(uploadsDir, v.imageUrl)) ||
        (await resolvePdfImageBuffer(uploadsDir, v.makeLogoUrl));

    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margin: 48 });
        const chunks = [];
        doc.on("data", (chunk) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        // Header banner
        doc.rect(0, 0, doc.page.width, 92).fill("#142640");
        doc.fillColor("#ffffff").fontSize(22).font("Helvetica-Bold").text("CarSarthi", 48, 28);
        doc.fontSize(10).font("Helvetica").fillColor("#c9d9f0")
            .text("Your car Our care · Doorstep Vehicle Inspection & Service", 48, 56);
        doc.fillColor("#ffffff").fontSize(16).font("Helvetica-Bold")
            .text("SERVICE INVOICE", 340, 32, { align: "right", width: 207 });
        doc.fontSize(10).font("Helvetica")
            .text(invoice.invoiceNumber, 340, 54, { align: "right", width: 207 });

        doc.fillColor("#172337");
        let y = 116;

        // Meta & Customer info
        doc.fontSize(10).font("Helvetica-Bold").text("Billed To", 48, y);
        doc.text("Invoice Details", 340, y);
        y += 16;

        doc.font("Helvetica").fontSize(10);
        doc.text(invoice.customerSnapshot.name, 48, y);
        doc.text(`Booking Ref: ${invoice.bookingReference}`, 340, y);
        y += 14;
        doc.text(invoice.customerSnapshot.email, 48, y);
        doc.text(`Issued: ${new Date(invoice.issuedAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}`, 340, y);
        y += 14;
        if (invoice.customerSnapshot.phone) {
            doc.text(invoice.customerSnapshot.phone, 48, y);
        }
        doc.text(`Status: ${String(invoice.status || "issued").toUpperCase()}`, 340, y);
        y += 14;
        doc.text(invoice.customerSnapshot.address, 48, y, { width: 260 });
        y += 32;

        // Vehicle box (with optional car image and full specs)
        const vehicleBoxHeight = 64;
        doc.roundedRect(48, y, 499, vehicleBoxHeight, 6).fillAndStroke("#f4f6f9", "#d8e0ea");
        if (imgBuffer) {
            try {
                doc.image(imgBuffer, 58, y + 8, { fit: [76, 48], align: "center", valign: "center" });
            } catch {
                // Ignore unsupported image buffers cleanly
            }
        }
        const vx = imgBuffer ? 146 : 62;
        const vw = imgBuffer ? 390 : 474;
        doc.fillColor("#172337").font("Helvetica-Bold").fontSize(10)
            .text(
                `Vehicle: ${v.makeName || ""} ${v.modelName || ""}${v.nickname ? ` (${v.nickname})` : ""}`,
                vx,
                y + 10,
                { width: vw }
            );
        const vehicleMeta = [
            `Category: ${String(v.vehicleCategory || "").toUpperCase()}`,
            `Fuel: ${String(v.fuelType || "").toUpperCase()}`,
            v.year ? `Year: ${v.year}` : "",
            v.color ? `Color: ${v.color}` : "",
            v.registrationNumber ? `Reg: ${v.registrationNumber}` : "",
            v.ownershipType ? `Ownership: ${v.ownershipType}` : ""
        ].filter(Boolean).join(" · ");
        doc.font("Helvetica").fontSize(9).fillColor("#4b5c72").text(vehicleMeta, vx, y + 26, { width: vw });
        y += vehicleBoxHeight + 12;

        // Service Team (Inspector & Technician)
        const insp = invoice.inspectorSnapshot || {};
        const tech = invoice.technicianSnapshot || {};
        doc.roundedRect(48, y, 499, 34, 6).fillAndStroke("#f8fafc", "#e2e8f0");
        doc.fillColor("#172337").font("Helvetica-Bold").fontSize(9)
            .text("Inspector:", 62, y + 11);
        doc.font("Helvetica")
            .text(
                insp.name ? `${insp.name}${insp.employeeId ? ` (${insp.employeeId})` : ""}` : "N/A",
                114,
                y + 11,
                { width: 175 }
            );
        doc.font("Helvetica-Bold").text("Technician:", 300, y + 11);
        doc.font("Helvetica")
            .text(
                tech.name ? `${tech.name}${tech.employeeId ? ` (${tech.employeeId})` : ""}` : "N/A",
                362,
                y + 11,
                { width: 175 }
            );
        y += 48;

        // Table Header
        doc.rect(48, y, 499, 24).fill("#eef2f7");
        doc.fillColor("#172337").font("Helvetica-Bold").fontSize(9.5);
        doc.text("Item / Description", 58, y + 7, { width: 250 });
        doc.text("Qty", 315, y + 7, { width: 50, align: "right" });
        doc.text("Unit Price", 375, y + 7, { width: 80, align: "right" });
        doc.text("Amount", 460, y + 7, { width: 78, align: "right" });
        y += 28;

        const drawRow = (desc, qty, unit, total) => {
            if (y > 720) {
                doc.addPage();
                y = 48;
            }
            doc.font("Helvetica").fontSize(9.5).fillColor("#172337");
            doc.text(desc, 58, y, { width: 250 });
            doc.text(String(qty), 315, y, { width: 50, align: "right" });
            doc.text(formatMoney(unit, invoice.currency), 375, y, { width: 80, align: "right" });
            doc.text(formatMoney(total, invoice.currency), 460, y, { width: 78, align: "right" });
            y += 20;
            doc.moveTo(48, y - 4).lineTo(547, y - 4).strokeColor("#e5eaf1").lineWidth(0.75).stroke();
        };

        drawRow(
            `Service Package${invoice.packageLineItem?.planModified ? " (Customized Plan)" : ""}: ${invoice.packageLineItem.name} (${invoice.packageLineItem.code})`,
            1,
            invoice.packageAmount,
            invoice.packageAmount
        );

        for (const svc of invoice.customServicesLineItems || []) {
            drawRow(`Custom Service: ${svc.name}${svc.notes ? ` (${svc.notes})` : ""}`, 1, svc.amount, svc.amount);
        }

        if (invoice.laborAmount > 0) {
            drawRow("Additional Approved Service Labor", 1, invoice.laborAmount, invoice.laborAmount);
        }

        for (const part of invoice.partsLineItems || []) {
            drawRow(`Part: ${part.name}`, part.quantity, part.unitCost, part.total);
        }

        y += 10;
        doc.font("Helvetica").fontSize(10).fillColor("#4b5c72");
        doc.text("Package Amount:", 330, y, { width: 125, align: "right" });
        doc.fillColor("#172337").text(formatMoney(invoice.packageAmount, invoice.currency), 460, y, { width: 78, align: "right" });
        y += 16;
        if (Number(invoice.customServicesAmount) > 0) {
            doc.fillColor("#4b5c72").text("Custom Services:", 330, y, { width: 125, align: "right" });
            doc.fillColor("#172337").text(formatMoney(invoice.customServicesAmount, invoice.currency), 460, y, { width: 78, align: "right" });
            y += 16;
        }
        doc.fillColor("#4b5c72").text("Labor Amount:", 330, y, { width: 125, align: "right" });
        doc.fillColor("#172337").text(formatMoney(invoice.laborAmount, invoice.currency), 460, y, { width: 78, align: "right" });
        y += 16;
        doc.fillColor("#4b5c72").text("Parts Amount:", 330, y, { width: 125, align: "right" });
        doc.fillColor("#172337").text(formatMoney(invoice.partsAmount, invoice.currency), 460, y, { width: 78, align: "right" });
        y += 20;

        doc.rect(325, y - 4, 222, 26).fill("#eef4fd");
        doc.font("Helvetica-Bold").fontSize(11).fillColor("#2157ad");
        doc.text("Total Amount:", 335, y + 3, { width: 120, align: "right" });
        doc.text(formatMoney(invoice.totalAmount, invoice.currency), 460, y + 3, { width: 78, align: "right" });
        y += 40;

        if (invoice.serviceNotes) {
            doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#172337").text("Service Notes:", 48, y);
            y += 14;
            doc.font("Helvetica").fontSize(9.5).fillColor("#4b5c72").text(invoice.serviceNotes, 48, y, { width: 499 });
            y += 28;
        }

        doc.font("Helvetica").fontSize(8.5).fillColor("#64748b")
            .text("Thank you for choosing CarSarthi (Your car Our care).", 48, 765, { align: "center", width: 499 });

        doc.end();
    });
};

export const serializeInvoiceSummary = (inv) => inv ? ({
    id: String(inv._id),
    invoiceNumber: inv.invoiceNumber,
    bookingReference: inv.bookingReference,
    serviceRequestId: String(inv.serviceRequestId),
    packageAmount: inv.packageAmount,
    customServicesAmount: inv.customServicesAmount ?? 0,
    laborAmount: inv.laborAmount,
    partsAmount: inv.partsAmount,
    totalAmount: inv.totalAmount,
    currency: inv.currency ?? "INR",
    issuedAt: inv.issuedAt,
    status: inv.status,
    emailDeliveryStatus: inv.emailDeliveryStatus ?? "pending",
    customerSnapshot: inv.customerSnapshot,
    vehicleSnapshot: inv.vehicleSnapshot,
    inspectorSnapshot: inv.inspectorSnapshot ?? null,
    technicianSnapshot: inv.technicianSnapshot ?? null,
    packageLineItem: inv.packageLineItem ?? null,
    customServicesLineItems: inv.customServicesLineItems ?? [],
    partsLineItems: inv.partsLineItems ?? [],
    serviceNotes: inv.serviceNotes ?? ""
}) : null;

export const enrichInvoices = async (invoices) => {
    const list = invoices.filter(Boolean);
    if (!list.length) return [];

    // Current invoices already store staff details. Only look up missing snapshots.
    const staffIds = [...new Set(list.flatMap((inv) => [
        !inv.inspectorSnapshot?.name && inv.inspectorId,
        !inv.technicianSnapshot?.name && inv.technicianId
    ]).filter(Boolean).map(String))];
    const missingVehicleSrIds = list
        .filter((inv) => !inv.vehicleSnapshot?.imageUrl)
        .map((inv) => inv.serviceRequestId)
        .filter(Boolean);

    const [users, profiles, requests] = await Promise.all([
        staffIds.length ? User.find({ _id: condition("$in", staffIds) }).select("name phone").lean() : [],
        staffIds.length ? StaffProfile.find({ userId: condition("$in", staffIds) }).select("userId employeeId").lean() : [],
        missingVehicleSrIds.length ? ServiceRequest.find({ _id: condition("$in", missingVehicleSrIds) }).select("vehicleId vehicleSnapshot").lean() : []
    ]);

    const vehicleIds = [...new Set(requests.map((r) => r.vehicleId).filter(Boolean).map(String))];
    const custVehicles = vehicleIds.length
        ? await CustomerVehicle.find({ _id: condition("$in", vehicleIds) }).select("modelId makeId year color nickname ownershipType").lean()
        : [];
    const modelIds = [...new Set(custVehicles.map((v) => v.modelId).filter(Boolean).map(String))];
    const makeIds = [...new Set(custVehicles.map((v) => v.makeId).filter(Boolean).map(String))];

    const [models, makes] = await Promise.all([
        modelIds.length ? VehicleModel.find({ _id: condition("$in", modelIds) }).select("imageUrl").lean() : [],
        makeIds.length ? VehicleMake.find({ _id: condition("$in", makeIds) }).select("logoUrl").lean() : []
    ]);

    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));
    const srMap = new Map(requests.map((r) => [String(r._id), r]));
    const cvMap = new Map(custVehicles.map((v) => [String(v._id), v]));
    const modelMap = new Map(models.map((m) => [String(m._id), m]));
    const makeMap = new Map(makes.map((m) => [String(m._id), m]));

    // Fallback catalog lookup by makeName + modelName when modelId is missing
    const catalogNeed = list.filter((inv) => {
        if (inv.vehicleSnapshot?.imageUrl) return false;
        const sr = srMap.get(String(inv.serviceRequestId));
        const cv = sr?.vehicleId ? cvMap.get(String(sr.vehicleId)) : null;
        return !(cv?.modelId && modelMap.get(String(cv.modelId))?.imageUrl);
    });
    const fallbackModelByKey = new Map();
    const fallbackMakeByName = new Map();
    if (catalogNeed.length) {
        const makeNames = [...new Set(catalogNeed.map((inv) => inv.vehicleSnapshot?.makeName).filter(Boolean))];
        const modelNames = [...new Set(catalogNeed.map((inv) => inv.vehicleSnapshot?.modelName).filter(Boolean))];
        const collation = { locale: "en", strength: 2 };
        const matchedMakes = await VehicleMake.find({ name: condition("$in", makeNames) })
            .collation(collation).select("name logoUrl").lean();
        for (const mk of matchedMakes) fallbackMakeByName.set(mk.name.toLowerCase(), mk);
        const matchedMakeIds = [...new Set(
            catalogNeed.map((inv) => fallbackMakeByName.get((inv.vehicleSnapshot?.makeName || "").toLowerCase())?._id).filter(Boolean)
        )];
        if (matchedMakeIds.length) {
            const matchedModels = await VehicleModel.find({
                makeId: condition("$in", matchedMakeIds), name: condition("$in", modelNames)
            }).collation(collation).select("makeId name imageUrl").lean();
            for (const md of matchedModels) {
                fallbackModelByKey.set(`${String(md.makeId)}:${md.name.toLowerCase()}`, md);
            }
        }
    }

    return list.map((inv) => {
        const inspUser = inv.inspectorId ? userMap.get(String(inv.inspectorId)) : null;
        const inspProfile = inv.inspectorId ? profileMap.get(String(inv.inspectorId)) : null;
        const techUser = inv.technicianId ? userMap.get(String(inv.technicianId)) : null;
        const techProfile = inv.technicianId ? profileMap.get(String(inv.technicianId)) : null;

        const sr = srMap.get(String(inv.serviceRequestId));
        const cv = sr?.vehicleId ? cvMap.get(String(sr.vehicleId)) : null;
        const md = cv?.modelId ? modelMap.get(String(cv.modelId)) : null;
        const mk = cv?.makeId ? makeMap.get(String(cv.makeId)) : null;

        const vSnap = inv.vehicleSnapshot || {};
        const fbMake = !vSnap.makeLogoUrl ? fallbackMakeByName.get((vSnap.makeName || "").toLowerCase()) : null;
        const fbModel = (!vSnap.imageUrl && fbMake)
            ? fallbackModelByKey.get(`${String(fbMake._id)}:${(vSnap.modelName || "").toLowerCase()}`)
            : null;

        return {
            ...inv,
            vehicleSnapshot: {
                ...vSnap,
                year: vSnap.year ?? cv?.year ?? null,
                color: vSnap.color || cv?.color || "",
                nickname: vSnap.nickname || cv?.nickname || "",
                ownershipType: vSnap.ownershipType || cv?.ownershipType || "own",
                imageUrl: vSnap.imageUrl || sr?.vehicleSnapshot?.imageUrl || md?.imageUrl || fbModel?.imageUrl || "",
                makeLogoUrl: vSnap.makeLogoUrl || sr?.vehicleSnapshot?.makeLogoUrl || mk?.logoUrl || fbMake?.logoUrl || ""
            },
            inspectorSnapshot: inv.inspectorSnapshot?.name ? inv.inspectorSnapshot : {
                name: inspUser?.name ?? "",
                employeeId: inspProfile?.employeeId ?? "",
                phone: inspUser?.phone ?? ""
            },
            technicianSnapshot: inv.technicianSnapshot?.name ? inv.technicianSnapshot : {
                name: techUser?.name ?? "",
                employeeId: techProfile?.employeeId ?? "",
                phone: techUser?.phone ?? ""
            }
        };
    });
};

export const sendInvoicePdfResponse = async (res, invoice, uploadsDir = "") => {
    const [enriched] = await enrichInvoices([invoice]);
    const buffer = await buildInvoicePdfBuffer(enriched || invoice, uploadsDir);
    const invNumber = (enriched || invoice).invoiceNumber;
    const disposition = res.req?.query?.download === "1" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${disposition}; filename="${invNumber}.pdf"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Length", String(buffer.length));
    return res.send(buffer);
};
