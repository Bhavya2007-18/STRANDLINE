import type {
  AabbBounds,
  AabbSolid,
  JumpPad,
  MapZoneInfo,
  SectorId,
  SwingAnchor,
  Vec3,
} from '../../types';

export interface SectorLink {
  readonly to: SectorId;
  readonly kind: 'bridge' | 'avenue' | 'ring_road' | 'jump_pad' | 'grapple';
}

export interface SectorDefinition extends MapZoneInfo {
  readonly bounds: readonly AabbBounds[];
  readonly landmarks: readonly string[];
  readonly links: readonly SectorLink[];
}

export interface SubZoneDefinition {
  readonly id: string;
  readonly sectorId: SectorId;
  readonly name: string;
  readonly bounds: AabbBounds;
}

export interface WorldSpawnPoint {
  readonly id: string;
  readonly kind: 'ground' | 'air' | 'sniper';
  readonly position: Vec3;
  readonly sectorId: SectorId;
}

export interface TrainingCheckpoint {
  readonly id: string;
  readonly stage: 'parkour';
  readonly center: Vec3;
  readonly radius: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface TrafficLaneSpec {
  readonly id: string;
  readonly axis: 'x' | 'z';
  readonly laneOffset: number;
  readonly y: number;
  readonly minPos: number;
  readonly maxPos: number;
  readonly dir: 1 | -1;
  readonly count: number;
}

export interface DecorativeBuildingSpec {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly bottomY: number;
  readonly warm: boolean;
  readonly billboard: boolean;
}

export interface WorldDefinition {
  readonly halfExtent: number;
  readonly playableBounds: AabbBounds;
  readonly playerSpawn: Vec3;
  readonly playerSpawnYaw: number;
  readonly bossSpawn: Vec3;
  readonly initialBluePortal: { position: Vec3; normal: Vec3; up: Vec3; hostSolidId: string };
  readonly initialOrangePortal: { position: Vec3; normal: Vec3; up: Vec3; hostSolidId: string };
  readonly sectors: readonly SectorDefinition[];
  readonly subZones: readonly SubZoneDefinition[];
  readonly solids: readonly AabbSolid[];
  readonly anchors: readonly SwingAnchor[];
  readonly jumpPads: readonly JumpPad[];
  readonly spawnPoints: readonly WorldSpawnPoint[];
  readonly trainingCheckpoints: readonly TrainingCheckpoint[];
  readonly trafficLanes: readonly TrafficLaneSpec[];
  readonly outerHorizonBuildings: readonly DecorativeBuildingSpec[];
}

export const WORLD_HALF_EXTENT = 440;
export const PLAYER_SPAWN: Vec3 = { x: 0, y: 2.0, z: 36 };
export const PLAYER_SPAWN_YAW = 0;
export const BOSS_SPAWN_POS: Vec3 = { x: 0, y: 18.0, z: -2 };

export const INITIAL_BLUE_PORTAL = {
  position: { x: -4.55, y: 6.2, z: -2 },
  normal: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  hostSolidId: 'spire_pillar_l',
};

export const INITIAL_ORANGE_PORTAL = {
  position: { x: 0, y: 10.2, z: -39.85 },
  normal: { x: 0, y: 0, z: 1 },
  up: { x: 0, y: 1, z: 0 },
  hostSolidId: 'north_back_monolith',
};

export function inferSectorAt(x: number, z: number): SectorId {
  // Inner Central Spire core
  if (Math.abs(x) <= 22 && z >= -23 && z <= 23) {
    return 'central_spire';
  }
  // Primary cardinal dominance for the 5 Sky-Foundry sectors
  if (z > 23 && Math.abs(x) <= z * 1.15) return 'south_launch';
  if (z < -23 && Math.abs(x) <= -z * 1.15) return 'north_rampart';
  if (x > 22) return 'east_turbine';
  if (x < -22) return 'west_foundry';
  return 'central_spire';
}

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
    sectorId: inferSectorAt(cx, cz),
  };
}

/**
 * 32 Inner-to-Mid City Block Skyscrapers promoted from decorative visuals into authoritative
 * playable solids (fixes D04 so players, enemies, projectiles, portals, and grapple respect them).
 */
const CITY_BLOCK_SKYSCRAPER_SPECS: readonly [number, number, number, number, number][] = [
  // NE Quadrant City Blocks
  [68, -68, 30, 88, 30], [72, -148, 34, 118, 32], [148, -68, 32, 102, 34],
  [168, -162, 38, 134, 38], [295, -92, 36, 126, 36], [92, -310, 40, 142, 36],
  [324, -172, 38, 116, 38], [168, -324, 42, 138, 40],
  // NW Quadrant City Blocks
  [-68, -68, 30, 94, 30], [-72, -148, 34, 124, 32], [-148, -68, 32, 96, 34],
  [-168, -162, 38, 146, 38], [-295, -92, 36, 118, 36], [-92, -310, 40, 136, 36],
  [-324, -172, 38, 122, 38], [-168, -324, 42, 144, 40],
  // SE Quadrant City Blocks
  [68, 68, 30, 82, 30], [72, 148, 34, 112, 32], [148, 68, 32, 92, 34],
  [168, 162, 38, 128, 38], [295, 92, 36, 110, 36], [92, 310, 40, 124, 36],
  [324, 172, 38, 108, 38], [168, 324, 42, 132, 40],
  // SW Quadrant City Blocks
  [-68, 68, 30, 86, 30], [-72, 148, 34, 106, 32], [-148, 68, 32, 98, 34],
  [-168, 162, 38, 122, 38], [-295, 92, 36, 116, 36], [-92, 310, 40, 130, 36],
  [-324, 172, 38, 114, 38], [-168, 324, 42, 128, 40],
];

const CITY_BLOCK_SOLIDS: AabbSolid[] = CITY_BLOCK_SKYSCRAPER_SPECS.map(
  ([x, z, w, h, d], idx) => box(`city_block_${idx}`, x, -45, z, w, h, d, 'skyscraper', true, true),
);

/**
 * Continuous seamless Metropolis City Ground Floor spanning the ENTIRE ±440m playable world
 * (4×4 overlapping 221m slabs at maxY = 1.85, 0.15m below Y=2.0 core plazas => zero Z-fighting,
 * seamless <=0.56m step-up onto every avenue/plaza, and ZERO fall gaps anywhere on the map).
 */
