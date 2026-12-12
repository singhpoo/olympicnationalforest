# Olympic National Forest

A full-screen, moonlit forest inspired by Washington’s Olympic Peninsula. Follow a single firefly over a winding creek, with mossy maples, sword ferns and blue mushrooms along the banks. You can stop anywhere, drift sideways or retrace the entire stream. The golden maple is a landmark at the far end.

## Explore

- Scroll or swipe vertically to travel along the water. Release to ease into a hover. The small arrow at the entrance moves you upstream.
- Hold ↑ or ↓ to travel upstream or downstream. Use ← and → or drag sideways on a touchscreen to steer between the banks.
- Move the pointer to lean into the view. Click or tap the stream to make ripples.
- Home and End jump to either end of the creek. The speaker toggles water, wind and occasional chimes. Sound starts off.

## Run locally

Use Node 22.12+ or Node 24. Run `npm ci` on a fresh checkout, then `npm run dev` and open [the local forest](http://127.0.0.1:5173/). The server binds to the loopback address. All artwork and audio run locally.

Run `npm test` for camera, movement and firefly tests. Run `npm run build` to create the static site in `dist/` and `npm run preview` to test it.

## Building on the scene

- [main.js](src/main.js) handles steering and navigation. [scroll.js](src/scroll.js) scales wheel and touch movement by 1.518 and eases into a hover over about half a second. Repeated swipes can leave up to about 91 cm of travel. Where the browser provides no momentum flag, it estimates release from the timing and size of consecutive events. Reduced motion disables easing, idle animation and pointer sway. A simpler illustrated view supports browsers without WebGL 2.
- [journey.js](src/journey.js) maps the current scroll position directly to the 233 m route and controls the camera. [forest.js](src/forest.js) renders the scene with Three.js and uses a second camera for the reflections.
- [grove.js](src/grove.js) plants the forest along both banks. The textured trees are designed to be seen facing upstream. [riverbed.js](src/riverbed.js) and [stream.js](src/stream.js) shape the banks, shallows, submerged moss and current.
- [firefly.js](src/firefly.js) builds the insect and animates its wings and light. [audio.js](src/audio.js) synthesizes the ambient sounds with Web Audio.

## Art and reference

The [forest artwork](public/forest/) was generated with the built-in imagegen tool. See the [artwork notes and prompts](docs/artwork.md). The original PNGs are kept locally in `art/`.

The [Compute template](https://v0.app/templates/compute-the-platform-to-build-ship-ai-agents-Auw4otwlr20) uses a looping film, a separate tree illustration and section reveals. Its restrained warm light in deep shade inspired this scene. The site uses original artwork and code. The downloaded public template snapshot, manifest, media and technical notes are in `reference/` in the original workspace. Both `reference/` and `art/` are excluded from Git and the website build.
