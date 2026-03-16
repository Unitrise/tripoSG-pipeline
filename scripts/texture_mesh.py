"""
Texture Mesh Pipeline: Mesh + Reference Image -> MV-Adapter 6-view -> UV Texture -> Textured GLB

This module takes a geometry-only mesh (from TripoSG) and a reference image,
generates 6 geometry-consistent multi-view images using MV-Adapter (SDXL),
backprojects those views onto a UV-unwrapped mesh, and exports a textured GLB.

Usage:
    python -m scripts.texture_mesh --mesh ./output/mesh.glb --image ./output/reference.png --output ./output/textured.glb
"""

import argparse
import os
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Callable, Optional

import numpy as np
import torch

# Disable flash/mem-efficient attention backends that can cause
# "cudaErrorInvalidConfiguration" on certain GPU architectures.
torch.backends.cuda.enable_flash_sdp(False)
torch.backends.cuda.enable_mem_efficient_sdp(False)

from PIL import Image

# Ensure project root is on path
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


def preprocess_reference_image(
    image: Image.Image, height: int = 768, width: int = 768
) -> Image.Image:
    """Preprocess reference image for MV-Adapter.

    For RGBA images: crop to bounding box, center, resize to 90% fill, pad with gray.
    For RGB images: resize to target dimensions.
    """
    image_array = np.array(image)

    if image_array.ndim == 3 and image_array.shape[-1] == 4:
        # RGBA: center and pad with neutral gray background
        alpha = image_array[..., 3] > 0
        if not alpha.any():
            return image.convert("RGB").resize((width, height), Image.LANCZOS)

        H, W = alpha.shape
        y, x = np.where(alpha)
        y0, y1 = max(y.min() - 1, 0), min(y.max() + 1, H)
        x0, x1 = max(x.min() - 1, 0), min(x.max() + 1, W)
        image_center = image_array[y0:y1, x0:x1]

        cH, cW, _ = image_center.shape
        if cH > cW:
            new_W = int(cW * (height * 0.9) / cH)
            new_H = int(height * 0.9)
        else:
            new_H = int(cH * (width * 0.9) / cW)
            new_W = int(width * 0.9)
        image_center = np.array(Image.fromarray(image_center).resize((new_W, new_H)))

        start_h = (height - new_H) // 2
        start_w = (width - new_W) // 2
        padded = np.zeros((height, width, 4), dtype=np.uint8)
        padded[start_h : start_h + new_H, start_w : start_w + new_W] = image_center
        padded = padded.astype(np.float32) / 255.0
        rgb = padded[:, :, :3] * padded[:, :, 3:4] + (1 - padded[:, :, 3:4]) * 0.5
        return Image.fromarray((rgb * 255).clip(0, 255).astype(np.uint8))
    else:
        # RGB: just resize
        img = image.convert("RGB") if image.mode != "RGB" else image
        if img.size != (width, height):
            img = img.resize((width, height), Image.LANCZOS)
        return img