const CITY_GROUND_SOLIDS: AabbSolid[] = (() => {
  const slabs: AabbSolid[] = [];
  const centers = [-330, -110, 110, 330];
  for (let gx = 0; gx < centers.length; gx++) {
    for (let gz = 0; gz < centers.length; gz++) {
      slabs.push(
        box(`city_ground_${gx}_${gz}`, centers[gx], -4.15, centers[gz], 221, 6.0, 221, 'concrete', true, false),
      );
    }
  }
  return slabs;
})();

/**
 * 4 Perimeter Containment Seawalls enclosing the ±440m playable metropolis boundary
 * so players can never fall off the edge of the world (wall-runnable & portalable).
 */
const PERIMETER_WALL_SOLIDS: AabbSolid[] = [
  box('perimeter_wall_n', 0, 1.85, -442, 888, 24, 4, 'concrete', true, true),
  box('perimeter_wall_s', 0, 1.85, 442, 888, 24, 4, 'concrete', true, true),
  box('perimeter_wall_e', 442, 1.85, 0, 4, 24, 888, 'concrete', true, true),
  box('perimeter_wall_w', -442, 1.85, 0, 4, 24, 888, 'concrete', true, true),
];

/**
 * Seamless stepped connector ramps eliminating drop gaps & >0.56m elevation ledges
 * between Center Plaza (2.0m) <-> East/West Decks (6.0m), North Plaza <-> Broadcast, and Outer Plazas.
 */
const CONNECTOR_RAMP_SOLIDS: AabbSolid[] = (() => {
  const ramps: AabbSolid[] = [];
  // Broad walkable step-ramps linking center_plaza (x=±13, y=2.0) smoothly up to east/west_deck (x=±23, y=6.0)
  for (let s = 0; s < 7; s++) {
    const topY = 2.5 + s * 0.5; // 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5 (each step = 0.5m <= 0.56m stepHeight)
    const xDist = 13.7 + s * 1.45;
    ramps.push(box(`east_connect_step_${s}`, xDist, 1.85, 6, 1.7, topY - 1.85, 8.5, 'concrete', false, false));
    ramps.push(box(`west_connect_step_${s}`, -xDist, 1.85, 6, 1.7, topY - 1.85, 8.5, 'concrete', false, false));
  }
  // North Midtown Plaza (3.0) -> North Avenue 2 (3.6) -> North Broadcast Plaza (4.5)
  ramps.push(box('north_step_mid_ave2', 0, 1.85, -253, 22, 3.3 - 1.85, 4, 'concrete', false, false));
  ramps.push(box('north_step_ave2_bcast', 0, 1.85, -331, 22, 4.05 - 1.85, 4, 'concrete', false, false));
  // East/West Expressway 2 (7.0) -> East Wind / West Bastion Plaza (8.5)
  ramps.push(box('east_step_exp2_wind_0', 318, 1.85, 2, 4, 7.5 - 1.85, 22, 'concrete', false, false));
  ramps.push(box('east_step_exp2_wind_1', 321, 1.85, 2, 4, 8.0 - 1.85, 22, 'concrete', false, false));
  ramps.push(box('west_step_exp2_bast_0', -318, 1.85, 2, 4, 7.5 - 1.85, 22, 'concrete', false, false));
  ramps.push(box('west_step_exp2_bast_1', -321, 1.85, 2, 4, 8.0 - 1.85, 22, 'concrete', false, false));
  return ramps;
})();

/**
 * 52 Outer Horizon Skyline Towers strictly outside the ±440m playable volume (radius >= 500m).
 * Never intersect playable space; verified by automated world consistency test.
 */
export const OUTER_HORIZON_BUILDINGS: readonly DecorativeBuildingSpec[] = Array.from(
  { length: 52 },
  (_, i) => {
    const angle = (i / 52) * Math.PI * 2 + (i % 3) * 0.04;
    const radius = 690 + (i % 5) * 155;
    const w = 36 + (i % 4) * 18;
    const d = 34 + ((i + 2) % 4) * 16;
    const h = 130 + (i % 6) * 58;
    return {
      id: `horizon_tower_${i}`,
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      w,
      h,
      d,
      bottomY: -45,
      warm: i % 2 === 0,
      billboard: i % 4 === 0,
    };
  },
);

