"""
Print what takes space in a .glb (accessor bytes by attribute, per mesh).

  blender --background --factory-startup --python scripts/inspect_glb.py -- <file.glb>
(or any Python 3: python scripts/inspect_glb.py <file.glb>)
"""
import json
import struct
import sys

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
path = args[0]
data = open(path, "rb").read()
_, _, total = struct.unpack_from("<III", data, 0)
off = 12
js = None
while off < len(data):
    ln, typ = struct.unpack_from("<II", data, off)
    off += 8
    if typ == 0x4E4F534A:
        js = json.loads(data[off:off + ln])
    off += ln
acc = js["accessors"]
bvs = js["bufferViews"]
CT = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
by_attr = {}
by_mesh = {}
for m in js["meshes"]:
    mt = 0
    for p in m["primitives"]:
        items = list(p["attributes"].items()) + ([("INDICES", p["indices"])] if "indices" in p else [])
        for k, i in items:
            a = acc[i]
            b = a["count"] * CT[a["componentType"]] * NC[a["type"]]
            by_attr[k] = by_attr.get(k, 0) + b
            mt += b
    by_mesh[m.get("name", "?")] = mt
img = sum(bvs[i["bufferView"]]["byteLength"] for i in js.get("images", []) if "bufferView" in i)
print(f"FILE {total / 1e6:.2f} MB, images {img / 1e6:.2f} MB")
for k, b in sorted(by_attr.items(), key=lambda kv: -kv[1]):
    print(f"  ATTR {k:12s} {b / 1e6:.2f} MB")
for k, b in sorted(by_mesh.items(), key=lambda kv: -kv[1])[:30]:
    print(f"  MESH {k:18s} {b / 1e6:.2f} MB")
print("NODES", [n.get("name") for n in js["nodes"]])
