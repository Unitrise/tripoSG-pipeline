"""
Hunyuan3D 2.0 Generation Pipeline (separate from TripoSG)

Image-to-3D using Hunyuan3D-2 shape generation.
Texturing uses TRELLIS.2 (Microsoft) for high-quality PBR output.

Usage:
    python -m scripts.hunyuan3d_gen --image ./input.png --output ./output/hunyuan.glb
    python -m scripts.hunyuan3d_gen --image ./input.png --output ./output/hunyuan.glb --texture
"""

import argparse
import os
import sys
from pathlib import Path
from typing import Callable, Optional

import torch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))
# TRELLIS.2 is cloned alongside the project
sys.path.insert(0, str(PROJECT_ROOT / "TRELLIS.2"))

HUNYUAN_MODEL_ID = "tencent/Hunyuan3D-2"
TRELLIS_MODEL_ID = "microsoft/TRELLIS.2-4B"

# Save GPU memory with expandable CUDA segments
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")


def generate_mesh(
    image_path: str,
    output_path: str,
    enable_texture: bool = False,
    seed: int = 42,
    octree_depth: int = 9,
    num_inference_steps: int = 30,
    guidance_scale: float = 5.5,
    texture_size: int = 4096,
    callback_on_progress: Optional[Callable] = None,
) -> str:
    """Generate a 3D mesh from an image using Hunyuan3D-2.

    Args:
        image_path:  Path to input image (RGB or RGBA)
        output_path: Path for output GLB
        enable_texture: If True, texture with TRELLIS.2
        seed:        Random seed
        octree_depth: Mesh resolution (7=coarse, 9=fine)
        num_inference_steps: Diffusion steps
        guidance_scale: Classifier-free guidance scale
        texture_size: UV texture resolution (2048 or 4096)
        callback_on_progress: Optional(progress: float, message: str)

    Returns:
        Path to the output GLB
    """
    from PIL import Image
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if torch.cuda.is_available() else torch.float32

    def report(progress: float, message: str):
        print(f"    [Hunyuan3D] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    report(0.0, "Loading image...")
    image = Image.open(image_path).convert("RGBA")

    # Remove background
    try:
        from hy3dgen.rembg import BackgroundRemover
        rembg = BackgroundRemover()
        image = rembg(image)
        report(0.05, "Background removed.")
    except Exception as e:
        report(0.05, f"Background removal skipped ({e})")

    # ── Shape generation ─────────────────────────────────────────────────
    report(0.10, "Loading Hunyuan3D shape generator...")
    shape_pipeline = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
        HUNYUAN_MODEL_ID,
        device=device,
        dtype=dtype,
    )

    octree_res = {7: 256, 8: 384, 9: 512, 10: 768}.get(octree_depth, 512)
    report(0.20, f"Generating 3D shape (steps={num_inference_steps}, octree_res={octree_res})...")

    generator = torch.Generator(device=device).manual_seed(seed)
    result = shape_pipeline(
        image=image,
        num_inference_steps=num_inference_steps,
        guidance_scale=guidance_scale,
        octree_resolution=octree_res,
        generator=generator,
    )
    mesh = result[0]
    report(0.60, "Shape generated.")

    # Free shape pipeline
    del shape_pipeline
    torch.cuda.empty_cache()

    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

    if not enable_texture:
        report(0.90, "Exporting GLB (geometry only)...")
        mesh.export(output_path)
        report(1.0, "GLB saved.")
        return output_path

    # ── Texture with TRELLIS.2 ───────────────────────────────────────────
    report(0.65, "Loading TRELLIS.2 texturing pipeline...")
    from trellis2.pipelines import Trellis2TexturingPipeline

    tex_pipeline = Trellis2TexturingPipeline.from_pretrained(
        TRELLIS_MODEL_ID,
        config_file="texturing_pipeline.json",
    )
    tex_pipeline.cuda()

    report(0.70, f"Texturing mesh with TRELLIS.2 ({texture_size}px)...")
    ref_image = Image.open(image_path).convert("RGBA")
    textured_mesh = tex_pipeline.run(
        mesh,
        ref_image,
        seed=seed,
        texture_size=texture_size,
    )

    del tex_pipeline
    torch.cuda.empty_cache()

    report(0.95, "Exporting textured GLB...")
    textured_mesh.export(output_path)

    report(1.0, "Textured GLB saved.")
    return output_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Hunyuan3D 2.0 + TRELLIS.2 texturing")
    parser.add_argument("--image", required=True, help="Input image path")
    parser.add_argument("--output", default="./output/hunyuan3d.glb", help="Output GLB path")
    parser.add_argument("--texture", action="store_true", help="Enable TRELLIS.2 texturing")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--octree-depth", type=int, default=9)
    parser.add_argument("--steps", type=int, default=30)
    parser.add_argument("--guidance", type=float, default=5.5)
    parser.add_argument("--texture-size", type=int, default=4096, choices=[2048, 4096])
    args = parser.parse_args()

    generate_mesh(
        image_path=args.image,
        output_path=args.output,
        enable_texture=args.texture,
        seed=args.seed,
        octree_depth=args.octree_depth,
        num_inference_steps=args.steps,
        guidance_scale=args.guidance,
        texture_size=args.texture_size,
    )
