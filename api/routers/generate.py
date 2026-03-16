import asyncio
import json
import sys
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from PIL import Image
import io

from api.models.schemas import GenerateRequest, GenerateResponse, JobStage, JobStatus
from api.services.job_manager import JobManager
from api.services.pipeline import PipelineService

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

router = APIRouter(prefix="/api/generate", tags=["generate"])

# Shared instances — initialized in main.py
job_manager: JobManager = None
pipeline_service: PipelineService = None


def init(jm: JobManager, ps: PipelineService):
    global job_manager, pipeline_service
    job_manager = jm
    pipeline_service = ps


@router.post("", response_model=GenerateResponse)
@router.post("/", response_model=GenerateResponse, include_in_schema=False)
async def start_generation(
    request: GenerateRequest,
    background_tasks: BackgroundTasks,
):
    job_id = job_manager.create_job(request.prompt)
    background_tasks.add_task(
        pipeline_service.run_generation,
        job_id,
        request.prompt,
        request.seed,
        request.num_inference_steps,
        request.guidance_scale,
        request.faces,
        request.enable_texture,
        request.octree_depth,
        request.asset_type,
        request.texture_engine,
    )
    return GenerateResponse(
        job_id=job_id,
        status_url=f"/api/generate/{job_id}/status",
    )


@router.post("/from-image", response_model=GenerateResponse)
async def start_generation_from_image(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(...),
    seed: int = Form(default=42),
    num_inference_steps: int = Form(default=50),
    guidance_scale: float = Form(default=7.0),
    faces: int = Form(default=-1),
    enable_texture: bool = Form(default=True),
    octree_depth: int = Form(default=9),
    texture_engine: str = Form(default="trellis"),
):
    # Validate file type
    allowed_types = {"image/png", "image/jpeg", "image/webp"}
    if image.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported image type: {image.content_type}. Use PNG, JPEG, or WebP.",
        )

    # Read and convert to PIL Image
    image_data = await image.read()
    pil_image = Image.open(io.BytesIO(image_data)).convert("RGB")

    job_id = job_manager.create_job(f"[image upload] {image.filename}")
    background_tasks.add_task(
        pipeline_service.run_generation_from_image,
        job_id,
        pil_image,
        seed,
        num_inference_steps,
        guidance_scale,
        faces,
        enable_texture,
        octree_depth,
        texture_engine,
    )
    return GenerateResponse(
        job_id=job_id,
        status_url=f"/api/generate/{job_id}/status",
    )


@router.get("/{job_id}/status")
async def stream_status(job_id: str):
    job = job_manager.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")

    async def event_stream():
        last_progress = -1.0
        last_stage = None
        heartbeat_counter = 0
        while True:
            job = job_manager.get_job(job_id)
            if job is None:
                yield f"data: {json.dumps({'error': 'Job not found'})}\n\n"
                break

            if job.progress != last_progress or job.stage != last_stage:
                yield f"data: {job.model_dump_json()}\n\n"
                last_progress = job.progress
                last_stage = job.stage
                heartbeat_counter = 0
            else:
                # Send keepalive comment every ~5 seconds to prevent
                # proxy/browser timeouts during heavy CPU work (e.g. marching cubes)
                heartbeat_counter += 1
                if heartbeat_counter >= 10:
                    yield ": heartbeat\n\n"
                    heartbeat_counter = 0

            if job.stage in (JobStage.COMPLETED, JobStage.FAILED):
                break

            await asyncio.sleep(0.5)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )


@router.post("/{job_id}/segment", response_model=JobStatus)
async def segment_model(job_id: str, asset_type: str = "character", num_segments: int = 0):
    """Run body-part segmentation on a completed job's GLB mesh."""
    job = job_manager.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.stage != JobStage.COMPLETED:
        raise HTTPException(status_code=400, detail="Job must be completed before segmenting")
    if not job.glb_url:
        raise HTTPException(status_code=400, detail="No GLB output found for this job")

    output_dir = PROJECT_ROOT / "output"
    glb_path = output_dir / f"{job_id}.glb"
    segmented_path = output_dir / f"{job_id}_segmented.glb"

    if not glb_path.exists():
        raise HTTPException(status_code=404, detail="GLB file not found on disk")

    # Run segmentation synchronously (fast — pure geometry, no GPU)
    from scripts.segment_mesh import segment_mesh
    await asyncio.to_thread(
        segment_mesh,
        str(glb_path),
        str(segmented_path),
        asset_type,
        num_segments,
    )

    updated = job_manager.update_job(
        job_id,
        segmented_glb_url=f"/output/{job_id}_segmented.glb",
    )
    return job_manager.get_job(job_id)
