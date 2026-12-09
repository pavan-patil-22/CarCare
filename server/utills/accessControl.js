import {
    ROLES,
    ALL_ROLES,
    STAFF_ROLES
} from "../middleware/role.js";


export const isValidRole = (role) => {

    return ALL_ROLES.includes(role);

};


export const isStaff = (role) => {

    return STAFF_ROLES.includes(role);

};


export const canManageRole = (actorRole, targetRole) => {

    return actorRole === ROLES.ADMIN &&
        [
            ROLES.CUSTOMER,
            ...STAFF_ROLES
        ].includes(targetRole);

};