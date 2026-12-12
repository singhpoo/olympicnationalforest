# The Way Home

Guide one firefly along a moonlit stream inspired by the Hoh Rain Forest on Washington’s Olympic Peninsula. Six forks separate the firefly from its golden maple. A direct flight takes about three and a half minutes. Allow about five minutes to explore the banks and find the way home.

## Run locally

Use Node 22.12+ or Node 24. Run `npm ci` on a fresh checkout, then `npm run dev` and open [the local game](http://127.0.0.1:5173/). The development server binds to the loopback address. All artwork, type and audio run locally. No hosting or domain settings are required.

Run `npm test` for the gameplay, camera and scoring tests. Run `npm run build` to produce the static site in `dist/`. Use `npm run preview` to test that build.

## Play

- Hold ↑ to fly upstream. Steer with ← and →. Use ↓ to retrace the current stretch. You can hold two arrows together or steer while hovering. Scrolling also moves you along the current.
- As you approach each fork, a symbol appears at the top of the screen. Steer toward the matching arch and keep flying.
- Wrong turns lead to briars. Fly back or let the stream return you to the fork. You keep your points. Clearing an island sets a checkpoint for the current flight.
- Look for six optional treasures tucked into the banks. Fly close or tap a treasure to collect it. Once you clear a fork, missed items in that stretch are left for your next flight.
- Use Escape to pause or resume. The speaker switches on the current, wind and chimes. Sound starts off. Tap the water to send out ripples.

On phones, press and hold the on-screen arrows. The game respects reduced motion by holding the idle animation still, disabling pointer sway and skipping the landing animation. A simpler illustrated view supports browsers without WebGL 2.

## Points

| Award | Points each | Available |
| --- | ---: | ---: |
| Trail cleared | 50 | 6 |
| Enchanted treasure | 100 | 6 |
| Reaching home | 500 | 1 |

A completed flight earns 800 to 1,400 points. Each treasure scores once per flight and leaves your movement and glow unchanged. The results screen lists missed treasures. This version saves its best completed score under `pooja.way-home.best.trails` in local storage so records from the earlier scoring system stay intact. Reloading starts a fresh flight.

## Building on the forest

- [game.js](src/game.js) handles flight, pickups, progress, recovery and scoring. [journey.js](src/journey.js) defines the forks and the shared path of the channel, camera and insect. The camera faces upstream. Scenic trees use curved textured surfaces designed for that viewing direction.
- [main.js](src/main.js) connects the simulation to controls and rendering. [hud.js](src/hud.js) presents hints, scores and the ending. The named reaches and the events from the simulation provide places to add story beats or portfolio content later.
- [forest.js](src/forest.js) draws the grove and its reflections, mist and glow. [grove.js](src/grove.js) plants the mossy forest. [riverbed.js](src/riverbed.js) and [stream.js](src/stream.js) shape the islands, shallows, submerged moss and current.
- [firefly.js](src/firefly.js) builds the insect and animates its wings and light. [objects.js](src/objects.js) places the symbols and [six sculpted treasures](src/treasures.js). [audio.js](src/audio.js) synthesizes the ambient sound and cues using Web Audio.

## Art and reference

The [twelve WebP assets](public/forest/) were generated with the built-in imagegen tool. See the [artwork notes and final prompts](docs/artwork.md). The original PNGs are kept locally in `art/`.

The [Compute template](https://v0.app/templates/compute-the-platform-to-build-ship-ai-agents-Auw4otwlr20) uses a looping film, a separate tree illustration and section reveals. Its restrained warm light in deep shade inspired this scene. The game uses original artwork and code. The downloaded public template snapshot, manifest, media and technical notes are in `reference/` in the original workspace. Both `reference/` and `art/` are excluded from Git and the website build.
