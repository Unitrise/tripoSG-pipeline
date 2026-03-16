"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useGeneration } from "@/hooks/useGeneration";
import PromptForm from "@/components/PromptForm";
import ProgressIndicator from "@/components/ProgressIndicator";
import ReferenceImage from "@/components/ReferenceImage";
import { GenerateRequest, GenerateFromImageRequest, JobStatus } from "@/types";

const ModelViewer = dynamic(() => import("@/components/ModelViewer"), { ssr: false });
const SegmentationViewer = dynamic(() => import("@/components/SegmentationViewer"), { ssr: false });
const SegmentUploader = dynamic(() => import("@/components/SegmentUploader"), { ssr: false });
const TexturePartsPanel = dynamic(() => import("@/components/TexturePartsPanel"), { ssr: false });
const TextureMeshPanel = dynamic(() => import("@/components/TextureMeshPanel"), { ssr: false });
const HunyuanPanel = dynamic(() => import("@/components/HunyuanPanel"), { ssr: false });

type Tab = "generate" | "hunyuan" | "texture" | "segment";

const TABS: { id: Tab; label: string; icon: React.ReactNode; accent: string }[] = [
  {
    id: "generate",
    label: "GENERATE",
    accent: "#f59e0b",
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M7 1L12 4V10L7 13L2 10V4L7 1Z" stroke="currentColor" strokeWidth="1.3" />
        <path d="M7 4L9.5 5.5V8.5L7 10L4.5 8.5V5.5L7 4Z" fill="currentColor" opacity="0.4" />
      </svg>
    ),
  },
  {
    id: "hunyuan",
    label: "TRELLIS",
    accent: "#10b981",
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M7 1L13 4.5V9.5L7 13L1 9.5V4.5L7 1Z" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="7" cy="7" r="2.5" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    id: "texture",
    label: "TEXTURE",
    accent: "#f59e0b",
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3" />
        <path d="M5 7C5 5.895 5.895 5 7 5s2 .895 2 2-.895 2-2 2-2-.895-2-2z" fill="currentColor" opacity="0.5" />
      </svg>
    ),
  },
  {
    id: "segment",
    label: "SEGMENT",
    accent: "#9b59b6",
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <rect x="1" y="1" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
        <rect x="8" y="1" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
        <rect x="1" y="8" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
        <rect x="8" y="8" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    ),
  },
];

