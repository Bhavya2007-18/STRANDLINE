import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ARENA_SOLIDS,
  JUMP_PADS,
  OUTER_HORIZON_BUILDINGS,
  SWING_ANCHORS,
  TRAFFIC_LANES,
} from './arenaData';
import type { SimTrafficVehicle } from './sim/traversal/TraversalSystem';
import {
  createCloudDeckMaterial,
  createVolumetricShaftMaterial,
} from './shaders';
import type { ProceduralTextureSet } from './textures';

export interface SkyVessel {
  mesh: THREE.Group;
  radius: number;
  altitude: number;
  speed: number;
  phase: number;
}

export interface TrafficVisualSlot {
  id: string;
  mesh: THREE.Group;
  axis: 'x' | 'z';
  laneOffset: number;
  y: number;
  dir: 1 | -1;
}

export interface ArenaSceneObjects {
  anchorRings: THREE.Mesh[];
  jumpPadRings: THREE.Mesh[];
  turbineRotors: THREE.Object3D[];
  haloRings: THREE.Object3D[];
  radarDish: THREE.Object3D;
  conduitMaterials: THREE.MeshStandardMaterial[];
  lightShaftsGroup: THREE.Group;
  cloudLayerGroup: THREE.Group;
  foliageGroup: THREE.Group;
  skyMonoliths: THREE.Group;
  skyVessels: SkyVessel[];
  trafficVisuals: TrafficVisualSlot[];
  sky: Sky;
  sunDirection: THREE.Vector3;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  setShadowsEnabled: (enabled: boolean) => void;
  setFoliageDensity: (density: number) => void;
  syncTraffic: (vehicles: readonly SimTrafficVehicle[]) => void;
  update: (dt: number, elapsed: number, bossOverdrive: boolean, stormBlend: number) => void;
  dispose: () => void;
}

function scaleBoxUVsToWorld(
  geo: THREE.BoxGeometry,
  w: number,
  h: number,
  d: number,
  tileMeters: number,
  rotateTopForEastWestRoad = false,
): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const faceDims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let face = 0; face < 6; face++) {
    const [fw, fh] = faceDims[face];
    const su = Math.max(1, fw / tileMeters);
    const sv = Math.max(1, fh / tileMeters);
    for (let v = 0; v < 4; v++) {
      const idx = face * 4 + v;
      const u0 = uv.getX(idx);
      const v0 = uv.getY(idx);
      if (rotateTopForEastWestRoad && (face === 2 || face === 3)) {
        uv.setXY(idx, v0, u0 * su);
      } else if (face === 2 && !rotateTopForEastWestRoad && tileMeters === 22) {
        uv.setXY(idx, u0, v0 * sv);
      } else {
        uv.setXY(idx, u0 * su, v0 * sv);
      }
    }
  }
  uv.needsUpdate = true;
}

export function buildRealisticSky(scene: THREE.Scene): { sky: Sky; sunDirection: THREE.Vector3 } {
  const sky = new Sky();
  sky.scale.setScalar(4600);
  scene.add(sky);

  const uniforms = sky.material.uniforms;
  uniforms['rayleigh'].value = 1.9;
  uniforms['mieCoefficient'].value = 0.024;
  uniforms['mieDirectionalG'].value = 0.84;

  const phi = THREE.MathUtils.degToRad(74);
  const theta = THREE.MathUtils.degToRad(36);
  const sunDirection = new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
  uniforms['sunPosition'].value.copy(sunDirection);
  return { sky, sunDirection };
}

/**
 * Builds the 880m × 880m Sky-Foundry Citadel / Metropolis World directly from authoritative
 * WorldDefinition data:
 * - Merges all static solid boxes per material (fixes D29: ~180 draw calls -> 6 merged meshes)
 * - Promoted city-block skyscrapers are rendered through ARENA_SOLIDS (100% visual <-> collision parity, fixes D04)
 * - Outer horizon towers sit strictly outside the ±440m playable volume (radius >= 690m)
 * - Street traffic visuals sync directly from Simulation TraversalSystem vehicles
 */
