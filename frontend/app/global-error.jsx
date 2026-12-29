"use client";

import React, { useEffect } from "react";

export default function GlobalError({ error, reset }) {
    useEffect(() => {
        console.error("Global error boundary caught:", error);
    }, [error]);

    return (
        <html lang="en">
            <body
                style={{
                    margin: 0,
                    minHeight: "100vh",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#FDF0CC",
                    color: "#1A0A08",
                    fontFamily: "system-ui, -apple-system, sans-serif",
                    padding: "16px",
                }}
            >
                <main
                    style={{
                        width: "100%",
                        maxWidth: "420px",
                        backgroundColor: "#FFF8E8",
                        border: "1px solid #E0C4A4",
                        borderRadius: "16px",
                        padding: "32px",
                        textAlign: "center",
                        boxShadow: "0 4px 20px rgba(26, 10, 8, 0.08)",
                    }}
                >
                    <h1
                        style={{
                            fontFamily: "Georgia, serif",
                            fontSize: "28px",
                            margin: "0 0 12px",
                            color: "#1A0A08",
                        }}
                    >
                        Aura ran into a problem
                    </h1>
                    <p
                        style={{
                            fontSize: "14px",
                            lineHeight: 1.5,
                            margin: "0 0 24px",
                            color: "#5C2E20",
                        }}
                    >
                        An unexpected error prevented the app from loading. Please reload the page to try again.
                    </p>
                    <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
                        <button
                            type="button"
                            onClick={() => reset?.()}
                            style={{
                                minHeight: "44px",
                                padding: "10px 24px",
                                borderRadius: "9999px",
                                border: "none",
                                backgroundColor: "#7A1C14",
                                color: "#FFFFFF",
                                fontSize: "14px",
                                fontWeight: 600,
                                cursor: "pointer",
                            }}
                        >
                            Try again
                        </button>
                        {/* Hard navigation resets root error boundary state reliably */}
                        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                        <a
                            href="/"
                            style={{
                                minHeight: "44px",
                                padding: "10px 24px",
                                borderRadius: "9999px",
                                border: "1px solid #84523A",
                                backgroundColor: "#FCE8D4",
                                color: "#1A0A08",
                                fontSize: "14px",
                                fontWeight: 600,
                                textDecoration: "none",
                                display: "inline-flex",
                                alignItems: "center",
                            }}
                        >
                            Go home
                        </a>
                    </div>
                </main>
            </body>
        </html>
    );
}
