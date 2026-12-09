export const ACCOUNT_STATUS = Object.freeze({

    PENDING: "pending",

    ACTIVE: "active",

    SUSPENDED: "suspended",

    INACTIVE: "inactive"

});

export const ALL_ACCOUNT_STATUS = Object.freeze(
    Object.values(ACCOUNT_STATUS)
);