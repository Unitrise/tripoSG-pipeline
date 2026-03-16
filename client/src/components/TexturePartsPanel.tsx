"use client";

import { useEffect, useRef, useState } from "react";
import { textureUpload, textureFromOutput } from "@/lib/api";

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

interface Props {
  segmentedJobId?: string;
}

type Mode = "transfer" | "prompt";

export default function TexturePartsPanel({ segmentedJobId }: Props) {
  const [mode, setMode] = useState<Mode>("transfer");
  const [segFile, setSegFile] = useState<File | null>(null);
  const [texFile, setTexFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState("");
  const [seed, setSeed] = useState(42);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ textured_glb_url: string; job_id: string; mode: string } | null>(null);
  const [segDragging, setSegDragging] = useState(false);
  const [texDragging, setTexDragging] = useState(false);
  const segInputRef = useRef<HTMLInputElement>(null);
  const texInputRef = useRef<HTMLInputElement>(null);
  const viewerInitialized = useRef(false);

  useEffect(() => {
    if (!viewerInitialized.current) {
      import("@google/model-viewer");
      viewerInitialized.current = true;
    }
  }, []);

  const canSubmit = !isProcessing && (
    segmentedJobId
      ? (mode === "transfer" ? !!texFile : !!prompt.trim())
      : (!!segFile && (mode === "transfer" ? !!texFile : !!prompt.trim()))
  );

  const handleSubmit = async () => {
    setIsProcessing(true);
    setError(null);
    setResult(null);
    try {
      if (segmentedJobId && !segFile) {
        // Segmented mesh is already on the server — use from-output endpoint
        const res = await textureFromOutput(segmentedJobId, {
          prompt: mode === "prompt" ? prompt : undefined,
          seed,
        });
        setResult({ textured_glb_url: res.textured_glb_url, job_id: res.job_id, mode: res.mode });
      } else if (segFile) {
        const res = await textureUpload(segFile, {
          textured: mode === "transfer" ? (texFile ?? undefined) : undefined,
          prompt: mode === "prompt" ? prompt : undefined,
          seed,
        });
        setResult({ textured_glb_url: res.textured_glb_url, job_id: res.job_id, mode: res.mode });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
    }
  };

  const fileDropZone = (
    label: string,
    file: File | null,
    setFile: (f: File) => void,
    clear: () => void,
    dragging: boolean,
    setDragging: (v: boolean) => void,
    inputRef: React.RefObject<HTMLInputElement | null>,
    accent: string,
    sublabel: string,
  ) => (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}
      onClick={() => inputRef.current?.click()}
      style={{
        padding: '18px',
        border: `1px dashed ${dragging ? accent + 'aa' : file ? accent + '55' : '#1a1a2e'}`,
        borderRadius: '6px',
        background: dragging ? accent + '0f' : file ? accent + '08' : 'rgba(0,0,0,0.3)',
        cursor: 'pointer',
        textAlign: 'center',
        transition: 'all 0.2s ease',
      }}
    >
      {file ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
            <path d="M4 4H12L16 8V16H4V4Z" stroke={accent} strokeWidth="1.3" strokeLinejoin="round"/>
            <path d="M12 4V8H16" stroke={accent} strokeWidth="1.3" strokeLinejoin="round"/>
          </svg>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>{file.name}</div>
            <div style={{ fontSize: '10px', color: '#475569' }}>{(file.size / 1024 / 1024).toFixed(2)} MB</div>
          </div>
          <button
            onClick={(e) => { e.stopPropagation(); clear(); }}
            style={{ background: 'none', border: '1px solid #1a1a2e', borderRadius: '3px', color: '#475569', fontSize: '9px', padding: '2px 7px', cursor: 'pointer', letterSpacing: '0.08em', marginLeft: 'auto' }}
          >CLEAR</button>
        </div>
      ) : (
        <div>
          <div style={{ fontSize: '11px', color: '#334155', letterSpacing: '0.06em', marginBottom: '2px' }}>{label}</div>
          <div style={{ fontSize: '10px', color: '#1e293b' }}>{sublabel}</div>
        </div>
      )}
      <input ref={inputRef} type="file" accept=".glb,.gltf" onChange={(e) => { const f = e.target.files?.[0]; if (f) setFile(f); }} style={{ display: 'none' }} />
    </div>
  );

  return (
    <div style={{
      marginTop: '16px',
      background: 'rgba(10,10,15,0.95)',
      border: '1px solid #1a1a2e',
      borderRadius: '8px',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '10px',
        padding: '12px 18px', borderBottom: '1px solid #0f0f18',
        background: 'rgba(0,0,0,0.3)',
      }}>
        <div style={{ width: '3px', height: '16px', background: '#06b6d4', borderRadius: '2px' }} />
        <span style={{ fontSize: '11px', letterSpacing: '0.15em', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
          Part Texturing
        </span>
        <div style={{ padding: '2px 8px', background: 'rgba(6,182,212,0.08)', border: '1px solid rgba(6,182,212,0.2)', borderRadius: '3px', fontSize: '9px', color: '#06b6d4', letterSpacing: '0.1em' }}>
          UV TRANSFER
        </div>
        <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, #1a1a2e, transparent)' }} />
        <span style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.06em' }}>MV-Adapter · Blender</span>
      </div>

      <div style={{ padding: '20px' }}>
        {/* Mode toggle */}
        <div style={{ display: 'flex', gap: '2px', background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '5px', padding: '2px', marginBottom: '16px', width: 'fit-content' }}>
          {(['transfer', 'prompt'] as Mode[]).map((m) => (
            <button key={m} onClick={() => setMode(m)} style={{
              padding: '5px 16px', fontSize: '10px', fontWeight: 600,
              letterSpacing: '0.1em', textTransform: 'uppercase', borderRadius: '3px',
              border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              background: mode === m ? 'rgba(6,182,212,0.15)' : 'transparent',
              color: mode === m ? '#06b6d4' : '#334155',
              borderBottom: mode === m ? '1px solid rgba(6,182,212,0.4)' : '1px solid transparent',
              transition: 'all 0.15s ease',
            }}>
              {m === 'transfer' ? 'Use Texture' : 'AI Prompt'}
            </button>
          ))}
        </div>

        {/* Mode description */}
        <div style={{
          padding: '8px 12px', marginBottom: '16px',
          background: 'rgba(6,182,212,0.04)', border: '1px solid rgba(6,182,212,0.1)',
          borderRadius: '4px', fontSize: '11px', color: '#475569', lineHeight: 1.6,
        }}>
          {mode === 'transfer'
            ? 'Transfer UV coordinates and texture from your textured character GLB directly onto the segmented parts. Fast and accurate — uses the texture you already generated.'
            : 'Join segments, generate a reference image from your prompt using SDXL, then apply texture via MV-Adapter multi-view projection.'}
        </div>

        {/* Segmented GLB — only shown if no segmentedJobId */}
        {!segmentedJobId && (
          <div style={{ marginBottom: '12px' }}>
            <label style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', display: 'block', marginBottom: '6px' }}>SEGMENTED GLB</label>
            {fileDropZone(
              'Drop segmented GLB or click to browse',
              segFile, setSegFile, () => { setSegFile(null); setResult(null); },
              segDragging, setSegDragging, segInputRef,
              '#9b59b6', 'Output from Mesh Segmentation'
            )}
          </div>
        )}

        {segmentedJobId && (
          <div style={{
            padding: '8px 12px', marginBottom: '12px',
            background: 'rgba(155,89,182,0.06)', border: '1px solid rgba(155,89,182,0.2)',
            borderRadius: '4px', fontSize: '11px', color: '#9b59b6',
            display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <circle cx="5" cy="5" r="4" stroke="#9b59b6" strokeWidth="1.2"/>
              <path d="M3 5L4.5 6.5L7 3.5" stroke="#9b59b6" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Segmented model from job {segmentedJobId.slice(0, 8)}…
          </div>
        )}

        {/* Textured GLB input (transfer mode) */}
        {mode === 'transfer' && (
          <div style={{ marginBottom: '14px' }}>
            <label style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', display: 'block', marginBottom: '6px' }}>TEXTURED SOURCE GLB</label>
            {fileDropZone(
              'Drop textured character GLB or click to browse',
              texFile, setTexFile, () => { setTexFile(null); setResult(null); },
              texDragging, setTexDragging, texInputRef,
              '#06b6d4', 'The textured GLB from the generation pipeline'
            )}
          </div>
        )}

        {/* Prompt input (prompt mode) */}
        {mode === 'prompt' && (
          <div style={{ marginBottom: '14px' }}>
            <label style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', display: 'block', marginBottom: '6px' }}>TEXTURE PROMPT</label>
            <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '5px', padding: '0 12px' }}>
              <span style={{ fontSize: '11px', color: '#334155', marginRight: '8px', fontFamily: 'monospace' }}>&gt;_</span>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="a futuristic soldier in blue armor..."
                onKeyDown={(e) => { if (e.key === 'Enter' && canSubmit) handleSubmit(); }}
                style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', fontSize: '12px', color: '#94a3b8', padding: '10px 0', fontFamily: 'inherit' }}
              />
            </div>
          </div>
        )}

        {/* Seed + submit */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {mode === 'prompt' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.08em' }}>SEED</label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                style={{ width: '72px', background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '4px', padding: '5px 8px', fontSize: '11px', color: '#94a3b8', fontFamily: 'monospace', outline: 'none' }}
              />
            </div>
          )}

          <div style={{ flex: 1 }} />

          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="btn-press"
            style={{
              padding: '8px 20px',
              background: !canSubmit ? 'rgba(6,182,212,0.04)' : 'rgba(6,182,212,0.1)',
              border: `1px solid ${!canSubmit ? '#1a1a2e' : 'rgba(6,182,212,0.4)'}`,
              borderRadius: '5px',
              color: !canSubmit ? '#334155' : '#06b6d4',
              fontSize: '11px', fontWeight: 700, letterSpacing: '0.12em',
              textTransform: 'uppercase', cursor: !canSubmit ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: '8px',
              boxShadow: !canSubmit ? 'none' : '0 0 16px rgba(6,182,212,0.12)',
            }}
          >
            {isProcessing ? (
              <>
                <div style={{ width: '8px', height: '8px', border: '1.5px solid rgba(6,182,212,0.3)', borderTopColor: '#06b6d4', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                {mode === 'transfer' ? 'Transferring...' : 'Texturing...'}
              </>
            ) : (
              <>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  {mode === 'transfer'
                    ? <><path d="M2 6H10M7 3L10 6L7 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></>
                    : <><circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.2"/><path d="M4 6C4 4.895 4.895 4 6 4s2 .895 2 2-.895 2-2 2-2-.895-2-2z" fill="currentColor" opacity="0.5"/></>
                  }
                </svg>
                {mode === 'transfer' ? 'Transfer Texture' : 'Texture Parts'}
              </>
            )}
          </button>
        </div>

        {isProcessing && (
          <div style={{ marginTop: '10px', padding: '8px 12px', background: 'rgba(6,182,212,0.04)', border: '1px solid rgba(6,182,212,0.12)', borderRadius: '4px', fontSize: '11px', color: '#334155' }}>
            {mode === 'transfer'
              ? 'Transferring UVs and texture via Blender Data Transfer modifier...'
              : 'Joining parts → SDXL reference → MV-Adapter 6-view projection. 2–5 minutes.'}
          </div>
        )}

        {error && (
          <div style={{ marginTop: '12px', padding: '10px 14px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '4px', fontSize: '12px', color: '#fca5a5' }}>
            {error}
          </div>
        )}
      </div>

      {/* Result */}
      {result && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 20px', borderTop: '1px solid #0a0a0f', background: 'rgba(0,0,0,0.2)' }}>
            <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.07em' }}>
              {result.mode === 'transfer' ? 'UV transfer' : 'MV-Adapter'} · {result.job_id.slice(0, 8)}…
            </span>
            <button
              onClick={() => downloadBlob(`${BACKEND_URL}${result.textured_glb_url}`, `textured_parts_${result.job_id.slice(0, 8)}.glb`)}
              style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 12px', background: 'rgba(6,182,212,0.08)', border: '1px solid rgba(6,182,212,0.3)', borderRadius: '4px', color: '#06b6d4', fontSize: '10px', fontWeight: 700, letterSpacing: '0.1em', cursor: 'pointer', fontFamily: 'inherit' }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M5 1V6.5M5 6.5L3 4.5M5 6.5L7 4.5" stroke="#06b6d4" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M1.5 8.5H8.5" stroke="#06b6d4" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              EXPORT GLB
            </button>
          </div>

          <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', top: '8px', left: '8px', width: '16px', height: '16px', borderTop: '1px solid rgba(6,182,212,0.3)', borderLeft: '1px solid rgba(6,182,212,0.3)', zIndex: 1, pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', bottom: '8px', right: '8px', width: '16px', height: '16px', borderBottom: '1px solid rgba(6,182,212,0.3)', borderRight: '1px solid rgba(6,182,212,0.3)', zIndex: 1, pointerEvents: 'none' }} />
            {/* @ts-expect-error model-viewer is a web component */}
            <model-viewer
              src={`${BACKEND_URL}${result.textured_glb_url}`}
              alt="Textured parts"
              auto-rotate camera-controls
              shadow-intensity="0.5"
              environment-image="neutral"
              style={{ width: "100%", height: "460px", background: "linear-gradient(180deg, #050508 0%, #0a0a0f 100%)" }}
            />
          </div>
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
