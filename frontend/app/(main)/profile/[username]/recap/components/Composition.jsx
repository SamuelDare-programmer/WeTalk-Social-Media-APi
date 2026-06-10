import { AbsoluteFill, Sequence, useCurrentFrame, interpolate, spring, useVideoConfig } from "remotion";
import React from 'react';
import IntroScene from './IntroScene';
import StatsScene from './StatsScene';
import OutroScene from './OutroScene';

// Brand colors
const brandTokens = {
  cream: "#FFF8E7",
  burgundy: "#7A1B0C",
  charcoal: "#1A1A1A",
};

export const AuraRecapComposition = ({ username = "Aura User", followerCount = "1.2k", storiesShared = "42", profilePic = "" }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: brandTokens.cream, fontFamily: "var(--font-lato), sans-serif", overflow: "hidden" }}>
      <Sequence from={0} durationInFrames={100}>
        <IntroScene tokens={brandTokens} />
      </Sequence>

      <Sequence from={100} durationInFrames={100}>
        <StatsScene tokens={brandTokens} followerCount={followerCount} storiesShared={storiesShared} />
      </Sequence>

      <Sequence from={200} durationInFrames={100}>
        <OutroScene tokens={brandTokens} username={username} profilePic={profilePic} />
      </Sequence>
    </AbsoluteFill>
  );
};
