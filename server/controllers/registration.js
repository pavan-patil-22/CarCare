import { randomInt } from "node:crypto";
import mongoose from "mongoose";
import User from "../models/User.js";
import { PendingRegistration } from "../models/auth.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { ROLES } from "../middleware/role.js";
import { CONSENT_VERSION, MINUTE, OTP_COOLDOWN, OTP_LIFETIME, REGISTRATION_LIFETIME } from "../config/auth.js";
import { hashPassword } from "../utills/password.js";
import { audit, condition, digest, fail, isToken, randomToken, sign, withinLimit } from "../utills/auth.js";

const genericResponse = (res) => res.status(202).json({
    message: "If the address is eligible, a verification code will be emailed.",
    resendAfterSeconds: OTP_COOLDOWN / 1000
});

const invalidCode = (res) => fail(res, 400, "INVALID_OTP", "The code is invalid or expired. Request another code.");

export const registrationHandlers = ({ config, send }) => {
    const hashOtp = (email, issuance, otp) => sign(config.secret, "otp", email, issuance, otp);
    const maySend = (email) => withinLimit(config.secret, "otp-send", email, 5, 60 * MINUTE);
    const issueCode = (email, previous) => {
        let otp;
        do {
            otp = String(randomInt(1_000_000)).padStart(6, "0");
        } while (previous && hashOtp(email, previous.issuance, otp) === previous.otpHash);

        const issuance = randomToken();
        const now = Date.now();
        return {
            otp,
            fields: {
                issuance,
                otpHash: hashOtp(email, issuance, otp),
                attempts: 5,
                sentAt: new Date(now),
                otpExpiresAt: new Date(now + OTP_LIFETIME)
            }
        };
    };

    const deliver = (email, name, otp) => {
        if (config.development) {
            console.info(`[DEV OTP] ${email}: ${otp}`);
        }
        return send("verificationOtp", email, { name, otp, expiresInMinutes: OTP_LIFETIME / MINUTE });
    };

    const browserFlow = (req) => {
        const flow = req.authCookies[config.registrationCookie];
        return isToken(flow) ? flow : null;
    };

    const register = async (req, res) => {
        const { email, name, phone, password } = req.input;
        const flow = randomToken();
        let responseFlow = browserFlow(req) ?? flow;
        let codeToSend;

        if (await maySend(email)) {
            const passwordHash = await hashPassword(password);
            if (!await User.exists({ email })) {
                const { otp, fields } = issueCode(email);
                try {
                    await PendingRegistration.updateOne({
                        _id: email,
                        sentAt: condition("$lte", new Date(Date.now() - OTP_COOLDOWN))
                    }, {
                        $set: {
                            ...fields,
                            name,
                            phone,
                            passwordHash,
                            consentAcceptedAt: new Date(),
                            flowHash: digest(flow),
                            expiresAt: new Date(Date.now() + REGISTRATION_LIFETIME)
                        }
                    }, { upsert: true });
                    responseFlow = flow;
                    codeToSend = otp;
                } catch (error) {
                    if (error.code !== 11000) throw error;
                }
            }
        }

        res.cookie(config.registrationCookie, responseFlow, { ...config.cookieOptions, maxAge: REGISTRATION_LIFETIME });
        genericResponse(res);
        if (codeToSend) {
            void audit("registration_started");
            void deliver(email, name, codeToSend);
        }
    };

    const resend = async (req, res) => {
        const { email } = req.input;
        const flow = browserFlow(req);
        if (!flow) return genericResponse(res);

        const eligible = {
            _id: email,
            flowHash: digest(flow),
            expiresAt: condition("$gt", new Date()),
            sentAt: condition("$lte", new Date(Date.now() - OTP_COOLDOWN))
        };
        const previous = await PendingRegistration.findOne(eligible).select("issuance otpHash").lean();
        if (!previous || !await maySend(email)) return genericResponse(res);

        const { otp, fields } = issueCode(email, previous);
        const pending = await PendingRegistration.findOneAndUpdate(
            { ...eligible, issuance: previous.issuance }, { $set: fields }, { returnDocument: "after" }
        ).lean();

        genericResponse(res);
        if (pending) {
            void audit("verification_resent");
            void deliver(email, pending.name, otp);
        }
    };

    const verify = async (req, res) => {
        const { email, otp } = req.input;
        const flow = browserFlow(req);
        if (!flow || !await withinLimit(config.secret, "otp-verify", email, 15, 15 * MINUTE)) {
            return invalidCode(res);
        }

        const flowHash = digest(flow);
        const current = await PendingRegistration.findOne({ _id: email, flowHash }).select("issuance").lean();
        if (!current) return invalidCode(res);

        const eligible = () => ({
            _id: email,
            flowHash,
            issuance: current.issuance,
            attempts: condition("$gt", 0),
            otpExpiresAt: condition("$gt", new Date()),
            expiresAt: condition("$gt", new Date())
        });
        const otpHash = hashOtp(email, current.issuance, otp);
        const wrong = await PendingRegistration.updateOne({
            ...eligible(),
            otpHash: condition("$ne", otpHash)
        }, { $inc: { attempts: -1 } });

        if (wrong.matchedCount) {
            await audit("verification_failed");
            return invalidCode(res);
        }

        let user;
        try {
            user = await mongoose.connection.transaction(async (session) => {
                const pending = await PendingRegistration.findOneAndDelete({ ...eligible(), otpHash }, { session }).lean();
                if (!pending || await User.exists({ email }).session(session)) return null;
                const [created] = await User.create([{
                    name: pending.name,
                    email,
                    phone: pending.phone,
                    passwordHash: pending.passwordHash,
                    role: ROLES.CUSTOMER,
                    status: ACCOUNT_STATUS.ACTIVE,
                    isEmailVerified: true,
                    consentAcceptedAt: pending.consentAcceptedAt,
                    consentVersion: CONSENT_VERSION
                }], { session });
                return created;
            });
        } catch (error) {
            if (error.code !== 11000) throw error;
        }

        if (!user) return invalidCode(res);
        res.clearCookie(config.registrationCookie, config.cookieOptions);
        await audit("registration_verified", user._id);
        res.json({ message: "Email verified. You can now sign in." });
        void send("welcome", email, { name: user.name });
    };

    return { register, resend, verify };
};
