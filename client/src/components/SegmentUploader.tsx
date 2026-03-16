"use client";

import { useEffect, useRef, useState } from "react";
import { segmentUpload } from "@/lib/api";

const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ??
  (typeof window !== "undefined"
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : "http://localhost:8000");

async function downloadBlob(url: string, filename: string) {
  const res = await fetch(url);
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

const SUPPORTED = ".glb,.gltf,.obj,.ply,.stl,.off,.fbx,.dae,.3ds";

const PART_COLORS: Record<string, { hex: string; label: string }> = {
  head:      { hex: "#e74c3c", label: "Head" },
  torso:     { hex: "#3498db", label: "Torso" },
  left_arm:  { hex: "#2ecc71", label: "Left Arm" },
  right_arm: { hex: "#f1c40f", label: "Right Arm" },
  left_leg:  { hex: "#9b59b6", label: "Left Leg" },
  right_leg: { hex: "#e67e22", label: "Right Leg" },
};

const OBJECT_COLORS = ["#e74c3c","#3498db","#2ecc71","#f1c40f","#9b59b6","#e67e22","#1abc9c","#ecf0f1"];

export default function SegmentUploader() {
  const [file, setFile] = useState<File | null>(null);
  const [assetType, setAssetType] = useState<"character" | "object">("character");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ segmented_glb_url: string; filename: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewerInitialized = useRef(false);

  useEffect(() => {
    if (!viewerInitialized.current) {
      import("@google/model-viewer");
      viewerInitialized.current = true;
    }
  }, []);

  const handleFile = (f: File) => {
    setFile(f);
    setResult(null);
    setError(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  };

  const handleSubmit = async () => {
    if (!file) return;
    setIsProcessing(true);
    setError(null);
    setResult(null);
    try {
      const res = await segmentUpload(file, assetType);
      setResult({ segmented_glb_url: res.segmented_glb_url, filename: res.filename });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
    }
  };

  const parts = assetType === "character"
    ? Object.entries(PART_COLORS)
    : OBJECT_COLORS.map((hex, i) => [`part_${i}`, { hex, label: `Part ${i + 1}` }] as const);

  return (
    <div
      style={{
        marginTop: '16px',
        background: 'rgba(10,10,15,0.95)',
        border: '1px solid #1a1a2e',
        borderRadius: '8px',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '12px 18px',
        borderBottom: '1px solid #0f0f18',
        background: 'rgba(0,0,0,0.3)',
      }}>
        <div style={{ width: '3px', height: '16px', background: '#9b59b6', borderRadius: '2px' }} />
        <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
          Mesh Segmentation
        </span>
        <div style={{
          padding: '2px 8px',
          background: 'rgba(155,89,182,0.08)',
          border: '1px solid rgba(155,89,182,0.2)',
          borderRadius: '3px',
          fontSize: '9px',
          color: '#9b59b6',
          letterSpacing: '0.1em',
        }}>
          UPLOAD
        </div>
        <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, #1a1a2e, transparent)' }} />
        <span style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.06em' }}>
          GLB · OBJ · PLY · STL · FBX
        </span>
      </div>

      <div style={{ padding: '20px' }}>
        {/* Drop zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          style={{
            padding: '28px',
            border: `1px dashed ${isDragging ? 'rgba(155,89,182,0.6)' : file ? 'rgba(155,89,182,0.3)' : '#1a1a2e'}`,
            borderRadius: '6px',
            background: isDragging
              ? 'rgba(155,89,182,0.06)'
              : file
              ? 'rgba(155,89,182,0.03)'
              : 'rgba(0,0,0,0.3)',
            cursor: 'pointer',
            textAlign: 'center',
            transition: 'all 0.2s ease',
          }}
        >
          {file ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px' }}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M4 4H12L16 8V16H4V4Z" stroke="#9b59b6" strokeWidth="1.3" strokeLinejoin="round"/>
                <path d="M12 4V8H16" stroke="#9b59b6" strokeWidth="1.3" strokeLinejoin="round"/>
              </svg>
              <div>
                <div style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600 }}>{file.name}</div>
                <div style={{ fontSize: '10px', color: '#475569', marginTop: '2px' }}>
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); setFile(null); setResult(null); }}
                style={{
                  background: 'none', border: '1px solid #1a1a2e', borderRadius: '3px',
                  color: '#475569', fontSize: '10px', padding: '3px 8px',
                  cursor: 'pointer', letterSpacing: '0.08em',
                }}
              >
                CLEAR
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
              <svg width="28" height="28" viewBox="0 0 28 28" fill="none" style={{ opacity: 0.3 }}>
                <path d="M6 22H22M14 6V18M14 6L9 11M14 6L19 11" stroke="#9b59b6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <span style={{ fontSize: '12px', color: '#334155', letterSpacing: '0.05em' }}>
                Drop mesh file or click to browse
              </span>
              <span style={{ fontSize: '10px', color: '#1e293b', letterSpacing: '0.04em' }}>
                GLB · GLTF · OBJ · PLY · STL · FBX · DAE
              </span>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={SUPPORTED}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            style={{ display: 'none' }}
          />
        </div>

        {/* Options + submit */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '14px', flexWrap: 'wrap' }}>
          {/* Asset type toggle */}
          <div style={{ display: 'flex', gap: '2px', background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '5px', padding: '2px' }}>
            {(['character', 'object'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setAssetType(t)}
                style={{
                  padding: '5px 14px',
                  fontSize: '10px',
                  fontWeight: 600,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  borderRadius: '3px',
                  border: 'none',
                  cursor: 'pointer',
                  background: assetType === t ? 'rgba(155,89,182,0.15)' : 'transparent',
                  color: assetType === t ? '#9b59b6' : '#334155',
                  fontFamily: 'inherit',
                  borderBottom: assetType === t ? '1px solid rgba(155,89,182,0.4)' : '1px solid transparent',
                  transition: 'all 0.15s ease',
                }}
              >
                {t === 'character' ? 'Character' : 'Object'}
              </button>
            ))}
          </div>

          <div style={{ flex: 1 }} />

          <button
            onClick={handleSubmit}
            disabled={!file || isProcessing}
            className="btn-press"
            style={{
              padding: '8px 20px',
              background: !file || isProcessing ? 'rgba(155,89,182,0.04)' : 'rgba(155,89,182,0.1)',
              border: '1px solid',
              borderColor: !file || isProcessing ? '#1a1a2e' : 'rgba(155,89,182,0.4)',
              borderRadius: '5px',
              color: !file || isProcessing ? '#334155' : '#9b59b6',
              fontSize: '11px',
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              cursor: !file || isProcessing ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: !file || isProcessing ? 'none' : '0 0 16px rgba(155,89,182,0.12)',
            }}
          >
            {isProcessing ? (
              <>
                <div style={{
                  width: '8px', height: '8px',
                  border: '1.5px solid rgba(155,89,182,0.3)',
                  borderTopColor: '#9b59b6',
                  borderRadius: '50%',
                  animation: 'spin 0.8s linear infinite',
                }} />
                Segmenting...
              </>
            ) : (
              <>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <rect x="1" y="1" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
                  <rect x="6.5" y="1" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
                  <rect x="1" y="6.5" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
                  <rect x="6.5" y="6.5" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2"/>
                </svg>
                Segment
              </>
            )}
          </button>
        </div>

        {/* Error */}
        {error && (
          <div style={{
            marginTop: '12px',
            padding: '10px 14px',
            background: 'rgba(239,68,68,0.06)',
            border: '1px solid rgba(239,68,68,0.25)',
            borderRadius: '4px',
            fontSize: '12px',
            color: '#fca5a5',
          }}>
            {error}
          </div>
        )}
      </div>

      {/* Result */}
      {result && (
        <>
          {/* Legend */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '12px 20px',
            borderTop: '1px solid #0a0a0f',
            background: 'rgba(0,0,0,0.2)',
          }}>
            {parts.map(([key, info]) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <div style={{
                  width: '10px', height: '10px',
                  borderRadius: '2px',
                  background: info.hex,
                  opacity: 0.85,
                  flexShrink: 0,
                }} />
                <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.07em' }}>
                  {info.label}
                </span>
              </div>
            ))}

            <div style={{ flex: 1 }} />
            <button
              onClick={() => downloadBlob(
                `${BACKEND_URL}${result.segmented_glb_url}`,
                `${result.filename.replace(/\.[^.]+$/, '')}_segmented.glb`
              )}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 12px',
                background: 'rgba(155,89,182,0.08)',
                border: '1px solid rgba(155,89,182,0.3)',
                borderRadius: '4px',
                color: '#9b59b6',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.1em',
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M5 1V6.5M5 6.5L3 4.5M5 6.5L7 4.5" stroke="#9b59b6" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M1.5 8.5H8.5" stroke="#9b59b6" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              EXPORT GLB
            </button>
          </div>

          {/* Viewer */}
          <div style={{ position: 'relative' }}>
            <div style={{
              position: 'absolute', top: '8px', left: '8px',
              width: '16px', height: '16px',
              borderTop: '1px solid rgba(155,89,182,0.3)',
              borderLeft: '1px solid rgba(155,89,182,0.3)',
              zIndex: 1, pointerEvents: 'none',
            }} />
            <div style={{
              position: 'absolute', bottom: '8px', right: '8px',
              width: '16px', height: '16px',
              borderBottom: '1px solid rgba(155,89,182,0.3)',
              borderRight: '1px solid rgba(155,89,182,0.3)',
              zIndex: 1, pointerEvents: 'none',
            }} />
            {/* @ts-expect-error model-viewer is a web component */}
            <model-viewer
              src={`${BACKEND_URL}${result.segmented_glb_url}`}
              alt="Segmented mesh"
              auto-rotate
              camera-controls
              shadow-intensity="0.5"
              environment-image="neutral"
              style={{
                width: "100%",
                height: "460px",
                background: "linear-gradient(180deg, #050508 0%, #0a0a0f 100%)",
              }}
            />
          </div>
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
