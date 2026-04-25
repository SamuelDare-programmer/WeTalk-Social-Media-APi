/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    darkMode: "class",
    theme: {
        extend: {
            colors: {
                // New Premium Palette
                prussian: {
                    DEFAULT: '#0b1d3a',
                    100: '#02060c',
                    200: '#050c18',
                    300: '#071224',
                    400: '#091830',
                    500: '#0b1d3a',
                    600: '#194386',
                    700: '#2768cf',
                    800: '#6c99e3',
                    900: '#b5ccf1'
                },
                blackberry: {
                    DEFAULT: '#4a2c40',
                    100: '#0f090d',
                    200: '#1d1219',
                    300: '#2c1a26',
                    400: '#3b2333',
                    500: '#4a2c40',
                    600: '#7a496a',
                    700: '#a76c93',
                    800: '#c49db7',
                    900: '#e2cedb'
                },
                rose: {
                    DEFAULT: '#b5838d',
                    100: '#27171a',
                    200: '#4e2f35',
                    300: '#75464f',
                    400: '#9c5d6a',
                    500: '#b5838d',
                    600: '#c39ca4',
                    700: '#d2b4ba',
                    800: '#e1cdd1',
                    900: '#f0e6e8'
                },
                gold: {
                    DEFAULT: '#deb841',
                    100: '#312709',
                    200: '#614d11',
                    300: '#92741a',
                    400: '#c29a22',
                    500: '#deb841',
                    600: '#e4c566',
                    700: '#ebd38d',
                    800: '#f2e2b3',
                    900: '#f8f0d9'
                },
                bronze: {
                    DEFAULT: '#de9e36',
                    100: '#2f2008',
                    200: '#5f400f',
                    300: '#8e6117',
                    400: '#bd811f',
                    500: '#de9e36',
                    600: '#e5b15e',
                    700: '#ebc486',
                    800: '#f2d8ae',
                    900: '#f8ebd7'
                },
                // Functional mappings (migrating from old names)
                primary: "#0b1d3a", // Prussian Blue
                secondary: "#b5838d", // Dusty Rose
                accent: "#deb841", // Metallic Gold
                "background-light": "#f8f0d9", // Very light gold/cream
                "background-dark": "#050c18", // Prussian 200
                "surface-light": "#ffffff",
                "surface-dark": "#0b1d3a", // Prussian 500
                "border-light": "#e1cdd1", // Rose 800
                "border-dark": "#091830", // Prussian 400
                "text-secondary": "#9c5d6a", // Rose 400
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
