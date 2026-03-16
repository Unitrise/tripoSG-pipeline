from pydantic import BaseModel, Field
from enum import Enum
from typing import Literal, Optional


class JobStage(str, Enum):
    QUEUED = "queued"
    GENERATING_IMAGE = "generating_image"
    GENERATING_3D = "generating_3d"
    TEXTURING = "texturing"
    EXPORTING = "exporting"
    COMPLETED = "completed"
    FAILED = "failed"


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=500)
    seed: int = Field(default=42)
    num_inference_steps: int = Field(default=50, ge=10, le=100)
    guidance_scale: float = Field(default=7.0, ge=1.0, le=20.0)
    faces: int = Field(default=-1)
    enable_texture: bool = Field(default=True)
    octree_depth: int = Field(default=9, ge=7, le=10, description="Octree depth for mesh extraction (7=fast/low, 9=default, 10=ultra)")
    asset_type: Literal["character", "object"] = Field(default="character", description="character = T-pose ControlNet for Mixamo rigging; object = plain SDXL for furniture/props/vehicles")
    texture_engine: Literal["trellis", "mvadapter"] = Field(default="trellis")


class GenerateFromImageParams(BaseModel):
    """Parameters for image-to-3D generation (image comes via multipart form)."""
    seed: int = Field(default=42)
    num_inference_steps: int = Field(default=50, ge=10, le=100)
    guidance_scale: float = Field(default=7.0, ge=1.0, le=20.0)
    faces: int = Field(default=-1)
    enable_texture: bool = Field(default=True)
    octree_depth: int = Field(default=9, ge=7, le=10)


class JobStatus(BaseModel):
    job_id: str
    stage: JobStage
    progress: float = 0.0
    step: Optional[int] = None
    total_steps: Optional[int] = None
    message: str = ""
    reference_image_url: Optional[str] = None
    glb_url: Optional[str] = None
    segmented_glb_url: Optional[str] = None


class GenerateResponse(BaseModel):
    job_id: str
    status_url: str
