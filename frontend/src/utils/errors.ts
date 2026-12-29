export interface ValidationErrorItem {
    loc?: Array<string | number>;
    msg?: string;
    type?: string;
}

interface ApiErrorLike {
    message?: string;
    code?: string;
    response?: {
        status?: number;
        data?:
            | {
                  message?: string;
                  detail?:
                      | string
                      | Array<string | ValidationErrorItem>
                      | Record<string, unknown>;
                  error?: string;
              }
            | string;
    };
    request?: unknown;
}

/**
 * Extract a user-facing error message from Axios/API errors.
 * Handles `.message`, string `.detail`, Pydantic 422 `.detail[]` arrays, and network errors.
 */
export function extractApiError(
    err: unknown,
    fallback = "Something went wrong. Please try again."
): string {
    if (!err) return fallback;
    if (typeof err === "string") return err.trim() || fallback;

    const apiErr = err as ApiErrorLike;
    const data = apiErr.response?.data;

    if (typeof data === "string" && data.trim()) {
        return data.trim();
    }

    if (data && typeof data === "object") {
        if (Array.isArray(data.detail) && data.detail.length > 0) {
            const messages = data.detail
                .map((item) => {
                    if (typeof item === "string") return item.trim();
                    if (item && typeof item.msg === "string") {
                        const field = Array.isArray(item.loc)
                            ? item.loc
                                  .filter((part) => part !== "body")
                                  .join(".")
                            : "";
                        const cleanedMsg = item.msg.replace(
                            /^Value error,\s*/i,
                            ""
                        );
                        return field ? `${field}: ${cleanedMsg}` : cleanedMsg;
                    }
                    return "";
                })
                .filter(Boolean);
            if (messages.length > 0) {
                return messages.join(" ");
            }
        }
        if (typeof data.message === "string" && data.message.trim()) {
            return data.message.trim();
        }
        if (typeof data.detail === "string" && data.detail.trim()) {
            return data.detail.trim();
        }
        if (typeof data.error === "string" && data.error.trim()) {
            return data.error.trim();
        }
    }

    if (
        apiErr.code === "ERR_NETWORK" ||
        (apiErr.request && !apiErr.response)
    ) {
        return "Network error. Please check your connection and try again.";
    }

    if (typeof apiErr.message === "string" && apiErr.message.trim()) {
        return apiErr.message.trim();
    }

    return fallback;
}
