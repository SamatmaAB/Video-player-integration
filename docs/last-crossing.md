# The Last Crossing

The Last Crossing is a single-player 2.5D sword RPG. Four gated chapters connect the courtyard, Captain’s Bridge, Lantern Keep, and the Summit Gate. The rules run on Node. The browser export uses Godot rendering, clock synchronization, snapshot buffering, and per-panel Camera3D projection.

## Combat and route

Light and heavy strikes resolve at different moments and consume stamina. The shield guard can deflect frontal light strikes. A heavy attack opens a counterattack window. Blocking is useful when facing an attacker, and dodging can carry the swordsman through a swing. The captain alternates a wide sweep with a faster attack at low health. Telegraphed windups, hit sparks, guard sounds, and body poses use the presented server tick.

The ground arc brightens ahead of an enemy strike. Tap Block while facing the attacker to attempt a perfect parry. The server removes chip damage for a successful parry, restores stamina, and briefly staggers the attacker. Slash while the prompt is visible to riposte. The counter is free and applies only to the enemy who was parried. Holding Block through the full windup still reduces incoming damage.

Godot reads the current move's impact tick, duration, and range from the authoritative snapshot. Each animation has its own anticipation, strike, and recovery poses. The camera sits closer to the route so the player can read silhouettes and weapon motion.

Each gate opens when its encounter is cleared. The courtyard shrine and the keep and summit entrances restore health, restore a flask, and establish retry checkpoints. The warden guards the final exit. Shared platform and wall geometry drives both Godot rendering and server collision. Exposed edges cause falls, and the player must jump the broken summit span. Scouts angle their approach against a blocking player, and enemies steer toward the center lane when masonry blocks them. The warden chooses between thrusting and sweeping attacks based on player position and movement. [Course layout](../public/crossing/course.js) · [Simulation](../server/crossing/simulation.js)

The optional Bellkeeper’s Walk branches off Lantern Keep. Its trial pairs a flanking scout with a shield guard and uses the game clock for a 25-second deadline. Clearing both opponents earns a flask and a seal. After defeating the warden, the player can use the seal at the summit beacon to signal the villages and change the ending. Scouts and the warden read committed attacks and step aside when there is room. Shield guards can punish a low-stamina block with a stronger bash. Both moves use the existing authority and presentation timeline.

## Display and controller

The same authoritative camera follows the swordsman on every tile. Display clients receive snapshots at up to 30 Hz. Single-screen and panoramic clients use a 150 ms presentation delay. Separate multi-screen clients default to 135 ms with at most 50 ms of extra coordination wait before frame-grid rounding. Strict wall mode holds the previous 235 ms delay and tighter peer alignment. Both wall modes use a shared 60 Hz grid and redundant snapshots. The browser controller receives 15 Hz status updates. The server reserves the control seat for 15 seconds after a disconnect and pauses the active attempt until it is resumed. [Setup and controls](../README.md#play-the-game)

## Art and audio

Stonework, banners, shrubs, lamps, gates, character parts, and combat cues are built in Godot with low-poly meshes. The scene batches static stone surfaces and sparks, uses two directional lights, and plays synthesized ambience and combat effects on the display whose sound is enabled.

Each fighter carries distinct low-poly equipment. The teal swordsman wears a split cloak and scarf, the red scout carries a curved blade, the shield guard has layered steel armor and a tall shield, and the captain wears a gold crest and wields a broad sword. Blades, shields, masks, and cloth panels use custom extruded profiles. Color separates ordinary impacts from perfect parries, and a timed riposte has its own blade trail and sound.

The original [gorge backdrop](../godot/crossing/gorge.png) was made with built-in ImageGen and imported into the game as a distant world-space plane so adjoining tiles see the same landscape.

<details>
<summary>Backdrop prompt</summary>

Wide cinematic landscape painting to be used as an unlabelled in-game sky and scenery plane behind a 2.5D sword RPG, original stylized painterly fantasy art with grounded proportions. A sweeping layered mountain gorge inspired by Himalayan foothills, dark slate distant ridges dissolving into deep turquoise fog, a delicate distant waterfall at far right, gentle golden late afternoon sunlight on pale peach clouds, dark teal forest below, gentle atmospheric perspective. Horizon arranged around 45 percent height so the lower half can sit behind the rendered fortress walkway. Details subdued to preserve legibility of foreground gameplay. Landscape aspect as wide as possible. Environment only, no architecture or bridges (foreground fortress will be modeled separately), no characters, no typography, no borders, no UI.

</details>

## Verification

- The Godot 4.7.2 Web export built successfully. All 35 JavaScript tests passed, along with type checking.
- On hardware-accelerated Chrome with Intel Iris Xe, browser playthroughs reached the victory screen on one, three, and five displays at `scale=0.5`. The walkthrough defeated both courtyard guards, activated the shrine, defeated the captain, and crossed the opened gate. It also paused and resumed the game.
- The updated combat build passed that same one-, three-, and five-window walkthrough. The one-window test sent a brief block during the scout's bright tell, verified the riposte prompt, then slashed and checked the damage in the returned state.
- The expanded four-chapter build passed a three-window walkthrough on hardware-accelerated Chromium. The test drove the thrust, crescent, sprint, and jump through keyboard input, jumped the broken span, and verified that every gate had lifted at victory. The three interactive windows separately loaded at native pixel density with a 618 × 953 backing canvas per window at Windows 150% display scaling.
- The five-window stress retest reached the new summit in one run and exposed a crowded landing, so the warden now stays clear of the far edge. The later five-window run ended when the automated player fell between the shrine and bridge. A complete five-window pass of the expanded route remains unverified.
- The Bellkeeper’s Walk update passed the Web export build and all 41 JavaScript tests. A full one-window Chromium playthrough fought through Lantern Keep, crossed the side bridge, won the timed duel, lit the summit beacon, and reached the alternate ending.
- A matched three-window test at `scale=0.5` on hardware-accelerated Chromium throttled snapshot delivery independently, with up to 210 ms of injected delay and periodic drops. During active movement, p95 timing skew fell from 1,134.4 ms to 66.7 ms and p95 projected seam offset fell from 71.7 px to 9.3 px in strict wall mode. A secondary display could close and rejoin while the other two continued. These samples measure frames submitted by Godot on one computer. Physical screen scanout remains unmeasured.
- A separate three-window localhost run compared strict and responsive settings at `scale=0.5` with no injected network impairments. The p95 age of the simulation state in the controlling window fell from 932.1 ms to 193.4 ms. Projection timing still varied under local browser load. The age measurement uses the browser's server clock estimate and the displayed snapshot timestamp.
- The multi-display runs injected independent snapshot delay and packet loss. The paused swordsman's projection agreed across adjacent tiles within 0.001 tile units. Live debug timestamp spot checks included Windows and browser scheduling delays, with occasional large offsets in the five-window run. Physical display timing still needs a rig trial.
- The separate controller passed emulated touch checks for movement, a sword slash, and pause. Audio effects are implemented in the Web export. A physical listening and mobile-device playtest remains open.
- The existing aquarium controller passed its live browser regression, updating the Godot, Canvas 2D, and Three.js views.
