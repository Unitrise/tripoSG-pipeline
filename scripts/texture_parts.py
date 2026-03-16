"""
Per-Part Texturing Pipeline

Two modes:
  1. transfer_texture: Take a textured GLB + segmented GLB, transfer the UV+texture
     from the textured mesh onto all segments via nearest-face UV projection.
  2. mvadapter: Join segments, generate reference image from prompt, run MV-Adapter.

Usage:
    python -m scripts.texture_parts \
        --segmented ./output/job_segmented.glb \
        --textured  ./output/job_textured.glb \
        --output    ./output/job_parts_textured.glb
"""

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Callable, Optional

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

# ---------------------------------------------------------------------------
# Blender join script (for MV-Adapter mode)
# ---------------------------------------------------------------------------

_BLENDER_JOIN_SCRIPT = """\
import bpy, sys

args = sys.argv[sys.argv.index("--") + 1:]
src_glb    = args[0]
joined_glb = args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src_glb)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    print("ERROR: no mesh objects found")
    sys.exit(1)

for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join()

bpy.ops.export_scene.gltf(
    filepath=joined_glb,
    export_format='GLB',
    export_apply=True,
    export_materials='NONE',
)
print(f"JOIN_DONE:{joined_glb}")
"""

# ---------------------------------------------------------------------------
# Blender helpers
# ---------------------------------------------------------------------------

BLENDER_PATHS = [
    r"C:\Program Files\Blender Foundation\Blender 5.0\blender.exe",
    r"C:\Program Files\Blender Foundation\Blender 4.3\blender.exe",
    r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe",
    r"C:\Program Files\Blender Foundation\Blender 4.1\blender.exe",
    "blender",
]


def _find_blender() -> str:
    for p in BLENDER_PATHS:
        if Path(p).exists() or p == "blender":
            try:
                subprocess.run([p, "--version"], capture_output=True, timeout=10)
                return p
            except Exception:
                continue
    raise RuntimeError("Blender not found. Install from blender.org and ensure it is in PATH.")


def _run_blender(script: str, args: list[str], timeout: int = 180) -> str:
    blender = _find_blender()
    with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=False, encoding="utf-8") as f:
        f.write(script)
        script_path = f.name
    try:
        result = subprocess.run(
            [blender, "--background", "--factory-startup", "--python", script_path, "--"] + args,
            capture_output=True, text=True, timeout=timeout,
        )
        return result.stdout + result.stderr
    finally:
        Path(script_path).unlink(missing_ok=True)


# ---------------------------------------------------------------------------
# Mode 1: Transfer texture from existing textured GLB onto segmented parts
#          Pure Python/trimesh — no Blender, fast (seconds not minutes)
# ---------------------------------------------------------------------------

