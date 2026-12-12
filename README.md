# The Way Home

Guide one firefly along an enchanted stream inspired by the Hoh Rain Forest on Washington’s Olympic Peninsula. Six forks separate the firefly from its golden maple. A direct flight takes about three and a half minutes. Allow about five minutes to explore the banks and find the way home.

## Run locally

Use Node 22.12+ or Node 24. Run `npm ci` on a fresh checkout, then `npm run dev` and open [the local game](http://127.0.0.1:5173/). The development server binds to the loopback address. All artwork, type and audio run locally. No hosting or domain settings are required.

Run `npm test` for the gameplay, camera and scoring tests. Run `npm run build` to produce the static site in `dist/`. Use `npm run preview` to test that build.

## Play

- Hold ↑ to fly upstream. Steer with ← and →. Use ↓ to retrace the current stretch. You can hold two arrows together or steer while hovering. Scrolling also moves you along the current.
- Catch two of the three gold leaves before each fork. A symbol will appear at the top of the screen. Steer toward the matching arch and keep flying. If you miss a required leaf, you can hover and steer to it.
- Wrong turns lead to briars. Fly back or let the stream return you to the fork. You keep your points. Clearing an island sets a checkpoint for the current flight.
- Look for six optional treasures tucked into the banks. Fly close or tap a treasure to collect it. Once you clear a fork, missed items in that stretch are left for your next flight.
- Use Escape to pause or resume. The speaker switches on the current, wind and chimes. Sound starts off. Tap the water to send out ripples.

On phones, press and hold the on-screen arrows. The game respects reduced motion by holding the idle animation still, disabling pointer sway and skipping the landing animation. A simpler illustrated view supports browsers without WebGL 2.

## Points

| Award | Points each | Available |
| --- | ---: | ---: |
| Golden leaf | 10 | 18 |
| Trail cleared | 50 | 6 |
| Enchanted treasure | 100 | 6 |
| Reaching home | 500 | 1 |

A completed flight earns 920 to 1,580 points. Each item scores once per flight. The results screen lists missed treasures. Only the best completed score is saved in this browser’s local storage, under `pooja.way-home.best`. Reloading starts a fresh flight.

## Building on the forest

- [game.js](src/game.js) handles flight, pickups, progress, recovery and scoring. [journey.js](src/journey.js) defines the forks and the shared path of the channel, camera and insect. The camera faces upstream. Scenic trees use curved textured surfaces designed for that viewing direction.
- [main.js](src/main.js) connects the simulation to controls and rendering. [hud.js](src/hud.js) presents hints, scores and the ending. The named reaches and the events from the simulation provide places to add story beats or portfolio content later.
- [forest.js](src/forest.js) draws the grove and its reflection, light shafts and glow. [grove.js](src/grove.js) plants the mossy forest. [riverbed.js](src/riverbed.js) and [stream.js](src/stream.js) shape the islands, shallows, submerged moss and current.
- [firefly.js](src/firefly.js) builds the insect and animates its wings and light. [objects.js](src/objects.js) places the leaves, symbols and [six sculpted treasures](src/treasures.js). [audio.js](src/audio.js) synthesizes the ambient sound and cues using Web Audio.

## Art and reference

The [twelve WebP assets](public/forest/) were generated with the built-in imagegen tool. See the [artwork notes and final prompts](docs/artwork.md). The original PNGs are kept locally in `art/`.

The [Compute template](https://v0.app/templates/compute-the-platform-to-build-ship-ai-agents-Auw4otwlr20) uses a looping film, a separate tree illustration and section reveals. Its restrained warm light in deep shade inspired this scene. The game uses original artwork and code. The downloaded public template snapshot, manifest, media and technical notes are in `reference/` in the original workspace. Both `reference/` and `art/` are excluded from Git and the website build.
