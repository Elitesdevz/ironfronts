# Ironfronts 3D overhaul

The assets directory contains the militia and infantry art review packages and a separate motion package with rigged Blender sources and animated GLBs. These are development assets. The game still uses its existing asset paths.

The source directory contains the Blender generators, texture and revision scripts, comparison renderers, and review page scripts used for these figures. The current militia generator is centered.py. The current infantry generator is make.py with refine.py. Each character uses a packed preview texture.

From the repository root, rebuild the models and animations with Blender 4.3.2:

```sh
blender -b --python-exit-code 1 --python WIP/source/militia/centered.py -- 5
blender -b --python-exit-code 1 --python WIP/source/infantry/make.py -- 3
blender -b WIP/assets/militia/militia.blend --python-exit-code 1 --python WIP/source/motion/animate.py -- militia
blender -b WIP/assets/infantry/infantry.blend --python-exit-code 1 --python WIP/source/motion/animate.py -- infantry
```

Source review clips are Idle, Walk, Retreat, and HurriedWalk. Forward locomotion uses in-place cycles so a game can control world movement.
