import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import React from 'react';

const StatsScene = ({ tokens, followerCount, storiesShared }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const opacity = interpolate(frame, [0, 15, 85, 100], [0, 1, 1, 0]);

  const slideUp = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 100 },
  });

  const slideUp2 = spring({
    frame: frame - 15,
    fps,
    config: { damping: 15, stiffness: 100 },
  });

  return (
    <AbsoluteFill style={{
      justifyContent: "center",
      alignItems: "flex-start",
      paddingLeft: "4rem",
      backgroundColor: tokens.burgundy,
      opacity
    }}>
      <div style={{
        transform: `translateY(${(1 - slideUp) * 200}px)`,
        opacity: slideUp,
        marginBottom: "3rem"
      }}>
        <h2 style={{
          color: tokens.cream,
          fontFamily: "var(--font-playfair), serif",
          fontSize: "4rem",
          margin: 0,
        }}>
          Impact
        </h2>
        <p style={{
          color: tokens.cream,
          opacity: 0.8,
          fontSize: "2.5rem",
          margin: "0.5rem 0 0 0"
        }}>
          {followerCount} Followers
        </p>
      </div>

      <div style={{
        transform: `translateY(${(1 - slideUp2) * 200}px)`,
        opacity: Math.max(0, slideUp2)
      }}>
        <h2 style={{
          color: tokens.cream,
          fontFamily: "var(--font-playfair), serif",
          fontSize: "4rem",
          margin: 0,
        }}>
          Moments
        </h2>
        <p style={{
          color: tokens.cream,
          opacity: 0.8,
          fontSize: "2.5rem",
          margin: "0.5rem 0 0 0"
        }}>
          {storiesShared} Stories Shared
        </p>
      </div>
    </AbsoluteFill>
  );
};

export default StatsScene;
