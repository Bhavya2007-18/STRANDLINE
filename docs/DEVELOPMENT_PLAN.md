# STRANDLINE development plan

**Pitch:** a 5v5 first-person arena shooter in a world sewn from cloth. Swing on thread, step through
eyelets, and unravel the rival dye house.

## Pillars

1. **The thread is the star.** Swinging is how you travel, dodge and score. Swinging *through* an eyelet
   ("Threaded") is the highest-skill move and the biggest damage bonus.
2. **One rulebook for all ten fighters.** Bots use the same movement, weapons and pickups as the player.
3. **Everything is cloth.** Maps, weapons, effects, sound and menus all come from the sewing room.
4. **Readable first.** Team dye colours are never used for scenery trim that could be mistaken for a fighter.

## Scope

| Area | Decision |
|---|---|
| Players | 5v5: you + 4 AI allies against 5 AI rivals, offline, no server |
| Modes | **Skirmish** (first to 40 knockouts) and **Hold the Patch** (moving control point, first to 100) |
| Basic movement | Run, jump, double jump, slide, wall-run, wall-kick, thread swing, eyelets |
| Powerups | 4 movement (Bobbin Rush, Springheel, Long Thread, Down Feather) + 4 combat (Thimble, Double Stitch, Pin Fan, Moth Veil) |
| Weapons | Pin Rifle, Button Scatter, Bodkin |
| Maps | Loomworks, Denim Quarter, Quilt Isles, Pincushion, Cutting Floor |
| Difficulty | Relaxed, Standard, Sharp |

## Build order and exit checks

| # | Milestone | Done when |
|---|---|---|
| 1 | Simulation core (movement, rope, eyelets, combat) | Unit tests pass; same seed gives the same match |
| 2 | Five maps + automatic navigation | Every spawn, pickup and patch is reachable on every map |
| 3 | Bots and match flow | Full bot matches finish on all maps in both modes; neither side is favoured |
| 4 | Cloth renderer, fighters, effects | All maps reviewed in screenshots; draw calls and frame time measured |
| 5 | Audio, HUD, menus, settings | Every screen reviewed at desktop and small sizes |
| 6 | Release checks | Type check, unit, match and browser tests pass on the production build |

## Check results (2 January 2027)

| Check | Result |
|---|---|
| Type check | Clean |
| Simulation, map and match tests | 65 of 65 pass |
| Browser tests on the production build | 17 of 17 pass |
| Earlier game's own tests, in `legacy/` | 42 of 42 pass |
| Side balance, 126 bot matches over all maps and both modes | Madder 62, Woad 64 |
| Match length | 4.3 to 5.5 minutes on average |
| Bot falls on Quilt Isles | 2 to 3 per match |
| Browser frame rate in play at 1280x720, RTX 5070 Laptop GPU | 80 to 180 fps with several games open at once |

Not checked by a person yet: how the mouse feels, how it sounds, and a physical gamepad.

## Ideas for later

- Bots use the eyelets built into Denim Quarter and Quilt Isles, but never sew their own.
- Touch controls. The menus fit a phone, but play needs a keyboard and mouse or a gamepad.
- Online play. It would need a server; the simulation is already repeatable from a seed and free of browser code.

## Code layout

- `src/sim/`: the whole game as plain data and functions. No Three.js, DOM, clocks or `Math.random`.
- `src/render/`: draws a simulation. Never changes it.
- `src/ui/`: React menus and HUD.
- `src/game.ts`: joins the three together, and owns the frame loop.
- `legacy/`: the earlier single-player wave game, kept complete and separate. Not shipped.
