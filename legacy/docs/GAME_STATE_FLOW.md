# STRANDLINE — Game State Flow, Input Contexts & Browser Lifecycle

## 1. Encounter State Machine (`EncounterDirector`)

```mermaid
stateDiagram-v2
  [*] --> Initializing
  Initializing --> Title
  Title --> Training: Start Training
  Title --> WaveIntro: Arena Direct
  Training --> WaveIntro: Stage 7 Done / Skip [T]
  WaveIntro --> Combat: Intro Timer (1.15s)
  Combat --> WaveClear: Strict Completion Predicate
  WaveClear --> WaveIntro: Next Wave (2-9)
  WaveClear --> BossIntro: Wave 10 Omega (After Wave 9)
  BossIntro --> BossPhaseOne: Intro Done / Skip
  BossPhaseOne --> BossTransition: HP <= 50% (Once)
  BossTransition --> BossPhaseTwo: Transition Done / Skip
  BossPhaseTwo --> Victory: Boss Defeated
  Combat --> Defeat: Player HP = 0
  BossPhaseOne --> Defeat: Player HP = 0
  BossPhaseTwo --> Defeat: Player HP = 0
  Victory --> Title
  Defeat --> Title
  Victory --> WaveIntro: Restart
  Defeat --> WaveIntro: Restart
```

- **Overlay Stack:** `paused` and `mapOpen` are overlays allowed only from active gameplay states (`Training`, `WaveIntro`, `Combat`, `WaveClear`, `BossPhaseOne`, `BossPhaseTwo`). While active, `Simulation.step()` does not step and `StrandlineEngine` zeroes `physicsAccum`.
- **Validation:** `StateMachine` enforces `ENCOUNTER_TRANSITIONS`; illegal transitions throw in strict/test mode and log+ignore safely in production.

## 2. Input Context Routing (`InputManager`)

| Context | Active When | Gameplay Keys | P / Esc | Tab | T | Mouse |
|---|---|---|---|---|---|---|
| `Menu` | Title, Victory/Defeat, or any React modal open (`uiModalOpen=true`) | Off | Close React modal | Off | Off | UI |
| `Gameplay` | Active play (no modal/map/cinematic) | On (buffered into `InputIntent`) | Pause | Open Map | Skip Training | Look / Shoot / Swing |
| `Map` | Tactical Map open | Off | Close Map | Close Map | Off | UI |
| `Cinematic` | `BossIntro` or `BossTransition` | Off | Skip | Off | Skip | Skip |
| `Paused` | Pause modal (no sub-modal open) | Off | Resume | Off | Off | UI |

`App.tsx` synchronizes React modal state via `GameApplication.setUiModalOpen(settingsOpen || controlsModalTab !== null)`. While a modal is open, `StrandlineEngine` blocks `resumeGame()` and `requestPointerLock()`.

## 3. Browser Lifecycle Handling

- **Resize:** `ResizeObserver` updates camera aspect, renderer size, EffectComposer, and `CinematicGradeShader` resolution uniform.
- **Tab Visibility / Window Blur:** Clears held keys, emits grapple release, pauses active gameplay, and zeroes `physicsAccum` so returning focus never causes a catch-up simulation burst.
- **Pointer Lock Denied:** Smoothly falls back to click-drag look and arrow-key/gamepad camera controls.
- **Fullscreen Denied:** Promise rejections caught silently without crashing.
- **WebGL Context Lost / Restored:** `webglcontextlost` calls `preventDefault()`, stops rAF/timers, zeroes `physicsAccum`, and pauses active gameplay; `webglcontextrestored` recreates portal `WebGLRenderTarget`s and keeps the game paused cleanly until the player resumes.
- **Service Worker (`public/sw.js`):** Build plugin stamps a unique SHA-1 build hash into `dist/sw.js` (`strandline-static-<hash>`) so stale cached bundles are automatically purged on deploy.

## 4. Save Persistence & Clean Restart (`storage.ts` v4)

- **Persisted (`strandline_save_v4`):** `bestScore`, `bestClearTime`, `trainingCompleted`, `totalRuns`, `victories`, `settings` (graphics preset, exposure, bloom, FOV, sensitivity, audio volumes, accessibility). Never persists partial in-progress runs.
- **Migration:** Reads `strandline_save_v4`, falling back cleanly to `strandline_save_v3` and `strandline_best_score_v2`; recovers to sanitized defaults on corrupt JSON or out-of-range values.
- **Clean Restart (`Simulation.resetRun`):** Resets player kinematics, HP/ammo, enemies, perception, attack tokens, projectiles, damage queue, portals, style, score, traffic, jump-pad cooldowns, and tutorial counters without modifying saved settings or high-score records.
