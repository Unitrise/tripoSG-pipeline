"""
Text-to-3D Pipeline: Text → SDXL Image → TripoSG → GLB

Usage:
    python -m scripts.text_to_3d --prompt "a cute robot toy" --output-path ./output.glb

This script generates a 3D GLB model from a text description by:
1. Generating a reference image using Stable Diffusion XL
2. Converting that image to a 3D mesh using TripoSG
3. Exporting the mesh as a GLB file
"""

import argparse
import math
import os
import sys
from pathlib import Path

import cv2
import numpy as np
import torch

# Disable flash/mem-efficient attention backends that can cause
# "cudaErrorInvalidConfiguration" on certain GPU architectures.
# Falls back to the math-based SDP implementation which is universally compatible.
torch.backends.cuda.enable_flash_sdp(False)
torch.backends.cuda.enable_mem_efficient_sdp(False)

from diffusers import (
    AutoencoderKL,
    ControlNetModel,
    EulerAncestralDiscreteScheduler,
    StableDiffusionXLControlNetPipeline,
    StableDiffusionXLPipeline,
)
from huggingface_hub import snapshot_download
from PIL import Image

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from triposg.pipelines.pipeline_triposg import TripoSGPipeline
from image_process import prepare_image
from briarmbg import BriaRMBG

import pymeshlab
import trimesh


def mesh_to_pymesh(vertices, faces):
    mesh = pymeshlab.Mesh(vertex_matrix=vertices, face_matrix=faces)
    ms = pymeshlab.MeshSet()
    ms.add_mesh(mesh)
    return ms


def pymesh_to_trimesh(mesh):
    verts = mesh.vertex_matrix()
    faces = mesh.face_matrix()
    return trimesh.Trimesh(vertices=verts, faces=faces)


def simplify_mesh(mesh: trimesh.Trimesh, n_faces):
    if mesh.faces.shape[0] > n_faces:
        ms = mesh_to_pymesh(mesh.vertices, mesh.faces)
        ms.meshing_merge_close_vertices()
        ms.meshing_decimation_quadric_edge_collapse(targetfacenum=n_faces)
        return pymesh_to_trimesh(ms.current_mesh())
    return mesh


def generate_tpose_skeleton(width: int = 1024, height: int = 1024) -> Image.Image:
    """Generate a T-pose OpenPose skeleton image for ControlNet conditioning.

    Draws an 18-keypoint COCO-format skeleton on a black canvas using the
    standard OpenPose color scheme and drawing technique (cv2.ellipse2Poly).
    The skeleton depicts a front-facing humanoid in T-pose with arms extended
    horizontally — optimized for Mixamo auto-rigging.

    Args:
        width: Canvas width in pixels.
        height: Canvas height in pixels.

    Returns:
        PIL Image of the colored skeleton on a black background.
    """
    canvas = np.zeros((height, width, 3), dtype=np.uint8)

    # 18 COCO keypoints as (x_normalized, y_normalized)
    # T-pose: arms perfectly horizontal, legs straight, centered
    kp_norm = [
        (0.50, 0.10),  # 0:  Nose
        (0.50, 0.17),  # 1:  Neck
        (0.38, 0.17),  # 2:  Right Shoulder
        (0.22, 0.17),  # 3:  Right Elbow
        (0.08, 0.17),  # 4:  Right Wrist
        (0.62, 0.17),  # 5:  Left Shoulder
        (0.78, 0.17),  # 6:  Left Elbow
        (0.92, 0.17),  # 7:  Left Wrist
        (0.44, 0.50),  # 8:  Right Hip
        (0.44, 0.72),  # 9:  Right Knee
        (0.44, 0.92),  # 10: Right Ankle
        (0.56, 0.50),  # 11: Left Hip
        (0.56, 0.72),  # 12: Left Knee
        (0.56, 0.92),  # 13: Left Ankle
        (0.47, 0.08),  # 14: Right Eye
        (0.53, 0.08),  # 15: Left Eye
        (0.43, 0.09),  # 16: Right Ear
        (0.57, 0.09),  # 17: Left Ear
    ]

    # Convert to pixel coordinates
    kps = [(int(x * width), int(y * height)) for x, y in kp_norm]

    # Limb connections — 1-indexed pairs matching the OpenPose COCO standard.
    # Each entry [a, b] means keypoints[a-1] to keypoints[b-1].
    limb_seq = [
        [2, 3], [2, 6], [3, 4], [4, 5],
        [6, 7], [7, 8], [2, 9], [9, 10],
        [10, 11], [2, 12], [12, 13], [13, 14],
        [2, 1], [1, 15], [15, 17], [1, 16],
        [16, 18],
    ]

    # Standard OpenPose rainbow color palette (18 colors)
    colors = [
        [255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0],
        [170, 255, 0], [85, 255, 0], [0, 255, 0], [0, 255, 85],
        [0, 255, 170], [0, 255, 255], [0, 170, 255], [0, 85, 255],
        [0, 0, 255], [85, 0, 255], [170, 0, 255], [255, 0, 255],
        [255, 0, 170], [255, 0, 85],
    ]

    # Adaptive stick width (base 4 at 512px, so 8 at 1024px)
    stickwidth = max(4, int(4 * (height / 512)))

    # Draw limbs as thick ellipse polygons (matching controlnet_aux technique)
    for idx, (k1_1idx, k2_1idx) in enumerate(limb_seq):
        x1, y1 = kps[k1_1idx - 1]
        x2, y2 = kps[k2_1idx - 1]
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        length = math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2)
        angle = math.degrees(math.atan2(y1 - y2, x1 - x2))
        polygon = cv2.ellipse2Poly(
            (int(mx), int(my)),
            (int(length / 2), stickwidth),
            int(angle), 0, 360, 1,
        )
        color = colors[idx % len(colors)]
        cv2.fillConvexPoly(canvas, polygon, [int(c * 0.6) for c in color])

    # Draw keypoint circles on top
    kp_radius = max(4, int(4 * (height / 512)))
    for i, (kp, color) in enumerate(zip(kps, colors)):
        cv2.circle(canvas, kp, kp_radius, color, thickness=-1)

    return Image.fromarray(canvas)


