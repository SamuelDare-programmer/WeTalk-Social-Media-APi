"use client";

import React, { useEffect, useMemo, useState } from "react";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl" | number;

export interface UserAvatarProps {
    src?: string | null;
    alt?: string;
    name?: string | null;
    size?: AvatarSize;
    className?: string;
}

const SIZE_MAP: Record<Exclude<AvatarSize, number>, number> = {
    xs: 24,
    sm: 32,
    md: 40,
    lg: 56,
    xl: 96,
};

// Warm Aura hues chosen to keep >= 4.5:1 contrast with #FFFFFF initials
const AURA_AVATAR_COLORS = [
    "#7A1C14",
    "#8E2D1E",
    "#A8351A",
    "#6B3410",
    "#5C2E20",
    "#4E342E",
    "#804A14",
    "#732639",
];

function resolveSize(size: AvatarSize): number {
    if (typeof size === "number" && Number.isFinite(size) && size > 0) {
        return size;
    }
    if (typeof size === "string" && size in SIZE_MAP) {
        return SIZE_MAP[size as Exclude<AvatarSize, number>];
    }
    return SIZE_MAP.md;
}

function getSafeAvatarSrc(raw?: string | null): string | null {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;

    // Allow safe app-relative paths, rejecting protocol-relative URLs
    if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
        return trimmed;
    }

    try {
        const parsed = new URL(trimmed);
        // Never call external avatar generators like ui-avatars.com
        if (parsed.hostname.toLowerCase().includes("ui-avatars.com")) {
            return null;
        }
        if (parsed.protocol === "https:") {
            return parsed.toString();
        }
        if (
            parsed.protocol === "http:" &&
            (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
        ) {
            return parsed.toString();
        }
        return null;
    } catch {
        return null;
    }
}

function getInitials(label: string): string {
    const cleaned = label.replace(/^@+/, "").trim();
    if (!cleaned) return "?";
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
}

function getDeterministicColor(seed: string): string {
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
        hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
    return AURA_AVATAR_COLORS[hash % AURA_AVATAR_COLORS.length];
}

export default function UserAvatar({
    src,
    alt,
    name,
    size = "md",
    className = "",
}: UserAvatarProps) {
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const px = resolveSize(size);
    const safeSrc = useMemo(() => getSafeAvatarSrc(src), [src]);
    const label = (alt || name || "User avatar").trim();
    const seed = (name || alt || "aura").trim().toLowerCase();
    const initials = useMemo(() => getInitials(name || alt || ""), [name, alt]);
    const backgroundColor = useMemo(() => getDeterministicColor(seed), [seed]);

    useEffect(() => {
        if (safeSrc !== failedSrc) {
            setFailedSrc(null);
        }
    }, [safeSrc, failedSrc]);

    const showImage = Boolean(safeSrc && failedSrc !== safeSrc);
    const fontSize = Math.max(10, Math.round(px * 0.38));

    if (showImage && safeSrc) {
        return (
            <img
                src={safeSrc}
                alt={label}
                width={px}
                height={px}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setFailedSrc(safeSrc)}
                style={{ width: px, height: px }}
                className={`inline-block shrink-0 rounded-full object-cover bg-bg-muted ${className}`}
            />
        );
    }

    return (
        <span
            role="img"
            aria-label={label}
            style={{
                width: px,
                height: px,
                backgroundColor,
                color: "#FFFFFF",
                fontSize,
            }}
            className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold leading-none tracking-tight ${className}`}
        >
            {initials}
        </span>
    );
}

export { UserAvatar };