const CORE_SOLIDS: AabbSolid[] = [
  // ==================== DOWNTOWN CORE (Preserves seamless tutorial, grapple & wall-run lanes) ====================
  box('south_deck', 0, 0, 34, 24, 2, 18, 'steel', true, false),
  box('south_portal_wall_l', -11.2, 2, 30, 1.6, 8, 8, 'portalPanel', true, true),
  box('south_portal_wall_r', 11.2, 2, 30, 1.6, 8, 8, 'portalPanel', true, true),

  box('south_bridge', 0, 0.6, 18.5, 9.5, 1.4, 14, 'road', true, false),

  box('center_plaza', 0, 0, 0, 26, 2, 24, 'steel', true, false),
  box('spire_pillar_l', -6.8, 2, -2, 4.4, 28, 7, 'portalPanel', true, true),
  box('spire_pillar_r', 6.8, 2, -2, 4.4, 28, 7, 'portalPanel', true, true),
  box('spire_mid_deck', 0, 13, -2, 18, 1.6, 8, 'concrete', true, false),
  box('spire_crown_deck', 0, 26, -2, 20, 2, 10, 'steel', true, false),
  box('spire_crown_wall', 0, 28, -6.2, 14, 7.5, 1.6, 'portalPanel', true, true),
  box('spire_upper_tower_l', -14, 28, -2, 8, 56, 14, 'skyscraper', true, true),
  box('spire_upper_tower_r', 14, 28, -2, 8, 56, 14, 'skyscraper', true, true),
  box('spire_high_terrace', 0, 56, -2, 42, 3, 28, 'steel', true, false),
  box('spire_apex_deck', 0, 84, -2, 34, 3, 24, 'steel', true, false),
  box('spire_apex_monolith', 0, 87, -12, 26, 24, 3, 'portalPanel', true, true),

  box('north_bridge', 0, 0.8, -18, 8.5, 1.5, 13, 'road', true, false),
  box('north_deck', 0, 0.8, -33, 28, 1.8, 18, 'steel', true, false),
  box('north_back_monolith', 0, 2.6, -41, 18, 15, 2.2, 'portalPanel', true, true),
  box('north_cover_l', -8, 2.6, -29, 4.5, 3.0, 1.8, 'concrete', true, false),
  box('north_cover_r', 8, 2.6, -29, 4.5, 3.0, 1.8, 'concrete', true, false),

  box('east_deck', 32, 4, 2, 18, 2, 24, 'steel', true, false),
  box('east_upper_pad', 34, 14, -4, 12, 1.6, 12, 'concrete', true, false),
  box('east_portal_wall', 40.2, 6, 2, 1.8, 14, 14, 'portalPanel', true, true),
  box('east_ramp_step', 21.5, 2.5, 6, 7, 1.4, 7, 'concrete', true, false),

  box('west_deck', -32, 4, 2, 18, 2, 24, 'steel', true, false),
  box('west_upper_pad', -34, 14, -4, 12, 1.6, 12, 'concrete', true, false),
  box('west_portal_wall', -40.2, 6, 2, 1.8, 14, 14, 'portalPanel', true, true),
  box('west_ramp_step', -21.5, 2.5, 6, 7, 1.4, 7, 'concrete', true, false),

  box('wallrun_se', 15.5, 3.5, 19, 1.2, 7.5, 16, 'wallrun', true, true),
  box('wallrun_sw', -15.5, 3.5, 19, 1.2, 7.5, 16, 'wallrun', true, true),
  box('wallrun_ne', 18.5, 5.5, -18, 1.2, 8, 16, 'wallrun', true, true),
  box('wallrun_nw', -18.5, 5.5, -18, 1.2, 8, 16, 'wallrun', true, true),
  box('wallrun_high_e', 20, 15, 2, 1.2, 8.5, 18, 'wallrun', true, true),
  box('wallrun_high_w', -20, 15, 2, 1.2, 8.5, 18, 'wallrun', true, true),
  box('pad_ne', 26, 9, -27, 10, 1.8, 10, 'concrete', true, false),
  box('pad_nw', -26, 9, -27, 10, 1.8, 10, 'concrete', true, false),
  box('pad_se', 24, 5, 26, 9, 1.8, 9, 'concrete', true, false),
  box('pad_sw', -24, 5, 26, 9, 1.8, 9, 'concrete', true, false),
  box('vault_l', -7.5, 2, 8, 3.6, 1.5, 2.6, 'concrete', false, false),
  box('vault_r', 7.5, 2, 8, 3.6, 1.5, 2.6, 'concrete', false, false),

  // ==================== METROPOLIS GRAND AVENUES, CITY BLOCKS & PLAYABLE SKYSCRAPERS ====================
  box('south_avenue_1', 0, -0.5, 118, 22, 2.5, 150, 'road', true, false),
  box('south_mid_plaza', 0, -1, 215, 84, 3, 66, 'concrete', true, false),
  box('south_tower_w', -48, 0, 215, 26, 78, 34, 'skyscraper', true, true),
  box('south_tower_e', 48, 0, 215, 26, 86, 34, 'skyscraper', true, true),
  box('south_mid_portal_l', -34, 2, 215, 4, 34, 26, 'portalPanel', true, true),
  box('south_mid_portal_r', 34, 2, 215, 4, 34, 26, 'portalPanel', true, true),
  box('south_avenue_2', 0, -0.5, 295, 22, 2.5, 105, 'road', true, false),
  box('south_station_plaza', 0, -1, 372, 134, 3, 86, 'concrete', true, false),
  box('south_station_tower_l', -46, 2, 398, 24, 72, 24, 'skyscraper', true, true),
  box('south_station_tower_r', 46, 2, 398, 24, 72, 24, 'skyscraper', true, true),
  box('south_station_portal', 0, 2, 410, 56, 36, 4, 'portalPanel', true, true),
  box('south_wallrun_e1', 15, 4, 118, 2, 14, 64, 'wallrun', true, true),
  box('south_wallrun_w1', -15, 4, 118, 2, 14, 64, 'wallrun', true, true),
  box('south_wallrun_e2', 16, 4, 295, 2, 14, 58, 'wallrun', true, true),
  box('south_wallrun_w2', -16, 4, 295, 2, 14, 58, 'wallrun', true, true),

  box('north_avenue_1', 0, 0, -118, 22, 2.6, 152, 'road', true, false),
  box('north_midtown_plaza', 0, 0, -218, 120, 3, 86, 'concrete', true, false),
  box('north_midtown_skydeck', 0, 24, -218, 56, 3, 42, 'steel', true, false),
  box('north_tower_w', -64, 0, -218, 28, 96, 38, 'skyscraper', true, true),
  box('north_tower_e', 64, 0, -218, 28, 108, 38, 'skyscraper', true, true),
  box('north_radar_wall_l', -48, 3, -218, 4, 38, 40, 'portalPanel', true, true),
  box('north_radar_wall_r', 48, 3, -218, 4, 38, 40, 'portalPanel', true, true),
  box('north_avenue_2', 0, 1, -300, 22, 2.6, 94, 'road', true, false),
  box('north_broadcast_plaza', 0, 1, -374, 144, 3.5, 88, 'concrete', true, false),
  box('north_broadcast_monolith', 0, 4.5, -410, 92, 66, 6, 'portalPanel', true, true),
  box('north_broadcast_crown', 0, 42, -374, 72, 3, 38, 'steel', true, false),
  box('north_wallrun_e1', 15, 5, -118, 2, 15, 68, 'wallrun', true, true),
  box('north_wallrun_w1', -15, 5, -118, 2, 15, 68, 'wallrun', true, true),
  box('north_wallrun_e2', 16, 6, -300, 2, 15, 56, 'wallrun', true, true),
  box('north_wallrun_w2', -16, 6, -300, 2, 15, 56, 'wallrun', true, true),

  box('east_expressway_1', 112, 3.5, 2, 144, 2.5, 22, 'road', true, false),
  box('east_financial_plaza', 214, 3.5, 2, 96, 3, 112, 'concrete', true, false),
  box('east_fin_skydeck', 214, 26, 2, 48, 3, 56, 'steel', true, false),
  box('east_fin_tower_n', 214, 4, -64, 34, 112, 28, 'skyscraper', true, true),
  box('east_fin_tower_s', 214, 4, 68, 34, 94, 28, 'skyscraper', true, true),
  box('east_gen_monolith', 256, 6.5, 2, 5, 48, 54, 'portalPanel', true, true),
  box('east_expressway_2', 298, 4.5, 2, 86, 2.5, 22, 'road', true, false),
  box('east_wind_plaza', 370, 5, 2, 96, 3.5, 134, 'concrete', true, false),
  box('east_citadel_wall', 412, 8.5, 2, 6, 64, 88, 'portalPanel', true, true),
  box('east_wallrun_n1', 112, 8, -14, 66, 15, 2, 'wallrun', true, true),
  box('east_wallrun_s1', 112, 8, 18, 66, 15, 2, 'wallrun', true, true),
  box('east_wallrun_n2', 298, 9, -15, 54, 15, 2, 'wallrun', true, true),
  box('east_wallrun_s2', 298, 9, 19, 54, 15, 2, 'wallrun', true, true),

  box('west_expressway_1', -112, 3.5, 2, 144, 2.5, 22, 'road', true, false),
  box('west_metro_plaza', -214, 3.5, 2, 96, 3, 112, 'concrete', true, false),
  box('west_metro_skydeck', -214, 26, 2, 48, 3, 56, 'steel', true, false),
  box('west_metro_tower_n', -214, 4, -64, 34, 102, 28, 'skyscraper', true, true),
  box('west_metro_tower_s', -214, 4, 68, 34, 88, 28, 'skyscraper', true, true),
  box('west_smelter_monolith', -256, 6.5, 2, 5, 48, 54, 'portalPanel', true, true),
  box('west_expressway_2', -298, 4.5, 2, 86, 2.5, 22, 'road', true, false),
  box('west_bastion_plaza', -370, 5, 2, 96, 3.5, 134, 'concrete', true, false),
  box('west_bastion_wall', -412, 8.5, 2, 6, 64, 88, 'portalPanel', true, true),
  box('west_wallrun_n1', -112, 8, -14, 66, 15, 2, 'wallrun', true, true),
  box('west_wallrun_s1', -112, 8, 18, 66, 15, 2, 'wallrun', true, true),
  box('west_wallrun_n2', -298, 9, -15, 54, 15, 2, 'wallrun', true, true),
  box('west_wallrun_s2', -298, 9, 19, 54, 15, 2, 'wallrun', true, true),

  // Outer Skyline Districts & Ring Highways
  box('district_ne', 248, 16, -248, 108, 4, 108, 'concrete', true, false),
  box('district_ne_tower', 268, 20, -278, 36, 118, 36, 'skyscraper', true, true),
  box('district_ne_portal', 228, 20, -296, 36, 44, 5, 'portalPanel', true, true),
  box('ring_road_ne_n', 128, 10, -234, 148, 3, 20, 'road', true, false),
  box('ring_road_ne_e', 234, 10, -128, 20, 3, 148, 'road', true, false),
  box('ring_wallrun_ne', 180, 16, -218, 62, 16, 2, 'wallrun', true, true),

  box('district_nw', -248, 16, -248, 108, 4, 108, 'concrete', true, false),
  box('district_nw_tower', -268, 20, -278, 36, 124, 36, 'skyscraper', true, true),
  box('district_nw_portal', -228, 20, -296, 36, 44, 5, 'portalPanel', true, true),
  box('ring_road_nw_n', -128, 10, -234, 148, 3, 20, 'road', true, false),
  box('ring_road_nw_w', -234, 10, -128, 20, 3, 148, 'road', true, false),
  box('ring_wallrun_nw', -180, 16, -218, 62, 16, 2, 'wallrun', true, true),

  box('district_se', 248, 14, 248, 108, 4, 108, 'concrete', true, false),
  box('district_se_tower', 268, 18, 278, 36, 106, 36, 'skyscraper', true, true),
  box('district_se_portal', 228, 18, 296, 36, 44, 5, 'portalPanel', true, true),
  box('ring_road_se_s', 128, 9, 232, 148, 3, 20, 'road', true, false),
  box('ring_road_se_e', 234, 9, 128, 20, 3, 148, 'road', true, false),
  box('ring_wallrun_se', 180, 15, 216, 62, 16, 2, 'wallrun', true, true),

  box('district_sw', -248, 14, 248, 108, 4, 108, 'concrete', true, false),
  box('district_sw_tower', -268, 18, 278, 36, 110, 36, 'skyscraper', true, true),
  box('district_sw_portal', -228, 18, 296, 36, 44, 5, 'portalPanel', true, true),
  box('ring_road_sw_s', -128, 9, 232, 148, 3, 20, 'road', true, false),
  box('ring_road_sw_w', -234, 9, 128, 20, 3, 148, 'road', true, false),
  box('ring_wallrun_sw', -180, 15, 216, 62, 16, 2, 'wallrun', true, true),

  box('midtown_tower_ne', 124, 0, -124, 38, 44, 38, 'skyscraper', true, true),
  box('midtown_tower_nw', -124, 0, -124, 38, 48, 38, 'skyscraper', true, true),
  box('midtown_tower_se', 124, 0, 124, 38, 40, 38, 'skyscraper', true, true),
  box('midtown_tower_sw', -124, 0, 124, 38, 42, 38, 'skyscraper', true, true),
];

