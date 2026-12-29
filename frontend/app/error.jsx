"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";

export default function ErrorPage({ error, reset }) {
    useEffect(() => {
        console.error("Route error boundary caught:", error);
    }, [error]);

    return (
        <main className="min-h-screen flex items-center justify-center bg-bg-base text-text-primary px-4 py-12">
            <section className="w-full max-w-md rounded-2xl bg-bg-surface border border-border-default p-8 shadow-sm text-center">
                <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-brand-tint/40 text-brand-primary">
                    <AlertTriangle className="size-7" aria-hidden="true" />
                </div>
                <h1 className="font-display text-3xl font-bold text-text-primary mb-3">
                    Something went wrong
                </h1>
                <p className="text-sm text-text-secondary mb-6">
                    We hit an unexpected snag while loading this page. Try again or head back home.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                        type="button"
                        onClick={() => reset?.()}
                        className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-brand-primary px-6 py-2.5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-mid"
                    >
                        <RefreshCw className="size-4" aria-hidden="true" />
                        Try again
                    </button>
                    <Link
                        href="/"
                        className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-border-ui bg-bg-subtle px-6 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-muted"
                    >
                        <Home className="size-4" aria-hidden="true" />
                        Go home
                    </Link>
                </div>
            </section>
        </main>
    );
}
