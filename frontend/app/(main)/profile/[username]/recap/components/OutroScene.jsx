import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import React from 'react';

const OutroScene = ({ tokens, username, profilePic }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const opacity = interpolate(frame, [0, 20, 100], [0, 1, 1]); // fade in, stays to the end
  const scale = spring({
    frame,
    fps,
    config: { damping: 12, stiffness: 80 },
  });

  return (
    <AbsoluteFill style={{
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: tokens.cream,
      opacity
    }}>
      <div style={{
        transform: `scale(${scale})`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center"
      }}>
        {profilePic ? (
           <img
            src={profilePic}
            alt={username}
            style={{
              width: "12rem",
              height: "12rem",
              borderRadius: "2rem", // Alaari ceremony roundness
              objectFit: "cover",
              boxShadow: `0 20px 40px ${tokens.charcoal}20`,
              marginBottom: "2rem"
            }}
           />
        ) : (
          <div style={{
            width: "12rem",
            height: "12rem",
            borderRadius: "2rem",
            backgroundColor: tokens.charcoal,
            boxShadow: `0 20px 40px ${tokens.charcoal}20`,
            marginBottom: "2rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: tokens.cream,
            fontSize: "4rem",
            fontFamily: "var(--font-playfair), serif"
          }}>
            {username.charAt(0).toUpperCase()}
          </div>
        )}

        <h1 style={{
          color: tokens.charcoal,
          fontFamily: "var(--font-playfair), serif",
          fontSize: "4rem",
          margin: 0,
          fontWeight: "bold",
          textAlign: "center"
        }}>
          @{username}
        </h1>
        <p style={{
          color: tokens.burgundy,
          fontSize: "2rem",
          margin: "1rem 0 0 0",
          letterSpacing: "2px",
          textTransform: "uppercase"
        }}>
          Storyteller
        </p>
      </div>
    </AbsoluteFill>
  );
};

export default OutroScene;
