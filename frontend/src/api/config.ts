const DEFAULT_API_BASE_URL = "http://localhost:8000/api/v1";

/**
 * Base REST API URL (no trailing slash).
 * Controlled via NEXT_PUBLIC_API_URL in .env / deployment settings.
 */
export const API_BASE_URL: string = (
    process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

/**
 * Build a WebSocket URL derived from NEXT_PUBLIC_WS_URL (when set) or API_BASE_URL.
 * Converts http:// -> ws:// and https:// -> wss://, derives origin for relative paths in the browser,
 * and optionally appends a ticket query param.
 */
export function getWsUrl(path: string, ticket?: string): string {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const wsOverride = process.env.NEXT_PUBLIC_WS_URL?.trim().replace(/\/+$/, "");

    let wsBase: string;
    if (wsOverride) {
        wsBase = wsOverride
            .replace(/^https:\/\//i, "wss://")
            .replace(/^http:\/\//i, "ws://");
    } else if (API_BASE_URL.startsWith("/") && typeof window !== "undefined") {
        const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        wsBase = `${wsProtocol}//${window.location.host}${API_BASE_URL}`;
    } else {
        wsBase = API_BASE_URL.replace(/^https:\/\//i, "wss://").replace(
            /^http:\/\//i,
            "ws://"
        );
    }

    const url = `${wsBase}${normalizedPath}`;
    if (!ticket) {
        return url;
    }
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}ticket=${encodeURIComponent(ticket)}`;
}
