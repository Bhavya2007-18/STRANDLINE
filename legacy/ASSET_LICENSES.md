# STRANDLINE — Asset & Dependency Licenses

All 3D models, environment architecture, PBR textures, normal/roughness maps, VFX, sound effects, ambient soundscapes, and dynamic synthesized music in **STRANDLINE** are **100% original procedural assets** generated locally at runtime inside the browser. No third-party copyrighted models, textures, characters, or audio tracks are bundled or loaded.

## Original Procedural Assets (Project Code)

| Asset Category | Source File(s) | Origin & License |
| --- | --- | --- |
| Sky-Foundry Citadel architecture, parabolic geodesic radar dish, sculpted floating cliff archipelago, gothic spires, waterfalls, spinning turbines, sky-vessels | `src/game/worldBuilder.ts`, `src/game/arenaData.ts`, `src/game/shaders.ts` | Original procedural Three.js geometry & GLSL shaders (MIT / Project License) |
| FPV Kinetic Carbine, Tri-Claw Portal Gun, Humanoid Runner Body, Portal Gates, Strider/Aegis/Viper/Sniper enemies, KAZE-ZERO Final Boss | `src/game/entityBuilder.ts` | Original procedural Three.js geometry (MIT / Project License) |
| PBR Diffuse, Sobel Tangent-Space Normal & Roughness maps (concrete, weathered titanium steel, moon-ceramic portal panels, chevron fins, basalt rock, foliage fronds, clouds, sunbeams, portal vortices) | `src/game/textures.ts` | Original HTML5 Canvas procedural generation (MIT / Project License) |
| Combat SFX, footsteps, wind/turbine ambience, and 4-state dynamic adaptive soundtrack | `src/game/audio.ts` | Original Web Audio API synthesis (MIT / Project License) |
| Emblem, reticle, tactical map SVG, and app icon | `src/components/*.tsx`, `public/icon.svg` | Original inline/static SVG (MIT / Project License) |

## Self-Hosted Web Fonts (Bundled Offline via Fontsource)

Bundled directly into the static build via `@fontsource/*` (Latin subsets only) so the game operates 100% offline with zero external CDN requests:

- **Chakra Petch** (`@fontsource/chakra-petch`) — SIL Open Font License 1.1
- **JetBrains Mono** (`@fontsource/jetbrains-mono`) — SIL Open Font License 1.1
- **Plus Jakarta Sans** (`@fontsource/plus-jakarta-sans`) — SIL Open Font License 1.1

## Open-Source Runtime Libraries

- **Three.js** (`three`) — MIT License
- **React & React DOM** (`react`, `react-dom`) — MIT License
- **Tailwind CSS** (`tailwindcss`, `@tailwindcss/vite`) — MIT License
- **Vite** (`vite`, `@vitejs/plugin-react`) — MIT License
