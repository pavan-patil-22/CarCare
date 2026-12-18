const EARTH_RADIUS_KM = 6371;
const toRad = (deg) => (deg * Math.PI) / 180;

export const haversineDistanceKm = (lat1, lng1, lat2, lng2, { exact = false } = {}) => {
    if (
        ![lat1, lng1, lat2, lng2].every(Number.isFinite)
    ) {
        return null;
    }

    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.min(1,
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
    );
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = EARTH_RADIUS_KM * c;
    return exact ? distance : Math.round(distance * 10) / 10;
};

export const isInServiceArea = (location, { maxServiceRadiusKm, serviceCenter }) => {
    if (maxServiceRadiusKm === null || !serviceCenter) return true;
    const distance = haversineDistanceKm(
        serviceCenter.lat, serviceCenter.lng, location?.lat, location?.lng, { exact: true }
    );
    return distance !== null && distance <= maxServiceRadiusKm;
};
