/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    darkMode: ["class", '[data-theme="dark"]'],
    theme: {
        extend: {
            colors: {
                // Backgrounds
                "bg-base": "var(--bg-base)",
                "bg-surface": "var(--bg-surface)",
                "bg-subtle": "var(--bg-subtle)",
                "bg-muted": "var(--bg-muted)",

                // Text
                "text-primary": "var(--text-primary)",
                "text-secondary": "var(--text-secondary)",
                "text-tertiary": "var(--text-tertiary)",
                "text-accent": "var(--text-accent)",

                // Brand & Interactive
                "brand-primary": "var(--brand-primary)",
                "brand-mid": "var(--brand-mid)",
                "accent-gold": "var(--accent-gold)",
                "brand-tint": "var(--brand-tint)",

                // Borders
                "border-default": "var(--border-default)",
                "border-strong": "var(--border-strong)",
                "border-accent": "var(--border-accent)",

                // Backward compatibility mapping
                primary: "var(--brand-primary)",
                secondary: "var(--text-accent)",
            },
            fontFamily: {
                "display": ["var(--font-playfair)", "serif"],
                "body": ["var(--font-lato)", "sans-serif"],
            },
            borderRadius: { "DEFAULT": "0.25rem", "lg": "0.5rem", "xl": "0.75rem", "2xl": "1rem", "full": "9999px" },
        },
    },
    plugins: [],
}
