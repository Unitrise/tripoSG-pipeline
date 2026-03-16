"use client";

import { useEffect, useRef, useState } from "react";
import { segmentModel } from "@/lib/api";
import { JobStatus } from "@/types";

interface SegmentationViewerProps {
  jobId: string;
  assetType: "character" | "object";
  onSegmented: (updatedStatus: JobStatus) => void;
  existingSegmentedUrl: string | null;
}

const PART_COLORS: Record<string, { hex: string; label: string }> = {
  head:      { hex: "#e74c3c", label: "Head" },
  torso:     { hex: "#3498db", label: "Torso" },
  left_arm:  { hex: "#2ecc71", label: "Left Arm" },
  right_arm: { hex: "#f1c40f", label: "Right Arm" },
  left_leg:  { hex: "#9b59b6", label: "Left Leg" },
  right_leg: { hex: "#e67e22", label: "Right Leg" },
  part_0:    { hex: "#e74c3c", label: "Part 1" },
  part_1:    { hex: "#3498db", label: "Part 2" },
  part_2:    { hex: "#2ecc71", label: "Part 3" },
  part_3:    { hex: "#f1c40f", label: "Part 4" },
  part_4:    { hex: "#9b59b6", label: "Part 5" },
  part_5:    { hex: "#e67e22", label: "Part 6" },
  part_6:    { hex: "#1abc9c", label: "Part 7" },
  part_7:    { hex: "#ecf0f1", label: "Part 8" },
};