export const ARENA_SOLIDS: AabbSolid[] = [
  ...CITY_GROUND_SOLIDS,
  ...CORE_SOLIDS,
  ...CONNECTOR_RAMP_SOLIDS,
  ...CITY_BLOCK_SOLIDS,
  ...PERIMETER_WALL_SOLIDS,
];

const RAW_ANCHORS: SwingAnchor[] = [
  { id: 'crane_south_c', x: 0, y: 24, z: 20, radius: 1.4 },
  { id: 'crane_south_e', x: 16, y: 22, z: 22, radius: 1.4 },
  { id: 'crane_south_w', x: -16, y: 22, z: 22, radius: 1.4 },
  { id: 'crane_spire_e', x: 14, y: 31, z: -2, radius: 1.6 },
  { id: 'crane_spire_w', x: -14, y: 31, z: -2, radius: 1.6 },
  { id: 'crane_spire_top', x: 0, y: 37, z: -2, radius: 1.6 },
  { id: 'crane_spire_apex', x: 0, y: 112, z: -2, radius: 2.2 },
  { id: 'crane_east', x: 28, y: 26, z: 2, radius: 1.5 },
  { id: 'crane_west', x: -28, y: 26, z: 2, radius: 1.5 },
  { id: 'crane_north_c', x: 0, y: 27, z: -20, radius: 1.5 },
  { id: 'crane_north_e', x: 18, y: 25, z: -22, radius: 1.5 },
  { id: 'crane_north_w', x: -18, y: 25, z: -22, radius: 1.5 },
  { id: 'crane_far_n', x: 0, y: 29, z: -36, radius: 1.5 },

  { id: 'crane_s_line_1', x: 0, y: 36, z: 92, radius: 1.8 },
  { id: 'crane_s_line_2', x: 0, y: 40, z: 156, radius: 1.8 },
  { id: 'crane_s_hub', x: 0, y: 46, z: 215, radius: 2.0 },
  { id: 'crane_s_line_3', x: 0, y: 42, z: 292, radius: 1.8 },
  { id: 'crane_s_harbor_c', x: 0, y: 54, z: 365, radius: 2.0 },
  { id: 'crane_s_harbor_e', x: 42, y: 54, z: 365, radius: 1.8 },
  { id: 'crane_s_harbor_w', x: -42, y: 54, z: 365, radius: 1.8 },

  { id: 'crane_n_line_1', x: 0, y: 38, z: -92, radius: 1.8 },
  { id: 'crane_n_line_2', x: 0, y: 44, z: -156, radius: 1.8 },
  { id: 'crane_n_radar', x: 0, y: 54, z: -218, radius: 2.0 },
  { id: 'crane_n_line_3', x: 0, y: 48, z: -296, radius: 1.8 },
  { id: 'crane_n_apex_c', x: 0, y: 68, z: -370, radius: 2.2 },
  { id: 'crane_n_apex_e', x: 48, y: 56, z: -370, radius: 1.8 },
  { id: 'crane_n_apex_w', x: -48, y: 56, z: -370, radius: 1.8 },

  { id: 'crane_e_line_1', x: 92, y: 38, z: 2, radius: 1.8 },
  { id: 'crane_e_line_2', x: 154, y: 44, z: 2, radius: 1.8 },
  { id: 'crane_e_gen', x: 214, y: 56, z: 2, radius: 2.0 },
  { id: 'crane_e_line_3', x: 294, y: 48, z: 2, radius: 1.8 },
  { id: 'crane_e_citadel', x: 366, y: 64, z: 2, radius: 2.2 },

  { id: 'crane_w_line_1', x: -92, y: 38, z: 2, radius: 1.8 },
  { id: 'crane_w_line_2', x: -154, y: 44, z: 2, radius: 1.8 },
  { id: 'crane_w_smelter', x: -214, y: 56, z: 2, radius: 2.0 },
  { id: 'crane_w_line_3', x: -294, y: 48, z: 2, radius: 1.8 },
  { id: 'crane_w_bastion', x: -366, y: 64, z: 2, radius: 2.2 },

  { id: 'crane_diag_ne_1', x: 96, y: 66, z: -96, radius: 1.9 },
  { id: 'crane_diag_ne_2', x: 184, y: 74, z: -184, radius: 2.0 },
  { id: 'crane_sanc_ne', x: 248, y: 84, z: -248, radius: 2.2 },

  { id: 'crane_diag_nw_1', x: -96, y: 66, z: -96, radius: 1.9 },
  { id: 'crane_diag_nw_2', x: -184, y: 74, z: -184, radius: 2.0 },
  { id: 'crane_sanc_nw', x: -248, y: 84, z: -248, radius: 2.2 },

  { id: 'crane_diag_se_1', x: 96, y: 62, z: 96, radius: 1.9 },
  { id: 'crane_diag_se_2', x: 184, y: 70, z: 184, radius: 2.0 },
  { id: 'crane_sanc_se', x: 248, y: 80, z: 248, radius: 2.2 },

  { id: 'crane_diag_sw_1', x: -96, y: 62, z: 96, radius: 1.9 },
  { id: 'crane_diag_sw_2', x: -184, y: 70, z: 184, radius: 2.0 },
  { id: 'crane_sanc_sw', x: -248, y: 80, z: 248, radius: 2.2 },
];

