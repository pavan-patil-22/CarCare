import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { Button, Input, RequiredMark } from "@/components/ui/primitives";

export function useAuthForm(schema, defaultValues = {}) {
    const form = useForm({ resolver: zodResolver(schema), defaultValues });
    const [error, setError] = useState("");
    const submitting = useRef(false);
    const execute = async (action) => {
        if (submitting.current) return;
        submitting.current = true;
        setError("");
        try {
            await action();
        } catch (failure) {
            setError(failure.message);
        } finally {
            submitting.current = false;
        }
    };
    const submit = (action) => form.handleSubmit((values) => execute(() => action(values)));
    return { form, error, submit, execute };
}

export function AuthHeading({ title, children }) {
    return (
        <div className="auth-heading mb-6">
            <h1 className="section-title">{title}</h1>
            {children && <p className="copy mt-2 text-sm">{children}</p>}
        </div>
    );
}

export function FormError({ error }) {
    return error ? <p role="alert" className="notice notice-error">{error}</p> : null;
}

export function FormField({ form, name, label, hint, required = true, ...input }) {
    const error = form.formState.errors[name]?.message;
    const description = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ");
    return (
        <div className="field">
            <label htmlFor={name}>{label}{required && <RequiredMark />}</label>
            <Input id={name} placeholder=" " aria-required={required || undefined} aria-invalid={!!error} aria-describedby={description || undefined} {...input} {...form.register(name)} />
            {hint && <span id={`${name}-hint`} className="text-xs text-muted-foreground">{hint}</span>}
            {error && <span id={`${name}-error`} className="field-error">{error}</span>}
        </div>
    );
}

export function PasswordField({ form, name = "password", label = "Password", autoComplete, toggle = true, required = true }) {
    const [visible, setVisible] = useState(false);
    return (
        <div className="relative">
            <FormField form={form} name={name} label={label} type={visible ? "text" : "password"} autoComplete={autoComplete}
                required={required} className={toggle ? "pr-12" : undefined} />
            {toggle && (
                <Button variant="ghost" type="button" className="absolute right-0 top-[1.625rem] min-w-11 px-2"
                    aria-label={`${visible ? "Hide" : "Show"} ${name === "confirmPassword" ? "password confirmation" : "password"}`} aria-controls={name}
                    onClick={() => setVisible((value) => !value)}>
                    {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </Button>
            )}
        </div>
    );
}

export function SubmitButton({ form, label, loading, disabled }) {
    const { isSubmitting } = form.formState;
    return (
        <Button type="submit" disabled={disabled || isSubmitting} aria-busy={isSubmitting}>
            {isSubmitting && <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />}
            {isSubmitting ? loading : label}
        </Button>
    );
}
