"use client";

import { useState, useCallback, useRef } from "react";
import { JobStatus, GenerateRequest, GenerateFromImageRequest } from "@/types";
import { startGeneration, startGenerationFromImage } from "@/lib/api";

export function useGeneration() {
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  // Fallback polling — used when SSE drops during heavy GPU/CPU work
  const startPolling = useCallback(
    (job_id: string) => {
      stopPolling();
      pollingRef.current = setInterval(async () => {
        try {
          const res = await fetch(`/api/generate/${job_id}/status`);
          if (!res.ok) return;

          // Read only the last SSE data line from the stream snapshot
          const text = await res.text();
          const lines = text.split("\n").filter((l) => l.startsWith("data: "));
          if (lines.length === 0) return;

          const last = lines[lines.length - 1].replace("data: ", "");
          const data: JobStatus = JSON.parse(last);
          setStatus(data);

          if (data.stage === "completed" || data.stage === "failed") {
            stopPolling();
            setIsGenerating(false);
            if (data.stage === "failed") setError(data.message);
          }
        } catch {
          // Ignore transient fetch errors during polling
        }
      }, 2000);
    },
    [stopPolling]
  );

  const connectToJob = useCallback(
    (job_id: string) => {
      const es = new EventSource(`/api/generate/${job_id}/status`);
      eventSourceRef.current = es;

      es.onmessage = (event) => {
        const data: JobStatus = JSON.parse(event.data);
        setStatus(data);
        if (data.stage === "completed" || data.stage === "failed") {
          es.close();
          stopPolling();
          setIsGenerating(false);
          if (data.stage === "failed") {
            setError(data.message);
          }
        }
      };

      es.onerror = () => {
        // SSE dropped (likely GIL blocking during marching cubes).
        // Close the broken EventSource and fall back to polling.
        es.close();
        startPolling(job_id);
      };
    },
    [stopPolling, startPolling]
  );

  const generate = useCallback(
    async (request: GenerateRequest) => {
      eventSourceRef.current?.close();
      stopPolling();
      setIsGenerating(true);
      setStatus(null);
      setError(null);

      try {
        const { job_id } = await startGeneration(request);
        connectToJob(job_id);
      } catch (err) {
        setIsGenerating(false);
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [connectToJob, stopPolling]
  );

  const generateFromImage = useCallback(
    async (request: GenerateFromImageRequest) => {
      eventSourceRef.current?.close();
      stopPolling();
      setIsGenerating(true);
      setStatus(null);
      setError(null);

      try {
        const { job_id } = await startGenerationFromImage(request);
        connectToJob(job_id);
      } catch (err) {
        setIsGenerating(false);
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [connectToJob, stopPolling]
  );

  return { status, isGenerating, error, generate, generateFromImage };
}
