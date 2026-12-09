import mongoose from "mongoose";

const connectDB = async () => {

    try {

        if (!process.env.MONGOURL || !process.env.DB_NAME) {
            throw new Error("Missing database configuration");
        }

        mongoose.set("strictQuery", "throw");

        mongoose.set("sanitizeFilter", true);

        await mongoose.connect(process.env.MONGOURL, {

            dbName: process.env.DB_NAME,

            maxPoolSize: 10,

            serverSelectionTimeoutMS: 10000,

            socketTimeoutMS: 45000,

            autoIndex: process.env.NODE_ENV !== "production",

            autoCreate: process.env.NODE_ENV !== "production"

        });

        console.log("DB connected successfully");

        console.log(
            "Database: " + mongoose.connection.name
        );

    } catch (error) {

        console.error("Database connection failed");

        process.exit(1);
    }
};

export default connectDB;