export default function SegmentationViewer({
  jobId,
  assetType,
  onSegmented,
  existingSegmentedUrl,
}: SegmentationViewerProps) {
  const [isSegmenting, setIsSegmenting] = useState(false);
  const [segmentError, setSegmentError] = useState<string | null>(null);
  const [segmentedUrl, setSegmentedUrl] = useState<string | null>(existingSegmentedUrl);
  const initialized = useRef(false);

  useEffect(() => {
    if (!initialized.current) {
      import("@google/model-viewer");
      initialized.current = true;
    }
  }, []);

  const handleSegment = async () => {
    setIsSegmenting(true);
    setSegmentError(null);
    try {
      const updated = await segmentModel(jobId, assetType);
      if (updated.segmented_glb_url) {
        setSegmentedUrl(updated.segmented_glb_url);
        onSegmented(updated);
      }
    } catch (err) {
      setSegmentError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSegmenting(false);
    }
  };

  const parts = assetType === "character"
    ? ["head", "torso", "left_arm", "right_arm", "left_leg", "right_leg"]
    : ["part_0", "part_1", "part_2", "part_3", "part_4", "part_5", "part_6", "part_7"];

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
        justifyContent: 'space-between',
        padding: '12px 18px',
        borderBottom: '1px solid #0f0f18',
        background: 'rgba(0,0,0,0.3)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '3px', height: '16px', background: '#9b59b6', borderRadius: '2px' }} />
          <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
            Body Segmentation
          </span>
          <div style={{
            padding: '2px 8px',
            background: 'rgba(155,89,182,0.08)',
            border: '1px solid rgba(155,89,182,0.25)',
            borderRadius: '3px',
            fontSize: '9px',
            color: '#9b59b6',
            letterSpacing: '0.1em',
            fontWeight: 600,
          }}>
            {assetType === "character" ? "6 PARTS" : "AUTO"}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {segmentedUrl && (
            <a
              href={segmentedUrl}
              download
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                background: 'rgba(155,89,182,0.08)',
                border: '1px solid rgba(155,89,182,0.3)',
                borderRadius: '4px',
                color: '#9b59b6',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                textDecoration: 'none',
              }}
            >
              <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                <path d="M5.5 1V7M5.5 7L3 5M5.5 7L8 5" stroke="#9b59b6" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M1.5 9H9.5" stroke="#9b59b6" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              Export
            </a>
          )}

          {!segmentedUrl && (
            <button
              onClick={handleSegment}
              disabled={isSegmenting}
              className="btn-press"
              style={{
                padding: '7px 18px',
                background: isSegmenting ? 'rgba(155,89,182,0.05)' : 'rgba(155,89,182,0.1)',
                border: '1px solid',
                borderColor: isSegmenting ? '#1a1a2e' : 'rgba(155,89,182,0.4)',
                borderRadius: '4px',
                color: isSegmenting ? '#475569' : '#9b59b6',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                cursor: isSegmenting ? 'not-allowed' : 'pointer',
                fontFamily: 'inherit',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: isSegmenting ? 'none' : '0 0 16px rgba(155,89,182,0.12)',
              }}
            >
              {isSegmenting ? (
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
                    <rect x="1" y="1" width="4.5" height="4.5" rx="1" stroke="#9b59b6" strokeWidth="1.2"/>
                    <rect x="6.5" y="1" width="4.5" height="4.5" rx="1" stroke="#9b59b6" strokeWidth="1.2"/>
                    <rect x="1" y="6.5" width="4.5" height="4.5" rx="1" stroke="#9b59b6" strokeWidth="1.2"/>
                    <rect x="6.5" y="6.5" width="4.5" height="4.5" rx="1" stroke="#9b59b6" strokeWidth="1.2"/>
                  </svg>
                  Segment Body
                </>
              )}
            </button>
          )}

          {segmentedUrl && (
            <button
              onClick={handleSegment}
              disabled={isSegmenting}
              style={{
                padding: '6px 12px',
                background: 'transparent',
                border: '1px solid #1a1a2e',
                borderRadius: '4px',
                color: '#334155',
                fontSize: '10px',
                letterSpacing: '0.08em',
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              RE-RUN
            </button>
          )}
        </div>
      </div>

      {/* Error */}
      {segmentError && (
        <div style={{
          margin: '12px 18px',
          padding: '10px 14px',
          background: 'rgba(239,68,68,0.06)',
          border: '1px solid rgba(239,68,68,0.25)',
          borderRadius: '4px',
          fontSize: '12px',
          color: '#fca5a5',
        }}>
          {segmentError}
        </div>
      )}

      {/* Viewer or placeholder */}
      {segmentedUrl ? (
        <>
          {/* Part legend */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '12px 18px',
            borderBottom: '1px solid #0a0a0f',
          }}>
            {parts.map((part) => {
              const info = PART_COLORS[part];
              if (!info) return null;
              return (
                <div key={part} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <div style={{
                    width: '10px', height: '10px',
                    borderRadius: '2px',
                    background: info.hex,
                    opacity: 0.85,
                    flexShrink: 0,
                  }} />
                  <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.08em' }}>
                    {info.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Model viewer */}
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
              src={segmentedUrl}
              alt="Segmented 3D Model"
              auto-rotate
              camera-controls
              shadow-intensity="0.5"
              environment-image="neutral"
              style={{
                width: "100%",
                height: "420px",
                background: "linear-gradient(180deg, #050508 0%, #0a0a0f 100%)",
              }}
            />
          </div>
        </>
      ) : !isSegmenting ? (
        /* Placeholder */
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '180px',
          gap: '12px',
        }}>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none" style={{ opacity: 0.2 }}>
            <rect x="2" y="2" width="16" height="16" rx="3" stroke="#9b59b6" strokeWidth="1.5"/>
            <rect x="22" y="2" width="16" height="16" rx="3" stroke="#9b59b6" strokeWidth="1.5"/>
            <rect x="2" y="22" width="16" height="16" rx="3" stroke="#9b59b6" strokeWidth="1.5"/>
            <rect x="22" y="22" width="16" height="16" rx="3" stroke="#9b59b6" strokeWidth="1.5"/>
          </svg>
          <span style={{ fontSize: '11px', color: '#1e293b', letterSpacing: '0.1em' }}>
            CLICK SEGMENT BODY TO ANALYZE MESH PARTS
          </span>
        </div>
      ) : (
        /* Segmenting progress */
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '180px',
          gap: '12px',
        }}>
          <div style={{
            width: '24px', height: '24px',
            border: '2px solid rgba(155,89,182,0.2)',
            borderTopColor: '#9b59b6',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }} />
          <span style={{ fontSize: '11px', color: '#475569', letterSpacing: '0.1em' }}>
            RUNNING GEOMETRY SEGMENTATION...
          </span>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
