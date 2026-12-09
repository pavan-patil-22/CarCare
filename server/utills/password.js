import argon2 from "argon2";

export const hashPassword = async (password) => {

    if (
        typeof password !== "string" ||
        password.length < 4 ||
        password.length > 128
    ) {
        throw new Error("Invalid password length");
    }

    return await argon2.hash(password, {

        type: argon2.argon2id,

        memoryCost: 19456,

        timeCost: 2,

        parallelism: 1

    });

};

export const verifyPassword = async (
    password,
    passwordHash
) => {

    if (
        typeof password !== "string" ||
        password.length > 128 ||
        typeof passwordHash !== "string"
    ) {
        return false;
    }

    return await argon2.verify(
        passwordHash,
        password
    );

};