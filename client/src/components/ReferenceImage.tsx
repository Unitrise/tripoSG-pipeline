"use client";

interface ReferenceImageProps {
  src: string;
}

export default function ReferenceImage({ src }: ReferenceImageProps) {
  return (
    <div
      style={{
        marginTop: '16px',
        padding: '16px 18px',
        background: 'rgba(10,10,15,0.9)',
        border: '1px solid #1a1a2e',
        borderRadius: '8px',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
        <div style={{ width: '3px', height: '16px', background: '#f59e0b', borderRadius: '2px', opacity: 0.6 }} />
        <span style={{ fontSize: '10px', letterSpacing: '0.15em', color: '#475569', fontWeight: 600, textTransform: 'uppercase' }}>
          Reference Image
        </span>
        <div style={{
          padding: '2px 8px',
          background: 'rgba(245,158,11,0.05)',
          border: '1px solid rgba(245,158,11,0.15)',
          borderRadius: '3px',
          fontSize: '9px',
          color: '#b45309',
          letterSpacing: '0.08em',
        }}>
          SDXL
        </div>
      </div>

      {/* Image */}
      <div style={{ position: 'relative', width: 'fit-content' }}>
        {/* Corner brackets */}
        <div style={{
          position: 'absolute',
          top: '-4px', left: '-4px',
          width: '12px', height: '12px',
          borderTop: '1px solid rgba(245,158,11,0.4)',
          borderLeft: '1px solid rgba(245,158,11,0.4)',
          zIndex: 1,
        }} />
        <div style={{
          position: 'absolute',
          bottom: '-4px', right: '-4px',
          width: '12px', height: '12px',
          borderBottom: '1px solid rgba(245,158,11,0.4)',
          borderRight: '1px solid rgba(245,158,11,0.4)',
          zIndex: 1,
        }} />

        <img
          src={src}
          alt="Generated reference"
          style={{
            width: '160px',
            height: '160px',
            objectFit: 'cover',
            borderRadius: '4px',
            border: '1px solid #1a1a2e',
            display: 'block',
            filter: 'brightness(0.95)',
          }}
        />

        {/* Scan overlay */}
        <div style={{
          position: 'absolute',
          inset: 0,
          borderRadius: '4px',
          background: 'repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(0,0,0,0.04) 3px, rgba(0,0,0,0.04) 4px)',
          pointerEvents: 'none',
        }} />
      </div>
    </div>
  );
}