export default function Home() {
  const { status, isGenerating, error, generate, generateFromImage } = useGeneration();
  const [activeTab, setActiveTab] = useState<Tab>("generate");
  const [lastAssetType, setLastAssetType] = useState<"character" | "object">("character");
  const [segmentedStatus, setSegmentedStatus] = useState<JobStatus | null>(null);
  const [showTextureForJob, setShowTextureForJob] = useState<string | null>(null);

  const handleGenerateText = (req: GenerateRequest) => {
    setSegmentedStatus(null);
    setShowTextureForJob(null);
    setLastAssetType(req.asset_type ?? "character");
    generate(req);
  };

  const handleGenerateImage = (req: GenerateFromImageRequest) => {
    setSegmentedStatus(null);
    setShowTextureForJob(null);
    setLastAssetType("character");
    generateFromImage(req);
  };

  const segmentedUrl = segmentedStatus?.segmented_glb_url ?? status?.segmented_glb_url ?? null;
  const currentAccent = TABS.find((t) => t.id === activeTab)?.accent ?? "#f59e0b";

  return (
    <div className="min-h-screen bg-grid" style={{ backgroundColor: '#050508' }}>
      {/* Top ambient glow */}
      <div style={{
        position: 'fixed', top: 0, left: '50%', transform: 'translateX(-50%)',
        width: '600px', height: '1px',
        background: `linear-gradient(90deg, transparent, ${currentAccent}, transparent)`,
        opacity: 0.6, zIndex: 10, transition: 'background 0.3s ease',
      }} />

      <div className="max-w-4xl mx-auto px-6 py-10">
        {/* Header */}
        <header className="mb-8 animate-fade-in-up">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div style={{
                  width: '32px', height: '32px', border: '2px solid #f59e0b',
                  borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'rgba(245, 158, 11, 0.08)', boxShadow: '0 0 16px rgba(245, 158, 11, 0.2)', flexShrink: 0,
                }}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M8 1L14 4.5V11.5L8 15L2 11.5V4.5L8 1Z" stroke="#f59e0b" strokeWidth="1.5" fill="rgba(245,158,11,0.15)" />
                    <path d="M8 5L11 6.75V10.25L8 12L5 10.25V6.75L8 5Z" fill="#f59e0b" opacity="0.8" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: '10px', letterSpacing: '0.2em', color: '#f59e0b', fontWeight: 600, textTransform: 'uppercase', lineHeight: 1 }}>SecDev</div>
                  <div style={{ fontSize: '10px', letterSpacing: '0.15em', color: '#64748b', textTransform: 'uppercase', lineHeight: 1, marginTop: '2px' }}>Systems</div>
                </div>
              </div>
              <h1 className="animate-flicker" style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.02em', color: '#e2e8f0', lineHeight: 1.1, marginBottom: '6px' }}>
                Model Generator
                <span style={{ color: '#f59e0b', marginLeft: '8px', fontSize: '22px' }}>v2</span>
              </h1>
              <p style={{ color: '#475569', fontSize: '13px', letterSpacing: '0.05em' }}>
                PROCEDURAL 3D ASSET SYNTHESIS — TEXT &amp; IMAGE INPUT
              </p>
            </div>

            {/* Status badge */}
            <div style={{
              padding: '6px 14px', border: '1px solid rgba(6, 182, 212, 0.3)', borderRadius: '4px',
              background: 'rgba(6, 182, 212, 0.06)', display: 'flex', alignItems: 'center', gap: '8px',
            }}>
              <div style={{ position: 'relative', width: '6px', height: '6px' }}>
                <div className="status-ping" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: isGenerating ? '#f59e0b' : '#06b6d4' }} />
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: isGenerating ? '#f59e0b' : '#06b6d4', position: 'relative', zIndex: 1 }} />
              </div>
              <span style={{ fontSize: '11px', letterSpacing: '0.1em', color: isGenerating ? '#f59e0b' : '#06b6d4', fontWeight: 600 }}>
                {isGenerating ? 'PROCESSING' : 'READY'}
              </span>
            </div>
          </div>

          <div style={{ marginTop: '20px', height: '1px', background: `linear-gradient(90deg, ${currentAccent}, rgba(245,158,11,0.1), transparent)` }} />
        </header>

        {/* Tab bar */}
        <div className="animate-fade-in-up" style={{
          display: 'flex', gap: '2px', background: 'rgba(10,10,15,0.9)',
          border: '1px solid #1a1a2e', borderRadius: '8px', padding: '4px',
          marginBottom: '20px',
        }}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  gap: '8px', padding: '10px 16px', borderRadius: '6px', border: 'none',
                  cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.2s ease',
                  background: isActive ? `rgba(${tab.accent === '#f59e0b' ? '245,158,11' : tab.accent === '#10b981' ? '16,185,129' : tab.accent === '#06b6d4' ? '6,182,212' : '155,89,182'},0.1)` : 'transparent',
                  borderBottom: isActive ? `2px solid ${tab.accent}` : '2px solid transparent',
                  color: isActive ? tab.accent : '#334155',
                }}
              >
                {tab.icon}
                <span style={{
                  fontSize: '11px', fontWeight: 700, letterSpacing: '0.15em',
                }}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* TAB: GENERATE                                                  */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "generate" && (
          <div className="animate-fade-in-up">
            {/* Generation form */}
            <div
              className="corner-bracket amber-glow"
              style={{
                background: 'rgba(10, 10, 15, 0.9)', border: '1px solid #1a1a2e',
                borderRadius: '8px', padding: '28px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
                <div style={{ width: '3px', height: '20px', background: '#f59e0b', borderRadius: '2px' }} />
                <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
                  Generation Parameters
                </span>
                <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, #1a1a2e, transparent)' }} />
              </div>
              <PromptForm onSubmitText={handleGenerateText} onSubmitImage={handleGenerateImage} disabled={isGenerating} />
            </div>

            {/* Error */}
            {error && (
              <div style={{
                marginTop: '16px', padding: '14px 18px',
                background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '6px', display: 'flex', alignItems: 'flex-start', gap: '12px',
              }}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginTop: '1px' }}>
                  <path d="M8 2L14 13H2L8 2Z" stroke="#ef4444" strokeWidth="1.5" fill="rgba(239,68,68,0.15)" />
                  <path d="M8 6V9" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round" />
                  <circle cx="8" cy="11" r="0.5" fill="#ef4444" stroke="#ef4444" />
                </svg>
                <div>
                  <div style={{ fontSize: '11px', letterSpacing: '0.1em', color: '#ef4444', fontWeight: 600, marginBottom: '2px' }}>ERROR</div>
                  <div style={{ fontSize: '13px', color: '#fca5a5' }}>{error}</div>
                </div>
              </div>
            )}

            {/* Progress */}
            {status && (
              <div style={{ marginTop: '16px' }}>
                <ProgressIndicator status={status} />
              </div>
            )}

            {/* Reference image */}
            {status?.reference_image_url && <ReferenceImage src={status.reference_image_url} />}

            {/* Model viewer */}
            {status?.stage === "completed" && status.glb_url && <ModelViewer src={status.glb_url} />}

            {/* Segmentation panel */}
            {status?.stage === "completed" && status.job_id && (
              <div style={{ marginTop: '16px' }}>
                <SegmentationViewer
                  jobId={status.job_id}
                  assetType={lastAssetType}
                  onSegmented={(updated) => {
                    setSegmentedStatus(updated);
                    setShowTextureForJob(status.job_id ?? null);
                  }}
                  existingSegmentedUrl={segmentedUrl}
                />
              </div>
            )}

            {/* Texture parts panel — after segmentation */}
            {showTextureForJob && segmentedUrl && (
              <div style={{ marginTop: '16px' }}>
                <TexturePartsPanel segmentedJobId={showTextureForJob} />
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* TAB: HUNYUAN3D                                                 */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "hunyuan" && (
          <div className="animate-fade-in-up">
            <div
              className="corner-bracket"
              style={{
                background: 'rgba(10, 10, 15, 0.9)', border: '1px solid #1a1a2e',
                borderRadius: '8px', padding: '28px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
                <div style={{ width: '3px', height: '20px', background: '#10b981', borderRadius: '2px' }} />
                <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
                  TRELLIS.2
                </span>
                <div style={{
                  padding: '2px 8px', background: 'rgba(16,185,129,0.08)',
                  border: '1px solid rgba(16,185,129,0.2)', borderRadius: '3px',
                  fontSize: '9px', color: '#10b981', letterSpacing: '0.1em',
                }}>
                  MICROSOFT · MIT
                </div>
                <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, #1a1a2e, transparent)' }} />
              </div>
              <HunyuanPanel />
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* TAB: TEXTURE                                                   */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "texture" && (
          <div className="animate-fade-in-up">
            {/* Standalone mesh texture */}
            <div
              className="corner-bracket amber-glow"
              style={{
                background: 'rgba(10, 10, 15, 0.9)', border: '1px solid #1a1a2e',
                borderRadius: '8px', padding: '28px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
                <div style={{ width: '3px', height: '20px', background: '#f59e0b', borderRadius: '2px' }} />
                <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
                  Texture Mesh
                </span>
                <div style={{
                  padding: '2px 8px', background: 'rgba(245,158,11,0.08)',
                  border: '1px solid rgba(245,158,11,0.2)', borderRadius: '3px',
                  fontSize: '9px', color: '#f59e0b', letterSpacing: '0.1em',
                }}>
                  MV-ADAPTER
                </div>
                <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, #1a1a2e, transparent)' }} />
              </div>
              <TextureMeshPanel />
            </div>

            {/* Texture segmented parts */}
            <div
              className="corner-bracket"
              style={{
                marginTop: '24px', background: 'rgba(10, 10, 15, 0.9)',
                border: '1px solid #1a1a2e', borderRadius: '8px', padding: '28px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
                <div style={{ width: '3px', height: '20px', background: '#06b6d4', borderRadius: '2px' }} />
                <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
                  Texture Segmented Parts
                </span>
                <div style={{
                  padding: '2px 8px', background: 'rgba(6,182,212,0.08)',
                  border: '1px solid rgba(6,182,212,0.2)', borderRadius: '3px',
                  fontSize: '9px', color: '#06b6d4', letterSpacing: '0.1em',
                }}>
                  UV TRANSFER
                </div>
                <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, #1a1a2e, transparent)' }} />
              </div>
              <TexturePartsPanel />
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* TAB: SEGMENT                                                   */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "segment" && (
          <div className="animate-fade-in-up">
            <div
              className="corner-bracket"
              style={{
                background: 'rgba(10, 10, 15, 0.9)', border: '1px solid #1a1a2e',
                borderRadius: '8px', padding: '28px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
                <div style={{ width: '3px', height: '20px', background: '#9b59b6', borderRadius: '2px' }} />
                <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
                  Segment Mesh
                </span>
                <div style={{
                  padding: '2px 8px', background: 'rgba(155,89,182,0.08)',
                  border: '1px solid rgba(155,89,182,0.2)', borderRadius: '3px',
                  fontSize: '9px', color: '#9b59b6', letterSpacing: '0.1em',
                }}>
                  CHARACTER · OBJECT
                </div>
                <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, #1a1a2e, transparent)' }} />
              </div>
              <SegmentUploader />
            </div>
          </div>
        )}

        {/* Footer */}
        <footer style={{
          marginTop: '40px', paddingTop: '20px', borderTop: '1px solid #0f0f18',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <span style={{ fontSize: '11px', color: '#1e293b', letterSpacing: '0.1em' }}>SECDEV MODEL GENERATOR</span>
          <span style={{ fontSize: '11px', color: '#1e293b', letterSpacing: '0.1em' }}>TRIPOSG + HUNYUAN3D</span>
        </footer>
      </div>
    </div>
  );
}
