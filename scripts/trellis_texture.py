"""
TRELLIS.2 Texturing — texture an existing mesh with a reference image.

Uses the Trellis2TexturingPipeline for PBR texture output.
"""

import os
import sys
from pathlib import Path
from typing import Callable, Optional

import torch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))
sys.path.insert(0, str(PROJECT_ROOT / "TRELLIS.2"))

os.environ.setdefault("ATTN_BACKEND", "sdpa")
os.environ.setdefault("SPARSE_ATTN_BACKEND", "sdpa")

TRELLIS_MODEL_ID = "microsoft/TRELLIS.2-4B"


def texture_mesh_trellis(
    mesh_path: str,
    reference_image,  # PIL.Image.Image
    output_path: str,
    seed: int = 42,
    texture_size: int = 2048,
    callback_on_progress: Optional[Callable] = None,
) -> str:
    """Texture an existing mesh using TRELLIS.2.

    Args:
        mesh_path:       Path to input geometry GLB/OBJ/PLY
        reference_image: PIL Image (RGB or RGBA)
        output_path:     Path for output textured GLB
        seed:            Random seed
        texture_size:    UV texture resolution (2048 or 4096)
        callback_on_progress: Optional(progress: float, message: str)

    Returns:
        Path to output GLB
    """
    import gc
    import trimesh
    from trellis2.pipelines import Trellis2TexturingPipeline

    def report(progress: float, message: str):
        print(f"    [TRELLIS.2-Tex] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    report(0.0, "Loading mesh...")
    mesh = trimesh.load(mesh_path, force="mesh")
    if isinstance(mesh, trimesh.Scene):
        mesh = mesh.dump(concatenate=True)

    # Light decimation only — the official app does NONE.
    # 10K was too aggressive and destroyed texture quality.
    # 100K preserves enough detail for good voxelization + UV baking.
    MAX_FACES = 100000
    if len(mesh.faces) > MAX_FACES:
        report(0.02, f"Decimating mesh from {len(mesh.faces)} to {MAX_FACES} faces...")
        mesh = mesh.simplify_quadric_decimation(face_count=MAX_FACES)
        report(0.04, f"Decimated to {len(mesh.faces)} faces.")

    report(0.05, "Preparing reference image...")

    # Ensure RGBA with background removed
    if reference_image.mode != "RGBA":
        reference_image = reference_image.convert("RGBA")

    import numpy as np
    alpha = np.array(reference_image)[:, :, 3]
    if np.all(alpha > 250):
        try:
            from rembg import remove
            reference_image = remove(reference_image)
        except Exception:
            pass

    report(0.10, "Loading TRELLIS.2 texturing pipeline...")
    pipeline = Trellis2TexturingPipeline.from_pretrained(
        TRELLIS_MODEL_ID,
        config_file="texturing_pipeline.json",
    )
    pipeline.cuda()

    # Preprocess image using pipeline's method — but catch rembg failures
    # since we patched the built-in rembg model to None
    try:
        reference_image = pipeline.preprocess_image(reference_image)
    except (AttributeError, TypeError):
        # rembg_model is None — image already has alpha from our rembg call above
        pass

    report(0.25, f"Texturing mesh ({texture_size}px PBR)...")

    textured_mesh = pipeline.run(
        mesh,
        reference_image,
        seed=seed,
        preprocess_image=False,  # already preprocessed above
        tex_slat_sampler_params={
            "steps": 12,
            "cfg_strength": 1.0,  # DEFAULT — do NOT raise, causes artifacts
        },
        resolution=1024,
        texture_size=texture_size,
    )

    report(0.90, "Exporting textured GLB...")

    del pipeline
    gc.collect()
    torch.cuda.empty_cache()

    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    textured_mesh.export(output_path, file_type="glb")

    report(1.0, "Textured GLB saved.")
    return output_path
