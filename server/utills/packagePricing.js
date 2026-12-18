const round2 = (value) => Number(Number(value || 0).toFixed(2));

const sameText = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

export const resolveCatalogItemPrice = (catalogItem, vehicle = null) => {
    if (!catalogItem) return { unitPrice: 0, matchedCar: false };
    const vehiclePrices = Array.isArray(catalogItem.vehiclePrices) ? catalogItem.vehiclePrices : [];
    const targetModelId = vehicle?.modelId ? String(vehicle.modelId) : vehicle?.id ? String(vehicle.id) : "";

    if (targetModelId) {
        const byId = vehiclePrices.find((vp) => String(vp.modelId) === targetModelId);
        if (byId) return { unitPrice: Number(byId.unitPrice ?? 0), matchedCar: true };
    }
    if (vehicle?.makeName && vehicle?.modelName) {
        const byName = vehiclePrices.find(
            (vp) => sameText(vp.makeName, vehicle.makeName) && sameText(vp.modelName, vehicle.modelName)
        );
        if (byName) return { unitPrice: Number(byName.unitPrice ?? 0), matchedCar: true };
    }

    return { unitPrice: Number(catalogItem.unitPrice ?? 0), matchedCar: false };
};

export const computePackageDiscount = (subtotal, discountType = "percent", discountValue = 0) => {
    const cleanSubtotal = Math.max(0, Number(subtotal || 0));
    const cleanValue = Math.max(0, Number(discountValue || 0));
    if (cleanValue <= 0 || cleanSubtotal <= 0) return 0;
    if (discountType === "fixed") {
        return round2(Math.min(cleanSubtotal, cleanValue));
    }
    return round2((cleanSubtotal * Math.min(100, cleanValue)) / 100);
};

export const resolvePackagePricing = (pkg, catalogItemMap = null, vehicle = null) => {
    const included = Array.isArray(pkg?.includedItems) ? pkg.includedItems : [];
    if (included.length > 0) {
        const items = included.map((entry) => {
            const cat = catalogItemMap?.get(String(entry.catalogItemId)) || entry;
            const { unitPrice, matchedCar } = resolveCatalogItemPrice(cat, vehicle);
            const qty = Math.max(1, Number(entry.quantity ?? 1));
            return {
                catalogItemId: entry.catalogItemId ?? null,
                name: cat.name || entry.name,
                itemType: cat.itemType || entry.itemType || "service",
                unitPrice: round2(unitPrice),
                quantity: qty,
                lineTotal: round2(unitPrice * qty),
                matchedCar
            };
        });
        const subtotal = round2(items.reduce((sum, i) => sum + i.lineTotal, 0));
        const discountAmount = computePackageDiscount(subtotal, pkg.discountType, pkg.discountValue);
        const finalPrice = round2(Math.max(0, subtotal - discountAmount));
        return {
            items,
            subtotal,
            discountType: pkg.discountType || "percent",
            discountValue: Number(pkg.discountValue ?? 0),
            discountAmount,
            finalPrice
        };
    }

    const subtotal = round2(pkg?.basePrice ?? 0);
    const discountAmount = computePackageDiscount(subtotal, pkg?.discountType, pkg?.discountValue);
    const finalPrice = round2(Math.max(0, subtotal - discountAmount));
    return {
        items: [],
        subtotal,
        discountType: pkg?.discountType || "percent",
        discountValue: Number(pkg?.discountValue ?? 0),
        discountAmount,
        finalPrice
    };
};
