"""
Build the high-fidelity 3D creatures and robots in Blender 5.3.

Run from the repository root:
  blender --background --python scripts/build_creatures_hd.py -- [names...]

With no names it builds everything. Each model writes:
  docs/art/creatures3d/<name>.blend   (source, with armature and actions)
  src/art/creatures3d/<name>.glb      (game asset: skinned, vertex-coloured,
                                       quantized, with looping animations)

The modelling code lives in scripts/creatures3d/ (kit.py is the shared toolkit;
earth.py, europa.py, predators.py and robots.py hold the creatures).
"""

import os
import sys
import time
import traceback

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import importlib  # noqa: E402

REG = {}
for mod_name in ("earth", "europa", "predators", "robots", "helpers", "linnea", "vehicles"):
    try:
        mod = importlib.import_module(mod_name)
    except ModuleNotFoundError as e:
        if e.name == mod_name:
            continue
        raise
    REG.update(mod.REGISTRY)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
names = [a for a in argv if not a.startswith("-")] or list(REG)
failed = []
for n in names:
    if n not in REG:
        print(f"UNKNOWN {n} (have: {', '.join(REG)})")
        failed.append(n)
        continue
    t0 = time.time()
    try:
        REG[n]().save()
        print(f"  ({time.time() - t0:.1f}s)")
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        failed.append(n)
print("DONE" if not failed else f"FAILED: {', '.join(failed)}")
