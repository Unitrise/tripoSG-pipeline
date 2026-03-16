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
    import trimesh
    from PIL import Image
    from trellis2.pipelines import Trellis2TexturingPipeline

    def report(progress: float, message: str):
        print(f"    [TRELLIS.2-Tex] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    report(0.0, "Loading mesh...")
    mesh = trimesh.load(mesh_path, force="mesh")
    if isinstance(mesh, trimesh.Scene):
        mesh = mesh.dump(concatenate=True)

    # Decimate if too dense — cumesh UV unwrap hangs on >200K faces
    MAX_FACES = 200000
    if len(mesh.faces) > MAX_FACES:
        report(0.02, f"Decimating mesh from {len(mesh.faces)} to {MAX_FACES} faces...")
        mesh = mesh.simplify_quadric_decimation(face_count=MAX_FACES)
        report(0.04, f"Decimated to {len(mesh.faces)} faces.")

    report(0.05, "Preparing reference image...")
    from PIL import Image
    import numpy as np

    if reference_image.mode != "RGBA":
        reference_image = reference_image.convert("RGBA")

    # Remove background if no alpha
    alpha = np.array(reference_image)[:, :, 3]
    if np.all(alpha == 255):
        try:
            from rembg import remove
            reference_image = remove(reference_image)
        except Exception:
            pass

    # Replicate TRELLIS.2 preprocessing: resize, crop to subject, composite on black
    max_size = max(reference_image.size)
    scale = min(1, 1024 / max_size)
    if scale < 1:
        reference_image = reference_image.resize(
            (int(reference_image.width * scale), int(reference_image.height * scale)),
            Image.Resampling.LANCZOS,
        )
    img_np = np.array(reference_image)
    alpha = img_np[:, :, 3]
    bbox_coords = np.argwhere(alpha > 0.8 * 255)
    if len(bbox_coords) > 0:
        y0, x0 = bbox_coords.min(axis=0)
        y1, x1 = bbox_coords.max(axis=0)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        size = int(max(x1 - x0, y1 - y0))
        crop_box = (cx - size // 2, cy - size // 2, cx + size // 2, cy + size // 2)
        reference_image = reference_image.crop(crop_box)
    img_np = np.array(reference_image).astype(np.float32) / 255
    img_np = img_np[:, :, :3] * img_np[:, :, 3:4]
    reference_image = Image.fromarray((img_np * 255).astype(np.uint8))

    report(0.10, "Loading TRELLIS.2 texturing pipeline...")
    pipeline = Trellis2TexturingPipeline.from_pretrained(
        TRELLIS_MODEL_ID,
        config_file="texturing_pipeline.json",
    )
    pipeline.cuda()

    report(0.25, f"Texturing mesh ({texture_size}px PBR)...")

    # Step-by-step with progress reporting
    import numpy as np
    from PIL import Image

    processed_mesh = pipeline.preprocess_mesh(mesh)

    cond = pipeline.get_cond([reference_image], 1024)
    shape_slat = pipeline.encode_shape_slat(processed_mesh, 1024)
    tex_model = pipeline.models['tex_slat_flow_model_1024']

    report(0.35, "Sampling texture latent...")
    torch.manual_seed(seed)
    tex_slat = pipeline.sample_tex_slat(
        cond, tex_model,
        shape_slat, {"steps": 20, "cfg_strength": 3.0},
    )

    report(0.70, "Decoding PBR voxels...")
    pbr_voxel = pipeline.decode_tex_slat(tex_slat)
    pbr_layout = pipeline.pbr_attr_layout

    del pipeline, cond, shape_slat, tex_slat
    import gc
    gc.collect()
    torch.cuda.empty_cache()

    # Use o_voxel.postprocess.to_glb — the official TRELLIS.2 fast path
    # GPU-accelerated: cumesh UV unwrap + nvdiffrast rasterize + grid_sample
    import o_voxel.postprocess
    report(0.75, f"Baking {texture_size}px PBR textures (o_voxel GPU pipeline)...")

    vertices_torch = torch.from_numpy(processed_mesh.vertices).float()
    faces_torch = torch.from_numpy(processed_mesh.faces).int()

    # o_voxel expects coords as [L, 3] (x,y,z) — strip batch/extra dims from SparseTensor
    voxel_coords = pbr_voxel.coords
    if voxel_coords.shape[1] > 3:
        voxel_coords = voxel_coords[:, -3:]  # keep last 3 cols (x, y, z)

    glb_data = o_voxel.postprocess.to_glb(
        vertices=vertices_torch,
        faces=faces_torch,
        attr_volume=pbr_voxel.feats,
        coords=voxel_coords,
        attr_layout=pbr_layout,
        grid_size=1024,
        aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
        decimation_target=min(len(processed_mesh.faces), 200000),
        texture_size=texture_size,
        remesh=True,
        remesh_band=1,
        remesh_project=0,
        verbose=True,
    )

    del pbr_voxel
    gc.collect()
    torch.cuda.empty_cache()

    report(0.92, "Exporting textured GLB...")
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

    # to_glb returns a trimesh Scene or bytes — handle both
    if isinstance(glb_data, bytes):
        with open(output_path, "wb") as f:
            f.write(glb_data)
    elif hasattr(glb_data, 'export'):
        glb_data.export(output_path, file_type="glb")
    else:
        with open(output_path, "wb") as f:
            f.write(glb_data)

    report(1.0, "Textured GLB saved.")
    return output_path
