import React from "react";
import Link from "next/link";
import { Compass, Home } from "lucide-react";

export const metadata = {
    title: "Page Not Found",
};

export default function NotFound() {
    return (
        <main className="min-h-screen flex items-center justify-center bg-bg-base text-text-primary px-4 py-12">
            <section className="w-full max-w-md rounded-2xl bg-bg-surface border border-border-default p-8 shadow-sm text-center">
                <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-brand-tint/40 text-brand-primary">
                    <Compass className="size-7" aria-hidden="true" />
                </div>
                <p className="text-xs font-semibold uppercase tracking-widest text-text-accent mb-2">
                    404 Error
                </p>
                <h1 className="font-display text-3xl font-bold text-text-primary mb-3">
                    Page not found
                </h1>
                <p className="text-sm text-text-secondary mb-6">
                    The page you&apos;re looking for doesn&apos;t exist or may have been moved.
                </p>
                <Link
                    href="/"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-brand-primary px-6 py-2.5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-mid"
                >
                    <Home className="size-4" aria-hidden="true" />
                    Back to Aura
                </Link>
            </section>
        </main>
    );
}