def generate_image_from_text(
    prompt: str,
    seed: int = 42,
    negative_prompt: str = None,
    asset_type: str = "character",
) -> Image.Image:
    """Generate a reference image from text using SDXL.

    Args:
        asset_type: "character" uses ControlNet OpenPose to enforce T-pose
                    (optimized for Mixamo rigging).
                    "object" uses plain SDXL for furniture/props/vehicles.
    """
    print(f"[1/3] Generating image from text prompt: '{prompt}' (asset_type={asset_type})")

    if asset_type == "character":
        # ── Character mode: ControlNet OpenPose T-pose ──────────────
        if negative_prompt is None:
            negative_prompt = (
                "blurry, low quality, distorted, deformed, ugly, bad anatomy, "
                "watermark, text, multiple objects, complex background, "
                "arms down, arms at sides, arms crossed, hands in pockets, "
                "sitting, crouching, kneeling, lying down, action pose, "
                "dynamic pose, twisted body, asymmetric pose"
            )

        # Generate a T-pose skeleton image to condition the ControlNet
        tpose_image = generate_tpose_skeleton(1024, 1024)

        # Load ControlNet OpenPose model for reliable T-pose enforcement
        controlnet = ControlNetModel.from_pretrained(
            "xinsir/controlnet-openpose-sdxl-1.0",
            torch_dtype=torch.float16,
        )
        vae = AutoencoderKL.from_pretrained(
            "madebyollin/sdxl-vae-fp16-fix",
            torch_dtype=torch.float16,
        )
        scheduler = EulerAncestralDiscreteScheduler.from_pretrained(
            "stabilityai/stable-diffusion-xl-base-1.0",
            subfolder="scheduler",
        )
        sdxl_pipe = StableDiffusionXLControlNetPipeline.from_pretrained(
            "stabilityai/stable-diffusion-xl-base-1.0",
            controlnet=controlnet,
            vae=vae,
            scheduler=scheduler,
            torch_dtype=torch.float16,
            variant="fp16",
            use_safetensors=True,
        )
        sdxl_pipe = sdxl_pipe.to("cuda")

        enhanced_prompt = (
            f"{prompt}, T-pose, arms straight out to the sides, "
            "standing upright, facing forward, full body visible, head to toe, "
            "single character, centered, white background, "
            "studio lighting, high quality, 3d model reference, "
            "front view, clean, sharp details, symmetrical"
        )

        generator = torch.Generator(device="cuda").manual_seed(seed)
        image = sdxl_pipe(
            prompt=enhanced_prompt,
            negative_prompt=negative_prompt,
            image=tpose_image,
            controlnet_conditioning_scale=1.0,
            num_inference_steps=30,
            guidance_scale=7.5,
            width=1024,
            height=1024,
            generator=generator,
        ).images[0]

        # Free SDXL + ControlNet from GPU memory before loading TripoSG
        del sdxl_pipe, controlnet, vae
        import gc; gc.collect()
        torch.cuda.empty_cache()

    else:
        # ── Object mode: plain SDXL (no ControlNet / no T-pose) ─────
        if negative_prompt is None:
            negative_prompt = (
                "blurry, low quality, distorted, deformed, ugly, "
                "watermark, text, multiple objects, complex background, "
                "person, human, animal, hand, face"
            )

        vae = AutoencoderKL.from_pretrained(
            "madebyollin/sdxl-vae-fp16-fix",
            torch_dtype=torch.float16,
        )
        scheduler = EulerAncestralDiscreteScheduler.from_pretrained(
            "stabilityai/stable-diffusion-xl-base-1.0",
            subfolder="scheduler",
        )
        sdxl_pipe = StableDiffusionXLPipeline.from_pretrained(
            "stabilityai/stable-diffusion-xl-base-1.0",
            vae=vae,
            scheduler=scheduler,
            torch_dtype=torch.float16,
            variant="fp16",
            use_safetensors=True,
        )
        sdxl_pipe = sdxl_pipe.to("cuda")

        enhanced_prompt = (
            f"{prompt}, single object, centered, white background, "
            "studio lighting, high quality, 3d model reference, "
            "product photography, clean, sharp details, "
            "front view, isometric, no people"
        )

        generator = torch.Generator(device="cuda").manual_seed(seed)
        image = sdxl_pipe(
            prompt=enhanced_prompt,
            negative_prompt=negative_prompt,
            num_inference_steps=30,
            guidance_scale=7.5,
            width=1024,
            height=1024,
            generator=generator,
        ).images[0]

        # Free SDXL from GPU memory before loading TripoSG
        del sdxl_pipe, vae
        import gc; gc.collect()
        torch.cuda.empty_cache()

    print("    Image generated successfully.")
    return image


