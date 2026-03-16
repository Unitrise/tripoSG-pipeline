import asyncio
import sys
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

router = APIRouter(prefix="/api/texture", tags=["texture"])


@router.post("/upload")
async def texture_upload(
    segmented: UploadFile = File(..., description="Segmented GLB (parts to texture)"),
    textured: Optional[UploadFile] = File(default=None, description="Textured GLB to transfer UV+texture from"),
    prompt: Optional[str] = Form(default=None, description="Text prompt (used if no textured GLB)"),
    seed: int = Form(default=42),
):
    """Texture segmented parts.

    - If `textured` GLB is provided: transfer UV + texture from it onto the segments.
    - Otherwise: use MV-Adapter with `prompt` to generate a new texture.
    """
    if not textured and not prompt:
        raise HTTPException(status_code=400, detail="Provide either a textured GLB or a prompt.")

    seg_suffix = Path(segmented.filename or "upload").suffix.lower()
    if seg_suffix not in {".glb", ".gltf"}:
        raise HTTPException(status_code=400, detail="segmented must be a GLB/GLTF file.")

    output_dir = PROJECT_ROOT / "output"
    output_dir.mkdir(exist_ok=True)

    job_id = str(uuid.uuid4())
    seg_path = output_dir / f"{job_id}_seg_upload.glb"
    output_path = output_dir / f"{job_id}_textured.glb"

    seg_path.write_bytes(await segmented.read())

    tex_path: Optional[Path] = None
    if textured:
        tex_suffix = Path(textured.filename or "upload").suffix.lower()
        if tex_suffix not in {".glb", ".gltf"}:
            seg_path.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail="textured must be a GLB/GLTF file.")
        tex_path = output_dir / f"{job_id}_tex_upload.glb"
        tex_path.write_bytes(await textured.read())

    try:
        if tex_path:
            from scripts.texture_parts import transfer_texture
            await asyncio.to_thread(
                transfer_texture,
                str(tex_path),
                str(seg_path),
                str(output_path),
            )
        else:
            from scripts.texture_parts import texture_parts
            await asyncio.to_thread(
                texture_parts,
                str(seg_path),
                prompt,
                str(output_path),
                seed,
            )
    finally:
        seg_path.unlink(missing_ok=True)
        if tex_path:
            tex_path.unlink(missing_ok=True)

    if not output_path.exists():
        raise HTTPException(status_code=500, detail="Texturing pipeline produced no output.")

    return {
        "job_id": job_id,
        "textured_glb_url": f"/output/{job_id}_textured.glb",
        "mode": "transfer" if tex_path else "mvadapter",
    }


@router.post("/mesh")
async def texture_mesh_upload(
    mesh: UploadFile = File(..., description="Geometry-only GLB to texture"),
    image: UploadFile = File(..., description="Reference image (PNG/JPG)"),
    seed: int = Form(default=42),
):
    """Texture a normal (non-segmented) mesh using MV-Adapter with a reference image."""
    mesh_suffix = Path(mesh.filename or "upload").suffix.lower()
    if mesh_suffix not in {".glb", ".gltf", ".obj", ".ply", ".stl"}:
        raise HTTPException(status_code=400, detail=f"Unsupported mesh format '{mesh_suffix}'.")

    img_suffix = Path(image.filename or "upload").suffix.lower()
    if img_suffix not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=400, detail=f"Unsupported image format '{img_suffix}'.")

    output_dir = PROJECT_ROOT / "output"
    output_dir.mkdir(exist_ok=True)

    job_id = str(uuid.uuid4())
    mesh_path = output_dir / f"{job_id}_mesh_upload{mesh_suffix}"
    img_path = output_dir / f"{job_id}_ref_upload{img_suffix}"
    output_path = output_dir / f"{job_id}_textured.glb"

    mesh_path.write_bytes(await mesh.read())
    img_path.write_bytes(await image.read())

    try:
        from PIL import Image as PILImage
        from scripts.texture_mesh import texture_mesh
        reference_image = PILImage.open(str(img_path))
        await asyncio.to_thread(
            texture_mesh,
            str(mesh_path),
            reference_image,
            str(output_path),
            seed,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        mesh_path.unlink(missing_ok=True)
        img_path.unlink(missing_ok=True)

    if not output_path.exists():
        raise HTTPException(status_code=500, detail="Texturing pipeline produced no output.")

    return {
        "job_id": job_id,
        "textured_glb_url": f"/output/{job_id}_textured.glb",
    }


@router.post("/from-output/{job_id}")
async def texture_from_output(
    job_id: str,
    textured_job_id: Optional[str] = Form(default=None, description="Job ID of the textured GLB to transfer from"),
    prompt: Optional[str] = Form(default=None),
    seed: int = Form(default=42),
):
    """Texture a segmented GLB already in the output directory."""
    if not textured_job_id and not prompt:
        raise HTTPException(status_code=400, detail="Provide textured_job_id or prompt.")

    output_dir = PROJECT_ROOT / "output"
    segmented_path = output_dir / f"{job_id}_segmented.glb"
    if not segmented_path.exists():
        raise HTTPException(status_code=404, detail=f"No segmented GLB for job {job_id}.")

    texture_job_id = str(uuid.uuid4())
    output_path = output_dir / f"{texture_job_id}_textured.glb"

    try:
        if textured_job_id:
            # Find the textured GLB for that job — could be _textured.glb or regular glb_url
            textured_path = output_dir / f"{textured_job_id}.glb"
            if not textured_path.exists():
                # Try _textured suffix
                textured_path = output_dir / f"{textured_job_id}_textured.glb"
            if not textured_path.exists():
                raise HTTPException(status_code=404, detail=f"No textured GLB for job {textured_job_id}.")

            from scripts.texture_parts import transfer_texture
            await asyncio.to_thread(
                transfer_texture,
                str(textured_path),
                str(segmented_path),
                str(output_path),
            )
        else:
            from scripts.texture_parts import texture_parts
            await asyncio.to_thread(
                texture_parts,
                str(segmented_path),
                prompt,
                str(output_path),
                seed,
            )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    if not output_path.exists():
        raise HTTPException(status_code=500, detail="Texturing pipeline produced no output.")

    return {
        "job_id": texture_job_id,
        "source_job_id": job_id,
        "textured_glb_url": f"/output/{texture_job_id}_textured.glb",
        "mode": "transfer" if textured_job_id else "mvadapter",
    }
