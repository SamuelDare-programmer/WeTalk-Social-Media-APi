"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Player } from "@remotion/player";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";

export default function RecapPage({ params }) {
  const router = useRouter();

  // Next.js 15: unwrapping dynamic params via React.use()
  const unwrappedParams = React.use(params);
  const username = unwrappedParams.username;

  const [mockData, setMockData] = useState(null);

  useEffect(() => {
    setMockData({
      username: username || "Guest",
      followerCount: Math.floor(Math.random() * 5000) + 100 + "k",
      storiesShared: Math.floor(Math.random() * 200) + 10,
      profilePic: ""
    });
  }, [username]);

  // Use Remotion Player's native lazyComponent prop to avoid SSR issues
  // Using a local relative import now to ensure Webpack/Turbopack resolves it properly
  const lazyComponent = useCallback(
    () => import("./components/Composition").then((mod) => mod.AuraRecapComposition),
    []
  );

  return (
    <div className="flex flex-col min-h-[calc(100vh-80px)] md:min-h-screen bg-bg-base relative">

      {/* Header */}
      <header className="sticky top-0 z-50 flex items-center justify-between px-4 py-3 bg-bg-base/80 backdrop-blur-md border-b border-white/5">
        <button
          onClick={() => router.back()}
          className="p-2 rounded-full hover:bg-white/5 transition-colors"
          aria-label="Go back"
        >
          <ChevronLeft className="w-6 h-6 text-text-primary" />
        </button>
        <h1 className="text-xl font-playfair font-bold text-text-primary">Aura Recap</h1>
        <div className="w-10" /> {/* Spacer for centering */}
      </header>

      {/* Player Container */}
      <main className="flex-1 flex flex-col items-center justify-center p-4">

        <div className="w-full max-w-[400px] aspect-[9/16] rounded-[2rem] overflow-hidden shadow-2xl bg-black relative">
          {mockData ? (
            <Player
              lazyComponent={lazyComponent}
              inputProps={mockData}
              durationInFrames={300}
              compositionWidth={1080}
              compositionHeight={1920}
              fps={30}
              style={{
                width: "100%",
                height: "100%",
              }}
              controls
              autoPlay
              loop
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-bg-base">
              <p className="text-text-secondary">Loading...</p>
            </div>
          )}
        </div>

        <div className="mt-8 text-center max-w-md">
          <h2 className="text-2xl font-playfair font-bold text-text-primary mb-2">
            Your Storyteller Journey
          </h2>
          <p className="text-text-secondary text-sm">
            A dynamic video generated just for you, powered by Remotion and rendered entirely in your browser.
          </p>
        </div>

      </main>
    </div>
  );
}
