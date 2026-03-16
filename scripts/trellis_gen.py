"""
TRELLIS.2 Generation Pipeline (separate from TripoSG)

End-to-end image-to-3D with PBR textures using Microsoft TRELLIS.2-4B.
No gated models, MIT license, 4K texture output.

Usage:
    python -m scripts.trellis_gen --image ./input.png --output ./output/trellis.glb
"""

import argparse
import os
import sys
from pathlib import Path
from typing import Callable, Optional

import torch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))
sys.path.insert(0, str(PROJECT_ROOT / "TRELLIS.2"))

TRELLIS_MODEL_ID = "microsoft/TRELLIS.2-4B"
HUNYUAN_MODEL_ID = "tencent/Hunyuan3D-2"

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
os.environ.setdefault("ATTN_BACKEND", "sdpa")
os.environ.setdefault("SPARSE_ATTN_BACKEND", "sdpa")


def generate_mesh(
    image_path: str,
    output_path: str,
    seed: int = 42,
    texture_size: int = 2048,
    tpose: bool = False,
    shape_engine: str = "trellis",
    callback_on_progress: Optional[Callable] = None,
) -> str:
    """Generate a textured 3D mesh from an image.

    shape_engine: 'trellis' for TRELLIS.2 end-to-end, 'hunyuan' for Hunyuan3D shape + TRELLIS.2 texture.

    Args:
        image_path:   Path to input image (PNG/JPG/WEBP)
        output_path:  Path for output GLB
        seed:         Random seed
        texture_size: UV texture resolution (2048 or 4096)
        tpose:        If True, optimize for T-pose character generation
        callback_on_progress: Optional(progress: float, message: str)

    Returns:
        Path to the output GLB
    """
    import gc
    import random
    from PIL import Image

    # Seed 0 = randomize (matches official TRELLIS.2 app behavior)
    if seed == 0:
        seed = random.randint(1, 2**31 - 1)

    def report(progress: float, message: str):
        print(f"    [Gen] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    import numpy as np

    report(0.0, "Loading image...")
    image = Image.open(image_path).convert("RGBA")

    # Remove background using rembg (avoids gated briaai/RMBG-2.0)
    try:
        from rembg import remove
        report(0.03, "Removing background...")
        image = remove(image)
    except Exception as e:
        report(0.03, f"Background removal skipped ({e})")

    # Replicate TRELLIS.2's native preprocessing: crop, center, composite
    report(0.04, "Preprocessing image...")
    max_size = max(image.size)
    scale = min(1, 1024 / max_size)
    if scale < 1:
        image = image.resize((int(image.width * scale), int(image.height * scale)), Image.Resampling.LANCZOS)
    img_np = np.array(image)
    alpha = img_np[:, :, 3]
    bbox_coords = np.argwhere(alpha > 0.8 * 255)
    if len(bbox_coords) > 0:
        y0, x0 = bbox_coords.min(axis=0)
        y1, x1 = bbox_coords.max(axis=0)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        size = int(max(x1 - x0, y1 - y0))
        crop_box = (cx - size // 2, cy - size // 2, cx + size // 2, cy + size // 2)
        image = image.crop(crop_box)
    # Composite onto black (alpha premultiply) — matches TRELLIS.2's expected input
    img_np = np.array(image).astype(np.float32) / 255
    img_np = img_np[:, :, :3] * img_np[:, :, 3:4]
    image = Image.fromarray((img_np * 255).astype(np.uint8))

    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

    if shape_engine == "hunyuan":
        # ── Hunyuan3D shape → TRELLIS.2 texture ─────────────────────────
        report(0.05, "Loading Hunyuan3D shape generator...")
        from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

        device = "cuda" if torch.cuda.is_available() else "cpu"
        dtype = torch.float16 if torch.cuda.is_available() else torch.float32

        shape_pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
            HUNYUAN_MODEL_ID, device=device, dtype=dtype,
        )

        octree_res = 512 if tpose else 384
        report(0.15, f"Generating shape with Hunyuan3D (octree={octree_res})...")

        generator = torch.Generator(device=device).manual_seed(seed)
        trimesh_mesh = shape_pipe(
            image=image,
            num_inference_steps=30,
            guidance_scale=5.5,
            octree_resolution=octree_res,
            generator=generator,
        )[0]

        del shape_pipe
        gc.collect()
        torch.cuda.empty_cache()

        # Save geometry, then texture with TRELLIS.2
        import tempfile
        with tempfile.NamedTemporaryFile(suffix=".glb", delete=False) as tmp:
            tmp_path = tmp.name
        trimesh_mesh.export(tmp_path)

        report(0.55, "Loading TRELLIS.2 texturing pipeline...")
        from scripts.trellis_texture import texture_mesh_trellis
        texture_mesh_trellis(
            mesh_path=tmp_path,
            reference_image=image,
            output_path=output_path,
            seed=seed,
            texture_size=texture_size,
            callback_on_progress=lambda p, m: report(0.55 + p * 0.44, m),
        )
        Path(tmp_path).unlink(missing_ok=True)

    else:
        # ── TRELLIS.2 end-to-end ────────────────────────────────────────
        import o_voxel
        from trellis2.pipelines import Trellis2ImageTo3DPipeline

        report(0.05, "Loading TRELLIS.2 pipeline...")
        pipeline = Trellis2ImageTo3DPipeline.from_pretrained(TRELLIS_MODEL_ID)
        pipeline.cuda()

        mode_label = "T-pose character" if tpose else "3D mesh"
        report(0.15, f"Generating {mode_label} with PBR textures...")

        # Optimal sampler params based on official app defaults + community tuning
        run_kwargs = dict(
            seed=seed,
            preprocess_image=False,
            pipeline_type="1024_cascade",
            sparse_structure_sampler_params={
                "steps": 20,
                "cfg_strength": 8.5,
            },
            shape_slat_sampler_params={
                "steps": 20,
                "cfg_strength": 7.5,
            },
            tex_slat_sampler_params={
                "steps": 20,
                "cfg_strength": 3.0,
            },
        )
        if tpose:
            # Higher guidance + more tokens for limb fidelity
            run_kwargs["sparse_structure_sampler_params"]["cfg_strength"] = 9.0
            run_kwargs["shape_slat_sampler_params"]["cfg_strength"] = 8.5
            run_kwargs["max_num_tokens"] = 65536

        mesh = pipeline.run(image, **run_kwargs)[0]

        report(0.75, "Post-processing mesh...")
        mesh.simplify(1000000)  # cap at 1M faces for faster postprocess

        del pipeline
        gc.collect()
        torch.cuda.empty_cache()

        report(0.80, f"Exporting GLB ({texture_size}px textures, this may take a minute)...")
        glb = o_voxel.postprocess.to_glb(
            vertices=mesh.vertices,
            faces=mesh.faces,
            attr_volume=mesh.attrs,
            coords=mesh.coords,
            attr_layout=mesh.layout,
            voxel_size=mesh.voxel_size,
            aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
            decimation_target=300000,
            texture_size=texture_size,
            remesh=True,
            remesh_band=1,
            remesh_project=0,
            verbose=True,
        )
        report(0.95, "Saving GLB...")
        glb.export(output_path)

        del mesh, glb
        gc.collect()
        torch.cuda.empty_cache()

    report(1.0, "GLB saved.")
    return output_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="TRELLIS.2 - Image to textured 3D")
    parser.add_argument("--image", required=True, help="Input image path")
    parser.add_argument("--output", default="./output/trellis.glb", help="Output GLB path")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--texture-size", type=int, default=4096, choices=[2048, 4096])
    parser.add_argument("--tpose", action="store_true", help="Optimize for T-pose character")
    parser.add_argument("--shape-engine", default="trellis", choices=["trellis", "hunyuan"])
    args = parser.parse_args()

    generate_mesh(
        image_path=args.image,
        output_path=args.output,
        seed=args.seed,
        texture_size=args.texture_size,
        tpose=args.tpose,
        shape_engine=args.shape_engine,
    )
