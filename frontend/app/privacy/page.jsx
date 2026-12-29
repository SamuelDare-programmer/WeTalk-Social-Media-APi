import Link from "next/link";

export const metadata = {
    title: "Privacy Policy",
    description:
        "How Aura collects, uses, protects, and lets you control your personal data.",
};

export default function PrivacyPolicyPage() {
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
                        Privacy Policy
                    </h1>
                    <p className="text-sm text-text-secondary mt-2">
                        Last updated: December 28, 2026
                    </p>
                </header>

                <article className="space-y-7 text-sm sm:text-base leading-relaxed text-text-secondary">
                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            1. Information We Collect
                        </h2>
                        <p>
                            When you create an Aura account or interact with the platform, we collect
                            the details you provide: your name, username, email address, bio, profile
                            photo, posts, comments, stories, direct messages, follows, likes, and
                            bookmarks. If you choose to attach a location to a post, we process the
                            selected place coordinates to tag that post.
                        </p>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            2. How We Use Your Information
                        </h2>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>Operate your account, feeds, stories, notifications, and messaging.</li>
                            <li>Verify your email, protect account security, and prevent abuse.</li>
                            <li>Respect your account privacy setting (public or private) and block list.</li>
                            <li>Deliver optional email notifications when you keep them enabled.</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            3. Storage &amp; Service Providers
                        </h2>
                        <p>
                            Uploaded images and videos are stored and served via cloud media hosting
                            (such as Cloudinary). Authentication tokens are stored locally in your
                            browser&apos;s storage (`localStorage` when &ldquo;Keep me logged in&rdquo;
                            is checked, or `sessionStorage` otherwise) and cleared when you log out.
                            We do not sell your personal information to third parties.
                        </p>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            4. Your Privacy Controls &amp; Rights
                        </h2>
                        <p className="mb-2">
                            You remain in control of your Aura data at all times:
                        </p>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                <strong className="text-text-primary">Private Account:</strong> Switch
                                your profile to private in Edit Profile so new followers require your approval.
                            </li>
                            <li>
                                <strong className="text-text-primary">Blocking &amp; Removal:</strong> Remove
                                followers or block users directly from Connections.
                            </li>
                            <li>
                                <strong className="text-text-primary">Data Access &amp; Export:</strong> Download
                                a JSON copy of your account data from Edit Profile.
                            </li>
                            <li>
                                <strong className="text-text-primary">Account Deletion:</strong> Permanently
                                delete your account and associated data from Edit Profile with password confirmation.
                            </li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            5. Retention &amp; Age Requirement
                        </h2>
                        <p>
                            We retain your account information while your account remains active and
                            remove associated records when you delete content or your account. Stories
                            automatically expire after 24 hours. Aura is intended for users aged 13
                            and older.
                        </p>
                    </section>

                    <section>
                        <h2 className="font-display text-xl font-bold text-text-primary mb-2">
                            6. Policy Updates
                        </h2>
                        <p>
                            We may update this Privacy Policy as Aura evolves. Significant changes
                            will be reflected with a new &ldquo;Last updated&rdquo; date above.
                        </p>
                    </section>
                </article>

                <footer className="mt-10 pt-6 border-t border-border-default flex flex-wrap items-center justify-between gap-3 text-sm">
                    <Link href="/terms" className="font-semibold text-text-accent hover:underline">
                        Read Terms of Service
                    </Link>
                    <Link href="/" className="text-text-secondary hover:text-text-primary hover:underline">
                        Return to Aura
                    </Link>
                </footer>
            </div>
        </div>
    );
}
