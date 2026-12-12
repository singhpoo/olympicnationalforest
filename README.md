# Under the Moss

A scroll-driven, full-screen Olympic rainforest for Pooja Singh. Vite serves the page and Three.js renders the grove locally. There is no backend, analytics, deployment, or domain configuration.

## Run locally

Use Node 22.12+ or Node 24. Run `npm ci` once on a fresh checkout, then `npm run dev`. Open [the local preview](http://127.0.0.1:5173/). Run `npm test` to check the camera and firefly. Run `npm run build` to produce the static site in `dist/`.

Scroll, swipe, or use Page Up and Page Down to travel along the creek. Move the pointer to lean into a view. Click or tap the water to send out a ripple. Home and End travel to the entrance and the illuminated maple. The small arrow at the entrance advances the camera.

## Building on this scene

The page has a single fixed background in `#forest`. Future story or résumé sections can live inside `main` alongside the forest. Use their combined height for the journey in place of the current empty scroll distance. The route consumes a fraction of document scroll, so adding content does not require reauthoring the scene.

- [main.js](src/main.js) reads native inputs. Reduced motion turns off idle movement and inertia. A simpler illustrated view runs when WebGL 2 is unavailable.
- [journey.js](src/journey.js) maps the scroll fraction to a 32 m upstream route. It defines the bends, spring response, camera aim, altitude and flight path. A future game can supply the same position from its own controller.
- [forest.js](src/forest.js) renders the view and an inverted reflection camera. Low-resolution light scattering and glow are composed over the detailed scene.
- [grove.js](src/grove.js) arranges curved, textured tree and plant surfaces in depth. The route is designed to be viewed facing upstream. Trees are scenic shells, so free rotation or walking behind them would require additional geometry.
- [riverbed.js](src/riverbed.js) builds the continuous banks, stone geometry and map of shallows. [stream.js](src/stream.js) handles the moving current, reflected canopy, submerged moss, firefly reflection and rings.
- [firefly.js](src/firefly.js) creates one insect with a pulsing abdomen, antennae, wing covers and beating wings.

## Art and reference

[Nine original WebP assets](public/forest/) were made with the built-in imagegen tool. See [artwork notes and final prompts](docs/artwork.md). The original PNGs are kept locally under `art/`.

The [Compute template](https://v0.app/templates/compute-the-platform-to-build-ship-ai-agents-Auw4otwlr20) uses a looping film, a separate tree illustration and section reveal effects. This project borrows the idea of restrained warm edge light in deep shade. It uses its own scene, code and artwork. The downloaded public snapshot, manifest, video, tree and technical notes are in `reference/` in the original workspace. Both `reference/` and `art/` are excluded from Git and the website build.
