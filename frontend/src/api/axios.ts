import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL } from "./config";

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
    _retry?: boolean;
}

const SKIP_REFRESH_PATHS = [
    "/login",
    "/signup",
    "/refresh-token",
    "/password_reset",
];

const PUBLIC_ROUTES = [
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password/confirm",
    "/privacy",
    "/terms",
];

const isBrowser = () => typeof window !== "undefined";

export function getAccessToken(): string | null {
    if (!isBrowser()) return null;
    try {
        return (
            window.localStorage.getItem("access_token") ||
            window.sessionStorage.getItem("access_token")
        );
    } catch {
        return null;
    }
}

export function getRefreshToken(): {
    token: string | null;
    storage: Storage | null;
} {
    if (!isBrowser()) return { token: null, storage: null };
    try {
        const localToken = window.localStorage.getItem("refresh_token");
        if (localToken) {
            return { token: localToken, storage: window.localStorage };
        }
        const sessionToken = window.sessionStorage.getItem("refresh_token");
        if (sessionToken) {
            return { token: sessionToken, storage: window.sessionStorage };
        }
    } catch {
        // Storage unavailable
    }
    return { token: null, storage: null };
}

export function clearStoredAuth(): void {
    if (!isBrowser()) return;
    try {
        window.localStorage.removeItem("access_token");
        window.localStorage.removeItem("refresh_token");
        window.localStorage.removeItem("recent_locations");
        window.sessionStorage.removeItem("access_token");
        window.sessionStorage.removeItem("refresh_token");
    } catch {
        // Ignore storage errors
    }
}

// Single-flight refresh lock shared across concurrent 401 responses and AuthContext init
let refreshPromise: Promise<string> | null = null;

export async function refreshAccessToken(): Promise<string> {
    if (refreshPromise) {
        return refreshPromise;
    }

    refreshPromise = (async () => {
        const { token: refreshToken, storage } = getRefreshToken();
        if (!refreshToken || !storage) {
            throw new Error("No refresh token available");
        }

        const response = await axios.post<{
            access_token: string;
            refresh_token?: string;
        }>(`${API_BASE_URL}/auth/users/refresh-token`, null, {
            headers: { Authorization: `Bearer ${refreshToken}` },
        });

        const { access_token, refresh_token: rotatedRefreshToken } =
            response.data || {};
        if (!access_token) {
            throw new Error("Refresh response missing access token");
        }

        storage.setItem("access_token", access_token);
        if (rotatedRefreshToken) {
            storage.setItem("refresh_token", rotatedRefreshToken);
        }

        return access_token;
    })().finally(() => {
        refreshPromise = null;
    });

    return refreshPromise;
}

const api = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        "Content-Type": "application/json",
    },
});

api.interceptors.request.use(
    (config) => {
        const token = getAccessToken();
        if (token && !config.headers["Authorization"]) {
            config.headers["Authorization"] = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

api.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
        const originalRequest = error.config as RetryableRequestConfig | undefined;
        const requestUrl = originalRequest?.url || "";
        const shouldSkipRefresh = SKIP_REFRESH_PATHS.some((path) =>
            requestUrl.includes(path)
        );

        if (
            error.response?.status === 401 &&
            originalRequest &&
            !originalRequest._retry &&
            !shouldSkipRefresh &&
            isBrowser()
        ) {
            originalRequest._retry = true;

            try {
                const newAccessToken = await refreshAccessToken();
                originalRequest.headers = originalRequest.headers ?? {};
                originalRequest.headers["Authorization"] =
                    `Bearer ${newAccessToken}`;
                return api(originalRequest);
            } catch (refreshError) {
                clearStoredAuth();
                const pathname = window.location.pathname;
                if (!PUBLIC_ROUTES.includes(pathname)) {
                    // Never forward sensitive query parameters onto /login
                    window.location.href = "/login";
                }
                return Promise.reject(refreshError);
            }
        }

        return Promise.reject(error);
    }
);

export default api;