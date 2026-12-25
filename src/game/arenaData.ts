import type { AabbSolid, JumpPad, MapZoneInfo, SwingAnchor, Vec3 } from './types';

function box(
  id: string,
  cx: number,
  bottomY: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  material: AabbSolid['material'],
  portalable = false,
  wallRunnable = false,
): AabbSolid {
  return {
    id,
    minX: cx - w * 0.5,
    maxX: cx + w * 0.5,
    minY: bottomY,
    maxY: bottomY + h,
    minZ: cz - d * 0.5,
    maxZ: cz + d * 0.5,
    portalable,
    wallRunnable,
    material,
  };
}

export const PLAYER_SPAWN: Vec3 = { x: 0, y: 2.0, z: 36 };
export const PLAYER_SPAWN_YAW = 0; // faces -Z straight across Suspension Bridge toward Central Spire Citadel
export const BOSS_SPAWN_POS: Vec3 = { x: 0, y: 15.2, z: -2 };

export const ARENA_SOLIDS: AabbSolid[] = [
  // 1. South Launch Deck (Open Spawn Deck, Y top = 2.0)
  box('south_deck', 0, 0, 34, 24, 2, 18, 'steel', true, false),
  box('south_portal_wall_l', -11.2, 2, 30, 1.6, 8, 8, 'portalPanel', true, true),
  box('south_portal_wall_r', 11.2, 2, 30, 1.6, 8, 8, 'portalPanel', true, true),

  // 2. South Suspension Bridge (seamless top Y = 2.0 connecting South Deck to Central Plaza)
  box('south_bridge', 0, 0.6, 18.5, 9.5, 1.4, 14, 'concrete', true, false),

  // 3. Central Spire Citadel Plaza (Y top = 2.0) & Monumental Spire
  box('center_plaza', 0, 0, 0, 26, 2, 24, 'steel', true, false),
  box('spire_pillar_l', -6.8, 2, -2, 4.4, 28, 7, 'portalPanel', true, true),
  box('spire_pillar_r', 6.8, 2, -2, 4.4, 28, 7, 'portalPanel', true, true),
  box('spire_mid_deck', 0, 13, -2, 18, 1.6, 8, 'concrete', true, false),
  box('spire_crown_deck', 0, 26, -2, 20, 2, 10, 'steel', true, false),
  box('spire_crown_wall', 0, 28, -6.2, 14, 7.5, 1.6, 'portalPanel', true, true),

  // 4. North Suspension Bridge & Overlook Rampart
  box('north_bridge', 0, 0.8, -18, 8.5, 1.5, 13, 'concrete', true, false),
  box('north_deck', 0, 0.8, -33, 28, 1.8, 18, 'steel', true, false),
  box('north_back_monolith', 0, 2.6, -41, 18, 15, 2.2, 'portalPanel', true, true),
  box('north_cover_l', -8, 2.6, -29, 4.5, 3.0, 1.8, 'concrete', true, false),
  box('north_cover_r', 8, 2.6, -29, 4.5, 3.0, 1.8, 'concrete', true, false),

  // 5. East Turbine Deck (Elevated parkour platform at Y = 6.0)
  box('east_deck', 32, 4, 2, 18, 2, 24, 'steel', true, false),
  box('east_upper_pad', 34, 14, -4, 12, 1.6, 12, 'concrete', true, false),
  box('east_portal_wall', 40.2, 6, 2, 1.8, 14, 14, 'portalPanel', true, true),
  box('east_ramp_step', 21.5, 2.5, 6, 7, 1.4, 7, 'concrete', true, false),

  // 6. West Foundry Deck (Elevated parkour platform at Y = 6.0)
  box('west_deck', -32, 4, 2, 18, 2, 24, 'steel', true, false),
  box('west_upper_pad', -34, 14, -4, 12, 1.6, 12, 'concrete', true, false),
  box('west_portal_wall', -40.2, 6, 2, 1.8, 14, 14, 'portalPanel', true, true),
  box('west_ramp_step', -21.5, 2.5, 6, 7, 1.4, 7, 'concrete', true, false),

  // 7. Dedicated Wall-Run Chevron Fins
  box('wallrun_se', 15.5, 3.5, 19, 1.2, 7.5, 16, 'wallrun', true, true),
  box('wallrun_sw', -15.5, 3.5, 19, 1.2, 7.5, 16, 'wallrun', true, true),
  box('wallrun_ne', 18.5, 5.5, -18, 1.2, 8, 16, 'wallrun', true, true),
  box('wallrun_nw', -18.5, 5.5, -18, 1.2, 8, 16, 'wallrun', true, true),
  box('wallrun_high_e', 20, 15, 2, 1.2, 8.5, 18, 'wallrun', true, true),
  box('wallrun_high_w', -20, 15, 2, 1.2, 8.5, 18, 'wallrun', true, true),

  // 8. Corner Sky-Relay Platforms for aerial swing chains
  box('pad_ne', 26, 9, -27, 10, 1.8, 10, 'concrete', true, false),
  box('pad_nw', -26, 9, -27, 10, 1.8, 10, 'concrete', true, false),
  box('pad_se', 24, 5, 26, 9, 1.8, 9, 'concrete', true, false),
  box('pad_sw', -24, 5, 26, 9, 1.8, 9, 'concrete', true, false),

  // 9. Low tactical cover & parkour vault blocks on Center Plaza
  box('vault_l', -7.5, 2, 8, 3.6, 1.5, 2.6, 'concrete', false, false),
  box('vault_r', 7.5, 2, 8, 3.6, 1.5, 2.6, 'concrete', false, false),
];