export const SWING_ANCHORS: SwingAnchor[] = RAW_ANCHORS.map((a) => ({
  ...a,
  sectorId: inferSectorAt(a.x, a.z),
}));

const RAW_JUMP_PADS: JumpPad[] = [
  { id: 'jp_south_l', x: -8.5, y: 2.0, z: 27, radius: 2.1, boostY: 21, boostDirX: -3, boostDirZ: -9 },
  { id: 'jp_south_r', x: 8.5, y: 2.0, z: 27, radius: 2.1, boostY: 21, boostDirX: 3, boostDirZ: -9 },
  { id: 'jp_center_n', x: 0, y: 2.0, z: -9, radius: 2.2, boostY: 28, boostDirX: 0, boostDirZ: -5 },
  { id: 'jp_spire_mid', x: 0, y: 28.0, z: 0, radius: 2.4, boostY: 36, boostDirX: 0, boostDirZ: 0 },
  { id: 'jp_spire_high', x: 0, y: 59.0, z: 6, radius: 2.5, boostY: 34, boostDirX: 0, boostDirZ: -4 },
  { id: 'jp_east', x: 26, y: 6.0, z: 9, radius: 2.1, boostY: 22, boostDirX: -5, boostDirZ: -6 },
  { id: 'jp_west', x: -26, y: 6.0, z: 9, radius: 2.1, boostY: 22, boostDirX: 5, boostDirZ: -6 },
  { id: 'jp_north', x: 0, y: 2.6, z: -26, radius: 2.1, boostY: 23, boostDirX: 0, boostDirZ: 7 },

  { id: 'jp_south_out', x: 0, y: 2.0, z: 42, radius: 2.8, boostY: 28, boostDirX: 0, boostDirZ: 46 },
  { id: 'jp_s_hub_n', x: 0, y: 2.0, z: 188, radius: 3.0, boostY: 30, boostDirX: 0, boostDirZ: -48 },
  { id: 'jp_s_hub_s', x: 0, y: 2.0, z: 242, radius: 3.0, boostY: 30, boostDirX: 0, boostDirZ: 46 },
  { id: 'jp_s_harbor_in', x: 0, y: 2.0, z: 336, radius: 3.2, boostY: 34, boostDirX: 0, boostDirZ: -52 },

  { id: 'jp_north_out', x: 0, y: 2.6, z: -40, radius: 2.8, boostY: 28, boostDirX: 0, boostDirZ: -46 },
  { id: 'jp_n_radar_s', x: 0, y: 3.0, z: -182, radius: 3.0, boostY: 30, boostDirX: 0, boostDirZ: 48 },
  { id: 'jp_n_radar_n', x: 0, y: 3.0, z: -252, radius: 3.0, boostY: 32, boostDirX: 0, boostDirZ: -48 },
  { id: 'jp_n_apex_in', x: 0, y: 4.5, z: -336, radius: 3.2, boostY: 36, boostDirX: 0, boostDirZ: 52 },

  { id: 'jp_east_out', x: 38, y: 6.0, z: 2, radius: 2.8, boostY: 28, boostDirX: 46, boostDirZ: 0 },
  { id: 'jp_e_gen_w', x: 172, y: 6.5, z: 2, radius: 3.0, boostY: 30, boostDirX: -48, boostDirZ: 0 },
  { id: 'jp_e_gen_e', x: 254, y: 6.5, z: 2, radius: 3.0, boostY: 30, boostDirX: 46, boostDirZ: 0 },
  { id: 'jp_e_cit_in', x: 326, y: 8.5, z: 2, radius: 3.2, boostY: 34, boostDirX: -52, boostDirZ: 0 },

  { id: 'jp_west_out', x: -38, y: 6.0, z: 2, radius: 2.8, boostY: 28, boostDirX: -46, boostDirZ: 0 },
  { id: 'jp_w_smelt_e', x: -172, y: 6.5, z: 2, radius: 3.0, boostY: 30, boostDirX: 48, boostDirZ: 0 },
  { id: 'jp_w_smelt_w', x: -254, y: 6.5, z: 2, radius: 3.0, boostY: 30, boostDirX: -46, boostDirZ: 0 },
  { id: 'jp_w_bast_in', x: -326, y: 8.5, z: 2, radius: 3.2, boostY: 34, boostDirX: 52, boostDirZ: 0 },

  { id: 'jp_sanc_ne', x: 204, y: 20.0, z: -204, radius: 3.2, boostY: 38, boostDirX: -42, boostDirZ: 42 },
  { id: 'jp_sanc_nw', x: -204, y: 20.0, z: -204, radius: 3.2, boostY: 38, boostDirX: 42, boostDirZ: 42 },
  { id: 'jp_sanc_se', x: 204, y: 18.0, z: 204, radius: 3.2, boostY: 38, boostDirX: -42, boostDirZ: -42 },
  { id: 'jp_sanc_sw', x: -204, y: 18.0, z: 204, radius: 3.2, boostY: 38, boostDirX: 42, boostDirZ: -42 },
];

