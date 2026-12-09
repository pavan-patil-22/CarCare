export const ROLES = Object.freeze({

    ADMIN: "admin",

    CUSTOMER: "customer",

    INSPECTOR: "inspector",

    TECHNICIAN: "technician"

});


export const ALL_ROLES = Object.freeze(
    Object.values(ROLES)
);


export const STAFF_ROLES = Object.freeze([

    ROLES.INSPECTOR,

    ROLES.TECHNICIAN

]);