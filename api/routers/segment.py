import asyncio
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

router = APIRouter(prefix="/api/segment", tags=["segment"])

NATIVE_FORMATS = {".glb", ".gltf", ".obj", ".ply", ".stl", ".off"}
BLENDER_FORMATS = {".fbx", ".dae", ".abc", ".usd", ".usdc", ".usda"}
ALL_FORMATS = NATIVE_FORMATS | BLENDER_FORMATS

# Blender 5.0 on Windows
BLENDER_PATHS = [
    r"C:\Program Files\Blender Foundation\Blender 5.0\blender.exe",
    r"C:\Program Files\Blender Foundation\Blender 4.3\blender.exe",
    r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe",
    r"C:\Program Files\Blender Foundation\Blender 4.1\blender.exe",
    "blender",
]

# Blender Python script: import mesh → export as GLB
_BLENDER_CONVERT_SCRIPT = """
import bpy, sys
args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[0], args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
ext = src.rsplit(".", 1)[-1].lower()
if ext == "fbx":
    bpy.ops.import_scene.fbx(filepath=src)
elif ext == "dae":
    bpy.ops.wm.collada_import(filepath=src)
elif ext == "abc":
    bpy.ops.wm.alembic_import(filepath=src)
elif ext in ("usd", "usdc", "usda"):
    bpy.ops.wm.usd_import(filepath=src)
# dst already has .glb extension
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_apply=True)
print(f"BLENDER_EXPORT_DONE:{dst}")
"""


def _find_blender() -> str | None:
    for p in BLENDER_PATHS:
        path = Path(p)
        if path.exists():
            return str(path)
    return None


def _convert_to_glb(src: Path, dst: Path) -> None:
    """Convert FBX/DAE/ABC/USD to GLB using Blender headless."""
    blender = _find_blender()
    if not blender:
        raise HTTPException(
            status_code=422,
            detail="FBX/DAE/USD conversion requires Blender. Install from blender.org and ensure it is in PATH.",
        )

    # Write conversion script to system temp dir (not output/ — avoids uvicorn reload)
    with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=False, encoding="utf-8") as f:
        f.write(_BLENDER_CONVERT_SCRIPT)
        script_path = Path(f.name)

    try:
        result = subprocess.run(
            [
                blender, "--background", "--factory-startup",
                "--python", str(script_path),
                "--", str(src), str(dst),
            ],
            capture_output=True,
            text=True,
            timeout=120,
        )

        if not dst.exists():
            raise HTTPException(
                status_code=500,
                detail=f"Blender conversion failed: {(result.stdout + result.stderr)[-600:]}",
            )
    finally:
        script_path.unlink(missing_ok=True)


@router.post("/upload")
async def segment_upload(
    mesh: UploadFile = File(..., description="Mesh file (GLB, OBJ, PLY, STL, FBX, DAE, USD)"),
    asset_type: str = Form(default="character", description="'character' for T-pose humanoids, 'object' for generic objects"),
    num_segments: int = Form(default=0, description="Number of segments for objects (0 = auto-detect)"),
):
    """Upload a mesh file and get back a segmented GLB with color-coded body parts."""
    filename = mesh.filename or "upload"
    suffix = Path(filename).suffix.lower()

    if suffix not in ALL_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported format '{suffix}'. Supported: {', '.join(sorted(ALL_FORMATS))}",
        )

    output_dir = PROJECT_ROOT / "output"
    output_dir.mkdir(exist_ok=True)

    job_id = str(uuid.uuid4())
    upload_path = output_dir / f"{job_id}_upload{suffix}"
    glb_path = output_dir / f"{job_id}_upload.glb"
    segmented_path = output_dir / f"{job_id}_segmented.glb"

    # Save upload
    data = await mesh.read()
    upload_path.write_bytes(data)

    try:
        # Convert non-native formats to GLB first via Blender
        if suffix in BLENDER_FORMATS:
            await asyncio.to_thread(_convert_to_glb, upload_path, glb_path)
            mesh_to_segment = str(glb_path)
        else:
            mesh_to_segment = str(upload_path)

        # Run segmentation
        from scripts.segment_mesh import segment_mesh
        await asyncio.to_thread(
            segment_mesh,
            mesh_to_segment,
            str(segmented_path),
            asset_type,
            num_segments,
        )
    finally:
        upload_path.unlink(missing_ok=True)
        glb_path.unlink(missing_ok=True)

    return {
        "job_id": job_id,
        "segmented_glb_url": f"/output/{job_id}_segmented.glb",
        "filename": filename,
        "asset_type": asset_type,
    }
