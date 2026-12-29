"use client";

import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";

export interface ToastItem {
    id: string;
    message: string;
    variant: ToastVariant;
}

export interface ToastContextValue {
    toast: (
        message: string,
        variant?: ToastVariant,
        duration?: number
    ) => string;
    success: (message: string, duration?: number) => string;
    error: (message: string, duration?: number) => string;
    info: (message: string, duration?: number) => string;
    dismiss: (id?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<ToastVariant, string> = {
    success: "bg-emerald-800 text-white border-emerald-700",
    error: "bg-red-800 text-white border-red-700",
    info: "bg-brand-primary text-on-brand border-brand-mid",
};

const VARIANT_ICONS: Record<ToastVariant, React.ComponentType<{ className?: string }>> = {
    success: CheckCircle2,
    error: AlertCircle,
    info: Info,
};

let nextToastCounter = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = useState<ToastItem[]>([]);
    const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
        new Map()
    );

    const dismiss = useCallback((id?: string) => {
        if (!id) {
            timersRef.current.forEach((timer) => clearTimeout(timer));
            timersRef.current.clear();
            setToasts([]);
            return;
        }
        const timer = timersRef.current.get(id);
        if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(id);
        }
        setToasts((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const toast = useCallback(
        (
            message: string,
            variant: ToastVariant = "info",
            duration?: number
        ): string => {
            nextToastCounter += 1;
            const id = `toast-${nextToastCounter}-${Date.now()}`;
            const timeoutMs =
                duration !== undefined
                    ? duration
                    : variant === "error"
                      ? 6000
                      : 4000;

            setToasts((prev) => [...prev.slice(-4), { id, message, variant }]);

            if (timeoutMs > 0) {
                const timer = setTimeout(() => {
                    dismiss(id);
                }, timeoutMs);
                timersRef.current.set(id, timer);
            }

            return id;
        },
        [dismiss]
    );

    const success = useCallback(
        (message: string, duration?: number) =>
            toast(message, "success", duration),
        [toast]
    );

    const error = useCallback(
        (message: string, duration?: number) =>
            toast(message, "error", duration),
        [toast]
    );

    const info = useCallback(
        (message: string, duration?: number) =>
            toast(message, "info", duration),
        [toast]
    );

    useEffect(() => {
        const timers = timersRef.current;
        return () => {
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
        };
    }, []);

    const value = useMemo<ToastContextValue>(
        () => ({ toast, success, error, info, dismiss }),
        [toast, success, error, info, dismiss]
    );

    return (
        <ToastContext.Provider value={value}>
            {children}
            <div
                aria-live="polite"
                aria-atomic="false"
                aria-label="Notifications"
                role="region"
                className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
            >
                {toasts.map((item) => {
                    const Icon = VARIANT_ICONS[item.variant];
                    return (
                        <div
                            key={item.id}
                            role={item.variant === "error" ? "alert" : "status"}
                            className={`pointer-events-auto flex items-center gap-3 rounded-xl border px-4 py-2 shadow-lg animate-in slide-in-from-bottom-4 ${VARIANT_STYLES[item.variant]}`}
                        >
                            <Icon
                                className="size-5 shrink-0"
                                aria-hidden="true"
                            />
                            <p className="flex-1 text-sm font-medium leading-snug">
                                {item.message}
                            </p>
                            <button
                                type="button"
                                onClick={() => dismiss(item.id)}
                                aria-label="Dismiss notification"
                                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-current/90 transition-colors hover:bg-black/15 hover:text-current focus-visible:outline-white"
                            >
                                <X className="size-4" aria-hidden="true" />
                            </button>
                        </div>
                    );
                })}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast(): ToastContextValue {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error("useToast must be used within a ToastProvider");
    }
    return context;
}