@torch.no_grad()
def texture_mesh(
    mesh_path: str,
    reference_image: Image.Image,
    output_path: str,
    seed: int = 42,
    callback_on_progress: Optional[Callable] = None,
) -> str:
    """Apply texture to a geometry-only mesh using MV-Adapter multi-view generation.

    Pipeline:
      1. UV-unwrap the mesh (decimation + UVAtlas)
      2. Render position + normal control images from 6 orthogonal views
      3. Generate 6 multi-view images with MV-Adapter (SDXL + geometry conditioning)
      4. Backproject multi-view images to UV texture
      5. Inpaint uncovered UV regions
      6. Export textured GLB

    Args:
        mesh_path:  Path to input geometry-only GLB
        reference_image:  Reference image to guide texturing (RGB or RGBA)
        output_path:  Path for output textured GLB
        seed:  Random seed for multi-view generation
        callback_on_progress:  Optional callback(progress: float, message: str)

    Returns:
        Path to the output textured GLB
    """
    from diffusers import AutoencoderKL
    from mvadapter.models.attention_processor import (
        DecoupledMVRowColSelfAttnProcessor2_0,
    )
    from mvadapter.pipelines.pipeline_mvadapter_i2mv_sdxl import (
        MVAdapterI2MVSDXLPipeline,
    )
    from mvadapter.schedulers.scheduling_shift_snr import ShiftSNRScheduler
    from mvadapter.utils import image_to_tensor, tensor_to_image
    from mvadapter.utils.mesh_utils import (
        NVDiffRastContextWrapper,
        get_orthogonal_camera,
        load_mesh,
        render,
    )
    from mvadapter.utils.mesh_utils.mesh import replace_mesh_texture_and_save
    from mvadapter.utils.mesh_utils.mesh_process import process_raw
    from mvadapter.utils.mesh_utils.projection import CameraProjection

    device = "cuda"
    dtype = torch.float16
    num_views = 6
    mv_size = 768
    uv_size = 4096

    def report(progress: float, message: str):
        print(f"    [Texture] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    report(0.0, "Preparing mesh (UV unwrap + preprocessing)...")

    tmpdir = tempfile.mkdtemp(prefix="triposg_texture_")
    uv_mesh_path = os.path.join(tmpdir, "mesh_uv.glb")

    try:
        # ------------------------------------------------------------------ #
        # Step 1: UV-unwrap the mesh                                          #
        # ------------------------------------------------------------------ #
        process_raw(mesh_path, uv_mesh_path, preprocess=True)
        report(0.05, "Mesh UV-unwrapped.")

        # ------------------------------------------------------------------ #
        # Step 2: Render control images (position + normal) from 6 views      #
        # ------------------------------------------------------------------ #
        report(0.08, "Rendering control images from 6 views...")

        # Camera setup: 4 cardinal + top + bottom, orthographic
        cameras = get_orthogonal_camera(
            elevation_deg=[0, 0, 0, 0, 89.99, -89.99],
            distance=[1.8] * num_views,
            left=-0.55,
            right=0.55,
            bottom=-0.55,
            top=0.55,
            azimuth_deg=[x - 90 for x in [0, 90, 180, 270, 180, 180]],
            device=device,
        )

        ctx = NVDiffRastContextWrapper(device=device)
        mesh = load_mesh(
            uv_mesh_path, rescale=True, default_uv_size=uv_size, device=device
        )

        render_out = render(
            ctx,
            mesh,
            cameras,
            height=mv_size,
            width=mv_size,
            render_attr=False,
            normal_background=0.0,
        )

        # 6-channel control tensor per view: [pos_rgb | normal_rgb]
        control_images = (
            torch.cat(
                [
                    (render_out.pos + 0.5).clamp(0, 1),
                    (render_out.normal / 2 + 0.5).clamp(0, 1),
                ],
                dim=-1,
            )
            .permute(0, 3, 1, 2)
            .to(device)
        )

        del ctx, render_out, mesh
        import gc; gc.collect()
        torch.cuda.empty_cache()
        report(0.10, "Control images rendered.")

        # ------------------------------------------------------------------ #
        # Step 3: Generate 6 multi-view images with MV-Adapter               #
        # ------------------------------------------------------------------ #
        report(0.12, "Loading MV-Adapter pipeline...")

        pipe = MVAdapterI2MVSDXLPipeline.from_pretrained(
            "stabilityai/stable-diffusion-xl-base-1.0",
            torch_dtype=dtype,
            vae=AutoencoderKL.from_pretrained(
                "madebyollin/sdxl-vae-fp16-fix", torch_dtype=dtype
            ),
        )
        pipe.scheduler = ShiftSNRScheduler.from_scheduler(
            pipe.scheduler,
            shift_mode="interpolated",
            shift_scale=8.0,
        )
        pipe.init_custom_adapter(
            num_views=num_views,
            self_attn_processor=DecoupledMVRowColSelfAttnProcessor2_0,
        )
        pipe.load_custom_adapter(
            "huanngzh/mv-adapter",
            weight_name="mvadapter_ig2mv_sdxl.safetensors",
        )
        pipe.to(device=device, dtype=dtype)
        pipe.cond_encoder.to(device=device, dtype=dtype)
        pipe.enable_vae_slicing()

        ref_img = preprocess_reference_image(reference_image, mv_size, mv_size)

        report(0.20, "Generating multi-view images...")

        generator = (
            torch.Generator(device=device).manual_seed(seed) if seed >= 0 else None
        )

        mv_images = pipe(
            "high quality",
            height=mv_size,
            width=mv_size,
            num_inference_steps=50,
            guidance_scale=3.0,
            num_images_per_prompt=num_views,
            control_image=control_images,
            control_conditioning_scale=1.0,
            reference_image=ref_img,
            reference_conditioning_scale=1.0,
            negative_prompt="watermark, ugly, deformed, noisy, blurry, low contrast",
            generator=generator,
        ).images

        report(0.60, "Multi-view images generated.")

        # Save multi-view debug image next to output
        try:
            from mvadapter.utils import make_image_grid

            mv_debug_path = os.path.splitext(output_path)[0] + "_multiview.png"
            make_image_grid(mv_images, rows=1).save(mv_debug_path)
            print(f"    Multi-view debug image saved to {mv_debug_path}")
        except Exception:
            pass

        # Free MV-Adapter from GPU
        del pipe, control_images
        import gc; gc.collect()
        torch.cuda.empty_cache()

        # ------------------------------------------------------------------ #
        # Step 4: Backproject multi-view images to UV texture                 #
        # ------------------------------------------------------------------ #
        report(0.65, "Projecting textures to UV map...")

        mesh_for_proj = load_mesh(
            uv_mesh_path,
            rescale=True,
            default_uv_size=uv_size,
            device=device,
        )

        cam_proj = CameraProjection(
            pb_backend="torch-native",
            bg_remover=None,
            device=device,
        )

        mv_images_tensor = image_to_tensor(mv_images, device=device)

        result = cam_proj(
            mv_images_tensor,
            mesh_for_proj,
            cameras,
            from_scratch=True,
            poisson_blending=False,
            depth_grad_dilation=5,
            depth_grad_threshold=0.1,
            uv_exp_blend_alpha=3,
            uv_exp_blend_view_weight=torch.ones(num_views, device=device),
            aoi_cos_valid_threshold=0.2,
            uv_size=uv_size,
            return_dict=True,
        )

        uv_texture = result.uv_proj  # [uv_size, uv_size, 3]
        uv_mask = result.uv_proj_mask  # [uv_size, uv_size]

        report(0.85, "Inpainting UV holes...")

        # ------------------------------------------------------------------ #
        # Step 5: Inpaint uncovered UV regions (nearest-neighbor fill)        #
        # ------------------------------------------------------------------ #
        if not uv_mask.all():
            from scipy.ndimage import distance_transform_edt

            hole_mask = (~uv_mask).cpu().numpy()
            if hole_mask.any():
                _, indices = distance_transform_edt(
                    hole_mask, return_distances=True, return_indices=True
                )
                uv_np = uv_texture.cpu().numpy()
                uv_np[hole_mask] = uv_np[indices[0][hole_mask], indices[1][hole_mask]]
                uv_texture = torch.from_numpy(uv_np).to(device)

        report(0.90, "Exporting textured GLB...")

        # ------------------------------------------------------------------ #
        # Step 6: Export textured GLB                                         #
        # ------------------------------------------------------------------ #
        os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

        replace_mesh_texture_and_save(
            uv_mesh_path,
            output_path,
            texture=tensor_to_image(uv_texture),
            backend="gltflib",
        )

        del mesh_for_proj, cam_proj, uv_texture, uv_mask, result
        import gc; gc.collect()
        torch.cuda.empty_cache()

        report(1.0, "Textured GLB saved.")
        return output_path

    finally:
        try:
            shutil.rmtree(tmpdir, ignore_errors=True)
        except Exception:
            pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Apply texture to a 3D mesh")
    parser.add_argument(
        "--mesh",
        type=str,
        required=True,
        help="Path to input geometry-only GLB mesh",
    )
    parser.add_argument(
        "--image",
        type=str,
        required=True,
        help="Path to reference image (RGB or RGBA)",
    )
    parser.add_argument(
        "--output",
        type=str,
        default="./output/textured.glb",
        help="Output textured GLB path",
    )
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    args = parser.parse_args()

    reference_image = Image.open(args.image)
    texture_mesh(
        mesh_path=args.mesh,
        reference_image=reference_image,
        output_path=args.output,
        seed=args.seed,
    )
