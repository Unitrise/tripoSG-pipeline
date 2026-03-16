"use client";

import { useEffect, useRef, useState } from "react";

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

export default function TextureMeshPanel() {
  const [meshFile, setMeshFile] = useState<File | null>(null);
  const [refImage, setRefImage] = useState<File | null>(null);
  const [refPreview, setRefPreview] = useState<string | null>(null);
  const [seed, setSeed] = useState(42);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ textured_glb_url: string; job_id: string } | null>(null);
  const [meshDrag, setMeshDrag] = useState(false);
  const [imgDrag, setImgDrag] = useState(false);
  const meshInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const viewerInitialized = useRef(false);

  useEffect(() => {
    if (!viewerInitialized.current) {
      import("@google/model-viewer");
      viewerInitialized.current = true;
    }
  }, []);

  const handleRefImage = (f: File) => {
    setRefImage(f);
    setRefPreview(URL.createObjectURL(f));
    setResult(null);
  };

  const handleSubmit = async () => {
    if (!meshFile || !refImage) return;
    setIsProcessing(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append("mesh", meshFile);
      formData.append("image", refImage);
      formData.append("seed", String(seed));

      const res = await fetch(`${BACKEND_URL}/api/texture/mesh`, { method: "POST", body: formData });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(`Texturing failed: ${detail}`);
      }
      const data = await res.json();
      setResult({ textured_glb_url: data.textured_glb_url, job_id: data.job_id });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
    }
  };

  const canSubmit = !isProcessing && !!meshFile && !!refImage;

  const fileDropZone = (
    label: string,
    sublabel: string,
    file: File | null,
    setFile: (f: File) => void,
    clear: () => void,
    dragging: boolean,
    setDragging: (v: boolean) => void,
    inputRef: React.RefObject<HTMLInputElement | null>,
    accept: string,
    accent: string,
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
      <input ref={inputRef} type="file" accept={accept} onChange={(e) => { const f = e.target.files?.[0]; if (f) setFile(f); }} style={{ display: 'none' }} />
    </div>
  );

  return (
    <div>
      {/* Info */}
      <div style={{
        padding: '8px 12px', marginBottom: '16px',
        background: 'rgba(245,158,11,0.04)', border: '1px solid rgba(245,158,11,0.1)',
        borderRadius: '4px', fontSize: '11px', color: '#475569', lineHeight: 1.6,
      }}>
        Upload a geometry-only GLB + reference image. MV-Adapter generates 6 multi-view textures and backprojects them onto UV-unwrapped mesh.
      </div>

      {/* Mesh drop */}
      <div style={{ marginBottom: '12px' }}>
        <label style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', display: 'block', marginBottom: '6px' }}>GEOMETRY GLB</label>
        {fileDropZone(
          'Drop geometry-only GLB or click to browse',
          'Untextured mesh from TripoSG or similar',
          meshFile, (f) => { setMeshFile(f); setResult(null); }, () => { setMeshFile(null); setResult(null); },
          meshDrag, setMeshDrag, meshInputRef, '.glb,.gltf,.obj,.ply,.stl', '#f59e0b',
        )}
      </div>

      {/* Reference image drop */}
      <div style={{ marginBottom: '14px' }}>
        <label style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', display: 'block', marginBottom: '6px' }}>REFERENCE IMAGE</label>
        {fileDropZone(
          'Drop reference image or click to browse',
          'PNG/JPG — guides texture appearance',
          refImage, handleRefImage, () => { setRefImage(null); setRefPreview(null); setResult(null); },
          imgDrag, setImgDrag, imgInputRef, '.png,.jpg,.jpeg,.webp', '#f59e0b',
        )}
      </div>

      {/* Preview reference */}
      {refPreview && (
        <div style={{ marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src={refPreview} alt="Reference" style={{ width: '64px', height: '64px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #1a1a2e' }} />
          <span style={{ fontSize: '10px', color: '#334155' }}>Reference preview</span>
        </div>
      )}

      {/* Seed + submit */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.08em' }}>SEED</label>
          <input
            type="number"
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value))}
            style={{ width: '72px', background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '4px', padding: '5px 8px', fontSize: '11px', color: '#94a3b8', fontFamily: 'monospace', outline: 'none' }}
          />
        </div>
        <div style={{ flex: 1 }} />
        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="btn-press"
          style={{
            padding: '8px 20px',
            background: !canSubmit ? 'rgba(245,158,11,0.04)' : 'rgba(245,158,11,0.1)',
            border: `1px solid ${!canSubmit ? '#1a1a2e' : 'rgba(245,158,11,0.4)'}`,
            borderRadius: '5px',
            color: !canSubmit ? '#334155' : '#f59e0b',
            fontSize: '11px', fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', cursor: !canSubmit ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: '8px',
            boxShadow: !canSubmit ? 'none' : '0 0 16px rgba(245,158,11,0.12)',
          }}
        >
          {isProcessing ? (
            <>
              <div style={{ width: '8px', height: '8px', border: '1.5px solid rgba(245,158,11,0.3)', borderTopColor: '#f59e0b', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
              Texturing...
            </>
          ) : (
            <>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.2"/>
                <path d="M4 6C4 4.895 4.895 4 6 4s2 .895 2 2-.895 2-2 2-2-.895-2-2z" fill="currentColor" opacity="0.5"/>
              </svg>
              Texture Mesh
            </>
          )}
        </button>
      </div>

      {isProcessing && (
        <div style={{ marginTop: '10px', padding: '8px 12px', background: 'rgba(245,158,11,0.04)', border: '1px solid rgba(245,158,11,0.12)', borderRadius: '4px', fontSize: '11px', color: '#334155' }}>
          UV unwrapping mesh → rendering 6 control views → MV-Adapter multi-view generation → backprojecting to UV atlas → inpainting holes. This takes 3-8 minutes on GPU.
        </div>
      )}

      {error && (
        <div style={{ marginTop: '12px', padding: '10px 14px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '4px', fontSize: '12px', color: '#fca5a5' }}>
          {error}
        </div>
      )}

      {/* Result */}
      {result && (
        <div style={{ marginTop: '16px', border: '1px solid #1a1a2e', borderRadius: '6px', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', background: 'rgba(0,0,0,0.3)' }}>
            <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.07em' }}>
              MV-Adapter textured · {result.job_id.slice(0, 8)}
            </span>
            <button
              onClick={() => downloadBlob(`${BACKEND_URL}${result.textured_glb_url}`, `textured_${result.job_id.slice(0, 8)}.glb`)}
              style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 12px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: '4px', color: '#f59e0b', fontSize: '10px', fontWeight: 700, letterSpacing: '0.1em', cursor: 'pointer', fontFamily: 'inherit' }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M5 1V6.5M5 6.5L3 4.5M5 6.5L7 4.5" stroke="#f59e0b" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M1.5 8.5H8.5" stroke="#f59e0b" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              EXPORT GLB
            </button>
          </div>
          <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', top: '8px', left: '8px', width: '16px', height: '16px', borderTop: '1px solid rgba(245,158,11,0.3)', borderLeft: '1px solid rgba(245,158,11,0.3)', zIndex: 1, pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', bottom: '8px', right: '8px', width: '16px', height: '16px', borderBottom: '1px solid rgba(245,158,11,0.3)', borderRight: '1px solid rgba(245,158,11,0.3)', zIndex: 1, pointerEvents: 'none' }} />
            {/* @ts-expect-error model-viewer is a web component */}
            <model-viewer
              src={`${BACKEND_URL}${result.textured_glb_url}`}
              alt="Textured mesh"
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
