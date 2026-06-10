import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import React from 'react';

const IntroScene = ({ tokens }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const opacity = interpolate(frame, [0, 20, 80, 100], [0, 1, 1, 0]);
  const scale = spring({
    frame,
    fps,
    config: { damping: 200 }, // kinetic luxury easing approximate
  });

  return (
    <AbsoluteFill style={{
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: tokens.charcoal,
      opacity
    }}>
      <div style={{
        transform: `scale(${scale})`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center"
      }}>
        <h1 style={{
          color: tokens.cream,
          fontFamily: "var(--font-playfair), serif",
          fontSize: "6rem",
          margin: 0,
          fontWeight: "bold",
          textAlign: "center",
          lineHeight: 1.1
        }}>
          Your Aura<br/>Story
        </h1>
        <div style={{
          width: "4rem",
          height: "4rem",
          backgroundColor: tokens.burgundy,
          borderRadius: "50%",
          marginTop: "2rem",
          boxShadow: `0 0 20px ${tokens.burgundy}80`
        }} />
      </div>
    </AbsoluteFill>
  );
};

export default IntroScene;