export const JUMP_PADS: JumpPad[] = RAW_JUMP_PADS.map((jp) => ({
  ...jp,
  sectorId: inferSectorAt(jp.x, jp.z),
}));

/**
 * Five authoritative Sky-Foundry Citadel gameplay sectors (single source of truth for
 * WorldDefinition, HUD, Tactical Map, Encounter spawning, and Navigation).
 */
export const WORLD_SECTORS: readonly SectorDefinition[] = [
  {
    id: 'south_launch',
    name: 'South Launch Deck',
    x: 0,
    z: 180,
    elevation: '+2m to +86m',
    summary: 'Launch Plaza, South Transit Avenue, and Central Station flanked by twin glass high-rises and live traffic.',
    tactics: 'Web-swing along the South Avenue crane line above traffic or ride jump-catapults toward the Central Spire.',
    bounds: [{ minX: -220, maxX: 220, minY: -50, maxY: 160, minZ: 23, maxZ: 440 }],
    landmarks: ['South Launch Plaza', 'South Transit Avenue', 'Central Station Monolith'],
    links: [
      { to: 'central_spire', kind: 'bridge' },
      { to: 'east_turbine', kind: 'ring_road' },
      { to: 'west_foundry', kind: 'ring_road' },
    ],
  },
  {
    id: 'central_spire',
    name: 'Central Spire Citadel',
    x: 0,
    z: -2,
    elevation: '+2m to +112m',
    summary: 'The 112m twin-glass super-skyscraper and central sky-plaza linking every avenue and aerial combat lane.',
    tactics: 'Drop a portal on the +110m Apex Monolith to survey all sectors and dive-fling across the Spire plaza.',
    bounds: [{ minX: -22, maxX: 22, minY: -50, maxY: 160, minZ: -23, maxZ: 23 }],
    landmarks: ['Central Spire Plaza', 'Spire Crown Deck', 'Apex Monolith (+112m)'],
    links: [
      { to: 'south_launch', kind: 'bridge' },
      { to: 'north_rampart', kind: 'bridge' },
      { to: 'east_turbine', kind: 'jump_pad' },
      { to: 'west_foundry', kind: 'jump_pad' },
    ],
  },
  {
    id: 'west_foundry',
    name: 'West Foundry Deck',
    x: -214,
    z: 2,
    elevation: '+6m to +124m',
    summary: 'West Terrace, Metro Expressway, Smelter Monolith, and NW/SW Industrial Towers with billboard wall-run lanes.',
    tactics: 'Chain wall-runs along the expressway fins to flank shielded Aegis turrets and strike their rear cores.',
    bounds: [{ minX: -440, maxX: -22, minY: -50, maxY: 160, minZ: -320, maxZ: 320 }],
    landmarks: ['West Terrace', 'West Metro Expressway', 'Smelter Monolith', 'NW Tech District'],
    links: [
      { to: 'central_spire', kind: 'avenue' },
      { to: 'south_launch', kind: 'ring_road' },
      { to: 'north_rampart', kind: 'ring_road' },
    ],
  },
  {
    id: 'east_turbine',
    name: 'East Turbine Deck',
    x: 214,
    z: 2,
    elevation: '+6m to +118m',
    summary: 'East Terrace, Financial Expressway, Wind-Turbine Citadel, and NE/SE Corporate Skyscraper canyons.',
    tactics: 'Grapple skyscraper crowns and place elevated portals for aerial carbine angles over the expressway.',
    bounds: [{ minX: 22, maxX: 440, minY: -50, maxY: 160, minZ: -320, maxZ: 320 }],
    landmarks: ['East Terrace', 'Financial Expressway', 'Wind-Turbine Citadel', 'NE Corporate Towers'],
    links: [
      { to: 'central_spire', kind: 'avenue' },
      { to: 'south_launch', kind: 'ring_road' },
      { to: 'north_rampart', kind: 'ring_road' },
    ],
  },
  {
    id: 'north_rampart',
    name: 'North Overlook Rampart',
    x: 0,
    z: -180,
    elevation: '+3m to +108m',
    summary: 'North Overlook, Midtown Skyline Boulevard, and Broadcast Plaza beneath the sweeping parabolic Radar Dish.',
    tactics: 'Prime portal-fling corridor: leap from the Midtown Skydeck into a street portal to rocket across Downtown.',
    bounds: [{ minX: -220, maxX: 220, minY: -50, maxY: 160, minZ: -440, maxZ: -23 }],
    landmarks: ['North Overlook Deck', 'Midtown Skydeck', 'Broadcast Monolith & Radar Dish'],
    links: [
      { to: 'central_spire', kind: 'bridge' },
      { to: 'east_turbine', kind: 'ring_road' },
      { to: 'west_foundry', kind: 'ring_road' },
    ],
  },
];

