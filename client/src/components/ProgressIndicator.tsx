"use client";

import { JobStatus } from "@/types";

interface ProgressIndicatorProps {
  status: JobStatus;
}

const STAGES = [
  { key: "queued",           label: "QUEUE",     short: "Q" },
  { key: "generating_image", label: "REF IMG",   short: "I" },
  { key: "generating_3d",    label: "MESH GEN",  short: "3" },
  { key: "texturing",        label: "TEXTURE",   short: "T" },
  { key: "exporting",        label: "EXPORT",    short: "E" },
  { key: "completed",        label: "COMPLETE",  short: "✓" },
];

const stageMessages: Record<string, string> = {
  queued:           "Awaiting pipeline slot...",
  generating_image: "Synthesizing reference image via SDXL...",
  generating_3d:    "Reconstructing 3D geometry from sparse views...",
  texturing:        "Projecting texture via MV-Adapter...",
  exporting:        "Serializing mesh to GLB format...",
  completed:        "Asset synthesis complete.",
  failed:           "Pipeline error — check logs.",
};

export default function ProgressIndicator({ status }: ProgressIndicatorProps) {
  const percent = Math.round(status.progress * 100);
  const isFailed = status.stage === "failed";
  const isDone = status.stage === "completed";
  const currentStageIndex = STAGES.findIndex(s => s.key === status.stage);
  const message = status.message || stageMessages[status.stage] || status.stage;

  return (
    <div
      style={{
        marginTop: '16px',
        padding: '20px 24px',
        background: 'rgba(10, 10, 15, 0.9)',
        border: `1px solid ${isFailed ? 'rgba(239,68,68,0.3)' : isDone ? 'rgba(6,182,212,0.3)' : '#1a1a2e'}`,
        borderRadius: '8px',
        boxShadow: isDone ? '0 0 20px rgba(6,182,212,0.08)' : isFailed ? '0 0 20px rgba(239,68,68,0.08)' : '0 0 20px rgba(245,158,11,0.05)',
      }}
    >
      {/* Stage pipeline */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '18px' }}>
        {STAGES.map((stage, i) => {
          const isActive = stage.key === status.stage && !isFailed;
          const isPast = currentStageIndex > i;
          const isCurrent = currentStageIndex === i;

          return (
            <div key={stage.key} style={{ display: 'flex', alignItems: 'center', flex: i < STAGES.length - 1 ? 1 : undefined }}>
              {/* Stage node */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '4px',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '4px',
                    border: '1px solid',
                    borderColor: isFailed && isCurrent
                      ? 'rgba(239,68,68,0.6)'
                      : isPast || (isDone && isCurrent)
                      ? 'rgba(6,182,212,0.5)'
                      : isActive
                      ? 'rgba(245,158,11,0.7)'
                      : '#1a1a2e',
                    background: isFailed && isCurrent
                      ? 'rgba(239,68,68,0.1)'
                      : isPast || (isDone && isCurrent)
                      ? 'rgba(6,182,212,0.08)'
                      : isActive
                      ? 'rgba(245,158,11,0.1)'
                      : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '9px',
                    fontWeight: 700,
                    color: isFailed && isCurrent
                      ? '#ef4444'
                      : isPast || (isDone && isCurrent)
                      ? '#06b6d4'
                      : isActive
                      ? '#f59e0b'
                      : '#1e293b',
                    boxShadow: isActive
                      ? '0 0 8px rgba(245,158,11,0.3)'
                      : isPast || (isDone && isCurrent)
                      ? '0 0 8px rgba(6,182,212,0.15)'
                      : 'none',
                    transition: 'all 0.3s ease',
                  }}
                >
                  {isPast || (isDone && isCurrent) ? '✓' : stage.short}
                </div>
                <span style={{
                  fontSize: '8px',
                  letterSpacing: '0.08em',
                  color: isActive ? '#f59e0b' : isPast || (isDone && isCurrent) ? '#06b6d4' : '#1e293b',
                  whiteSpace: 'nowrap',
                  fontWeight: isActive ? 700 : 400,
                  transition: 'color 0.3s ease',
                }}>
                  {stage.label}
                </span>
              </div>

              {/* Connector line */}
              {i < STAGES.length - 1 && (
                <div style={{
                  flex: 1,
                  height: '1px',
                  marginBottom: '14px',
                  background: isPast
                    ? 'linear-gradient(90deg, rgba(6,182,212,0.4), rgba(6,182,212,0.2))'
                    : '#0f0f18',
                  transition: 'background 0.3s ease',
                }} />
              )}
            </div>
          );
        })}
      </div>

      {/* Progress bar */}
      <div style={{
        height: '3px',
        background: '#0a0a0f',
        borderRadius: '2px',
        overflow: 'hidden',
        border: '1px solid #0f0f18',
        marginBottom: '12px',
        position: 'relative',
      }}>
        <div
          style={{
            height: '100%',
            width: `${percent}%`,
            background: isFailed
              ? '#ef4444'
              : isDone
              ? '#06b6d4'
              : 'linear-gradient(90deg, #b45309, #f59e0b, #fcd34d)',
            backgroundSize: '200% auto',
            transition: 'width 0.4s ease',
            borderRadius: '2px',
            position: 'relative',
          }}
          className={!isFailed && !isDone && percent > 0 ? 'progress-shine' : ''}
        />
      </div>

      {/* Status line */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
          {/* Status icon */}
          <div style={{ flexShrink: 0 }}>
            {isFailed ? (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <circle cx="6" cy="6" r="5" stroke="#ef4444" strokeWidth="1.2"/>
                <path d="M4 4L8 8M8 4L4 8" stroke="#ef4444" strokeWidth="1.2" strokeLinecap="round"/>
              </svg>
            ) : isDone ? (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <circle cx="6" cy="6" r="5" stroke="#06b6d4" strokeWidth="1.2"/>
                <path d="M3.5 6L5.5 8L8.5 4.5" stroke="#06b6d4" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            ) : (
              <div style={{
                width: '8px', height: '8px',
                border: '1.5px solid rgba(245,158,11,0.3)',
                borderTopColor: '#f59e0b',
                borderRadius: '50%',
                animation: 'spin 0.8s linear infinite',
                display: 'inline-block',
              }} />
            )}
          </div>
          <span style={{
            fontSize: '11px',
            color: isFailed ? '#fca5a5' : isDone ? '#67e8f9' : '#64748b',
            letterSpacing: '0.03em',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {message}
          </span>
        </div>

        {/* Step counter + percent */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          {status.step && status.total_steps && (
            <span style={{ fontSize: '10px', color: '#334155', letterSpacing: '0.1em', fontVariantNumeric: 'tabular-nums' }}>
              {status.step}/{status.total_steps}
            </span>
          )}
          <span style={{
            fontSize: '12px',
            fontWeight: 700,
            color: isFailed ? '#ef4444' : isDone ? '#06b6d4' : '#f59e0b',
            letterSpacing: '0.05em',
            fontVariantNumeric: 'tabular-nums',
            minWidth: '36px',
            textAlign: 'right',
          }}>
            {percent}%
          </span>
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
