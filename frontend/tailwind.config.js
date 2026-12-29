/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./app/**/*.{js,ts,jsx,tsx}",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    darkMode: ["class", '[data-theme="dark"]'],
    theme: {
        extend: {
            colors: {
                // Backgrounds
                "bg-base": "rgb(var(--bg-base) / <alpha-value>)",
                "bg-surface": "rgb(var(--bg-surface) / <alpha-value>)",
                "bg-subtle": "rgb(var(--bg-subtle) / <alpha-value>)",
                "bg-muted": "rgb(var(--bg-muted) / <alpha-value>)",

                // Text
                "text-primary": "rgb(var(--text-primary) / <alpha-value>)",
                "text-secondary": "rgb(var(--text-secondary) / <alpha-value>)",
                "text-tertiary": "rgb(var(--text-tertiary) / <alpha-value>)",
                "text-accent": "rgb(var(--text-accent) / <alpha-value>)",
                "text-muted": "rgb(var(--text-tertiary) / <alpha-value>)",

                // Brand & Interactive
                "brand-primary": "rgb(var(--brand-primary) / <alpha-value>)",
                "brand-mid": "rgb(var(--brand-mid) / <alpha-value>)",
                "brand-hover": "rgb(var(--brand-hover) / <alpha-value>)",
                "on-brand": "rgb(var(--on-brand) / <alpha-value>)",
                "accent-gold": "rgb(var(--accent-gold) / <alpha-value>)",
                "on-gold": "rgb(var(--on-gold) / <alpha-value>)",
                "brand-tint": "rgb(var(--brand-tint) / <alpha-value>)",

                // Borders
                "border-default": "rgb(var(--border-default) / <alpha-value>)",
                "border-strong": "rgb(var(--border-strong) / <alpha-value>)",
                "border-ui": "rgb(var(--border-ui) / <alpha-value>)",
                "border-accent": "rgb(var(--border-accent) / <alpha-value>)",

                // Backward compatibility & semantic aliases
                primary: "rgb(var(--brand-primary) / <alpha-value>)",
                "primary-hover": "rgb(var(--brand-hover) / <alpha-value>)",
                secondary: "rgb(var(--text-accent) / <alpha-value>)",
                "surface-dark": "rgb(var(--bg-surface) / <alpha-value>)",
                "border-dark": "rgb(var(--border-default) / <alpha-value>)",
            },
            fontFamily: {
                display: ["var(--font-playfair)", "Georgia", "serif"],
                body: ["var(--font-sans)", "system-ui", "sans-serif"],
                sans: ["var(--font-sans)", "system-ui", "sans-serif"],
            },
            borderRadius: {
                DEFAULT: "0.25rem",
                lg: "0.5rem",
                xl: "0.75rem",
                "2xl": "1rem",
                full: "9999px",
            },
            keyframes: {
                shake: {
                    "10%, 90%": { transform: "translate3d(-1px, 0, 0)" },
                    "20%, 80%": { transform: "translate3d(2px, 0, 0)" },
                    "30%, 50%, 70%": { transform: "translate3d(-4px, 0, 0)" },
                    "40%, 60%": { transform: "translate3d(4px, 0, 0)" },
                },
            },
            animation: {
                shake: "shake 0.5s cubic-bezier(.36,.07,.19,.97) both",
            },
        },
    },
    plugins: [],
};
