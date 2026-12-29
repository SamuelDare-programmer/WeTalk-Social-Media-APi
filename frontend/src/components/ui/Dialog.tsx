"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export interface DialogProps {
    open: boolean;
    onClose: () => void;
    title?: React.ReactNode;
    description?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
    overlayClassName?: string;
    closeOnBackdrop?: boolean;
    closeOnEscape?: boolean;
    showCloseButton?: boolean;
    initialFocusRef?: React.RefObject<HTMLElement | null>;
    ariaLabel?: string;
}

const FOCUSABLE_SELECTOR = [
    "a[href]",
    "area[href]",
    "button:not([disabled])",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
].join(",");

// Track nested open dialogs so closing an inner dialog preserves body scroll lock
let openDialogCount = 0;
let previousBodyOverflow = "";

function lockBodyScroll() {
    if (openDialogCount === 0) {
        previousBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
    }
    openDialogCount += 1;
}

function unlockBodyScroll() {
    openDialogCount = Math.max(0, openDialogCount - 1);
    if (openDialogCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
    }
}

export default function Dialog({
    open,
    onClose,
    title,
    description,
    children,
    className = "",
    overlayClassName = "",
    closeOnBackdrop = true,
    closeOnEscape = true,
    showCloseButton = true,
    initialFocusRef,
    ariaLabel,
}: DialogProps) {
    const [mounted, setMounted] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    const titleId = useId();
    const descriptionId = useId();

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!open || !mounted) return;

        const previouslyFocused = document.activeElement as HTMLElement | null;
        lockBodyScroll();

        const getFocusable = (): HTMLElement[] => {
            if (!panelRef.current) return [];
            return Array.from(
                panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
            ).filter(
                (el) =>
                    !el.hasAttribute("disabled") &&
                    el.getAttribute("aria-hidden") !== "true" &&
                    el.offsetParent !== null
            );
        };

        const focusTarget =
            initialFocusRef?.current || getFocusable()[0] || panelRef.current;
        if (focusTarget && typeof focusTarget.focus === "function") {
            focusTarget.focus();
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape" && closeOnEscape) {
                event.stopPropagation();
                event.stopImmediatePropagation();
                onCloseRef.current();
                return;
            }

            if (event.key !== "Tab" || !panelRef.current) return;

            const focusables = getFocusable();
            if (focusables.length === 0) {
                event.preventDefault();
                panelRef.current.focus();
                return;
            }

            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const active = document.activeElement as HTMLElement | null;

            if (event.shiftKey) {
                if (!active || active === first || !panelRef.current.contains(active)) {
                    event.preventDefault();
                    last.focus();
                }
            } else if (
                !active ||
                active === last ||
                !panelRef.current.contains(active)
            ) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            unlockBodyScroll();
            if (
                previouslyFocused &&
                document.contains(previouslyFocused) &&
                typeof previouslyFocused.focus === "function"
            ) {
                previouslyFocused.focus();
            }
        };
    }, [open, mounted, closeOnEscape, initialFocusRef]);

    if (!open || !mounted) {
        return null;
    }

    const handleBackdropMouseDown = (
        event: React.MouseEvent<HTMLDivElement>
    ) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
            onClose();
        }
    };

    return createPortal(
        <div
            className={`fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 ${overlayClassName}`}
            onMouseDown={handleBackdropMouseDown}
        >
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                aria-label={!title ? ariaLabel : undefined}
                aria-describedby={description ? descriptionId : undefined}
                tabIndex={-1}
                className={`relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border-default bg-bg-surface text-text-primary shadow-2xl outline-none animate-in zoom-in-95 ${className}`}
            >
                {(title || showCloseButton) && (
                    <div className="flex items-start justify-between gap-4 border-b border-border-default px-6 py-4">
                        <div className="min-w-0 flex-1">
                            {title && (
                                <h2
                                    id={titleId}
                                    className="font-display text-xl font-bold text-text-primary"
                                >
                                    {title}
                                </h2>
                            )}
                            {description && (
                                <p
                                    id={descriptionId}
                                    className="mt-1 text-sm text-text-secondary"
                                >
                                    {description}
                                </p>
                            )}
                        </div>
                        {showCloseButton && (
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Close dialog"
                                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary"
                            >
                                <X className="size-5" aria-hidden="true" />
                            </button>
                        )}
                    </div>
                )}
                <div className="p-6">{children}</div>
            </div>
        </div>,
        document.body
    );
}

export { Dialog };
