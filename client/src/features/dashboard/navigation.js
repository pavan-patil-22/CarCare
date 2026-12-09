import {
    CalendarClock, CalendarDays, CarFront, ClipboardCheck, ClipboardList, CreditCard, FileText, Gauge, History,
    Inbox, ListChecks, Package, Receipt, Settings, UserRound, UsersRound, Wrench
} from "lucide-react";

const dashboard = ["", "Dashboard", Gauge];
const incoming = ["incoming-requests", "Incoming Requests", Inbox];
const profile = ["profile", "Profile", UserRound];
const availability = ["availability", "Availability", CalendarClock];

export const dashboards = {
    admin: {
        label: "Admin",
        items: [dashboard, ["service-packages", "Service Packages", Package], ["vehicles", "Car Catalog", CarFront], ["customers", "Customers", UsersRound],
            ["inspectors", "Inspectors", ClipboardCheck], ["technicians", "Technicians", Wrench],
            ["service-requests", "Service Requests", ClipboardList], ["assignments", "Assignments", ListChecks], ["enquiries", "Enquiries", Inbox],
            ["payments", "Payments", CreditCard], ["invoices", "Invoices", Receipt], ["reports", "Reports", FileText],
            ["settings", "Settings", Settings]]
    },
    customer: {
        label: "Customer",
        items: [dashboard, ["my-vehicles", "My Vehicles", CarFront], ["book-service", "Book Service", CalendarDays],
            ["my-bookings", "My Bookings", ClipboardList], ["inspection-reports", "Inspection Reports", ClipboardCheck],
            ["quotations", "Quotations", FileText], ["payments", "Payments", CreditCard], ["invoices", "Invoices", Receipt], profile]
    },
    inspector: {
        label: "Inspector",
        items: [dashboard, incoming, ["assigned-inspections", "Assigned Inspections", ClipboardCheck],
            ["inspection-history", "Inspection History", History], availability, profile]
    },
    technician: {
        label: "Technician",
        items: [dashboard, incoming, ["assigned-services", "Assigned Services", Wrench],
            ["service-history", "Service History", History], availability, profile]
    }
};
