"use client";

import { useEffect, useRef, useState } from "react";
import { hunyuanGenerate } from "@/lib/api";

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

export default function HunyuanPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [seed, setSeed] = useState(0);
  const [textureSize, setTextureSize] = useState(2048);
  const [tpose, setTpose] = useState(false);
  const [shapeEngine, setShapeEngine] = useState<"trellis" | "hunyuan">("trellis");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ glb_url: string; job_id: string } | null>(null);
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
    setPreview(URL.createObjectURL(f));
  };

  const handleSubmit = async () => {
    if (!file) return;
    setIsProcessing(true);
    setError(null);
    setResult(null);
    try {
      const res = await hunyuanGenerate(file, { seed, textureSize, tpose, shapeEngine });
      setResult({ glb_url: res.glb_url, job_id: res.job_id });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
    }
  };

  const accent = "#10b981";

  return (
    <div>
      {/* Info */}
      <div style={{
        padding: '10px 14px', marginBottom: '16px',
        background: `${accent}08`, border: `1px solid ${accent}20`,
        borderRadius: '4px', fontSize: '11px', color: '#475569', lineHeight: 1.6,
      }}>
        {shapeEngine === 'trellis'
          ? 'TRELLIS.2 end-to-end — shape + PBR textures in one pass.'
          : 'Hunyuan3D shape generation + TRELLIS.2 PBR texturing.'
        }
        {tpose ? ' T-pose mode: use a T-pose character image for best results.' : ''}
      </div>

      {/* Image drop zone */}
      <div style={{ marginBottom: '14px' }}>
        <label style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', display: 'block', marginBottom: '6px' }}>
          REFERENCE IMAGE
        </label>
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
          onClick={() => fileInputRef.current?.click()}
          style={{
            padding: '20px', textAlign: 'center', cursor: 'pointer',
            border: `1px dashed ${isDragging ? accent + 'aa' : file ? accent + '55' : '#1a1a2e'}`,
            borderRadius: '6px', transition: 'all 0.2s ease',
            background: isDragging ? accent + '0f' : file ? accent + '08' : 'rgba(0,0,0,0.3)',
          }}
        >
          {preview ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', justifyContent: 'center' }}>
              <img src={preview} alt="preview" style={{ width: '64px', height: '64px', borderRadius: '4px', objectFit: 'cover', border: `1px solid ${accent}33` }} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>{file?.name}</div>
                <div style={{ fontSize: '10px', color: '#475569', marginTop: '2px' }}>
                  {file && (file.size / 1024).toFixed(0)} KB
                </div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); setFile(null); setPreview(null); setResult(null); }}
                style={{ background: 'none', border: '1px solid #1a1a2e', borderRadius: '3px', color: '#475569', fontSize: '9px', padding: '2px 7px', cursor: 'pointer', letterSpacing: '0.08em', marginLeft: 'auto' }}
              >CLEAR</button>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: '11px', color: '#334155', letterSpacing: '0.06em', marginBottom: '4px' }}>
                Drop image or click to browse
              </div>
              <div style={{ fontSize: '10px', color: '#1e293b' }}>PNG, JPG, WEBP</div>
            </div>
          )}
          <input ref={fileInputRef} type="file" accept=".png,.jpg,.jpeg,.webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} style={{ display: 'none' }} />
        </div>
      </div>

      {/* Settings row */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'center' }}>
        {/* Shape engine */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.08em' }}>SHAPE</label>
          <select
            value={shapeEngine}
            onChange={(e) => setShapeEngine(e.target.value as "trellis" | "hunyuan")}
            style={{
              background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '4px',
              padding: '4px 8px', fontSize: '11px', color: '#94a3b8', outline: 'none', fontFamily: 'monospace',
            }}
          >
            <option value="trellis">TRELLIS.2</option>
            <option value="hunyuan">Hunyuan3D</option>
          </select>
        </div>

        {/* T-pose toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.08em' }}>T-POSE</label>
          <button
            onClick={() => setTpose(!tpose)}
            style={{
              width: '36px', height: '18px', borderRadius: '9px', border: 'none', cursor: 'pointer',
              background: tpose ? accent : '#1a1a2e',
              position: 'relative', transition: 'background 0.2s ease',
            }}
          >
            <div style={{
              width: '14px', height: '14px', borderRadius: '50%', background: '#e2e8f0',
              position: 'absolute', top: '2px',
              left: tpose ? '20px' : '2px',
              transition: 'left 0.2s ease',
            }} />
          </button>
        </div>

        {/* Texture size */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.08em' }}>TEXTURE</label>
          <select
            value={textureSize}
            onChange={(e) => setTextureSize(Number(e.target.value))}
            style={{
              background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '4px',
              padding: '4px 8px', fontSize: '11px', color: '#94a3b8', outline: 'none', fontFamily: 'monospace',
            }}
          >
            <option value={2048}>2K</option>
            <option value={4096}>4K</option>
          </select>
        </div>

        {/* Seed */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.08em' }}>SEED</label>
          <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))}
            style={{ width: '64px', background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', color: '#94a3b8', fontFamily: 'monospace', outline: 'none' }}
          />
        </div>

        <div style={{ flex: 1 }} />

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={!file || isProcessing}
          style={{
            padding: '9px 22px',
            background: (!file || isProcessing) ? `${accent}08` : `${accent}18`,
            border: `1px solid ${(!file || isProcessing) ? '#1a1a2e' : accent + '66'}`,
            borderRadius: '5px',
            color: (!file || isProcessing) ? '#334155' : accent,
            fontSize: '11px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase',
            cursor: (!file || isProcessing) ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: '8px',
            boxShadow: (!file || isProcessing) ? 'none' : `0 0 16px ${accent}20`,
          }}
        >
          {isProcessing ? (
            <>
              <div style={{ width: '8px', height: '8px', border: `1.5px solid ${accent}44`, borderTopColor: accent, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
              Generating...
            </>
          ) : (
            <>
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                <path d="M7 1L12 4V10L7 13L2 10V4L7 1Z" stroke="currentColor" strokeWidth="1.3" />
              </svg>
              Generate 3D
            </>
          )}
        </button>
      </div>

      {isProcessing && (
        <div style={{ marginTop: '10px', padding: '8px 12px', background: `${accent}08`, border: `1px solid ${accent}18`, borderRadius: '4px', fontSize: '11px', color: '#334155' }}>
          {shapeEngine === 'hunyuan' ? 'Hunyuan3D shape + TRELLIS.2 texture' : 'TRELLIS.2 image-to-3D'}. This may take 2-5 minutes.
        </div>
      )}

      {error && (
        <div style={{ marginTop: '12px', padding: '10px 14px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '4px', fontSize: '12px', color: '#fca5a5' }}>
          {error}
        </div>
      )}

      {/* Result viewer */}
      {result && (
        <div style={{ marginTop: '16px' }}>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '8px 14px', background: 'rgba(0,0,0,0.3)', border: '1px solid #1a1a2e',
            borderRadius: '6px 6px 0 0',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: accent }} />
              <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.07em' }}>
                {shapeEngine === 'hunyuan' ? 'Hunyuan3D + ' : ''}TRELLIS.2 · PBR {textureSize === 4096 ? '4K' : '2K'} · {result.job_id.slice(0, 8)}
              </span>
            </div>
            <button
              onClick={() => downloadBlob(`${BACKEND_URL}${result.glb_url}`, `trellis2_${result.job_id.slice(0, 8)}.glb`)}
              style={{
                display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 12px',
                background: `${accent}12`, border: `1px solid ${accent}44`, borderRadius: '4px',
                color: accent, fontSize: '10px', fontWeight: 700, letterSpacing: '0.1em',
                cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M5 1V6.5M5 6.5L3 4.5M5 6.5L7 4.5" stroke={accent} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M1.5 8.5H8.5" stroke={accent} strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              EXPORT GLB
            </button>
          </div>
          <div style={{ position: 'relative', border: '1px solid #1a1a2e', borderTop: 'none', borderRadius: '0 0 6px 6px', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', top: '8px', left: '8px', width: '16px', height: '16px', borderTop: `1px solid ${accent}44`, borderLeft: `1px solid ${accent}44`, zIndex: 1, pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', bottom: '8px', right: '8px', width: '16px', height: '16px', borderBottom: `1px solid ${accent}44`, borderRight: `1px solid ${accent}44`, zIndex: 1, pointerEvents: 'none' }} />
            {/* @ts-expect-error model-viewer web component */}
            <model-viewer
              src={`${BACKEND_URL}${result.glb_url}`}
              alt="TRELLIS.2 mesh"
              auto-rotate camera-controls
              shadow-intensity="0.5"
              environment-image="neutral"
              style={{ width: "100%", height: "460px", background: "linear-gradient(180deg, #050508 0%, #0a0a0f 100%)" }}
            />
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
