"use client";

import { useEffect, useRef } from "react";

interface ModelViewerProps {
  src: string;
}

export default function ModelViewer({ src }: ModelViewerProps) {
  const initialized = useRef(false);

  useEffect(() => {
    if (!initialized.current) {
      import("@google/model-viewer");
      initialized.current = true;
    }
  }, []);

  return (
    <div
      className="corner-bracket"
      style={{
        marginTop: '16px',
        background: 'rgba(10,10,15,0.95)',
        border: '1px solid #1a1a2e',
        borderRadius: '8px',
        overflow: 'hidden',
      }}
    >
      {/* Panel header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 18px',
        borderBottom: '1px solid #0f0f18',
        background: 'rgba(0,0,0,0.3)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '3px', height: '16px', background: '#06b6d4', borderRadius: '2px' }} />
          <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
            3D Preview
          </span>
          <div style={{
            padding: '2px 8px',
            background: 'rgba(6,182,212,0.06)',
            border: '1px solid rgba(6,182,212,0.2)',
            borderRadius: '3px',
            fontSize: '9px',
            color: '#06b6d4',
            letterSpacing: '0.1em',
            fontWeight: 600,
          }}>
            GLB
          </div>
        </div>

        <a
          href={src}
          download
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 14px',
            background: 'rgba(245,158,11,0.08)',
            border: '1px solid rgba(245,158,11,0.3)',
            borderRadius: '4px',
            color: '#f59e0b',
            fontSize: '10px',
            fontWeight: 700,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            textDecoration: 'none',
            transition: 'all 0.2s ease',
          }}
        >
          <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
            <path d="M5.5 1V7M5.5 7L3 5M5.5 7L8 5" stroke="#f59e0b" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M1.5 9H9.5" stroke="#f59e0b" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
          Export
        </a>
      </div>

      {/* Viewer */}
      <div style={{ position: 'relative' }}>
        {/* Corner scan decorations */}
        <div style={{
          position: 'absolute',
          top: '8px',
          left: '8px',
          width: '16px',
          height: '16px',
          borderTop: '1px solid rgba(6,182,212,0.3)',
          borderLeft: '1px solid rgba(6,182,212,0.3)',
          zIndex: 1,
          pointerEvents: 'none',
        }} />
        <div style={{
          position: 'absolute',
          bottom: '8px',
          right: '8px',
          width: '16px',
          height: '16px',
          borderBottom: '1px solid rgba(6,182,212,0.3)',
          borderRight: '1px solid rgba(6,182,212,0.3)',
          zIndex: 1,
          pointerEvents: 'none',
        }} />

        {/* @ts-expect-error model-viewer is a web component */}
        <model-viewer
          src={src}
          alt="Generated 3D Model"
          auto-rotate
          camera-controls
          shadow-intensity="0.6"
          environment-image="neutral"
          style={{
            width: "100%",
            height: "480px",
            background: "linear-gradient(180deg, #050508 0%, #0a0a0f 100%)",
          }}
        />
      </div>
    </div>
  );
}
