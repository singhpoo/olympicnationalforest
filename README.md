# The Way Home

Guide a lone firefly home through a moonlit forest inspired by the Hoh Rain Forest on Washington’s Olympic Peninsula. The streams wind around fallen trees, mossy roots and stands of old growth. Some lead to dead ends and others circle back. The forest stays the same each time you visit, so a patch of mushrooms or a distinctive trunk can help you recognize a turn.

## Run locally

Use Node 22.12+ or Node 24. Run `npm ci` on a fresh checkout, then `npm run dev` and open [the local game](http://127.0.0.1:5173/). The server binds to the loopback address. All artwork, fonts and audio run locally.

Run `npm test` to check the maze, flight controls, terrain and scoring. Run `npm run build` to produce the static site in `dist/`. Use `npm run preview` to test that build.

## Play

- Hold any arrow to fly in that direction. Hold two arrows to fly diagonally. Release them to hover. On a phone, hold the on-screen arrows.
- The camera keeps the same orientation as you turn. You can also scroll to fly along either axis of the screen.
- Retrace your path when you reach a dead end. There are no trail markers, automatic turns or resets.
- Press Escape to pause or resume. You can restart from the pause menu. Sound starts off. Use the speaker to hear the stream, wind and chimes. Tap the water to send out ripples.

The golden maple appears only along the final stretch. Getting home earns 500 points and shows your flight time. There is no time limit. Reloading starts a new flight. The game does not save scores or progress.

## Building on the forest

- [maze.js](src/maze.js) defines the paths and barriers. [game.js](src/game.js) handles movement, collisions, the final approach and scoring. [terrain.js](src/terrain.js) bends the maze into winding streams while preserving the connections between paths.
- [main.js](src/main.js) handles controls, game states and reduced motion. [forest.js](src/forest.js) moves the camera and renders reflections, mist and glow with Three.js. [illustrated.js](src/illustrated.js) draws the same playable maze using Canvas 2D if WebGL 2 is unavailable.
- [grove.js](src/grove.js) places the trees and understory. [roots.js](src/roots.js) shapes the mossy banks and [stream.js](src/stream.js) renders the shallows, rocks, submerged moss and ripples.
- [firefly.js](src/firefly.js) builds the insect and animates its wings and light. [audio.js](src/audio.js) synthesizes the forest sounds with Web Audio.

## Art and reference

The [forest artwork](public/forest/) was generated with the built-in imagegen tool. See the [artwork notes and final prompts](docs/artwork.md). The original PNGs are kept locally in `art/`.

The [Compute template](https://v0.app/templates/compute-the-platform-to-build-ship-ai-agents-Auw4otwlr20) uses a looping film, a separate tree illustration and section reveals. Its restrained warm light in deep shade inspired this scene. The game uses original artwork and code. The downloaded public template snapshot, manifest, media and technical notes are in `reference/` in the original workspace. Both `reference/` and `art/` are excluded from Git and the website build.
