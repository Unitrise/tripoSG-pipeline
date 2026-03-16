import asyncio
import os
import sys
import uuid
from pathlib import Path

os.environ.setdefault("ATTN_BACKEND", "sdpa")
os.environ.setdefault("SPARSE_ATTN_BACKEND", "sdpa")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

router = APIRouter(prefix="/api/hunyuan", tags=["trellis"])


@router.post("/generate")
async def trellis_generate(
    image: UploadFile = File(..., description="Reference image (PNG/JPG/WEBP)"),
    seed: int = Form(default=42),
    texture_size: int = Form(default=2048),
    tpose: bool = Form(default=False),
    shape_engine: str = Form(default="trellis"),
):
    """Generate a textured 3D mesh. shape_engine: 'trellis' or 'hunyuan'."""
    img_suffix = Path(image.filename or "upload").suffix.lower()
    if img_suffix not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=400, detail=f"Unsupported image format '{img_suffix}'.")

    output_dir = PROJECT_ROOT / "output"
    output_dir.mkdir(exist_ok=True)

    job_id = str(uuid.uuid4())
    img_path = output_dir / f"{job_id}_input{img_suffix}"
    output_path = output_dir / f"{job_id}.glb"

    img_path.write_bytes(await image.read())

    try:
        from scripts.trellis_gen import generate_mesh
        await asyncio.to_thread(
            generate_mesh,
            str(img_path),
            str(output_path),
            seed,
            texture_size,
            tpose,
            shape_engine,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        try:
            img_path.unlink(missing_ok=True)
        except PermissionError:
            pass

    if not output_path.exists():
        raise HTTPException(status_code=500, detail="TRELLIS.2 pipeline produced no output.")

    return {
        "job_id": job_id,
        "glb_url": f"/output/{job_id}.glb",
        "engine": "trellis2",
        "textured": True,
    }
