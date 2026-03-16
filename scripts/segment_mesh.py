"""
3D Mesh Segmentation: Split mesh into semantic parts (multi-material GLB)

For characters (T-pose): height-band + symmetry splitting → head, torso, arms, legs
For objects: spectral clustering on face normals → functional part groups

Usage:
    python -m scripts.segment_mesh --mesh ./output/mesh.glb --output ./output/segmented.glb --asset-type character
"""

import argparse
import os
import sys
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

import numpy as np
import trimesh

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


# Color palette for visualizing segments (RGBA, 0-255)
SEGMENT_COLORS = [
    [231, 76, 60, 255],    # Red
    [52, 152, 219, 255],   # Blue
    [46, 204, 113, 255],   # Green
    [241, 196, 15, 255],   # Yellow
    [155, 89, 182, 255],   # Purple
    [230, 126, 34, 255],   # Orange
    [26, 188, 156, 255],   # Teal
    [236, 240, 241, 255],  # Light gray
]

CHARACTER_LABELS = ["head", "torso", "left_arm", "right_arm", "left_leg", "right_leg"]
DEFAULT_OBJECT_LABEL = "part"


def _smooth_labels(faces: np.ndarray, face_labels: np.ndarray, iterations: int = 3) -> np.ndarray:
    """Smooth face labels using majority voting among adjacent faces."""
    from collections import Counter

    # Build face adjacency (face → list of neighbor faces)
    edge_to_faces: Dict[Tuple[int, int], List[int]] = {}
    for fi, face in enumerate(faces):
        for i in range(3):
            edge = tuple(sorted((face[i], face[(i + 1) % 3])))
            edge_to_faces.setdefault(edge, []).append(fi)

    adjacency: Dict[int, List[int]] = {}
    for edge_faces in edge_to_faces.values():
        for fi in edge_faces:
            for fj in edge_faces:
                if fi != fj:
                    adjacency.setdefault(fi, []).append(fj)

    labels = face_labels.copy()
    for _ in range(iterations):
        new_labels = labels.copy()
        for fi in range(len(faces)):
            neighbors = adjacency.get(fi, [])
            if not neighbors:
                continue
            neighbor_labels = [labels[n] for n in neighbors]
            neighbor_labels.append(labels[fi])  # include self
            counter = Counter(neighbor_labels)
            new_labels[fi] = counter.most_common(1)[0][0]
        labels = new_labels
    return labels


def segment_character(mesh: trimesh.Trimesh) -> Tuple[np.ndarray, List[str]]:
    """Segment a T-pose character mesh using height-band + symmetry splitting.

    Returns:
        face_labels: int array of label indices per face
        label_names: list of label name strings
    """
    vertices = mesh.vertices
    faces = mesh.faces

    # Normalize mesh to [0, 1] bounding box
    bbox_min = vertices.min(axis=0)
    bbox_max = vertices.max(axis=0)
    bbox_range = bbox_max - bbox_min
    bbox_range[bbox_range == 0] = 1.0  # avoid div by zero
    norm_verts = (vertices - bbox_min) / bbox_range

    # Compute face centroids in normalized space
    centroids = norm_verts[faces].mean(axis=1)  # [n_faces, 3]
    cx, cy, cz = centroids[:, 0], centroids[:, 1], centroids[:, 2]

    # TripoSG meshes: Y is up, X is left-right
    # Determine which axis is "up" by finding the axis with the largest extent
    # and checking mesh proportions
    # For T-pose characters, the vertical axis typically has the largest extent
    # We'll use Y as vertical (standard for TripoSG output)

    face_labels = np.zeros(len(faces), dtype=np.int32)

    # Label indices: 0=head, 1=torso, 2=left_arm, 3=right_arm, 4=left_leg, 5=right_leg
    x_center = 0.5
    torso_width = 0.15  # half-width of torso in normalized X

    for i in range(len(faces)):
        y = cy[i]
        x = cx[i]
        x_off = abs(x - x_center)

        if y > 0.82:
            # Head region
            face_labels[i] = 0
        elif y > 0.45:
            # Upper body region — torso or arms
            if x_off < torso_width:
                face_labels[i] = 1  # torso
            elif x < x_center:
                face_labels[i] = 2  # left arm (mesh left = viewer right)
            else:
                face_labels[i] = 3  # right arm
        else:
            # Lower body — legs
            if x < x_center:
                face_labels[i] = 4  # left leg
            else:
                face_labels[i] = 5  # right leg

    # Smooth boundaries
    face_labels = _smooth_labels(faces, face_labels, iterations=3)

    return face_labels, CHARACTER_LABELS