export const SWING_ANCHORS: SwingAnchor[] = [
  { id: 'crane_south_c', x: 0, y: 24, z: 20, radius: 1.4 },
  { id: 'crane_south_e', x: 16, y: 22, z: 22, radius: 1.4 },
  { id: 'crane_south_w', x: -16, y: 22, z: 22, radius: 1.4 },
  { id: 'crane_spire_e', x: 14, y: 31, z: -2, radius: 1.6 },
  { id: 'crane_spire_w', x: -14, y: 31, z: -2, radius: 1.6 },
  { id: 'crane_spire_top', x: 0, y: 37, z: -2, radius: 1.6 },
  { id: 'crane_east', x: 28, y: 26, z: 2, radius: 1.5 },
  { id: 'crane_west', x: -28, y: 26, z: 2, radius: 1.5 },
  { id: 'crane_north_c', x: 0, y: 27, z: -20, radius: 1.5 },
  { id: 'crane_north_e', x: 18, y: 25, z: -22, radius: 1.5 },
  { id: 'crane_north_w', x: -18, y: 25, z: -22, radius: 1.5 },
  { id: 'crane_far_n', x: 0, y: 29, z: -36, radius: 1.5 },
];

export const JUMP_PADS: JumpPad[] = [
  { id: 'jp_south_l', x: -8.5, y: 2.0, z: 27, radius: 2.1, boostY: 21, boostDirX: -3, boostDirZ: -9 },
  { id: 'jp_south_r', x: 8.5, y: 2.0, z: 27, radius: 2.1, boostY: 21, boostDirX: 3, boostDirZ: -9 },
  { id: 'jp_center_n', x: 0, y: 2.0, z: -9, radius: 2.2, boostY: 24, boostDirX: 0, boostDirZ: -5 },
  { id: 'jp_east', x: 26, y: 6.0, z: 9, radius: 2.1, boostY: 22, boostDirX: -5, boostDirZ: -6 },
  { id: 'jp_west', x: -26, y: 6.0, z: 9, radius: 2.1, boostY: 22, boostDirX: 5, boostDirZ: -6 },
  { id: 'jp_north', x: 0, y: 2.6, z: -26, radius: 2.1, boostY: 23, boostDirX: 0, boostDirZ: 7 },
];