@torch.no_grad()
def generate_3d_from_image(
    image: Image.Image,
    seed: int = 42,
    num_inference_steps: int = 50,
    guidance_scale: float = 7.0,
    faces: int = -1,
    octree_depth: int = 9,
    callback_on_step_end=None,
) -> trimesh.Trimesh:
    """Convert an image to a 3D mesh using TripoSG.

    Args:
        octree_depth: Controls mesh resolution (7=fast/low, 9=default, 10=high detail).
            Higher values produce more vertices but use more VRAM and time.
    """
    print("[2/3] Converting image to 3D mesh with TripoSG...")
    device = "cuda"
    dtype = torch.float16

    # Download pretrained weights if not already present
    triposg_weights_dir = "pretrained_weights/TripoSG"
    rmbg_weights_dir = "pretrained_weights/RMBG-1.4"
    snapshot_download(repo_id="VAST-AI/TripoSG", local_dir=triposg_weights_dir)
    snapshot_download(repo_id="briaai/RMBG-1.4", local_dir=rmbg_weights_dir)

    # Init background removal model
    rmbg_net = BriaRMBG.from_pretrained(rmbg_weights_dir).to(device)
    rmbg_net.eval()

    # Init TripoSG pipeline
    pipe: TripoSGPipeline = TripoSGPipeline.from_pretrained(triposg_weights_dir).to(device, dtype)

    # Save image to temp file since prepare_image expects a file path
    import tempfile
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        image.save(tmp.name)
        tmp_path = tmp.name

    # Prepare image (remove background)
    img_pil = prepare_image(tmp_path, bg_color=np.array([1.0, 1.0, 1.0]), rmbg_net=rmbg_net)
    os.unlink(tmp_path)

    # Run 3D generation (use_flash_decoder=False to avoid diso dependency)
    outputs = pipe(
        image=img_pil,
        generator=torch.Generator(device=device).manual_seed(seed),
        num_inference_steps=num_inference_steps,
        guidance_scale=guidance_scale,
        dense_octree_depth=min(max(octree_depth - 1, 6), 9),
        hierarchical_octree_depth=octree_depth,
        use_flash_decoder=False,
        callback_on_step_end=callback_on_step_end,
    ).samples[0]

    mesh = trimesh.Trimesh(outputs[0].astype(np.float32), np.ascontiguousarray(outputs[1]))

    if faces > 0:
        mesh = simplify_mesh(mesh, faces)

    # Free TripoSG from GPU memory
    del pipe, rmbg_net
    import gc; gc.collect()
    torch.cuda.empty_cache()

    print("    3D mesh generated successfully.")
    return mesh


