import { GenerateRequest, GenerateFromImageRequest, JobStatus } from "@/types";

export async function startGeneration(
  request: GenerateRequest
): Promise<{ job_id: string; status_url: string }> {
  const res = await fetch("/api/generate/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Failed to start generation: ${detail}`);
  }

  return res.json();
}

export async function startGenerationFromImage(
  request: GenerateFromImageRequest
): Promise<{ job_id: string; status_url: string }> {
  const formData = new FormData();
  formData.append("image", request.image);
  if (request.seed !== undefined) formData.append("seed", String(request.seed));
  if (request.num_inference_steps !== undefined)
    formData.append("num_inference_steps", String(request.num_inference_steps));
  if (request.guidance_scale !== undefined)
    formData.append("guidance_scale", String(request.guidance_scale));
  if (request.faces !== undefined)
    formData.append("faces", String(request.faces));
  if (request.enable_texture !== undefined)
    formData.append("enable_texture", String(request.enable_texture));
  if (request.octree_depth !== undefined)
    formData.append("octree_depth", String(request.octree_depth));
  if (request.texture_engine)
    formData.append("texture_engine", request.texture_engine);

  const res = await fetch("/api/generate/from-image", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Failed to start generation: ${detail}`);
  }

  return res.json();
}

// Call FastAPI directly to bypass Next.js 10MB proxy body limit.
// Uses the same host as the page but port 8000, so it works on any machine.
const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ??
  (typeof window !== "undefined"
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : "http://localhost:8000");

export async function segmentUpload(
  file: File,
  assetType: "character" | "object" = "character",
  numSegments: number = 0
): Promise<{ job_id: string; segmented_glb_url: string; filename: string }> {
  const formData = new FormData();
  formData.append("mesh", file);
  formData.append("asset_type", assetType);
  formData.append("num_segments", String(numSegments));

  const res = await fetch(`${BACKEND_URL}/api/segment/upload`, { method: "POST", body: formData });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Segmentation failed: ${detail}`);
  }
  return res.json();
}

export async function segmentModel(
  jobId: string,
  assetType: "character" | "object" = "character"
): Promise<JobStatus> {
  const res = await fetch(
    `/api/generate/${jobId}/segment?asset_type=${assetType}`,
    { method: "POST" }
  );
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Segmentation failed: ${detail}`);
  }
  return res.json();
}

export async function hunyuanGenerate(
  image: File,
  options: { seed?: number; textureSize?: number; tpose?: boolean; shapeEngine?: string } = {}
): Promise<{ job_id: string; glb_url: string; engine: string; textured: boolean }> {
  const formData = new FormData();
  formData.append("image", image);
  if (options.seed !== undefined) formData.append("seed", String(options.seed));
  if (options.textureSize !== undefined) formData.append("texture_size", String(options.textureSize));
  if (options.tpose !== undefined) formData.append("tpose", String(options.tpose));
  if (options.shapeEngine) formData.append("shape_engine", options.shapeEngine);

  const res = await fetch(`${BACKEND_URL}/api/hunyuan/generate`, { method: "POST", body: formData });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Hunyuan3D generation failed: ${detail}`);
  }
  return res.json();
}

export async function textureUpload(
  segmented: File,
  options: { textured?: File; prompt?: string; seed?: number }
): Promise<{ job_id: string; textured_glb_url: string; mode: string }> {
  const formData = new FormData();
  formData.append("segmented", segmented);
  if (options.textured) formData.append("textured", options.textured);
  if (options.prompt) formData.append("prompt", options.prompt);
  if (options.seed !== undefined) formData.append("seed", String(options.seed));

  const res = await fetch(`${BACKEND_URL}/api/texture/upload`, { method: "POST", body: formData });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Texturing failed: ${detail}`);
  }
  return res.json();
}

export async function textureFromOutput(
  jobId: string,
  options: { texturedJobId?: string; prompt?: string; seed?: number }
): Promise<{ job_id: string; textured_glb_url: string; mode: string }> {
  const formData = new FormData();
  if (options.texturedJobId) formData.append("textured_job_id", options.texturedJobId);
  if (options.prompt) formData.append("prompt", options.prompt);
  if (options.seed !== undefined) formData.append("seed", String(options.seed));

  const res = await fetch(`${BACKEND_URL}/api/texture/from-output/${jobId}`, { method: "POST", body: formData });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Texturing failed: ${detail}`);
  }
  return res.json();
}
