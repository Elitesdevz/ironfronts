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

## Movement review

Open the movement.mp4 comparison in assets/motion to watch both units perform all four loops. To use the interactive player, run `python3 -m http.server 3000 --directory WIP/assets` from the repository root and open the /motion/ route. It supports pausing, cycle scrubbing, playback speed, and camera changes. The model pages are at /militia/ and /infantry/.

The two models use separate cadences. All four clips loop in place, and the walk-cycle distance is 1.08 metres for militia and 1.22 for infantry. The Retreat clip depicts tired forward travel. HurriedWalk is reserved for review. In Blender, choose an action from the Action Editor to edit its keyframes.

To rebuild the bundled preview player, run `npm install` and `npm run build` inside WIP/source/motion. With the local preview running, video.py records the exported GLBs to MP4 using Playwright, Chromium, Pillow and FFmpeg. check_export.py verifies GLB clips and loop endpoints. verify_pose.py runs inside Blender against an animated .blend and checks foot height, limb continuity, grip alignment, and loop closure.
