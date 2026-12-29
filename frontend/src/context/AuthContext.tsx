"use client";

import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import axios, {
    clearStoredAuth,
    getAccessToken,
    getRefreshToken,
    refreshAccessToken,
} from "../api/axios";

export interface AuthUser {
    id?: string;
    _id?: string;
    username: string;
    email?: string;
    first_name?: string;
    middle_name?: string | null;
    last_name?: string;
    bio?: string | null;
    avatar_url?: string | null;
    is_private?: boolean;
    is_verified?: boolean;
    is_email_notifications_enabled?: boolean;
    followers_count?: number;
    following_count?: number;
    posts_count?: number | null;
    created_at?: string;
}

export interface AuthContextValue {
    user: AuthUser | null;
    loading: boolean;
    login: (
        accessToken: string,
        refreshToken?: string | null,
        rememberMe?: boolean
    ) => Promise<void>;
    logout: () => Promise<void>;
    refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [user, setUser] = useState<AuthUser | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const queryClient = useQueryClient();

    const fetchUser = useCallback(async (): Promise<AuthUser | null> => {
        try {
            const res = await axios.get<AuthUser>("/auth/users/me");
            setUser(res.data);
            return res.data;
        } catch {
            setUser(null);
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;

        const initializeAuth = async () => {
            if (typeof window === "undefined") {
                if (active) setLoading(false);
                return;
            }

            const accessToken = getAccessToken();
            const { token: refreshToken } = getRefreshToken();

            // Short-circuit when unauthenticated so public pages avoid a wasted /me 401
            if (!accessToken && !refreshToken) {
                if (active) {
                    setUser(null);
                    setLoading(false);
                }
                return;
            }

            if (!accessToken && refreshToken) {
                try {
                    await refreshAccessToken();
                } catch {
                    clearStoredAuth();
                    if (active) {
                        setUser(null);
                        setLoading(false);
                    }
                    return;
                }
            }

            if (!active) return;
            await fetchUser();
        };

        initializeAuth();
        return () => {
            active = false;
        };
    }, [fetchUser]);

    const login = useCallback(
        async (
            accessToken: string,
            refreshToken?: string | null,
            rememberMe = false
        ) => {
            if (typeof window !== "undefined") {
                // Clear both storages first so stale tokens in the opposite storage cannot leak
                window.localStorage.removeItem("access_token");
                window.localStorage.removeItem("refresh_token");
                window.sessionStorage.removeItem("access_token");
                window.sessionStorage.removeItem("refresh_token");

                const storage = rememberMe
                    ? window.localStorage
                    : window.sessionStorage;
                storage.setItem("access_token", accessToken);
                if (refreshToken) {
                    storage.setItem("refresh_token", refreshToken);
                }
            }
            await fetchUser();
        },
        [fetchUser]
    );

    const logout = useCallback(async () => {
        const accessToken = getAccessToken();
        const { token: refreshToken } = getRefreshToken();

        if (accessToken) {
            try {
                await axios.post(
                    "/auth/users/logout",
                    refreshToken ? { refresh_token: refreshToken } : {},
                    { headers: { Authorization: `Bearer ${accessToken}` } }
                );
            } catch {
                // Always complete local logout even if the server token is already invalid
            }
        }

        clearStoredAuth();
        queryClient.clear();
        setUser(null);
    }, [queryClient]);

    const value = useMemo<AuthContextValue>(
        () => ({
            user,
            loading,
            login,
            logout,
            refreshUser: fetchUser,
        }),
        [user, loading, login, logout, fetchUser]
    );

    return (
        <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
    );
};

export const useAuth = (): AuthContextValue => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
};