import { Component, lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthLayout, SiteShell } from "@/components/SiteShell";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { AnonymousOnly, RequireRole } from "@/features/auth/guards";
import { dashboards } from "@/features/dashboard/navigation";
import { AboutPage, ContactPage, FaqPage, HomePage, HowItWorksPage, PolicyPage, ServicesPage } from "@/pages/SitePages";
import { ErrorPage, SystemPage } from "@/pages/SystemPages";

import { Loading } from "@/components/ui/primitives";

const page = (load, name) => lazy(async () => ({ default: (await load())[name] }));
const passwordPages = () => import("@/features/auth/PasswordPages");
const registrationPages = () => import("@/features/auth/RegistrationPages");
const invitationPages = () => import("@/features/auth/InvitationPages");
const dashboardPages = () => import("@/features/dashboard/Dashboard");
const LoginPage = page(passwordPages, "LoginPage");
const ForgotPasswordPage = page(passwordPages, "ForgotPasswordPage");
const ResetPasswordPage = page(passwordPages, "ResetPasswordPage");
const RegisterPage = page(registrationPages, "RegisterPage");
const VerifyEmailPage = page(registrationPages, "VerifyEmailPage");
const AcceptInvitationPage = page(invitationPages, "AcceptInvitationPage");
const VerifyEmailChangePage = page(invitationPages, "VerifyEmailChangePage");
const DashboardLayout = page(dashboardPages, "DashboardLayout");
const DashboardPage = page(dashboardPages, "DashboardPage");

const policies = [
    ["privacy", "Privacy Policy", "The approved policy will explain what personal data Car Sarthi India collects, how it is used, and how customers can exercise their privacy rights."],
    ["terms", "Terms and Conditions", "The approved terms will explain account responsibilities and the terms for requesting a service."],
    ["cancellation-refunds", "Cancellation and Refund Policy", "The approved policy will explain when a service can be cancelled and when refunds are available."],
    ["service-warranty", "Service and Warranty Policy", "The approved policy will describe the scope of service and any warranty terms."]
];

class ErrorBoundary extends Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        return this.state.failed
            ? <ErrorPage retry={() => window.location.reload()} />
            : this.props.children;
    }
}

function ScrollOnNavigation() {
    const { pathname, hash } = useLocation();
    useEffect(() => {
        if (hash) {
            const target = document.getElementById(hash.slice(1));
            if (target) {
                const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
                return;
            }
        }
        window.scrollTo(0, 0);
    }, [pathname, hash]);
    return null;
}

export default function App() {
    return (
        <BrowserRouter>
            <ScrollOnNavigation />
            <ErrorBoundary>
                <AuthProvider>
                    <Suspense fallback={<Loading />}>
                        <Routes>
                            <Route element={<SiteShell />}>
                                <Route index element={<HomePage />} />
                                <Route path="services" element={<ServicesPage />} />
                                <Route path="about" element={<AboutPage />} />
                                <Route path="how-it-works" element={<HowItWorksPage />} />
                                <Route path="contact" element={<ContactPage />} />
                                <Route path="faq" element={<FaqPage />} />
                                {policies.map(([path, title, topics]) => <Route key={path} path={path} element={<PolicyPage title={title} topics={topics} />} />)}
                                <Route path="account-suspended" element={<SystemPage page="suspended" />} />
                                <Route path="session-expired" element={<SystemPage page="expired" />} />
                                <Route path="unauthorized" element={<SystemPage page="unauthorized" />} />
                                <Route path="error" element={<ErrorPage />} />
                                <Route path="*" element={<SystemPage page="missing" />} />
                                <Route element={<AuthLayout />}>
                                    <Route element={<AnonymousOnly />}>
                                        <Route path="login" element={<LoginPage />} />
                                        <Route path="register" element={<RegisterPage />} />
                                        <Route path="verify-email" element={<VerifyEmailPage />} />
                                        <Route path="forgot-password" element={<ForgotPasswordPage />} />
                                    </Route>
                                    <Route path="reset-password" element={<ResetPasswordPage />} />
                                    <Route path="accept-invitation" element={<AcceptInvitationPage />} />
                                    <Route path="verify-email-change" element={<VerifyEmailChangePage />} />
                                </Route>
                            </Route>
                            {Object.entries(dashboards).map(([role, config]) => (
                                <Route key={role} path={role} element={<RequireRole role={role} />}>
                                    <Route element={<DashboardLayout role={role} config={config} />}>
                                        <Route index element={<DashboardPage role={role} />} />
                                        {config.items.slice(1).map(([path]) => (
                                            <Route key={path} path={path} element={<DashboardPage role={role} section={path} />} />
                                        ))}
                                        {role === "customer" && (
                                            <Route path="my-vehicles" element={<Navigate to="/customer/book-service" replace />} />
                                        )}
                                    </Route>
                                </Route>
                            ))}
                        </Routes>
                    </Suspense>
                </AuthProvider>
            </ErrorBoundary>
        </BrowserRouter>
    );
}