export const MAP_ZONES: MapZoneInfo[] = [
  {
    id: 'south_launch',
    name: 'South Launch Deck',
    x: 0,
    z: 34,
    elevation: '+2m Base',
    summary: 'Wide starting deck flanked by twin portal-ready calibration walls and dual kinetic jump-pads.',
    tactics: 'Sprint across the Suspension Span or launch off the twin jump-pads straight into an overhead crane swing.',
  },
  {
    id: 'central_spire',
    name: 'Central Spire Citadel',
    x: 0,
    z: -2,
    elevation: '+2m to +28m',
    summary: 'Three-tier landmark monolith with alabaster portal pillars, mid-arch deck, and high crown vantage.',
    tactics: 'Drop a portal on the high Spire Crown backboard to gain instant aerial superiority over waves and the Boss.',
  },
  {
    id: 'west_foundry',
    name: 'West Foundry Deck',
    x: -32,
    z: 2,
    elevation: '+6m / +15m',
    summary: 'Industrial sky-platform with spinning coolant turbine, upper gantry pad, and huge western portal wall.',
    tactics: 'Link a Chevron Wall-Run from South Deck straight onto West Foundry to flank Aegis shields.',
  },
  {
    id: 'east_turbine',
    name: 'East Turbine Deck',
    x: 32,
    z: 2,
    elevation: '+6m / +15m',
    summary: 'Mirrored aero-turbine platform with elevated sniper perch and wide portal-conductive facade.',
    tactics: 'Use the East jump-pad or high-altitude wall-run fin to chain speed back toward the Spire Crown.',
  },
  {
    id: 'north_rampart',
    name: 'North Overlook Rampart',
    x: 0,
    z: -33,
    elevation: '+3m to +18m',
    summary: 'Fortified northern deck backed by a massive 18m portal monolith and concrete tactical cover.',
    tactics: 'Great portal-fling exit wall: dive into a floor portal to rocket horizontally across the entire citadel.',
  },
];

export function getZoneNameAt(x: number, z: number): string {
  if (z > 23) return 'SOUTH LAUNCH DECK';
  if (z < -23) return 'NORTH OVERLOOK';
  if (x > 19) return 'EAST TURBINE DECK';
  if (x < -19) return 'WEST FOUNDRY DECK';
  return 'CENTRAL SPIRE CITADEL';
}

export const ENEMY_SPAWN_POINTS: {
  ground: Vec3[];
  air: Vec3[];
  sniper: Vec3[];
} = {
  ground: [
    { x: 0, y: 2.05, z: -4 },
    { x: -30, y: 6.05, z: 4 },
    { x: 30, y: 6.05, z: 4 },
    { x: -10, y: 2.65, z: -32 },
    { x: 10, y: 2.65, z: -32 },
    { x: 0, y: 14.65, z: -2 },
  ],
  air: [
    { x: -12, y: 12, z: 4 },
    { x: 12, y: 12, z: 4 },
    { x: 0, y: 16, z: -16 },
    { x: 24, y: 16, z: -12 },
    { x: -24, y: 16, z: -12 },
    { x: 16, y: 11, z: 14 },
    { x: -16, y: 11, z: 14 },
  ],
  sniper: [
    { x: 0, y: 28.05, z: -1 },
    { x: 34, y: 15.65, z: -4 },
    { x: -34, y: 15.65, z: -4 },
    { x: 26, y: 10.85, z: -27 },
    { x: -26, y: 10.85, z: -27 },
  ],
};

export const INITIAL_BLUE_PORTAL = {
  position: { x: -4.55, y: 6.2, z: -2 },
  normal: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
};

export const INITIAL_ORANGE_PORTAL = {
  position: { x: 0, y: 10.2, z: -39.85 },
  normal: { x: 0, y: 0, z: 1 },
  up: { x: 0, y: 1, z: 0 },
};
