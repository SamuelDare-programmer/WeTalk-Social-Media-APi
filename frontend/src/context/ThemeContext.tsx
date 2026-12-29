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

export interface ThemeContextValue {
    isDarkMode: boolean;
    toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const useTheme = (): ThemeContextValue => {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error("useTheme must be used within a ThemeProvider");
    }
    return context;
};

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
    const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
    const hydratedRef = useRef<boolean>(false);

    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            const saved = window.localStorage.getItem("theme");
            const prefersDark =
                typeof window.matchMedia === "function" &&
                window.matchMedia("(prefers-color-scheme: dark)").matches;
            setIsDarkMode(saved ? saved === "dark" : prefersDark);
        } catch {
            // Ignore storage errors
        } finally {
            hydratedRef.current = true;
        }
    }, []);

    useEffect(() => {
        if (!hydratedRef.current || typeof window === "undefined") return;
        const root = window.document.documentElement;
        if (isDarkMode) {
            root.classList.add("dark");
            root.setAttribute("data-theme", "dark");
        } else {
            root.classList.remove("dark");
            root.setAttribute("data-theme", "light");
        }
        try {
            window.localStorage.setItem("theme", isDarkMode ? "dark" : "light");
        } catch {
            // Ignore storage errors
        }
    }, [isDarkMode]);

    const toggleTheme = useCallback(() => {
        setIsDarkMode((prev) => !prev);
    }, []);

    const value = useMemo<ThemeContextValue>(
        () => ({ isDarkMode, toggleTheme }),
        [isDarkMode, toggleTheme]
    );

    return (
        <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
    );
};