export const MAP_ZONES: MapZoneInfo[] = WORLD_SECTORS.map(
  ({ id, name, x, z, elevation, summary, tactics }) => ({
    id,
    name,
    x,
    z,
    elevation,
    summary,
    tactics,
  }),
);

/** City district sub-zones nested inside the 5 authoritative Sky-Foundry sectors. */
export const WORLD_SUBZONES: readonly SubZoneDefinition[] = [
  { id: 'ne_corporate', sectorId: 'east_turbine', name: 'NE CORPORATE TOWERS', bounds: { minX: 135, maxX: 440, minY: -50, maxY: 180, minZ: -440, maxZ: -135 } },
  { id: 'nw_tech', sectorId: 'west_foundry', name: 'NW TECH DISTRICT', bounds: { minX: -440, maxX: -135, minY: -50, maxY: 180, minZ: -440, maxZ: -135 } },
  { id: 'se_harbor', sectorId: 'east_turbine', name: 'SE HARBOR TOWERS', bounds: { minX: 135, maxX: 440, minY: -50, maxY: 180, minZ: 135, maxZ: 440 } },
  { id: 'sw_civic', sectorId: 'west_foundry', name: 'SW CIVIC TOWERS', bounds: { minX: -440, maxX: -135, minY: -50, maxY: 180, minZ: 135, maxZ: 440 } },
  { id: 'south_station', sectorId: 'south_launch', name: 'SOUTH CENTRAL STATION', bounds: { minX: -160, maxX: 160, minY: -50, maxY: 180, minZ: 290, maxZ: 440 } },
  { id: 'south_avenue', sectorId: 'south_launch', name: 'SOUTH TRANSIT AVENUE', bounds: { minX: -135, maxX: 135, minY: -50, maxY: 180, minZ: 65, maxZ: 290 } },
  { id: 'south_deck', sectorId: 'south_launch', name: 'SOUTH LAUNCH DECK', bounds: { minX: -48, maxX: 48, minY: -50, maxY: 180, minZ: 23, maxZ: 65 } },
  { id: 'north_broadcast', sectorId: 'north_rampart', name: 'NORTH BROADCAST PLAZA', bounds: { minX: -160, maxX: 160, minY: -50, maxY: 180, minZ: -440, maxZ: -290 } },
  { id: 'north_midtown', sectorId: 'north_rampart', name: 'NORTH MIDTOWN BLVD', bounds: { minX: -135, maxX: 135, minY: -50, maxY: 180, minZ: -290, maxZ: -65 } },
  { id: 'north_overlook', sectorId: 'north_rampart', name: 'NORTH OVERLOOK RAMPART', bounds: { minX: -48, maxX: 48, minY: -50, maxY: 180, minZ: -65, maxZ: -23 } },
  { id: 'east_wind', sectorId: 'east_turbine', name: 'EAST TURBINE CITADEL', bounds: { minX: 290, maxX: 440, minY: -50, maxY: 180, minZ: -135, maxZ: 135 } },
  { id: 'east_financial', sectorId: 'east_turbine', name: 'EAST FINANCIAL DISTRICT', bounds: { minX: 55, maxX: 290, minY: -50, maxY: 180, minZ: -135, maxZ: 135 } },
  { id: 'east_terrace', sectorId: 'east_turbine', name: 'EAST TURBINE DECK', bounds: { minX: 19, maxX: 55, minY: -50, maxY: 180, minZ: -48, maxZ: 48 } },
  { id: 'west_bastion', sectorId: 'west_foundry', name: 'WEST INDUSTRIAL TOWERS', bounds: { minX: -440, maxX: -290, minY: -50, maxY: 180, minZ: -135, maxZ: 135 } },
  { id: 'west_metro', sectorId: 'west_foundry', name: 'WEST METRO EXPRESSWAY', bounds: { minX: -290, maxX: -55, minY: -50, maxY: 180, minZ: -135, maxZ: 135 } },
  { id: 'west_terrace', sectorId: 'west_foundry', name: 'WEST FOUNDRY DECK', bounds: { minX: -55, maxX: -19, minY: -50, maxY: 180, minZ: -48, maxZ: 48 } },
  { id: 'central_spire_plaza', sectorId: 'central_spire', name: 'CENTRAL SPIRE CITADEL', bounds: { minX: -22, maxX: 22, minY: -50, maxY: 180, minZ: -23, maxZ: 23 } },
];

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
    { x: 0, y: 2.05, z: 215 },
    { x: 0, y: 2.05, z: 365 },
    { x: 0, y: 3.05, z: -218 },
    { x: 0, y: 4.55, z: -365 },
    { x: 214, y: 6.55, z: 2 },
    { x: 362, y: 8.55, z: 2 },
    { x: -214, y: 6.55, z: 2 },
    { x: -362, y: 8.55, z: 2 },
    { x: 248, y: 20.05, z: -248 },
    { x: -248, y: 20.05, z: -248 },
    { x: 248, y: 18.05, z: 248 },
    { x: -248, y: 18.05, z: 248 },
  ],
  air: [
    { x: -12, y: 12, z: 4 },
    { x: 12, y: 12, z: 4 },
    { x: 0, y: 16, z: -16 },
    { x: 24, y: 16, z: -12 },
    { x: -24, y: 16, z: -12 },
    { x: 16, y: 11, z: 14 },
    { x: -16, y: 11, z: 14 },
    { x: 0, y: 24, z: 118 },
    { x: 0, y: 28, z: 215 },
    { x: 0, y: 26, z: -118 },
    { x: 0, y: 32, z: -218 },
    { x: 118, y: 26, z: 2 },
    { x: 214, y: 32, z: 2 },
    { x: -118, y: 26, z: 2 },
    { x: -214, y: 32, z: 2 },
    { x: 124, y: 58, z: -124 },
    { x: -124, y: 62, z: -124 },
    { x: 124, y: 54, z: 124 },
    { x: -124, y: 56, z: 124 },
  ],
  sniper: [
    { x: 0, y: 28.05, z: -1 },
    { x: 34, y: 15.65, z: -4 },
    { x: -34, y: 15.65, z: -4 },
    { x: 26, y: 10.85, z: -27 },
    { x: -26, y: 10.85, z: -27 },
    { x: 0, y: 59.05, z: -2 },
    { x: 0, y: 27.05, z: -218 },
    { x: 214, y: 29.05, z: 2 },
    { x: -214, y: 29.05, z: 2 },
    { x: 124, y: 44.05, z: -124 },
    { x: -124, y: 48.05, z: -124 },
  ],
};

