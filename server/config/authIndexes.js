import mongoose from "mongoose";
import User from "../models/User.js";
import { AuthAudit, AuthLimit, AuthMfaChallenge, AuthSession, PendingRegistration } from "../models/auth.js";
import { Counter } from "../models/Counter.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ServiceCategory } from "../models/ServiceCategory.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleSuggestion } from "../models/VehicleSuggestion.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { CustomerAddress } from "../models/CustomerAddress.js";
import { ServiceRequest } from "../models/ServiceRequest.js";
import { AssignmentRequest } from "../models/AssignmentRequest.js";
import { Invoice } from "../models/Invoice.js";

export const ensureAuthIndexes = async () => {
    const topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!topology.setName && topology.msg !== "isdbgrid") {
        throw new Error("Authentication requires a MongoDB replica set or sharded deployment");
    }

    await Promise.all([
        User,
        AuthAudit,
        AuthLimit,
        AuthMfaChallenge,
        AuthSession,
        PendingRegistration,
        Counter,
        StaffProfile,
        ServiceCategory,
        ServicePackage,
        VehicleMake,
        VehicleModel,
        VehicleSuggestion,
        CustomerVehicle,
        CustomerAddress,
        ServiceRequest,
        AssignmentRequest,
        Invoice
    ].map((model) => model.createIndexes()));
};