def text_to_3d(
    prompt: str,
    output_path: str = "./output.glb",
    seed: int = 42,
    num_inference_steps: int = 50,
    guidance_scale: float = 7.0,
    faces: int = -1,
    save_image: bool = True,
    enable_texture: bool = False,
    asset_type: str = "character",
) -> None:
    """Full text-to-3D pipeline.

    When enable_texture=True, adds a texturing step using MV-Adapter after
    mesh generation. The geometry-only mesh is saved as *_geometry.glb and
    the final textured mesh is saved to output_path.
    """
    output_dir = os.path.dirname(output_path) or "."
    os.makedirs(output_dir, exist_ok=True)

    total_steps = 4 if enable_texture else 3

    # Step 1: Generate image from text
    image = generate_image_from_text(prompt, seed=seed, asset_type=asset_type)

    # Optionally save the intermediate image
    if save_image:
        image_path = os.path.splitext(output_path)[0] + "_reference.png"
        image.save(image_path)
        print(f"    Reference image saved to {image_path}")

    # Step 2: Generate 3D mesh from image
    mesh = generate_3d_from_image(
        image,
        seed=seed,
        num_inference_steps=num_inference_steps,
        guidance_scale=guidance_scale,
        faces=faces,
    )

    if enable_texture:
        # Save geometry-only mesh first
        geometry_path = os.path.splitext(output_path)[0] + "_geometry.glb"
        mesh.export(geometry_path)
        print(f"    Geometry-only mesh saved to {geometry_path}")

        # Step 3: Apply texture using MV-Adapter
        print(f"[3/{total_steps}] Applying texture with MV-Adapter...")
        from scripts.texture_mesh import texture_mesh

        texture_mesh(
            mesh_path=geometry_path,
            reference_image=image,
            output_path=output_path,
            seed=seed,
        )
        print(f"[{total_steps}/{total_steps}] Textured GLB saved to {output_path}")
    else:
        # Step 3: Export as GLB (geometry only)
        print(f"[3/{total_steps}] Exporting GLB file...")
        mesh.export(output_path)
        print(f"    GLB saved to {output_path}")

    print(f"\nDone! Generated 3D model with {len(mesh.faces)} faces.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Text to 3D GLB generation")
    parser.add_argument(
        "--prompt", type=str, required=True,
        help="Text description of the 3D model to generate"
    )
    parser.add_argument(
        "--output-path", type=str, default="./output/output.glb",
        help="Output GLB file path (default: ./output/output.glb)"
    )
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument(
        "--num-inference-steps", type=int, default=50,
        help="TripoSG inference steps (default: 50)"
    )
    parser.add_argument(
        "--guidance-scale", type=float, default=7.0,
        help="TripoSG guidance scale (default: 7.0)"
    )
    parser.add_argument(
        "--faces", type=int, default=-1,
        help="Target face count for mesh simplification (-1 = no simplification)"
    )
    parser.add_argument(
        "--no-save-image", action="store_true",
        help="Don't save the intermediate reference image"
    )
    parser.add_argument(
        "--no-texture", action="store_true",
        help="Skip texturing step (output geometry-only mesh)"
    )
    parser.add_argument(
        "--asset-type", type=str, default="character",
        choices=["character", "object"],
        help="'character' uses ControlNet T-pose for Mixamo rigging; 'object' uses plain SDXL for furniture/props/vehicles"
    )
    args = parser.parse_args()

    text_to_3d(
        prompt=args.prompt,
        output_path=args.output_path,
        seed=args.seed,
        num_inference_steps=args.num_inference_steps,
        guidance_scale=args.guidance_scale,
        faces=args.faces,
        save_image=not args.no_save_image,
        enable_texture=not args.no_texture,
        asset_type=args.asset_type,
    )
