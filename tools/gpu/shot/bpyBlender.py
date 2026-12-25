"""Blender 자리에 쓰는 얇은 실행기 (docs/dev/shot.md "리소스"): 창 없는 클라우드에서 PyPI의 `bpy`로 `tools/blender/*.py`를 돌린다.

`tools/assets/builders.mjs`가 부르는 꼴만 안다: `--background --factory-startup [파일.blend] [--python-exit-code N] --python <스크립트> -- <인자>`.
"""

import os
import runpy
import sys

import bpy


def main() -> None:
    args = sys.argv[1:]
    own = args[: args.index("--")] if "--" in args else args
    script = own[own.index("--python") + 1]
    blend = next((a for a in own if a.endswith(".blend")), None)
    if blend:
        bpy.ops.wm.open_mainfile(filepath=os.path.abspath(blend))
    else:
        bpy.ops.wm.read_factory_settings()
    sys.path.insert(0, os.path.dirname(os.path.abspath(script)))
    runpy.run_path(script, run_name="__main__")


main()
