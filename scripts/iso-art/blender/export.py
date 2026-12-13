"""Exports the open .blend as a .glb with the settings every model of the 3D
office goes out with. build.py exports through the same function, so this
re-exports a committed source without rebuilding it:

    blender -b scripts/iso-art/blender/sources/character.blend -P scripts/iso-art/blender/export.py -- godot/models/character.glb
"""

import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

# Blender runs this file as a script, so the package is importable only once its directory is on the path.
from office3d.gltf import export_glb  # noqa: E402


def main() -> None:
    arguments = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(arguments) != 1:
        raise SystemExit("usage: blender -b <model>.blend -P export.py -- <model>.glb")
    export_glb(Path(arguments[0]).resolve())


main()