export function buildArenaScene(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  enableShadows: boolean,
): ArenaSceneObjects {
  const anchorRings: THREE.Mesh[] = [];
  const jumpPadRings: THREE.Mesh[] = [];
  const turbineRotors: THREE.Object3D[] = [];
  const haloRings: THREE.Object3D[] = [];
  const conduitMaterials: THREE.MeshStandardMaterial[] = [];
  const skyVessels: SkyVessel[] = [];
  const trafficVisuals: TrafficVisualSlot[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const shadowCasters: THREE.Mesh[] = [];

  const { sky, sunDirection } = buildRealisticSky(scene);

  // ==================== Balanced PBR Material Palette ====================
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xf4f2ee,
    map: textures.concreteMap,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: textures.concreteRoughness,
    roughness: 0.9,
    metalness: 0.05,
    envMapIntensity: 0.85,
  });

  const cityGroundMat = new THREE.MeshStandardMaterial({
    color: 0x8d97a3,
    map: textures.concreteMap,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: textures.concreteRoughness,
    roughness: 0.92,
    metalness: 0.06,
    envMapIntensity: 0.72,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f6,
    map: textures.steelMap,
    normalMap: textures.steelNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.steelRoughness,
    roughness: 0.54,
    metalness: 0.7,
    envMapIntensity: 1.05,
  });

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.84,
    metalness: 0.06,
    envMapIntensity: 0.75,
  });

  const skyscraperMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.buildingGlassMap,
    normalMap: textures.buildingGlassNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.buildingGlassRoughness,
    roughness: 0.34,
    metalness: 0.62,
    emissive: 0xffffff,
    emissiveMap: textures.buildingGlassEmissive,
    emissiveIntensity: 0.52,
    envMapIntensity: 1.25,
  });

  const skyscraperWarmMat = new THREE.MeshStandardMaterial({
    color: 0xe6e2dc,
    map: textures.buildingGlassMap,
    normalMap: textures.buildingGlassNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: textures.buildingGlassRoughness,
    roughness: 0.38,
    metalness: 0.55,
    emissive: 0xffe4bd,
    emissiveMap: textures.buildingGlassEmissive,
    emissiveIntensity: 0.45,
    envMapIntensity: 1.15,
  });

  const portalPanelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.portalPanelMap,
    normalMap: textures.portalPanelNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: textures.portalPanelRoughness,
    roughness: 0.55,
    metalness: 0.14,
    envMapIntensity: 0.9,
  });

  const wallRunMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.wallRunMap,
    normalMap: textures.wallRunNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.46,
    metalness: 0.4,
    envMapIntensity: 0.95,
  });

  const darkTrussMat = new THREE.MeshStandardMaterial({
    color: 0x1e2631,
    roughness: 0.42,
    metalness: 0.78,
    envMapIntensity: 1.0,
  });

  const weatheredRustMat = new THREE.MeshStandardMaterial({
    color: 0x563d31,
    roughness: 0.84,
    metalness: 0.35,
  });

  const brushedTrimMat = new THREE.MeshStandardMaterial({
    color: 0x9aaaba,
    roughness: 0.3,
    metalness: 0.84,
    envMapIntensity: 1.15,
  });

  const ancientGoldMat = new THREE.MeshStandardMaterial({
    color: 0xc9a35d,
    roughness: 0.34,
    metalness: 0.8,
  });

  const glassRailMat = new THREE.MeshStandardMaterial({
    color: 0xd0e9f7,
    roughness: 0.1,
    metalness: 0.15,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });

  const mossGrassMat = new THREE.MeshStandardMaterial({
    color: 0x4b7040,
    roughness: 0.92,
    metalness: 0.02,
  });

  const foliageCardMat = new THREE.MeshStandardMaterial({
    map: textures.foliageMap,
    normalMap: textures.foliageNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    alphaTest: 0.38,
    roughness: 0.8,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x44362b,
    roughness: 0.94,
    metalness: 0.02,
  });

  const accentOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.95,
    roughness: 0.28,
    metalness: 0.25,
  });

  const accentCyanMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.15,
    roughness: 0.2,
    metalness: 0.2,
  });
  conduitMaterials.push(accentCyanMat);

  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff4db,
    emissive: 0xffd28a,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });

  const neonCyanSignMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const neonAmberSignMat = new THREE.MeshStandardMaterial({
    color: 0xfdba74,
    emissive: 0xf97316,
    emissiveIntensity: 1.15,
    roughness: 0.2,
  });

  const cloudDeckMat = createCloudDeckMaterial();
  cloudDeckMat.uniforms.uSunDir.value.copy(sunDirection);
  const shaftShaderMat = createVolumetricShaftMaterial();

  materials.push(
    concreteMat,
    cityGroundMat,
    steelMat,
    roadMat,
    skyscraperMat,
    skyscraperWarmMat,
    portalPanelMat,
    wallRunMat,
    darkTrussMat,
    weatheredRustMat,
    brushedTrimMat,
    ancientGoldMat,
    glassRailMat,
    mossGrassMat,
    foliageCardMat,
    barkMat,
    accentOrangeMat,
    accentCyanMat,
    lampGlowMat,
    neonCyanSignMat,
    neonAmberSignMat,
    cloudDeckMat,
    shaftShaderMat,
  );

  const arenaGroup = new THREE.Group();
  scene.add(arenaGroup);
  const dummy = new THREE.Object3D();

  // ==================== 1. Merged Static Solids Per Material (fixes D29 draw calls!) ====================
  const buckets: Record<string, THREE.BufferGeometry[]> = {
    concrete: [],
    cityGround: [],
    steel: [],
    road: [],
    skyscraper: [],
    skyscraperWarm: [],
    portalPanel: [],
    wallrun: [],
    darkTrim: [],
    goldTrim: [],
    brushedTrim: [],
  };
  const pierCoords: [number, number, number, number][] = [];

  const pushTranslatedBox = (
    bucketKey: keyof typeof buckets,
    w: number,
    h: number,
    d: number,
    cx: number,
    cy: number,
    cz: number,
    tileMeters?: number,
    rotateEW = false,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (tileMeters) scaleBoxUVsToWorld(g, w, h, d, tileMeters, rotateEW);
    g.translate(cx, cy, cz);
    buckets[bucketKey].push(g);
  };

  ARENA_SOLIDS.forEach((solid, idx) => {
    const w = solid.maxX - solid.minX;
    const h = solid.maxY - solid.minY;
    const d = solid.maxZ - solid.minZ;
    const cx = (solid.minX + solid.maxX) * 0.5;
    const cy = (solid.minY + solid.maxY) * 0.5;
    const cz = (solid.minZ + solid.maxZ) * 0.5;

    const isCityGround = solid.id.startsWith('city_ground_');
    const isPerimeterWall = solid.id.startsWith('perimeter_wall_');
    const isEastWestRoad = solid.material === 'road' && w > d;
    const tileMeters =
      isCityGround
        ? 18
        : solid.material === 'road'
          ? 22
          : solid.material === 'skyscraper'
            ? 24
            : solid.material === 'steel'
              ? 7.0
              : solid.material === 'portalPanel'
                ? 7.5
                : solid.material === 'wallrun'
                  ? 8.5
                  : 7.0;

    let bucketKey: keyof typeof buckets = isCityGround
      ? 'cityGround'
      : solid.material === 'trim'
        ? 'concrete'
        : solid.material;
    if (solid.material === 'skyscraper' && solid.id.startsWith('city_block_') && idx % 3 === 0) {
      bucketKey = 'skyscraperWarm';
    }
    pushTranslatedBox(bucketKey, w, h, d, cx, cy, cz, tileMeters, isEastWestRoad);

    // Highway viaduct piers & guardrails
    if (solid.material === 'road' && Math.max(w, d) >= 60) {
      for (let s = -1; s <= 1; s++) {
        const px = isEastWestRoad ? cx + s * (w * 0.34) : cx;
        const pz = isEastWestRoad ? cz : cz + s * (d * 0.34);
        pierCoords.push([px, solid.minY - 36, pz, Math.min(w, d) * 0.28]);
      }
      const railLen = Math.max(w, d);
      const halfSpan = Math.min(w, d) * 0.5 - 0.3;
      for (const side of [-1, 1]) {
        pushTranslatedBox(
          'darkTrim',
          isEastWestRoad ? railLen : 0.45,
          0.72,
          isEastWestRoad ? 0.45 : railLen,
          isEastWestRoad ? cx : cx + side * halfSpan,
          solid.maxY + 0.32,
          isEastWestRoad ? cz + side * halfSpan : cz,
        );
      }
    }

    // Playable Skyscraper rooftop details (merged parapet + HVAC)
    if (solid.material === 'skyscraper') {
      pushTranslatedBox('darkTrim', w + 0.6, 1.1, d + 0.6, cx, solid.maxY + 0.45, cz);
      pushTranslatedBox('steel', w * 0.36, 2.8, d * 0.36, cx + w * 0.16, solid.maxY + 1.4, cz - d * 0.14, 7);
    }

    // Deck coping trim (skip continuous ground tiles & perimeter walls)
    if (
      !isCityGround &&
      !isPerimeterWall &&
      (solid.material === 'steel' || solid.material === 'concrete') &&
      w >= 18 &&
      d >= 14
    ) {
      pushTranslatedBox('darkTrim', w + 0.42, 0.3, d + 0.42, cx, solid.maxY - 0.16, cz);
    }

    // Portal monolith framing
    if (solid.material === 'portalPanel') {
      pushTranslatedBox('darkTrim', w + 0.48, 0.5, d + 0.48, cx, solid.maxY + 0.25, cz);
      pushTranslatedBox('goldTrim', w + 0.62, 0.16, d + 0.62, cx, solid.maxY + 0.56, cz);
      if (h >= 12) {
        const conduitGeo = new THREE.CylinderGeometry(0.12, 0.12, h * 0.9, 6);
        geometries.push(conduitGeo);
        for (const sx of [-1, 1]) {
          const pipe = new THREE.Mesh(conduitGeo, accentCyanMat);
          pipe.position.set(cx + sx * (w * 0.5 + 0.36), cy, cz);
          arenaGroup.add(pipe);
        }
      }
    }

    // Wall-run frame rails
    if (solid.material === 'wallrun') {
      pushTranslatedBox('darkTrim', w + 0.3, 0.34, d + 0.34, cx, solid.maxY + 0.17, cz);
      pushTranslatedBox('darkTrim', w + 0.3, 0.34, d + 0.34, cx, solid.minY - 0.17, cz);
    }
  });

  const bucketMaterialMap: Record<string, THREE.Material> = {
    concrete: concreteMat,
    cityGround: cityGroundMat,
    steel: steelMat,
    road: roadMat,
    skyscraper: skyscraperMat,
    skyscraperWarm: skyscraperWarmMat,
    portalPanel: portalPanelMat,
    wallrun: wallRunMat,
    darkTrim: darkTrussMat,
    goldTrim: ancientGoldMat,
    brushedTrim: brushedTrimMat,
  };

  for (const [key, geos] of Object.entries(buckets)) {
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    geometries.push(merged);
    const mesh = new THREE.Mesh(merged, bucketMaterialMap[key]);
    const casts = key !== 'goldTrim' && key !== 'brushedTrim' && key !== 'cityGround';
    mesh.castShadow = enableShadows && casts;
    mesh.receiveShadow = enableShadows;
    arenaGroup.add(mesh);
    if (casts) shadowCasters.push(mesh);
  }

  // Batch highway viaduct piers
  const pierGeo = new THREE.CylinderGeometry(1.0, 1.35, 72, 8);
  geometries.push(pierGeo);
  const pierInst = new THREE.InstancedMesh(pierGeo, concreteMat, pierCoords.length);
  pierCoords.forEach(([px, py, pz, r], idx) => {
    dummy.position.set(px, py, pz);
    dummy.scale.set(r, 1, r);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    pierInst.setMatrixAt(idx, dummy.matrix);
  });
  pierInst.instanceMatrix.needsUpdate = true;
  arenaGroup.add(pierInst);

  // ==================== 2. Downtown Skywalk Bridges, Spire Crown & Broadcast Radar Tower ====================
  const addSuspensionSpan = (zStart: number, zEnd: number, deckY: number, halfWidth: number) => {
    const zMid = (zStart + zEnd) * 0.5;
    const spanLen = Math.abs(zEnd - zStart);
    for (const side of [-1, 1]) {
      const xPos = side * (halfWidth + 0.26);
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xPos, deckY, zStart),
        new THREE.Vector3(xPos, deckY + 4.8, zMid),
        new THREE.Vector3(xPos, deckY, zEnd),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 20, 0.22, 8, false);
      geometries.push(archGeo);
      arenaGroup.add(new THREE.Mesh(archGeo, darkTrussMat));

      const glassGeo = new THREE.BoxGeometry(0.08, 1.05, spanLen - 1.0);
      const railLightGeo = new THREE.BoxGeometry(0.14, 0.12, spanLen - 0.5);
      geometries.push(glassGeo, railLightGeo);
      const glass = new THREE.Mesh(glassGeo, glassRailMat);
      glass.position.set(xPos, deckY + 0.54, zMid);
      arenaGroup.add(glass);

      const railLight = new THREE.Mesh(railLightGeo, accentCyanMat);
      railLight.position.set(xPos - side * 0.1, deckY + 0.08, zMid);
      arenaGroup.add(railLight);
    }
  };
  addSuspensionSpan(25.2, 11.8, 2.0, 4.7);
  addSuspensionSpan(-11.8, -24.2, 2.3, 4.2);

  // Central Spire Crown (+124m)
  const spireCrown = new THREE.Group();
  const mastGeo = new THREE.CylinderGeometry(0.32, 1.9, 44, 10);
  const ringOuterGeo = new THREE.TorusGeometry(14.5, 0.52, 10, 44);
  const ringInnerGeo = new THREE.TorusGeometry(9.4, 0.32, 10, 36);
  const coreOrbGeo = new THREE.OctahedronGeometry(3.8, 2);
  geometries.push(mastGeo, ringOuterGeo, ringInnerGeo, coreOrbGeo);

  const mast = new THREE.Mesh(mastGeo, darkTrussMat);
  mast.position.set(0, 128, -2);
  spireCrown.add(mast);

  const coreOrb = new THREE.Mesh(coreOrbGeo, accentCyanMat);
  coreOrb.position.set(0, 124, -2);
  spireCrown.add(coreOrb);

  const haloOuter = new THREE.Mesh(ringOuterGeo, ancientGoldMat);
  haloOuter.position.set(0, 124, -2);
  haloOuter.rotation.x = Math.PI * 0.16;
  spireCrown.add(haloOuter);
  haloRings.push(haloOuter);

  const haloInner = new THREE.Mesh(ringInnerGeo, accentCyanMat);
  haloInner.position.set(0, 124, -2);
  haloInner.rotation.y = Math.PI * 0.35;
  spireCrown.add(haloInner);
  haloRings.push(haloInner);
  arenaGroup.add(spireCrown);

  // Sweeping Parabolic Broadcast Radar Dish (outside playable ±440m at Z = -478)
  const radarGroup = new THREE.Group();
  radarGroup.position.set(0, 78, -478);
  radarGroup.scale.setScalar(2.4);
  const baseTowerGeo = new THREE.CylinderGeometry(4.0, 5.8, 36, 14);
  geometries.push(baseTowerGeo);
  const radarTower = new THREE.Mesh(baseTowerGeo, darkTrussMat);
  radarTower.position.y = -14;
  radarGroup.add(radarTower);

  const radarDish = new THREE.Group();
  radarDish.position.set(0, 10, 4);
  radarDish.rotation.x = 0.56;
  const focal = 18.0;
  for (const rad of [4.2, 8.2, 12.2, 16.2, 20.0]) {
    const rGeo = new THREE.TorusGeometry(rad, rad > 18 ? 0.5 : 0.24, 8, 36);
    geometries.push(rGeo);
    const rMesh = new THREE.Mesh(rGeo, rad > 14 ? weatheredRustMat : darkTrussMat);
    rMesh.position.z = (rad * rad) / (4 * focal);
    radarDish.add(rMesh);
  }
  const ribPts: THREE.Vector3[] = [];
  for (let s = 0; s <= 8; s++) {
    const rad = 2.0 + (s / 8) * 18.0;
    ribPts.push(new THREE.Vector3(rad, 0, (rad * rad) / (4 * focal)));
  }
  const ribGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 12, 0.16, 6, false);
  geometries.push(ribGeo);
  for (let k = 0; k < 16; k++) {
    const rib = new THREE.Mesh(ribGeo, darkTrussMat);
    rib.rotation.z = (k * Math.PI * 2) / 16;
    radarDish.add(rib);
  }
  const feedMastGeo = new THREE.CylinderGeometry(0.32, 0.65, 15, 8);
  geometries.push(feedMastGeo);
  const feedMast = new THREE.Mesh(feedMastGeo, brushedTrimMat);
  feedMast.rotation.x = Math.PI / 2;
  feedMast.position.z = 8.0;
  radarDish.add(feedMast);
  radarGroup.add(radarDish);
  arenaGroup.add(radarGroup);

  // ==================== 3. Outer Horizon Metropolis Skyline (strictly outside ±440m, no shadow casting) ====================
  const skyMonoliths = new THREE.Group();
  const towerBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  scaleBoxUVsToWorld(towerBoxGeo, 36, 120, 36, 22);
  const spireTipGeo = new THREE.CylinderGeometry(0.15, 0.8, 1, 6);
  const billboardGeo = new THREE.BoxGeometry(16, 6, 0.5);
  geometries.push(towerBoxGeo, spireTipGeo, billboardGeo);

  const coolTowers = OUTER_HORIZON_BUILDINGS.filter((b) => !b.warm);
  const warmTowers = OUTER_HORIZON_BUILDINGS.filter((b) => b.warm);
  const coolInst = new THREE.InstancedMesh(towerBoxGeo, skyscraperMat, coolTowers.length);
  const warmInst = new THREE.InstancedMesh(towerBoxGeo, skyscraperWarmMat, warmTowers.length);
  const antennaInst = new THREE.InstancedMesh(
    spireTipGeo,
    brushedTrimMat,
    OUTER_HORIZON_BUILDINGS.length,
  );

  coolTowers.forEach((b, i) => {
    dummy.position.set(b.x, b.bottomY + b.h * 0.5, b.z);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    coolInst.setMatrixAt(i, dummy.matrix);
  });
  warmTowers.forEach((b, i) => {
    dummy.position.set(b.x, b.bottomY + b.h * 0.5, b.z);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    warmInst.setMatrixAt(i, dummy.matrix);
  });
  OUTER_HORIZON_BUILDINGS.forEach((b, i) => {
    const antH = 18 + (i % 4) * 12;
    dummy.position.set(b.x, b.bottomY + b.h + antH * 0.5, b.z);
    dummy.scale.set(1.2, antH, 1.2);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    antennaInst.setMatrixAt(i, dummy.matrix);
  });
  coolInst.instanceMatrix.needsUpdate = true;
  warmInst.instanceMatrix.needsUpdate = true;
  antennaInst.instanceMatrix.needsUpdate = true;
  skyMonoliths.add(coolInst, warmInst, antennaInst);

  // Holographic billboards on outer horizon towers
  const billboardTowers = OUTER_HORIZON_BUILDINGS.filter((b) => b.billboard);
  const cyanBoards = billboardTowers.filter((_, i) => i % 2 === 0);
  const amberBoards = billboardTowers.filter((_, i) => i % 2 === 1);
  const cyanBoardInst = new THREE.InstancedMesh(billboardGeo, neonCyanSignMat, cyanBoards.length);
  const amberBoardInst = new THREE.InstancedMesh(billboardGeo, neonAmberSignMat, amberBoards.length);

  cyanBoards.forEach((b, i) => {
    const faceZ = b.z > 0 ? -b.d * 0.5 - 0.5 : b.d * 0.5 + 0.5;
    dummy.position.set(b.x, b.bottomY + b.h * 0.72, b.z + faceZ);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    cyanBoardInst.setMatrixAt(i, dummy.matrix);
  });
  amberBoards.forEach((b, i) => {
    const faceX = b.x > 0 ? -b.w * 0.5 - 0.5 : b.w * 0.5 + 0.5;
    dummy.position.set(b.x + faceX, b.bottomY + b.h * 0.68, b.z);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    amberBoardInst.setMatrixAt(i, dummy.matrix);
  });
  cyanBoardInst.instanceMatrix.needsUpdate = true;
  amberBoardInst.instanceMatrix.needsUpdate = true;
  skyMonoliths.add(cyanBoardInst, amberBoardInst);

  // ==================== 4. Boulevard Streetlamps ====================
  const lampPoleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7.2, 6);
  const lampHeadGeo = new THREE.BoxGeometry(1.4, 0.24, 0.45);
  geometries.push(lampPoleGeo, lampHeadGeo);

  const lampSpots: [number, number, number, number][] = [];
  for (let z = 62; z <= 330; z += 36) {
    if (z > 180 && z < 250) continue;
    lampSpots.push([-10.2, 2.0, z, 0], [10.2, 2.0, z, Math.PI]);
    lampSpots.push([-10.2, 2.6, -z, 0], [10.2, 2.6, -z, Math.PI]);
  }
  for (let x = 62; x <= 326; x += 36) {
    if (x > 165 && x < 260) continue;
    lampSpots.push([x, 6.0, -8.2, -Math.PI / 2], [x, 6.0, 12.2, Math.PI / 2]);
    lampSpots.push([-x, 6.0, -8.2, -Math.PI / 2], [-x, 6.0, 12.2, Math.PI / 2]);
  }

  const poleInst = new THREE.InstancedMesh(lampPoleGeo, darkTrussMat, lampSpots.length);
  const headInst = new THREE.InstancedMesh(lampHeadGeo, lampGlowMat, lampSpots.length);
  lampSpots.forEach(([lx, ly, lz, rotY], idx) => {
    dummy.position.set(lx, ly + 3.6, lz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    const offX = Math.cos(rotY) * 0.65;
    const offZ = -Math.sin(rotY) * 0.65;
    dummy.position.set(lx + offX, ly + 7.1, lz + offZ);
    dummy.updateMatrix();
    headInst.setMatrixAt(idx, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  headInst.instanceMatrix.needsUpdate = true;
  arenaGroup.add(poleInst, headInst);

  // ==================== 5. Synced Street Traffic Vehicles & Aerial Shuttles ====================
  const carChassisGeo = new THREE.BoxGeometry(2.1, 0.78, 4.5);
  const carCabinGeo = new THREE.BoxGeometry(1.75, 0.62, 2.2);
  const busBodyGeo = new THREE.BoxGeometry(2.6, 2.2, 9.2);
  const busStripeGeo = new THREE.BoxGeometry(2.66, 0.26, 9.0);
  const lightBarGeo = new THREE.BoxGeometry(1.7, 0.2, 0.14);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 8);
  wheelGeo.rotateZ(Math.PI / 2);

  const carColors = [0xdce3eb, 0x263447, 0xc84b31, 0xe8b931, 0x3b6e8c, 0x4b5563];
  const carBodyMats = carColors.map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.28,
        metalness: 0.68,
        envMapIntensity: 1.15,
      }),
  );
  const carGlassMat = new THREE.MeshStandardMaterial({
    color: 0x111924,
    roughness: 0.12,
    metalness: 0.85,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });

  geometries.push(carChassisGeo, carCabinGeo, busBodyGeo, busStripeGeo, lightBarGeo, wheelGeo);
  materials.push(...carBodyMats, carGlassMat, headlightMat, taillightMat);

  const buildStreetVehicle = (isBus: boolean, colorIdx: number): THREE.Group => {
    const g = new THREE.Group();
    const mat = carBodyMats[colorIdx % carBodyMats.length];
    if (isBus) {
      const body = new THREE.Mesh(busBodyGeo, mat);
      body.position.y = 1.45;
      g.add(body);
      const stripe = new THREE.Mesh(busStripeGeo, accentCyanMat);
      stripe.position.y = 1.25;
      g.add(stripe);
      const hl = new THREE.Mesh(lightBarGeo, headlightMat);
      hl.position.set(0, 0.82, 4.62);
      g.add(hl);
      const tl = new THREE.Mesh(lightBarGeo, taillightMat);
      tl.position.set(0, 0.82, -4.62);
      g.add(tl);
    } else {
      const lower = new THREE.Mesh(carChassisGeo, mat);
      lower.position.y = 0.72;
      g.add(lower);
      const cabin = new THREE.Mesh(carCabinGeo, carGlassMat);
      cabin.position.set(0, 1.35, -0.2);
      g.add(cabin);
      const hl = new THREE.Mesh(lightBarGeo, headlightMat);
      hl.position.set(0, 0.72, 2.28);
      g.add(hl);
      const tl = new THREE.Mesh(lightBarGeo, taillightMat);
      tl.position.set(0, 0.72, -2.28);
      g.add(tl);
      for (const sx of [-1.02, 1.02]) {
        for (const sz of [-1.35, 1.35]) {
          const w = new THREE.Mesh(wheelGeo, darkTrussMat);
          w.position.set(sx, 0.36, sz);
          g.add(w);
        }
      }
    }
    return g;
  };

  let vIdx = 0;
  for (const lane of TRAFFIC_LANES) {
    const span = lane.maxPos - lane.minPos;
    for (let k = 0; k < lane.count; k++) {
      const isBus = k % 4 === 0;
      const id = `${lane.id}_${k}_${vIdx}`;
      const vMesh = buildStreetVehicle(isBus, vIdx++);
      const startPos = lane.minPos + ((k + 0.5) / lane.count) * span;
      if (lane.axis === 'z') {
        vMesh.position.set(lane.laneOffset, lane.y, startPos);
        vMesh.rotation.y = lane.dir > 0 ? 0 : Math.PI;
      } else {
        vMesh.position.set(startPos, lane.y, lane.laneOffset);
        vMesh.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      arenaGroup.add(vMesh);
      trafficVisuals.push({
        id,
        mesh: vMesh,
        axis: lane.axis,
        laneOffset: lane.laneOffset,
        y: lane.y,
        dir: lane.dir,
      });
    }
  }

  // 14 Aerial Sky-Shuttles
  const shuttleHullGeo = new THREE.ConeGeometry(1.6, 9.5, 5);
  const shuttleWingGeo = new THREE.BoxGeometry(9.2, 0.35, 2.4);
  const shuttleGlowGeo = new THREE.SphereGeometry(0.75, 8, 8);
  geometries.push(shuttleHullGeo, shuttleWingGeo, shuttleGlowGeo);

  for (let i = 0; i < 14; i++) {
    const vGroup = new THREE.Group();
    const hull = new THREE.Mesh(shuttleHullGeo, darkTrussMat);
    hull.rotation.x = Math.PI / 2;
    vGroup.add(hull);
    vGroup.add(new THREE.Mesh(shuttleWingGeo, brushedTrimMat));
    const engineGlow = new THREE.Mesh(shuttleGlowGeo, i % 2 === 0 ? accentCyanMat : accentOrangeMat);
    engineGlow.position.z = -4.8;
    vGroup.add(engineGlow);

    skyMonoliths.add(vGroup);
    skyVessels.push({
      mesh: vGroup,
      radius: 95 + i * 38,
      altitude: 42 + (i % 5) * 24,
      speed: (i % 2 === 0 ? 1 : -1) * (0.06 + (i % 3) * 0.025),
      phase: (i * Math.PI * 2) / 14,
    });
  }
  scene.add(skyMonoliths);

  // ==================== 6. Spinning Turbines & Boulevard Trees ====================
  const buildTurbine = (x: number, y: number, z: number, facingSign: number) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(x, y, z);
    const housingGeo = new THREE.TorusGeometry(3.6, 0.44, 10, 28);
    const pedGeo = new THREE.CylinderGeometry(0.58, 0.9, 1.6, 8);
    const hubGeo = new THREE.CylinderGeometry(0.5, 0.65, 0.78, 10);
    const bladeGeo = new THREE.BoxGeometry(0.15, 2.9, 0.52);
    geometries.push(housingGeo, pedGeo, hubGeo, bladeGeo);

    const housing = new THREE.Mesh(housingGeo, darkTrussMat);
    housing.rotation.y = Math.PI / 2;
    housing.position.y = 4.2;
    tGroup.add(housing);
    const ped = new THREE.Mesh(pedGeo, steelMat);
    ped.position.y = 0.8;
    tGroup.add(ped);
    const rotor = new THREE.Group();
    rotor.position.set(facingSign * 0.16, 4.2, 0);
    const hub = new THREE.Mesh(hubGeo, accentOrangeMat);
    hub.rotation.z = Math.PI / 2;
    rotor.add(hub);
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(bladeGeo, brushedTrimMat);
      const a = (i * Math.PI) / 3;
      b.position.set(0, Math.cos(a) * 1.6, Math.sin(a) * 1.6);
      b.rotation.x = a;
      b.rotation.y = 0.3;
      rotor.add(b);
    }
    tGroup.add(rotor);
    turbineRotors.push(rotor);
    arenaGroup.add(tGroup);
  };
  buildTurbine(37.2, 6.0, -7, -1);
  buildTurbine(-37.2, 6.0, -7, 1);
  buildTurbine(248, 6.5, -42, -1);
  buildTurbine(-248, 6.5, -42, 1);

  const foliageGroup = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.3, 4.0, 7);
  const canopyCardGeo = new THREE.PlaneGeometry(3.6, 3.6);
  const planterGeo = new THREE.CylinderGeometry(1.5, 1.8, 0.45, 8);
  geometries.push(trunkGeo, canopyCardGeo, planterGeo);

  const treeSpots: [number, number, number, number][] = [
    [-10.8, 2.0, 41.2, 1.15], [10.8, 2.0, 41.2, 1.1],
    [-39.2, 6.0, 12.2, 1.3], [39.2, 6.0, 12.2, 1.25],
    [-12.8, 2.6, -40.5, 1.3], [12.8, 2.6, -40.5, 1.25],
    [-32, 2.0, 195, 1.8], [32, 2.0, 195, 1.8],
    [-46, 2.0, 355, 2.1], [46, 2.0, 355, 2.1],
    [-46, 3.0, -195, 2.0], [46, 3.0, -195, 2.0],
    [-54, 4.5, -356, 2.2], [54, 4.5, -356, 2.2],
    [228, 6.5, 42, 1.9], [-228, 6.5, 42, 1.9],
    [214, 20.0, -220, 2.2], [-214, 20.0, -220, 2.2],
    [214, 18.0, 220, 2.2], [-214, 18.0, 220, 2.2],
  ];

  const planterInst = new THREE.InstancedMesh(planterGeo, mossGrassMat, treeSpots.length);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, treeSpots.length);
  const canopyInst = new THREE.InstancedMesh(canopyCardGeo, foliageCardMat, treeSpots.length * 5);
  let canopyCursor = 0;

  treeSpots.forEach(([tx, ty, tz, sc], idx) => {
    dummy.position.set(tx, ty + 0.22, tz);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(sc, 1, sc);
    dummy.updateMatrix();
    planterInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, ty + 2.0 * sc, tz);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    for (let c = 0; c < 5; c++) {
      const ca = (c * Math.PI * 2) / 5 + idx * 0.4;
      dummy.position.set(
        tx + Math.cos(ca) * 0.55 * sc,
        ty + (3.3 + (c % 2) * 0.65) * sc,
        tz + Math.sin(ca) * 0.55 * sc,
      );
      dummy.rotation.set(0.22 * ((c % 3) - 1), ca, 0);
      dummy.scale.setScalar(sc * 1.05);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(canopyCursor++, dummy.matrix);
    }
  });
  planterInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  foliageGroup.add(planterInst, trunkInst, canopyInst);
  arenaGroup.add(foliageGroup);

  // ==================== 7. Overhead Grapple Cranes & Kinetic Jump-Pads ====================
  const anchorRingGeo = new THREE.TorusGeometry(1.22, 0.16, 10, 28);
  const anchorCoreGeo = new THREE.OctahedronGeometry(0.48, 0);
  const boomGeo = new THREE.BoxGeometry(0.56, 0.56, 5.8);
  const collarGeo = new THREE.CylinderGeometry(0.44, 0.44, 1.0, 8);
  geometries.push(anchorRingGeo, anchorCoreGeo, boomGeo, collarGeo);

  for (const a of SWING_ANCHORS) {
    const crane = new THREE.Group();
    crane.position.set(a.x, a.y, a.z);
    const boom = new THREE.Mesh(boomGeo, darkTrussMat);
    boom.position.set(0, 0.95, 0);
    boom.rotation.y = Math.atan2(a.x, a.z);
    crane.add(boom);
    const collar = new THREE.Mesh(collarGeo, brushedTrimMat);
    collar.position.set(0, 0.48, 0);
    crane.add(collar);
    const ring = new THREE.Mesh(anchorRingGeo, accentOrangeMat);
    ring.rotation.x = Math.PI / 2;
    crane.add(ring);
    anchorRings.push(ring);
    crane.add(new THREE.Mesh(anchorCoreGeo, accentCyanMat));
    arenaGroup.add(crane);
  }

  const padBaseGeo = new THREE.CylinderGeometry(1.95, 2.35, 0.3, 12);
  const padRingGeo = new THREE.TorusGeometry(1.52, 0.13, 8, 28);
  const padCoreGeo = new THREE.CylinderGeometry(1.14, 1.14, 0.36, 12);
  geometries.push(padBaseGeo, padRingGeo, padCoreGeo);

  for (const jp of JUMP_PADS) {
    const padGroup = new THREE.Group();
    padGroup.position.set(jp.x, jp.y + 0.04, jp.z);
    padGroup.add(new THREE.Mesh(padBaseGeo, darkTrussMat));
    const core = new THREE.Mesh(padCoreGeo, accentCyanMat);
    core.position.y = 0.02;
    padGroup.add(core);
    const ring = new THREE.Mesh(padRingGeo, accentOrangeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.25;
    padGroup.add(ring);
    jumpPadRings.push(ring);
    arenaGroup.add(padGroup);
  }

  // ==================== 8. Volumetric Sunbeams & Lower Cloud Deck ====================
  const lightShaftsGroup = new THREE.Group();
  const shaftGeo = new THREE.PlaneGeometry(52, 280);
  geometries.push(shaftGeo);

  const shaftCoords: [number, number, number][] = [
    [-46, 95, -30], [50, 100, -34], [-180, 96, -180], [180, 96, -180], [0, 120, -300],
  ];
  for (const [sx, sy, sz] of shaftCoords) {
    const s1 = new THREE.Mesh(shaftGeo, shaftShaderMat);
    s1.position.set(sx, sy, sz);
    s1.rotation.set(0.2, 0.45, -0.34);
    lightShaftsGroup.add(s1);
  }
  scene.add(lightShaftsGroup);

  const cloudLayerGroup = new THREE.Group();
  const cloudPlaneGeo = new THREE.PlaneGeometry(5400, 5400);
  cloudPlaneGeo.rotateX(-Math.PI / 2);
  geometries.push(cloudPlaneGeo);
  const cloudLower = new THREE.Mesh(cloudPlaneGeo, cloudDeckMat);
  cloudLower.position.y = -58;
  cloudLayerGroup.add(cloudLower);
  scene.add(cloudLayerGroup);

  const setShadowsEnabled = (enabled: boolean) => {
    for (const m of shadowCasters) {
      m.castShadow = enabled;
      m.receiveShadow = enabled;
    }
  };

  const setFoliageDensity = (density: number) => {
    const d = Math.max(0.2, Math.min(1, density));
    const trees = Math.max(4, Math.round(treeSpots.length * d));
    planterInst.count = trees;
    trunkInst.count = trees;
    canopyInst.count = trees * 5;
  };

  const syncTraffic = (vehicles: readonly SimTrafficVehicle[]) => {
    const count = Math.min(vehicles.length, trafficVisuals.length);
    for (let i = 0; i < count; i++) {
      const sv = vehicles[i];
      const tv = trafficVisuals[i];
      if (sv.axis === 'z') {
        tv.mesh.position.set(sv.laneOffset, sv.y, sv.pos);
      } else {
        tv.mesh.position.set(sv.pos, sv.y, sv.laneOffset);
      }
    }
  };

  const update = (dt: number, elapsed: number, bossOverdrive: boolean, stormBlend: number) => {
    for (const r of anchorRings) r.rotation.z += dt * 1.45;
    for (const r of jumpPadRings) r.rotation.z -= dt * 2.3;
    for (const rotor of turbineRotors) rotor.rotation.x += dt * (bossOverdrive ? 4.2 : 2.5);
    if (haloRings[0]) haloRings[0].rotation.z += dt * (bossOverdrive ? 0.9 : 0.22);
    if (haloRings[1]) haloRings[1].rotation.x -= dt * (bossOverdrive ? 1.15 : 0.32);

    radarDish.rotation.y = Math.sin(elapsed * 0.14) * 0.3;

    for (const v of skyVessels) {
      const ang = v.phase + elapsed * v.speed;
      v.mesh.position.set(
        Math.cos(ang) * v.radius,
        v.altitude + Math.sin(elapsed * 0.55 + v.phase) * 2.5,
        Math.sin(ang) * v.radius,
      );
      v.mesh.rotation.y = v.speed > 0 ? -ang : -ang + Math.PI;
    }

    cloudDeckMat.uniforms.uTime.value = elapsed;
    cloudDeckMat.uniforms.uStormBlend.value = stormBlend;
    shaftShaderMat.uniforms.uTime.value = elapsed;
    shaftShaderMat.uniforms.uColor.value.setHex(bossOverdrive ? 0xff857a : 0xffe4bc);

    const pulse = 1.05 + Math.sin(elapsed * (bossOverdrive ? 6.0 : 2.0)) * 0.25;
    const targetEmissive = bossOverdrive ? 0xe11d48 : 0x0284c7;
    const targetColor = bossOverdrive ? 0xfb7185 : 0x38bdf8;
    for (const cm of conduitMaterials) {
      cm.emissive.setHex(targetEmissive);
      cm.color.setHex(targetColor);
      cm.emissiveIntensity = pulse;
    }
  };

  const dispose = () => {
    const seenGeo = new Set<THREE.BufferGeometry>(geometries);
    const seenMat = new Set<THREE.Material>(materials);
    const collect = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) seenGeo.add(mesh.geometry);
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) if (m) seenMat.add(m);
        }
      });
    };
    collect(arenaGroup);
    collect(lightShaftsGroup);
    collect(skyMonoliths);
    collect(cloudLayerGroup);

    scene.remove(sky);
    scene.remove(arenaGroup);
    scene.remove(lightShaftsGroup);
    scene.remove(skyMonoliths);
    scene.remove(cloudLayerGroup);

    sky.dispose();
    for (const g of seenGeo) g.dispose();
    for (const m of seenMat) m.dispose();
  };

  return {
    anchorRings,
    jumpPadRings,
    turbineRotors,
    haloRings,
    radarDish,
    conduitMaterials,
    lightShaftsGroup,
    cloudLayerGroup,
    foliageGroup,
    skyMonoliths,
    skyVessels,
    trafficVisuals,
    sky,
    sunDirection,
    materials,
    geometries,
    setShadowsEnabled,
    setFoliageDensity,
    syncTraffic,
    update,
    dispose,
  };
}
