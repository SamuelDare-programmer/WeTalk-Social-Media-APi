import Link from "next/link";

export const metadata = {
    title: "Terms of Service",
    description:
        "Rules, responsibilities, and community guidelines for using Aura.",
};

export default function TermsOfServicePage() {
    return (
        <div className="min-h-screen bg-bg-base text-text-primary py-10 px-4 sm:px-6">
            <div className="max-w-3xl mx-auto bg-bg-surface border border-border-default rounded-3xl shadow-sm p-6 sm:p-10">
                <header className="border-b border-border-default pb-6 mb-8">
                    <div className="flex items-center justify-between gap-4 mb-5">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-2.5"
                            aria-label="Aura Home"
                        >
                            <span className="size-9 rounded-xl bg-brand-primary text-on-brand flex items-center justify-center font-display font-black text-lg">
                                A
                            </span>
                            <span className="font-display font-black text-xl tracking-tight bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent">
                                AURA
                            </span>
                        </Link>
                        <div className="flex items-center gap-3 text-xs font-semibold">
                            <Link href="/login" className="text-text-secondary hover:text-text-primary hover:underline">
                                Log in
                            </Link>
                            <Link href="/signup" className="text-text-accent hover:underline">
                                Sign up
                            </Link>
                        </div>
                    </div>
                    <h1 className="font-display text-3xl sm:text-4xl font-bold text-text-primary">
                        Terms of Service
                    </h1>
                    <p className="text-sm text-text-secondary mt-2">
                        Last updated: December 28, 2026
                    </p>
                </header>

                <article className="space-y-7 text-sm sm:text-base leading-relaxed text-text-secondary">
                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            1. Eligibility &amp; Accounts
                        </h2>
                        <p>
                            You must be at least 13 years old to create an account on Aura. You are
                            responsible for keeping your credentials secure and for activity that
                            occurs under your account. Provide accurate registration details and a
                            valid email address for account verification and recovery.
                        </p>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            2. Your Content
                        </h2>
                        <p>
                            You retain ownership of the posts, photos, videos, stories, and messages
                            you share on Aura. By posting content, you grant Aura a limited license
                            to host, store, optimize, and display it according to your privacy
                            settings until you delete the content or your account.
                        </p>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            3. Community &amp; Acceptable Use
                        </h2>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>Respect other members; harassment, threats, and hate speech are prohibited.</li>
                            <li>Do not upload illegal content, spam, malware, or content you lack rights to share.</li>
                            <li>Do not attempt to bypass rate limits, authentication, privacy settings, or blocks.</li>
                            <li>Do not scrape user profiles or impersonate another person or organization.</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            4. Account Controls &amp; Termination
                        </h2>
                        <p>
                            You may stop using Aura and permanently delete your account at any time
                            from Edit Profile. We may suspend or terminate accounts that violate these
                            Terms or jeopardize the safety and integrity of the platform.
                        </p>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            5. Availability &amp; Liability
                        </h2>
                        <p>
                            Aura is provided on an &ldquo;as is&rdquo; basis without warranties of
                            uninterrupted availability. We continually improve the service and may
                            update or remove features as needed.
                        </p>
                    </section>
                </article>

                <footer className="mt-10 pt-6 border-t border-border-default flex flex-wrap items-center justify-between gap-3 text-sm">
                    <Link href="/privacy" className="font-semibold text-text-accent hover:underline">
                        Read Privacy Policy
                    </Link>
                    <Link href="/" className="text-text-secondary hover:text-text-primary hover:underline">
                        Return to Aura
                    </Link>
                </footer>
            </div>
        </div>
    );
}
