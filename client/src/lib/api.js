import axios from "axios";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export const resolveAssetUrl = (url = "") => {
    if (!url) return "";
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith("/api/") && API_BASE_URL.startsWith("http")) {
        const origin = API_BASE_URL.replace(/\/api$/, "");
        return `${origin}${url}`;
    }
    return url;
};

const client = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    timeout: 20_000,
    headers: { accept: "application/json" }
});

let csrfRequest;
const listeners = new Set();

export const onSessionChange = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

export const clearCsrf = () => { csrfRequest = undefined; };

const csrf = () => {
    csrfRequest ??= client.get("/auth/csrf").then(({ data }) => data.csrfToken).catch((error) => {
        clearCsrf();
        throw error;
    });
    return csrfRequest;
};

const normalize = async (error) => {
    const { status, data: body } = error.response ?? {};
    const data = body instanceof Blob && body.type.includes("json")
        ? await body.text().then(JSON.parse).catch(() => null)
        : body;
    const message = status >= 400 && status < 500 && typeof data?.message === "string"
        ? data.message
        : "Could not reach CarSarthi. Please try again.";
    return Object.assign(new Error(message), {
        status,
        code: typeof data?.code === "string" ? data.code : "REQUEST_FAILED",
        retryAfterSeconds: status === 429 ? Number(error.response.headers["retry-after"]) || undefined : undefined
    });
};

const MUTATING_METHODS = new Set(["post", "put", "patch", "delete"]);

const request = async (method, path, data, options = {}) => {
    const { signal, params, responseType, headers } = options instanceof AbortSignal ? { signal: options } : (options || {});
    const isMutating = MUTATING_METHODS.has(method);
    const send = async () => {
        const requestHeaders = isMutating ? { ...headers, "X-CSRF-Token": await csrf() } : headers;
        return client.request({ method, url: path, data, params, signal, responseType, headers: requestHeaders });
    };
    try {
        try {
            return (await send()).data;
        } catch (error) {
            if (!isMutating || error.response?.data?.code !== "CSRF_INVALID") throw error;
            // The API rejected the request before processing it.
            clearCsrf();
            return (await send()).data;
        }
    } catch (error) {
        if (axios.isCancel(error)) throw error;
        const normalized = await normalize(error);
        if (path !== "/auth/me" && path !== "/auth/login" && path !== "/auth/login/mfa" &&
            ["SESSION_EXPIRED", "AUTH_REQUIRED", "ACCOUNT_SUSPENDED"].includes(normalized.code)) {
            clearCsrf();
            for (const listener of listeners) listener(normalized.code);
        }
        throw normalized;
    }
};

export const api = {
    get: (path, options) => request("get", path, undefined, options),
    post: (path, data, options) => request("post", path, data, options),
    put: (path, data, options) => request("put", path, data, options),
    patch: (path, data, options) => request("patch", path, data, options),
    delete: (path, options) => request("delete", path, undefined, options)
};
