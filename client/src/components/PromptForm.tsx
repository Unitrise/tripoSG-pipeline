"use client";

import { useState, useRef } from "react";
import { GenerateRequest, GenerateFromImageRequest, AssetType, TextureEngine } from "@/types";

type InputMode = "text" | "image";

interface PromptFormProps {
  onSubmitText: (request: GenerateRequest) => void;
  onSubmitImage: (request: GenerateFromImageRequest) => void;
  disabled: boolean;
}

export default function PromptForm({
  onSubmitText,
  onSubmitImage,
  disabled,
}: PromptFormProps) {
  const [mode, setMode] = useState<InputMode>("text");
  const [prompt, setPrompt] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [enableTexture, setEnableTexture] = useState(true);
  const [octreeDepth, setOctreeDepth] = useState(9);
  const [assetType, setAssetType] = useState<AssetType>("character");
  const [textureEngine, setTextureEngine] = useState<TextureEngine>("trellis");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImageFile(file);
      const reader = new FileReader();
      reader.onload = () => setImagePreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;

    if (mode === "text") {
      if (!prompt.trim()) return;
      onSubmitText({ prompt: prompt.trim(), enable_texture: enableTexture, octree_depth: octreeDepth, asset_type: assetType, texture_engine: textureEngine });
    } else {
      if (!imageFile) return;
      onSubmitImage({ image: imageFile, enable_texture: enableTexture, octree_depth: octreeDepth, texture_engine: textureEngine });
    }
  };

  const canSubmit = mode === "text" ? !!prompt.trim() : !!imageFile;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Mode toggle */}
      <div style={{ display: 'flex', gap: '2px', background: 'rgba(0,0,0,0.4)', border: '1px solid #1a1a2e', borderRadius: '6px', padding: '3px', width: 'fit-content' }}>
        {(['text', 'image'] as InputMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            style={{
              padding: '7px 20px',
              fontSize: '11px',
              fontWeight: 600,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              borderRadius: '4px',
              border: 'none',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              background: mode === m ? 'rgba(245,158,11,0.12)' : 'transparent',
              color: mode === m ? '#f59e0b' : '#475569',
              boxShadow: mode === m ? 'inset 0 1px 0 rgba(245,158,11,0.2), 0 0 12px rgba(245,158,11,0.1)' : 'none',
              borderBottom: mode === m ? '1px solid rgba(245,158,11,0.4)' : '1px solid transparent',
            }}
          >
            {m === 'text' ? 'Text → 3D' : 'Image → 3D'}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Input area */}
        <div style={{ display: 'flex', gap: '10px', alignItems: 'stretch' }}>
          {mode === "text" ? (
            <div style={{ flex: 1, position: 'relative' }}>
              {/* Input prefix */}
              <div style={{
                position: 'absolute',
                left: '14px',
                top: '50%',
                transform: 'translateY(-50%)',
                fontSize: '11px',
                color: '#f59e0b',
                fontWeight: 700,
                letterSpacing: '0.1em',
                pointerEvents: 'none',
                zIndex: 1,
              }}>
                &gt;_
              </div>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={assetType === "character" ? "describe a character..." : "describe an object..."}
                disabled={disabled}
                className="input-amber"
                style={{
                  width: '100%',
                  padding: '13px 14px 13px 38px',
                  background: 'rgba(0,0,0,0.5)',
                  border: '1px solid #1a1a2e',
                  borderRadius: '6px',
                  color: '#e2e8f0',
                  fontSize: '13px',
                  fontFamily: 'inherit',
                  letterSpacing: '0.02em',
                  opacity: disabled ? 0.5 : 1,
                  boxSizing: 'border-box',
                }}
              />
            </div>
          ) : (
            <div style={{ flex: 1 }}>
              {imagePreview ? (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '8px 14px',
                  background: 'rgba(0,0,0,0.5)',
                  border: '1px solid rgba(245,158,11,0.3)',
                  borderRadius: '6px',
                  minHeight: '48px',
                }}>
                  <img
                    src={imagePreview}
                    alt="Preview"
                    style={{ width: '36px', height: '36px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #1a1a2e' }}
                  />
                  <span style={{ flex: 1, fontSize: '12px', color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {imageFile?.name}
                  </span>
                  <button
                    type="button"
                    onClick={clearImage}
                    disabled={disabled}
                    style={{
                      background: 'none',
                      border: '1px solid #1a1a2e',
                      borderRadius: '3px',
                      color: '#475569',
                      fontSize: '10px',
                      letterSpacing: '0.1em',
                      padding: '3px 8px',
                      cursor: 'pointer',
                    }}
                  >
                    CLEAR
                  </button>
                </div>
              ) : (
                <label style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '18px',
                  background: 'rgba(0,0,0,0.4)',
                  border: '1px dashed #1a1a2e',
                  borderRadius: '6px',
                  cursor: disabled ? 'not-allowed' : 'pointer',
                  opacity: disabled ? 0.5 : 1,
                  transition: 'border-color 0.2s, background 0.2s',
                }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <path d="M10 3V13M6 7L10 3L14 7" stroke="#475569" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    <path d="M3 15V16C3 16.5523 3.44772 17 4 17H16C16.5523 17 17 16.5523 17 16V15" stroke="#475569" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                  <span style={{ fontSize: '11px', color: '#475569', letterSpacing: '0.08em' }}>DROP IMAGE OR CLICK TO BROWSE</span>
                  <span style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.05em' }}>PNG · JPG · WEBP</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    disabled={disabled}
                    style={{ display: 'none' }}
                  />
                </label>
              )}
            </div>
          )}

          {/* Submit button */}
          <button
            type="submit"
            disabled={disabled || !canSubmit}
            className="btn-press"
            style={{
              padding: '0 24px',
              minHeight: '48px',
              background: disabled || !canSubmit
                ? 'rgba(245,158,11,0.05)'
                : 'rgba(245,158,11,0.12)',
              border: '1px solid',
              borderColor: disabled || !canSubmit ? '#1a1a2e' : 'rgba(245,158,11,0.5)',
              borderRadius: '6px',
              color: disabled || !canSubmit ? '#334155' : '#f59e0b',
              fontSize: '11px',
              fontWeight: 700,
              letterSpacing: '0.15em',
              textTransform: 'uppercase',
              cursor: disabled || !canSubmit ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit',
              transition: 'all 0.2s ease',
              boxShadow: disabled || !canSubmit ? 'none' : '0 0 20px rgba(245,158,11,0.15)',
              whiteSpace: 'nowrap',
              alignSelf: 'stretch',
            }}
          >
            {disabled ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{
                  width: '8px', height: '8px',
                  border: '1.5px solid rgba(245,158,11,0.3)',
                  borderTopColor: '#f59e0b',
                  borderRadius: '50%',
                  display: 'inline-block',
                  animation: 'spin 0.8s linear infinite',
                }} />
                PROCESSING
              </span>
            ) : 'GENERATE'}
          </button>
        </div>

        {/* Options row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap', paddingTop: '4px' }}>
          {mode === "text" && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Type</span>
              <select
                value={assetType}
                onChange={(e) => setAssetType(e.target.value as AssetType)}
                disabled={disabled}
                style={{
                  padding: '4px 10px',
                  background: 'rgba(0,0,0,0.4)',
                  border: '1px solid #1a1a2e',
                  borderRadius: '4px',
                  color: '#64748b',
                  fontSize: '11px',
                  fontFamily: 'inherit',
                  cursor: disabled ? 'not-allowed' : 'pointer',
                  opacity: disabled ? 0.5 : 1,
                  letterSpacing: '0.05em',
                }}
              >
                <option value="character">Character (T-pose)</option>
                <option value="object">Object / Prop</option>
              </select>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Resolution</span>
            <select
              value={octreeDepth}
              onChange={(e) => setOctreeDepth(Number(e.target.value))}
              disabled={disabled}
              style={{
                padding: '4px 10px',
                background: 'rgba(0,0,0,0.4)',
                border: '1px solid #1a1a2e',
                borderRadius: '4px',
                color: '#64748b',
                fontSize: '11px',
                fontFamily: 'inherit',
                cursor: disabled ? 'not-allowed' : 'pointer',
                opacity: disabled ? 0.5 : 1,
                letterSpacing: '0.05em',
              }}
            >
              <option value={7}>LOW</option>
              <option value={8}>MEDIUM</option>
              <option value={9}>HIGH</option>
              <option value={10}>ULTRA</option>
            </select>
          </div>

          {/* Texture toggle */}
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 }}>
            <div
              onClick={() => !disabled && setEnableTexture(!enableTexture)}
              style={{
                width: '28px',
                height: '16px',
                borderRadius: '8px',
                background: enableTexture ? 'rgba(245,158,11,0.3)' : 'rgba(0,0,0,0.5)',
                border: enableTexture ? '1px solid rgba(245,158,11,0.5)' : '1px solid #1a1a2e',
                position: 'relative',
                transition: 'all 0.2s ease',
                cursor: disabled ? 'not-allowed' : 'pointer',
              }}
            >
              <div style={{
                position: 'absolute',
                top: '2px',
                left: enableTexture ? '13px' : '2px',
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                background: enableTexture ? '#f59e0b' : '#334155',
                transition: 'all 0.2s ease',
                boxShadow: enableTexture ? '0 0 6px rgba(245,158,11,0.5)' : 'none',
              }} />
            </div>
            <span style={{ fontSize: '10px', color: '#475569', letterSpacing: '0.1em', textTransform: 'uppercase', userSelect: 'none' }}>
              Texture
            </span>
          </label>

          {/* Texture engine selector */}
          {enableTexture && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <select
                value={textureEngine}
                onChange={(e) => setTextureEngine(e.target.value as TextureEngine)}
                disabled={disabled}
                style={{
                  background: 'rgba(0,0,0,0.5)',
                  border: '1px solid #1a1a2e',
                  borderRadius: '4px',
                  padding: '3px 8px',
                  fontSize: '10px',
                  color: '#94a3b8',
                  outline: 'none',
                  fontFamily: 'monospace',
                  letterSpacing: '0.05em',
                  cursor: disabled ? 'not-allowed' : 'pointer',
                }}
              >
                <option value="trellis">TRELLIS.2 (PBR)</option>
                <option value="mvadapter">MV-Adapter</option>
              </select>
            </div>
          )}
        </div>
      </form>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        select option {
          background: #0a0a0f;
          color: #94a3b8;
        }
      `}</style>
    </div>
  );
}
