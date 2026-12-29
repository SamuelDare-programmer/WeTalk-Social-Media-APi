import { formatDistanceToNow } from "date-fns";

export type IdValue = string | number | { $oid?: string | null } | null;

export interface Identifiable {
    id?: IdValue;
    _id?: IdValue;
}

/**
 * Safely extract a canonical string identifier from objects using either `id` or `_id`
 * (including MongoDB Extended JSON `{ $oid }` shapes).
 * Returns an empty string when no identifier is present.
 */
export function getId(item: Identifiable | null | undefined): string {
    if (!item) return "";
    const raw = item.id ?? item._id;
    if (raw === null || raw === undefined) return "";
    if (typeof raw === "object") {
        return typeof raw.$oid === "string" ? raw.$oid : "";
    }
    return String(raw);
}

/**
 * Safe wrapper around date-fns `formatDistanceToNow` that never throws RangeError
 * on null, empty, or malformed timestamps.
 */
export function safeFormatDistanceToNow(
    value: string | number | Date | null | undefined,
    options: { addSuffix?: boolean } = { addSuffix: true },
    fallback = "Just now"
): string {
    if (value === null || value === undefined || value === "") {
        return fallback;
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
        return fallback;
    }
    try {
        return formatDistanceToNow(date, options);
    } catch {
        return fallback;
    }
}
