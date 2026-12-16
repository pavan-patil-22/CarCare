import {
    CalendarClock, CalendarDays, CarFront, ClipboardCheck, ClipboardList, CreditCard, FileText, Gauge, History,
    Inbox, ListChecks, Package, Receipt, Settings, Tags, UserRound, UsersRound, Wrench
} from "lucide-react";

const dashboard = ["", "Dashboard", Gauge];
const incoming = ["incoming-requests", "Incoming Requests", Inbox];
const profile = ["profile", "Profile", UserRound];
const availability = ["availability", "Availability", CalendarClock];

export const dashboards = {
    admin: {
        label: "Admin",
        items: [dashboard, ["enquiries", "Enquiries", Inbox],
            ["service-requests", "Service Requests", ClipboardList], ["assignments", "Assignments", ListChecks],
            ["payments", "Payments", CreditCard], ["invoices", "Invoices", Receipt], ["reports", "Reports", FileText],
            ["customers", "Customers", UsersRound], ["inspectors", "Inspectors", ClipboardCheck], ["technicians", "Technicians", Wrench],
            ["vehicles", "Car Catalog", CarFront], ["service-packages", "Service Packages", Package], ["parts", "Parts & Prices", Tags],
            ["settings", "Settings", Settings]]
    },
    customer: {
        label: "Customer",
        items: [dashboard, ["book-service", "Book Service", CalendarDays],
            ["my-bookings", "My Bookings", ClipboardList], ["inspection-reports", "Inspection Reports", ClipboardCheck],
            ["quotations", "Quotations", FileText], ["payments", "Payments", CreditCard], ["invoices", "Invoices", Receipt], profile]
    },
    inspector: {
        label: "Inspector",
        items: [dashboard, availability, incoming, ["assigned-inspections", "Assigned Inspections", ClipboardCheck],
            ["inspection-history", "Inspection History", History], profile]
    },
    technician: {
        label: "Technician",
        items: [dashboard, availability, incoming, ["assigned-services", "Assigned Services", Wrench],
            ["service-history", "Service History", History], profile]
    }
};
