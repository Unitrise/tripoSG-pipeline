export type JobStage =
  | "queued"
  | "generating_image"
  | "generating_3d"
  | "texturing"
  | "exporting"
  | "completed"
  | "failed";

export interface JobStatus {
  job_id: string;
  stage: JobStage;
  progress: number;
  step: number | null;
  total_steps: number | null;
  message: string;
  reference_image_url: string | null;
  glb_url: string | null;
  segmented_glb_url: string | null;
}

export type AssetType = "character" | "object";

export type TextureEngine = "trellis" | "mvadapter";

export interface GenerateRequest {
  prompt: string;
  seed?: number;
  num_inference_steps?: number;
  guidance_scale?: number;
  faces?: number;
  enable_texture?: boolean;
  octree_depth?: number;
  asset_type?: AssetType;
  texture_engine?: TextureEngine;
}

export interface GenerateFromImageRequest {
  image: File;
  seed?: number;
  num_inference_steps?: number;
  guidance_scale?: number;
  faces?: number;
  enable_texture?: boolean;
  octree_depth?: number;
  texture_engine?: TextureEngine;
}