const WORLD_SPAWN_POINTS: WorldSpawnPoint[] = [
  ...ENEMY_SPAWN_POINTS.ground.map((p, i) => ({
    id: `sp_ground_${i}`,
    kind: 'ground' as const,
    position: p,
    sectorId: inferSectorAt(p.x, p.z),
  })),
  ...ENEMY_SPAWN_POINTS.air.map((p, i) => ({
    id: `sp_air_${i}`,
    kind: 'air' as const,
    position: p,
    sectorId: inferSectorAt(p.x, p.z),
  })),
  ...ENEMY_SPAWN_POINTS.sniper.map((p, i) => ({
    id: `sp_sniper_${i}`,
    kind: 'sniper' as const,
    position: p,
    sectorId: inferSectorAt(p.x, p.z),
  })),
];

export const TRAFFIC_LANES: readonly TrafficLaneSpec[] = [
  { id: 'south_nb', axis: 'z', laneOffset: 5.2, y: 2.0, minPos: 48, maxPos: 344, dir: -1, count: 6 },
  { id: 'south_sb', axis: 'z', laneOffset: -5.2, y: 2.0, minPos: 48, maxPos: 344, dir: 1, count: 6 },
  { id: 'north_nb', axis: 'z', laneOffset: 5.2, y: 2.6, minPos: -344, maxPos: -48, dir: -1, count: 6 },
  { id: 'north_sb', axis: 'z', laneOffset: -5.2, y: 2.6, minPos: -344, maxPos: -48, dir: 1, count: 6 },
  { id: 'east_eb', axis: 'x', laneOffset: 7.2, y: 6.0, minPos: 46, maxPos: 340, dir: 1, count: 6 },
  { id: 'east_wb', axis: 'x', laneOffset: -3.2, y: 6.0, minPos: 46, maxPos: 340, dir: -1, count: 6 },
  { id: 'west_eb', axis: 'x', laneOffset: 7.2, y: 6.0, minPos: -340, maxPos: -46, dir: 1, count: 6 },
  { id: 'west_wb', axis: 'x', laneOffset: -3.2, y: 6.0, minPos: -340, maxPos: -46, dir: -1, count: 6 },
];

export const TRAINING_CHECKPOINTS: readonly TrainingCheckpoint[] = [
  // Positioned right along the inner Parkour corridors (after wallrun_se / wallrun_sw or center plaza jump pads)
  { id: 'tut_parkour_center', stage: 'parkour', center: { x: 0, y: 2.0, z: 4 }, radius: 14.5, minY: 1.5, maxY: 20 },
  { id: 'tut_parkour_east', stage: 'parkour', center: { x: 21.5, y: 4.0, z: 6 }, radius: 11.5, minY: 2.0, maxY: 22 },
  { id: 'tut_parkour_west', stage: 'parkour', center: { x: -21.5, y: 4.0, z: 6 }, radius: 11.5, minY: 2.0, maxY: 22 },
];

export const WORLD_DEFINITION: WorldDefinition = {
  halfExtent: WORLD_HALF_EXTENT,
  playableBounds: {
    minX: -WORLD_HALF_EXTENT,
    maxX: WORLD_HALF_EXTENT,
    minY: -20,
    maxY: 180,
    minZ: -WORLD_HALF_EXTENT,
    maxZ: WORLD_HALF_EXTENT,
  },
  playerSpawn: PLAYER_SPAWN,
  playerSpawnYaw: PLAYER_SPAWN_YAW,
  bossSpawn: BOSS_SPAWN_POS,
  initialBluePortal: INITIAL_BLUE_PORTAL,
  initialOrangePortal: INITIAL_ORANGE_PORTAL,
  sectors: WORLD_SECTORS,
  subZones: WORLD_SUBZONES,
  solids: ARENA_SOLIDS,
  anchors: SWING_ANCHORS,
  jumpPads: JUMP_PADS,
  spawnPoints: WORLD_SPAWN_POINTS,
  trainingCheckpoints: TRAINING_CHECKPOINTS,
  trafficLanes: TRAFFIC_LANES,
  outerHorizonBuildings: OUTER_HORIZON_BUILDINGS,
};

export function getSubZoneAt(x: number, z: number): SubZoneDefinition {
  for (let i = 0; i < WORLD_SUBZONES.length; i++) {
    const sz = WORLD_SUBZONES[i];
    const b = sz.bounds;
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      return sz;
    }
  }
  const fallbackSector = inferSectorAt(x, z);
  const sector = WORLD_SECTORS.find((s) => s.id === fallbackSector) ?? WORLD_SECTORS[1];
  return {
    id: sector.id,
    sectorId: sector.id,
    name: sector.name.toUpperCase(),
    bounds: sector.bounds[0],
  };
}

export function getSectorAt(x: number, z: number): SectorDefinition {
  const sz = getSubZoneAt(x, z);
  return WORLD_SECTORS.find((s) => s.id === sz.sectorId) ?? WORLD_SECTORS[1];
}

export function getZoneNameAt(x: number, z: number): string {
  return getSubZoneAt(x, z).name;
}

export function getAdjacentSectors(sectorId: SectorId): SectorId[] {
  const sector = WORLD_SECTORS.find((s) => s.id === sectorId);
  if (!sector) return ['central_spire'];
  return [sectorId, ...sector.links.map((l) => l.to)];
}