def segment_object(mesh: trimesh.Trimesh, num_segments: int = 0) -> Tuple[np.ndarray, List[str]]:
    """Segment an object mesh using spectral clustering on face normals.

    Args:
        num_segments: Number of segments (0 = auto-detect via eigengap, capped at 8)

    Returns:
        face_labels: int array of label indices per face
        label_names: list of label name strings
    """
    from scipy.sparse import csr_matrix
    from scipy.sparse.csgraph import laplacian
    from scipy.sparse.linalg import eigsh

    faces = mesh.faces
    face_normals = mesh.face_normals
    n_faces = len(faces)

    if n_faces < 10:
        return np.zeros(n_faces, dtype=np.int32), [f"{DEFAULT_OBJECT_LABEL}_0"]

    # Build face adjacency with normal-similarity weights
    edge_to_faces: Dict[Tuple[int, int], List[int]] = {}
    for fi, face in enumerate(faces):
        for i in range(3):
            edge = tuple(sorted((face[i], face[(i + 1) % 3])))
            edge_to_faces.setdefault(edge, []).append(fi)

    rows, cols, weights = [], [], []
    for edge_faces in edge_to_faces.values():
        if len(edge_faces) == 2:
            fi, fj = edge_faces
            # Affinity = similarity of normals (1 = same direction, 0 = perpendicular)
            dot = np.clip(np.dot(face_normals[fi], face_normals[fj]), -1, 1)
            w = max(0.01, (dot + 1) / 2)  # map [-1,1] to [0,1], floor at 0.01
            rows.extend([fi, fj])
            cols.extend([fj, fi])
            weights.extend([w, w])

    W = csr_matrix((weights, (rows, cols)), shape=(n_faces, n_faces))
    L = laplacian(W, normed=True)

    # Compute eigenvectors
    max_k = min(12, n_faces - 2)
    if max_k < 2:
        return np.zeros(n_faces, dtype=np.int32), [f"{DEFAULT_OBJECT_LABEL}_0"]

    eigenvalues, eigenvectors = eigsh(L, k=max_k, which="SM", tol=1e-4)

    if num_segments <= 0:
        # Auto-detect via eigengap heuristic
        diffs = np.diff(eigenvalues)
        # Skip the first eigenvalue (always ~0), look for the largest gap
        if len(diffs) > 1:
            k = int(np.argmax(diffs[1:]) + 2)  # +2 because we skipped index 0 and argmax is 0-based
            k = max(2, min(k, 8))
        else:
            k = 2
    else:
        k = min(num_segments, max_k)

    # K-means clustering on the first k eigenvectors
    from scipy.cluster.vq import kmeans2

    features = eigenvectors[:, :k].astype(np.float64)
    # Normalize rows
    norms = np.linalg.norm(features, axis=1, keepdims=True)
    norms[norms == 0] = 1
    features = features / norms

    _, face_labels = kmeans2(features, k, minit="++", iter=20)

    face_labels = _smooth_labels(mesh.faces, face_labels, iterations=2)

    label_names = [f"{DEFAULT_OBJECT_LABEL}_{i}" for i in range(k)]
    return face_labels, label_names


def build_segmented_scene(
    mesh: trimesh.Trimesh,
    face_labels: np.ndarray,
    label_names: List[str],
) -> trimesh.Scene:
    """Build a trimesh Scene with separate submeshes per segment, each with a distinct color."""
    scene = trimesh.Scene()
    unique_labels = np.unique(face_labels)

    for label_idx in unique_labels:
        mask = face_labels == label_idx
        face_indices = np.where(mask)[0]

        if len(face_indices) == 0:
            continue

        # Extract submesh
        submesh = mesh.submesh([face_indices], append=True)

        # Assign a distinct vertex color
        color = SEGMENT_COLORS[label_idx % len(SEGMENT_COLORS)]
        submesh.visual = trimesh.visual.ColorVisuals(
            mesh=submesh,
            face_colors=np.tile(color, (len(submesh.faces), 1)),
        )

        name = label_names[label_idx] if label_idx < len(label_names) else f"segment_{label_idx}"
        scene.add_geometry(submesh, node_name=name, geom_name=name)

    return scene


def segment_mesh(
    mesh_path: str,
    output_path: str,
    asset_type: str = "character",
    num_segments: int = 0,
    callback_on_progress: Optional[Callable] = None,
) -> str:
    """Segment a mesh into semantic parts and export as multi-material GLB.

    Args:
        mesh_path: Path to input GLB mesh (geometry-only or textured)
        output_path: Path for output segmented GLB
        asset_type: "character" for T-pose humanoids, "object" for generic objects
        num_segments: Number of segments for objects (0 = auto-detect)
        callback_on_progress: Optional callback(progress: float, message: str)

    Returns:
        Path to the output segmented GLB
    """
    def report(progress: float, message: str):
        print(f"    [Segment] {message} ({progress:.0%})")
        if callback_on_progress:
            callback_on_progress(progress, message)

    report(0.0, "Loading mesh...")

    loaded = trimesh.load(mesh_path, force="mesh")
    if isinstance(loaded, trimesh.Scene):
        mesh = loaded.dump(concatenate=True)
    else:
        mesh = loaded

    report(0.1, f"Mesh loaded: {len(mesh.faces)} faces")

    # Run segmentation
    if asset_type == "character":
        report(0.2, "Segmenting character (height-band + symmetry)...")
        face_labels, label_names = segment_character(mesh)
    else:
        report(0.2, "Segmenting object (spectral clustering)...")
        face_labels, label_names = segment_object(mesh, num_segments=num_segments)

    n_segments = len(np.unique(face_labels))
    report(0.6, f"Found {n_segments} segments: {', '.join(label_names[:n_segments])}")

    # Build multi-mesh scene
    report(0.7, "Building segmented scene...")
    scene = build_segmented_scene(mesh, face_labels, label_names)

    # Export
    report(0.9, "Exporting segmented GLB...")
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    scene.export(output_path, file_type="glb")

    report(1.0, f"Segmented GLB saved ({n_segments} parts).")
    return output_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Segment a 3D mesh into semantic parts")
    parser.add_argument(
        "--mesh", type=str, required=True,
        help="Path to input GLB mesh",
    )
    parser.add_argument(
        "--output", type=str, default="./output/segmented.glb",
        help="Output segmented GLB path",
    )
    parser.add_argument(
        "--asset-type", type=str, default="character",
        choices=["character", "object"],
        help="'character' for T-pose humanoids, 'object' for generic objects",
    )
    parser.add_argument(
        "--num-segments", type=int, default=0,
        help="Number of segments for objects (0 = auto-detect)",
    )
    args = parser.parse_args()

    segment_mesh(
        mesh_path=args.mesh,
        output_path=args.output,
        asset_type=args.asset_type,
        num_segments=args.num_segments,
    )