def transfer_texture(
    textured_glb: str,
    segmented_glb: str,
    output_path: str,
    callback_on_progress: Optional[Callable] = None,
) -> str:
    """Transfer UV + texture from a textured GLB onto segmented parts.

    Strategy:
      - Load the textured GLB as a single merged mesh (has UVs + texture image)
      - Load the segmented GLB as a Scene (named submeshes, vertex colors)
      - For each segment submesh, find the matching faces in the textured mesh
        via KD-tree nearest-vertex lookup, then extract those faces with their
        UV coordinates from the textured mesh
      - Rebuild a trimesh Scene with the textured submeshes and export as GLB

    This runs entirely in Python — no Blender required, completes in seconds.
    """
    import numpy as np
    import trimesh
    from scipy.spatial import cKDTree

    def report(progress: float, message: str):
        print(f"    [TextureParts] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    report(0.05, "Loading textured GLB...")

    # Load textured mesh — merge all submeshes into one
    tex_loaded = trimesh.load(textured_glb, force="mesh", process=False)
    if isinstance(tex_loaded, trimesh.Scene):
        tex_mesh = tex_loaded.dump(concatenate=True)
    else:
        tex_mesh = tex_loaded

    if not hasattr(tex_mesh, "visual") or not isinstance(tex_mesh.visual, trimesh.visual.TextureVisuals):
        # Try to get texture from the scene's geometry
        tex_scene = trimesh.load(textured_glb, process=False)
        if isinstance(tex_scene, trimesh.Scene):
            geoms = list(tex_scene.geometry.values())
            textured_geoms = [g for g in geoms if isinstance(getattr(g, "visual", None), trimesh.visual.TextureVisuals)]
            if textured_geoms:
                tex_mesh = textured_geoms[0]
                if len(textured_geoms) > 1:
                    tex_mesh = trimesh.util.concatenate(textured_geoms)

    report(0.15, f"Textured mesh: {len(tex_mesh.vertices)} verts, {len(tex_mesh.faces)} faces")

    # Extract UV coordinates and texture image from the textured mesh
    visual = tex_mesh.visual
    if isinstance(visual, trimesh.visual.TextureVisuals):
        uv = np.array(visual.uv)  # [n_verts, 2]
        mat = visual.material
        # PBRMaterial stores the texture as baseColorTexture
        if hasattr(mat, "baseColorTexture") and mat.baseColorTexture is not None:
            texture_image = mat.baseColorTexture
        elif hasattr(mat, "image") and mat.image is not None:
            texture_image = mat.image
        else:
            texture_image = None
    else:
        # Fallback: no UV found
        report(0.15, "WARNING: no UV texture found in textured GLB, using vertex colors")
        uv = np.zeros((len(tex_mesh.vertices), 2), dtype=np.float32)
        texture_image = None

    report(0.20, "Loading segmented GLB...")

    # Load segmented scene — preserve named submeshes
    seg_scene = trimesh.load(segmented_glb, process=False)
    if isinstance(seg_scene, trimesh.Scene):
        parts = dict(seg_scene.geometry)
    else:
        parts = {"mesh": seg_scene}

    report(0.30, f"Segmented parts: {list(parts.keys())}")

    # Build KD-tree on textured mesh vertices for fast nearest-vertex lookup
    kd = cKDTree(tex_mesh.vertices)

    # Build output scene with textured submeshes
    out_scene = trimesh.Scene()

    for i, (name, part) in enumerate(parts.items()):
        report(0.35 + 0.5 * i / len(parts), f"Transferring UVs to '{name}'...")

        part_verts = part.vertices  # [m, 3]

        # Find nearest vertex in textured mesh for each part vertex
        _, idx = kd.query(part_verts, workers=-1)  # idx: [m]

        # Map: part vertex → UV from textured mesh
        part_uv = uv[idx]  # [m, 2]

        # Build a TextureVisuals for this part using the same material type as source
        if texture_image is not None:
            src_mat = tex_mesh.visual.material
            if hasattr(src_mat, "baseColorTexture"):
                # PBRMaterial — clone it with the part's UV
                material = trimesh.visual.material.PBRMaterial(
                    baseColorTexture=texture_image,
                    metallicFactor=getattr(src_mat, "metallicFactor", 0.0),
                    roughnessFactor=getattr(src_mat, "roughnessFactor", 1.0),
                )
            else:
                material = trimesh.visual.material.SimpleMaterial(image=texture_image)
            new_visual = trimesh.visual.TextureVisuals(uv=part_uv, material=material)
        else:
            new_visual = part.visual  # keep original vertex colors

        textured_part = trimesh.Trimesh(
            vertices=part.vertices,
            faces=part.faces,
            visual=new_visual,
            process=False,
        )
        out_scene.add_geometry(textured_part, node_name=name, geom_name=name)

    report(0.90, "Exporting textured parts GLB...")
    import os
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    out_scene.export(output_path, file_type="glb")

    report(1.0, "Texture transfer complete.")
    return output_path


# ---------------------------------------------------------------------------
# Mode 2: AI texturing via MV-Adapter (prompt → reference image → texture)
# ---------------------------------------------------------------------------

def _generate_reference_image(prompt: str, seed: int) -> "Image.Image":
    from PIL import Image as PILImage
    try:
        import torch
        from diffusers import StableDiffusionXLPipeline, AutoencoderKL

        dtype = torch.float16 if torch.cuda.is_available() else torch.float32
        device = "cuda" if torch.cuda.is_available() else "cpu"

        vae = AutoencoderKL.from_pretrained("madebyollin/sdxl-vae-fp16-fix", torch_dtype=dtype)
        pipe = StableDiffusionXLPipeline.from_pretrained(
            "stabilityai/stable-diffusion-xl-base-1.0",
            vae=vae, torch_dtype=dtype,
        ).to(device)
        pipe.set_progress_bar_config(disable=True)
        generator = torch.Generator(device=device).manual_seed(seed) if seed >= 0 else None
        img = pipe(prompt, height=768, width=768, num_inference_steps=30,
                   guidance_scale=7.5, generator=generator).images[0]
        del pipe
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        return img
    except Exception as e:
        print(f"[TextureParts] SDXL failed ({e}). Using color swatch.")
        return PILImage.new("RGB", (768, 768), color=(120, 140, 160))


def texture_parts(
    segmented_glb: str,
    prompt: str,
    output_path: str,
    seed: int = 42,
    callback_on_progress: Optional[Callable] = None,
) -> str:
    """AI texture segmented parts via MV-Adapter (join → SDXL ref → MV-Adapter)."""
    def report(progress: float, message: str):
        print(f"    [TextureParts] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    job_id = Path(output_path).stem.replace("_textured", "")

    with tempfile.TemporaryDirectory() as tmp_dir:
        joined_glb = str(Path(tmp_dir) / f"{job_id}_joined.glb")

        report(0.05, "Joining segmented parts (Blender)...")
        log = _run_blender(_BLENDER_JOIN_SCRIPT, [segmented_glb, joined_glb], timeout=180)
        if not Path(joined_glb).exists():
            raise RuntimeError(f"Blender join step failed:\n{log[-800:]}")
        report(0.20, "Parts joined.")

        report(0.30, f"Texturing with MV-Adapter: '{prompt[:60]}'...")
        from scripts.texture_mesh import texture_mesh
        reference_image = _generate_reference_image(prompt, seed)
        texture_mesh(mesh_path=joined_glb, reference_image=reference_image,
                     output_path=output_path, seed=seed)
        report(0.95, "Texture applied.")

    report(1.0, "Textured GLB saved.")
    return output_path


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Texture segmented mesh parts")
    parser.add_argument("--segmented", required=True, help="Segmented GLB path")
    parser.add_argument("--textured", default=None, help="Textured GLB to transfer from (preferred)")
    parser.add_argument("--prompt", default=None, help="Text prompt (MV-Adapter mode if no --textured)")
    parser.add_argument("--output", default="./output/textured_parts.glb", help="Output GLB path")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    if args.textured:
        transfer_texture(args.textured, args.segmented, args.output)
    elif args.prompt:
        texture_parts(args.segmented, args.prompt, args.output, args.seed)
    else:
        print("Error: provide --textured or --prompt")
        sys.exit(1)
