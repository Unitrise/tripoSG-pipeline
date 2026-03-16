import asyncio
import os
import sys
from pathlib import Path

from PIL import Image

from api.models.schemas import JobStage
from api.services.job_manager import JobManager

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))
sys.path.insert(0, str(PROJECT_ROOT / "scripts"))


class PipelineService:
    def __init__(self, job_manager: JobManager):
        self._lock = asyncio.Lock()
        self._job_manager = job_manager

    async def run_generation(
        self,
        job_id: str,
        prompt: str,
        seed: int,
        num_inference_steps: int,
        guidance_scale: float,
        faces: int,
        enable_texture: bool = True,
        octree_depth: int = 9,
        asset_type: str = "character",
        texture_engine: str = "trellis",
    ):
        async with self._lock:
            try:
                await asyncio.to_thread(
                    self._run_sync,
                    job_id,
                    prompt,
                    seed,
                    num_inference_steps,
                    guidance_scale,
                    faces,
                    enable_texture,
                    octree_depth,
                    asset_type,
                    texture_engine,
                )
            except Exception as e:
                import traceback

                traceback.print_exc()
                self._job_manager.update_job(
                    job_id, stage=JobStage.FAILED, message=str(e)
                )

    def _run_sync(
        self,
        job_id: str,
        prompt: str,
        seed: int,
        num_inference_steps: int,
        guidance_scale: float,
        faces: int,
        enable_texture: bool = True,
        octree_depth: int = 9,
        asset_type: str = "character",
        texture_engine: str = "trellis",
    ):
        # Import here so GPU modules only load when needed
        from scripts.text_to_3d import generate_image_from_text, generate_3d_from_image

        output_dir = PROJECT_ROOT / "output"
        output_dir.mkdir(exist_ok=True)
        glb_path = output_dir / f"{job_id}.glb"
        image_path = output_dir / f"{job_id}_reference.png"

        # Progress ranges depend on whether texture is enabled:
        #   With texture:    image=0-10%, 3d=10-55%, texture=55-90%, export=90-100%
        #   Without texture: image=0-10%, 3d=10-90%, export=90-100%

        # Phase 1: Generate image with SDXL
        self._job_manager.update_job(
            job_id,
            stage=JobStage.GENERATING_IMAGE,
            progress=0.05,
            message=f"Generating reference image with SDXL ({asset_type} mode)...",
        )

        image = generate_image_from_text(prompt, seed=seed, asset_type=asset_type)
        image.save(str(image_path))

        self._job_manager.update_job(
            job_id,
            progress=0.10,
            reference_image_url=f"/output/{job_id}_reference.png",
            message="Reference image generated. Loading TripoSG...",
        )

        # Phase 2: Generate 3D mesh
        self._job_manager.update_job(
            job_id,
            stage=JobStage.GENERATING_3D,
            progress=0.10,
            message="Starting 3D generation...",
        )

        # Scale 3D generation progress based on texture mode
        progress_3d_start = 0.10
        progress_3d_end = 0.55 if enable_texture else 0.90

        def on_step(pipe, step_idx, timestep, callback_kwargs):
            frac = (step_idx + 1) / num_inference_steps
            overall = progress_3d_start + frac * (progress_3d_end - progress_3d_start)
            self._job_manager.update_job(
                job_id,
                progress=round(overall, 3),
                step=step_idx + 1,
                total_steps=num_inference_steps,
                message=f"Denoising step {step_idx + 1}/{num_inference_steps}",
            )
            return callback_kwargs

        mesh = generate_3d_from_image(
            image,
            seed=seed,
            num_inference_steps=num_inference_steps,
            guidance_scale=guidance_scale,
            faces=faces,
            octree_depth=octree_depth,
            callback_on_step_end=on_step,
        )

        # Free TripoSG + SDXL from GPU before texturing
        import gc, torch
        gc.collect()
        torch.cuda.empty_cache()

        if enable_texture:
            # Save geometry-only mesh
            geometry_path = output_dir / f"{job_id}_geometry.glb"
            mesh.export(str(geometry_path))

            engine_label = "TRELLIS.2" if texture_engine == "trellis" else "MV-Adapter"
            self._job_manager.update_job(
                job_id,
                stage=JobStage.TEXTURING,
                progress=0.55,
                step=None,
                total_steps=None,
                message=f"Freeing GPU, loading {engine_label} texturing...",
            )

            def on_texture_progress(progress: float, message: str):
                overall = 0.55 + progress * 0.35
                self._job_manager.update_job(
                    job_id,
                    progress=round(overall, 3),
                    message=message,
                )

            if texture_engine == "trellis":
                from scripts.trellis_texture import texture_mesh_trellis
                texture_mesh_trellis(
                    mesh_path=str(geometry_path),
                    reference_image=image,
                    output_path=str(glb_path),
                    seed=seed,
                    callback_on_progress=on_texture_progress,
                )
            else:
                from scripts.texture_mesh import texture_mesh
                texture_mesh(
                    mesh_path=str(geometry_path),
                    reference_image=image,
                    output_path=str(glb_path),
                    seed=seed,
                    callback_on_progress=on_texture_progress,
                )
        else:
            self._job_manager.update_job(
                job_id,
                stage=JobStage.EXPORTING,
                progress=0.92,
                message="Exporting GLB file...",
            )
            mesh.export(str(glb_path))

        self._job_manager.update_job(
            job_id,
            stage=JobStage.COMPLETED,
            progress=1.0,
            glb_url=f"/output/{job_id}.glb",
            message=f"Done! (textured with {engine_label})" if enable_texture else "Done!",
        )

    async def run_generation_from_image(
        self,
        job_id: str,
        image: Image.Image,
        seed: int,
        num_inference_steps: int,
        guidance_scale: float,
        faces: int,
        enable_texture: bool = True,
        octree_depth: int = 9,
        texture_engine: str = "trellis",
    ):
        async with self._lock:
            try:
                await asyncio.to_thread(
                    self._run_from_image_sync,
                    job_id,
                    image,
                    seed,
                    num_inference_steps,
                    guidance_scale,
                    faces,
                    enable_texture,
                    octree_depth,
                    texture_engine,
                )
            except Exception as e:
                import traceback

                traceback.print_exc()
                self._job_manager.update_job(
                    job_id, stage=JobStage.FAILED, message=str(e)
                )

    def _run_from_image_sync(
        self,
        job_id: str,
        image: Image.Image,
        seed: int,
        num_inference_steps: int,
        guidance_scale: float,
        faces: int,
        enable_texture: bool = True,
        octree_depth: int = 9,
        texture_engine: str = "trellis",
    ):
        from scripts.text_to_3d import generate_3d_from_image

        output_dir = PROJECT_ROOT / "output"
        output_dir.mkdir(exist_ok=True)
        glb_path = output_dir / f"{job_id}.glb"
        image_path = output_dir / f"{job_id}_reference.png"

        # Save the uploaded image as the reference image
        image.save(str(image_path))

        # Progress ranges (no image generation phase):
        #   With texture:    3d=0-55%, texture=55-90%, export=90-100%
        #   Without texture: 3d=0-90%, export=90-100%

        self._job_manager.update_job(
            job_id,
            stage=JobStage.GENERATING_3D,
            progress=0.02,
            reference_image_url=f"/output/{job_id}_reference.png",
            message="Starting 3D generation from uploaded image...",
        )

        progress_3d_start = 0.02
        progress_3d_end = 0.55 if enable_texture else 0.90

        def on_step(pipe, step_idx, timestep, callback_kwargs):
            frac = (step_idx + 1) / num_inference_steps
            overall = progress_3d_start + frac * (progress_3d_end - progress_3d_start)
            self._job_manager.update_job(
                job_id,
                progress=round(overall, 3),
                step=step_idx + 1,
                total_steps=num_inference_steps,
                message=f"Denoising step {step_idx + 1}/{num_inference_steps}",
            )
            return callback_kwargs

        mesh = generate_3d_from_image(
            image,
            seed=seed,
            num_inference_steps=num_inference_steps,
            guidance_scale=guidance_scale,
            faces=faces,
            octree_depth=octree_depth,
            callback_on_step_end=on_step,
        )

        # Free TripoSG from GPU before texturing
        import gc, torch
        gc.collect()
        torch.cuda.empty_cache()

        if enable_texture:
            geometry_path = output_dir / f"{job_id}_geometry.glb"
            mesh.export(str(geometry_path))

            engine_label = "TRELLIS.2" if texture_engine == "trellis" else "MV-Adapter"
            self._job_manager.update_job(
                job_id,
                stage=JobStage.TEXTURING,
                progress=0.55,
                step=None,
                total_steps=None,
                message=f"Freeing GPU, loading {engine_label} texturing...",
            )

            def on_texture_progress(progress: float, message: str):
                overall = 0.55 + progress * 0.35
                self._job_manager.update_job(
                    job_id,
                    progress=round(overall, 3),
                    message=message,
                )

            if texture_engine == "trellis":
                from scripts.trellis_texture import texture_mesh_trellis
                texture_mesh_trellis(
                    mesh_path=str(geometry_path),
                    reference_image=image,
                    output_path=str(glb_path),
                    seed=seed,
                    callback_on_progress=on_texture_progress,
                )
            else:
                from scripts.texture_mesh import texture_mesh
                texture_mesh(
                    mesh_path=str(geometry_path),
                    reference_image=image,
                    output_path=str(glb_path),
                    seed=seed,
                    callback_on_progress=on_texture_progress,
                )
        else:
            self._job_manager.update_job(
                job_id,
                stage=JobStage.EXPORTING,
                progress=0.92,
                message="Exporting GLB file...",
            )
            mesh.export(str(glb_path))

        self._job_manager.update_job(
            job_id,
            stage=JobStage.COMPLETED,
            progress=1.0,
            glb_url=f"/output/{job_id}.glb",
            message=f"Done! (textured with {engine_label})" if enable_texture else "Done!",
        )
