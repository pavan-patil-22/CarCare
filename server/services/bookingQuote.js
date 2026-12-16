const roundAmount = (amount) => Number(amount.toFixed(2));

export function getBookingQuote(packageSnapshot, report) {
    if (!report) return null;

    const originalPackageAmount = packageSnapshot?.basePrice ?? 0;
    const packageAmount = report.planModified
        ? report.modifiedPackagePrice ?? originalPackageAmount
        : originalPackageAmount;
    const services = report.planModified ? report.addedCustomServices ?? [] : [];
    const customServicesAmount = roundAmount(services.reduce(
        (sum, service) => sum + roundAmount(service.estimatedCost ?? 0), 0
    ));
    const partsAmount = roundAmount((report.requiredParts ?? []).reduce(
        (sum, part) => sum + roundAmount(part.quantity * part.estimatedUnitCost), 0
    ));
    const laborAmount = report.estimatedLaborCost ?? 0;

    return {
        originalPackageAmount,
        packageAmount,
        customServicesAmount,
        laborAmount,
        partsAmount,
        totalAmount: roundAmount(packageAmount + customServicesAmount + laborAmount + partsAmount),
        currency: packageSnapshot?.currency ?? "INR"
    };
}
