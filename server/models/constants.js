export const VEHICLE_CATEGORIES = Object.freeze([
    "hatchback",
    "sedan",
    "suv",
    "mpv",
    "luxury",
    "ev",
    "hybrid",
    "commercial_light",
    "motorcycle"
]);

export const WORKING_DAYS = Object.freeze([
    "mon",
    "tue",
    "wed",
    "thu",
    "fri",
    "sat",
    "sun"
]);

export const EMPLOYMENT_STATUS = Object.freeze({
    INVITED: "invited",
    ACTIVE: "active",
    ON_LEAVE: "on_leave",
    SUSPENDED: "suspended",
    TERMINATED: "terminated"
});

export const ALL_EMPLOYMENT_STATUS = Object.freeze(Object.values(EMPLOYMENT_STATUS));

export const AVAILABILITY_STATUS = Object.freeze({
    AVAILABLE: "available",
    BUSY: "busy",
    OFFLINE: "offline",
    ON_LEAVE: "on_leave"
});

export const ALL_AVAILABILITY_STATUS = Object.freeze(Object.values(AVAILABILITY_STATUS));

export const INVITATION_STATUS = Object.freeze({
    NONE: "none",
    PENDING: "pending",
    ACCEPTED: "accepted",
    REVOKED: "revoked",
    EXPIRED: "expired"
});

export const ALL_INVITATION_STATUS = Object.freeze(Object.values(INVITATION_STATUS));

export const CURRENCIES = Object.freeze(["INR", "USD"]);
