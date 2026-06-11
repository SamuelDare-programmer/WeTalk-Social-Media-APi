"use client";

import React from 'react';
import { Player } from "@remotion/player";
import AuraRecapComposition from "./Composition"; // We changed this to a default export earlier

export default function RemotionWrapper({ mockData }) {
  return (
    <Player
      component={AuraRecapComposition}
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
  );
}
