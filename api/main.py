import os
os.environ.setdefault("ATTN_BACKEND", "sdpa")
os.environ.setdefault("SPARSE_ATTN_BACKEND", "sdpa")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from api.routers import generate, hunyuan, segment, texture
from api.services.job_manager import JobManager
from api.services.pipeline import PipelineService

app = FastAPI(title="TripoSG Text-to-3D API", redirect_slashes=False)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve generated files
output_dir = Path(__file__).resolve().parent.parent / "output"
output_dir.mkdir(exist_ok=True)
app.mount("/output", StaticFiles(directory=str(output_dir)), name="output")

# Init services
job_manager = JobManager()
pipeline_service = PipelineService(job_manager)
generate.init(job_manager, pipeline_service)

app.include_router(generate.router)
app.include_router(hunyuan.router)
app.include_router(segment.router)
app.include_router(texture.router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}
