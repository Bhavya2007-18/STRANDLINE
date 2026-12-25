import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { ARENA_SOLIDS, JUMP_PADS, SWING_ANCHORS } from './arenaData';
import type { ProceduralTextureSet } from './textures';
import type { EnemyArchetype } from './types';

export interface ArenaSceneObjects {
  portalRayTargets: THREE.Mesh[];
  solidMeshes: THREE.Mesh[];
  anchorRings: THREE.Mesh[];
  jumpPadRings: THREE.Mesh[];
  turbineRotors: THREE.Object3D[];
  skyMonoliths: THREE.Group;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
}

export interface ViewModelRig {
  root: THREE.Group;
  gunGroup: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  boltCarrier: THREE.Mesh;
  blueCoilMat: THREE.MeshStandardMaterial;
  orangeCoilMat: THREE.MeshStandardMaterial;
  // Articulated Left-Arm Dual Portal Gun + Web Gauntlet
  leftArmGroup: THREE.Group;
  portalClaws: THREE.Group[];
  portalCore: THREE.Mesh;
  portalCoreMat: THREE.MeshStandardMaterial;
  portalEmitterPoint: THREE.Object3D;
}

export interface PlayerBodyRig {
  root: THREE.Group;
  torso: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
}

export interface PortalMeshRig {
  group: THREE.Group;
  vortex: THREE.Mesh;
  outerRing: THREE.Mesh;
  shockRing: THREE.Mesh;
  light: THREE.PointLight;
}

export interface EnemyMeshRig {
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  coreMesh: THREE.Mesh;
  shieldMesh?: THREE.Mesh;
  telegraphBeam?: THREE.Line;
  contactShadow: THREE.Mesh;
  baseMaterials: Map<THREE.Mesh, THREE.Material>;
  // Boss anime articulation parts
  bossSwordArm?: THREE.Group;
  bossLanceArm?: THREE.Group;
  bossWings?: THREE.Group[];
  bossTorso?: THREE.Group;
  bossSlashArc?: THREE.Mesh;
  bossAuraRing?: THREE.Mesh;
}

/**
 * Adds a realistic physically-based Rayleigh/Mie atmospheric sky dome & sun vector.
 */
export function buildRealisticSky(scene: THREE.Scene): void {
  const sky = new Sky();
  sky.scale.setScalar(900);
  scene.add(sky);

  const uniforms = sky.material.uniforms;
  uniforms['rayleigh'].value = 1.65;
  uniforms['mieCoefficient'].value = 0.008;
  uniforms['mieDirectionalG'].value = 0.82;

  const phi = THREE.MathUtils.degToRad(66); // Golden late-afternoon elevation
  const theta = THREE.MathUtils.degToRad(38);
  const sunVec = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  uniforms['sunPosition'].value.copy(sunVec);
}

/**
 * Builds the detailed, non-boxy realistic Sky-Foundry Citadel with curved suspension bridges,
 * sculpted basalt floating rock undersides, octagonal columns, spinning turbines, glass railings,
 * overhead truss cranes, and industrial prop vignettes.
 */
export function buildArenaScene(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  enableShadows: boolean,
): ArenaSceneObjects {
  const portalRayTargets: THREE.Mesh[] = [];
  const solidMeshes: THREE.Mesh[] = [];
  const anchorRings: THREE.Mesh[] = [];
  const jumpPadRings: THREE.Mesh[] = [];
  const turbineRotors: THREE.Object3D[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  buildRealisticSky(scene);

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.05,
    roughness: 0.84,
    metalness: 0.05,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.steelMap,
    bumpMap: textures.steelBump,
    bumpScale: 0.035,
    roughness: 0.38,
    metalness: 0.68,
  });

  const portalPanelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.portalPanelMap,
    roughness: 0.56,
    metalness: 0.1,
  });

  const wallRunMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.wallRunMap,
    roughness: 0.44,
    metalness: 0.38,
  });

  const darkTrussMat = new THREE.MeshStandardMaterial({
    color: 0x202a36,
    roughness: 0.34,
    metalness: 0.82,
  });

  const brushedTrimMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.28,
    metalness: 0.85,
  });

  const glassRailMat = new THREE.MeshStandardMaterial({
    color: 0xcbe8f8,
    roughness: 0.1,
    metalness: 0.25,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });

  const basaltRockMat = new THREE.MeshStandardMaterial({
    color: 0x4b535d,
    bumpMap: textures.rockBump,
    bumpScale: 0.18,
    roughness: 0.94,
    metalness: 0.08,
    flatShading: true,
  });

  const accentOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xc2410c,
    emissiveIntensity: 0.52,
    roughness: 0.3,
    metalness: 0.25,
  });

  const accentCyanMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.72,
    roughness: 0.22,
    metalness: 0.2,
  });

  materials.push(
    concreteMat,
    steelMat,
    portalPanelMat,
    wallRunMat,
    darkTrussMat,
    brushedTrimMat,
    glassRailMat,
    basaltRockMat,
    accentOrangeMat,
    accentCyanMat,
  );

  const arenaGroup = new THREE.Group();
  scene.add(arenaGroup);

  // Reusable sculpted basalt rock geometry for organic floating island undersides
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  geometries.push(rockGeo);

  // 1. Main playable solids + realistic architectural detailing (no bare box feel)
  for (const solid of ARENA_SOLIDS) {
    const w = solid.maxX - solid.minX;
    const h = solid.maxY - solid.minY;
    const d = solid.maxZ - solid.minZ;
    const cx = (solid.minX + solid.maxX) * 0.5;
    const cy = (solid.minY + solid.maxY) * 0.5;
    const cz = (solid.minZ + solid.maxZ) * 0.5;

    const geo = new THREE.BoxGeometry(w, h, d);
    geometries.push(geo);

    let mat = concreteMat;
    if (solid.material === 'steel') mat = steelMat;
    else if (solid.material === 'portalPanel') mat = portalPanelMat;
    else if (solid.material === 'wallrun') mat = wallRunMat;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = enableShadows;
    mesh.userData = {
      solidId: solid.id,
      portalable: solid.portalable,
      wallRunnable: solid.wallRunnable,
    };
    arenaGroup.add(mesh);
    solidMeshes.push(mesh);
    if (solid.portalable) {
      portalRayTargets.push(mesh);
    }

    // Sculpted basalt rock cluster + cantilevered steel support trusses under floating base decks
    if (solid.material === 'steel' && w >= 14 && d >= 10) {
      if (solid.minY <= 5) {
        // Multi-cluster tapered basalt cliff rock underside
        const clusterOffsets = [
          { ox: 0, oy: -2.8, oz: 0, sx: w * 0.36, sy: 4.4, sz: d * 0.36, ry: 0.4 },
          { ox: -w * 0.24, oy: -1.9, oz: d * 0.18, sx: w * 0.22, sy: 3.1, sz: d * 0.22, ry: 1.1 },
          { ox: w * 0.24, oy: -2.1, oz: -d * 0.18, sx: w * 0.24, sy: 3.4, sz: d * 0.2, ry: 2.2 },
        ];
        for (const c of clusterOffsets) {
          const rock = new THREE.Mesh(rockGeo, basaltRockMat);
          rock.position.set(cx + c.ox, solid.minY + c.oy, cz + c.oz);
          rock.scale.set(c.sx, c.sy, c.sz);
          rock.rotation.y = c.ry;
          arenaGroup.add(rock);
        }

        // Architectural steel corner bolsters
        const pillarGeo = new THREE.CylinderGeometry(0.45, 0.32, 3.2, 8);
        geometries.push(pillarGeo);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const p = new THREE.Mesh(pillarGeo, darkTrussMat);
            p.position.set(cx + sx * (w * 0.46), solid.minY - 0.6, cz + sz * (d * 0.46));
            arenaGroup.add(p);
          }
        }
      } else {
        // Architectural cross-girders for Spire Crown
        const ribGeo = new THREE.BoxGeometry(w - 1.4, 0.72, 0.9);
        geometries.push(ribGeo);
        for (const zOff of [-2.6, 0, 2.6]) {
          const rib = new THREE.Mesh(ribGeo, darkTrussMat);
          rib.position.set(cx, solid.minY - 0.36, cz + zOff);
          arenaGroup.add(rib);
        }
      }

      // Chamfered brushed metallic deck coping rim
      const trimGeo = new THREE.BoxGeometry(w + 0.38, 0.24, d + 0.38);
      geometries.push(trimGeo);
      const trim = new THREE.Mesh(trimGeo, darkTrussMat);
      trim.position.set(cx, solid.maxY - 0.14, cz);
      arenaGroup.add(trim);
    }

    // Octagonal architectural columns & cantilevered structural collars on tall portal monoliths
    if (solid.material === 'portalPanel') {
      const capGeo = new THREE.BoxGeometry(w + 0.3, 0.4, d + 0.3);
      geometries.push(capGeo);
      const cap = new THREE.Mesh(capGeo, darkTrussMat);
      cap.position.set(cx, solid.maxY + 0.2, cz);
      arenaGroup.add(cap);

      if (h >= 12) {
        const colGeo = new THREE.CylinderGeometry(0.42, 0.52, h, 8);
        geometries.push(colGeo);
        for (const sx of [-1, 1]) {
          const col = new THREE.Mesh(colGeo, brushedTrimMat);
          col.position.set(cx + sx * (w * 0.5 + 0.1), cy, cz + d * 0.5 - 0.3);
          arenaGroup.add(col);
        }
      }
    }

    // Angled truss ribs & steel frame struts on Wall-Run Chevron Fins
    if (solid.material === 'wallrun') {
      const railGeo = new THREE.BoxGeometry(w + 0.26, 0.32, d + 0.32);
      geometries.push(railGeo);
      const topRail = new THREE.Mesh(railGeo, darkTrussMat);
      topRail.position.set(cx, solid.maxY + 0.16, cz);
      arenaGroup.add(topRail);
      const botRail = new THREE.Mesh(railGeo, darkTrussMat);
      botRail.position.set(cx, solid.minY - 0.16, cz);
      arenaGroup.add(botRail);

      // Vertical aerodynamic framing fins
      const strutGeo = new THREE.CylinderGeometry(0.18, 0.24, h + 1.2, 6);
      geometries.push(strutGeo);
      for (const zOff of [-d * 0.45, 0, d * 0.45]) {
        const strut = new THREE.Mesh(strutGeo, brushedTrimMat);
        strut.position.set(cx, cy, cz + zOff);
        arenaGroup.add(strut);
      }
    }
  }

  // 2. Curved Suspension Bridge Arches & Cables (eliminates boxy bridge silhouettes!)
  const addSuspensionSpan = (zStart: number, zEnd: number, deckY: number, halfWidth: number) => {
    const zMid = (zStart + zEnd) * 0.5;
    for (const side of [-1, 1]) {
      const xPos = side * (halfWidth + 0.25);
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xPos, deckY, zStart),
        new THREE.Vector3(xPos, deckY + 4.4, zMid),
        new THREE.Vector3(xPos, deckY, zEnd),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 20, 0.22, 8, false);
      geometries.push(archGeo);
      const arch = new THREE.Mesh(archGeo, darkTrussMat);
      arenaGroup.add(arch);

      // Vertical suspension cables & translucent glass balustrade
      const cableGeo = new THREE.CylinderGeometry(0.04, 0.04, 1, 6);
      geometries.push(cableGeo);
      for (let t = 0.2; t <= 0.8; t += 0.2) {
        const pt = archCurve.getPoint(t);
        const len = Math.max(0.4, pt.y - deckY);
        const cable = new THREE.Mesh(cableGeo, brushedTrimMat);
        cable.scale.set(1, len, 1);
        cable.position.set(pt.x, deckY + len * 0.5, pt.z);
        arenaGroup.add(cable);
      }

      const glassGeo = new THREE.BoxGeometry(0.08, 1.05, Math.abs(zEnd - zStart) - 1.2);
      geometries.push(glassGeo);
      const glass = new THREE.Mesh(glassGeo, glassRailMat);
      glass.position.set(xPos, deckY + 0.56, zMid);
      arenaGroup.add(glass);
    }
  };
  addSuspensionSpan(25.2, 11.8, 2.0, 4.7);
  addSuspensionSpan(-11.8, -24.2, 2.3, 4.2);

  // 3. Sculpted Central Spire Archway Vault + Crown Solar Halo & Antenna
  const archVaultCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.7, 2.2, 1.6),
    new THREE.Vector3(-3.8, 10.6, 1.6),
    new THREE.Vector3(0, 12.6, 1.6),
    new THREE.Vector3(3.8, 10.6, 1.6),
    new THREE.Vector3(4.7, 2.2, 1.6),
  ]);
  const vaultGeo = new THREE.TubeGeometry(archVaultCurve, 24, 0.32, 8, false);
  geometries.push(vaultGeo);
  arenaGroup.add(new THREE.Mesh(vaultGeo, darkTrussMat));

  const spireCrown = new THREE.Group();
  const mastGeo = new THREE.CylinderGeometry(0.22, 0.65, 14, 10);
  const ringGeo = new THREE.TorusGeometry(4.2, 0.24, 10, 32);
  const finGeo = new THREE.BoxGeometry(0.28, 9.5, 2.4);
  geometries.push(mastGeo, ringGeo, finGeo);

  const mast = new THREE.Mesh(mastGeo, darkTrussMat);
  mast.position.set(0, 35, -2);
  spireCrown.add(mast);

  const haloOuter = new THREE.Mesh(ringGeo, accentOrangeMat);
  haloOuter.position.set(0, 34, -2);
  haloOuter.rotation.x = Math.PI * 0.14;
  spireCrown.add(haloOuter);

  const haloInner = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.14, 8, 28), accentCyanMat);
  haloInner.position.set(0, 34, -2);
  haloInner.rotation.y = Math.PI * 0.35;
  spireCrown.add(haloInner);

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, brushedTrimMat);
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    fin.position.set(Math.cos(angle) * 2.2, 32.5, -2 + Math.sin(angle) * 2.2);
    fin.rotation.y = -angle;
    spireCrown.add(fin);
  }
  arenaGroup.add(spireCrown);

  // 4. Spinning Industrial Wind / Aero-Coolant Turbines on East & West Decks
  const buildTurbine = (x: number, y: number, z: number, facingSign: number) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(x, y, z);

    const housing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.42, 10, 24), darkTrussMat);
    housing.rotation.y = Math.PI / 2;
    housing.position.y = 3.8;
    tGroup.add(housing);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 1.4, 8), steelMat);
    ped.position.y = 0.7;
    tGroup.add(ped);

    const rotor = new THREE.Group();
    rotor.position.set(facingSign * 0.15, 3.8, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 0.7, 10), accentOrangeMat);
    hub.rotation.z = Math.PI / 2;
    rotor.add(hub);

    const bladeGeo = new THREE.BoxGeometry(0.14, 2.7, 0.48);
    geometries.push(bladeGeo);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bladeGeo, brushedTrimMat);
      const a = (i * Math.PI) / 2;
      b.position.set(0, Math.cos(a) * 1.45, Math.sin(a) * 1.45);
      b.rotation.x = a;
      b.rotation.y = 0.28;
      rotor.add(b);
    }
    tGroup.add(rotor);
    turbineRotors.push(rotor);
    arenaGroup.add(tGroup);
  };
  buildTurbine(37.2, 6.0, -7, -1);
  buildTurbine(-37.2, 6.0, -7, 1);

  // 5. Grounded Industrial Prop Vignettes (Bollards, Beacon Light Masts, Solar Banks)
  const bollardGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.95, 8);
  const bollardCapGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.14, 8);
  geometries.push(bollardGeo, bollardCapGeo);
  const bollardCoords: [number, number, number][] = [
    [-6.2, 2.0, 26], [6.2, 2.0, 26],
    [-10.5, 2.0, 39], [10.5, 2.0, 39],
    [-11.2, 2.0, 9.5], [11.2, 2.0, 9.5],
    [-11.2, 2.0, -10], [11.2, 2.0, -10],
    [-12, 2.6, -26], [12, 2.6, -26],
  ];
  for (const [bx, by, bz] of bollardCoords) {
    const bMesh = new THREE.Mesh(bollardGeo, darkTrussMat);
    bMesh.position.set(bx, by + 0.475, bz);
    arenaGroup.add(bMesh);
    const bCap = new THREE.Mesh(bollardCapGeo, accentOrangeMat);
    bCap.position.set(bx, by + 0.95, bz);
    arenaGroup.add(bCap);
  }

  // 6. Composite Overhead Grapple Swing Cranes & Glowing Anchor Rings
  const anchorRingGeo = new THREE.TorusGeometry(1.18, 0.16, 10, 28);
  const anchorCoreGeo = new THREE.OctahedronGeometry(0.46, 0);
  const boomGeo = new THREE.BoxGeometry(0.52, 0.52, 5.2);
  const collarGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.95, 8);
  geometries.push(anchorRingGeo, anchorCoreGeo, boomGeo, collarGeo);

  for (const a of SWING_ANCHORS) {
    const crane = new THREE.Group();
    crane.position.set(a.x, a.y, a.z);

    const boom = new THREE.Mesh(boomGeo, darkTrussMat);
    boom.position.set(0, 0.9, 0);
    boom.rotation.y = Math.atan2(a.x, a.z);
    crane.add(boom);

    const collar = new THREE.Mesh(collarGeo, brushedTrimMat);
    collar.position.set(0, 0.45, 0);
    crane.add(collar);

    const ring = new THREE.Mesh(anchorRingGeo, accentOrangeMat);
    ring.rotation.x = Math.PI / 2;
    crane.add(ring);
    anchorRings.push(ring);

    const core = new THREE.Mesh(anchorCoreGeo, accentCyanMat);
    crane.add(core);
    arenaGroup.add(crane);
  }

  // 7. Composite Kinetic Jump-Pads
  const padBaseGeo = new THREE.CylinderGeometry(1.9, 2.3, 0.28, 12);
  const padRingGeo = new THREE.TorusGeometry(1.48, 0.12, 8, 28);
  const padCoreGeo = new THREE.CylinderGeometry(1.12, 1.12, 0.34, 12);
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
    ring.position.y = 0.24;
    padGroup.add(ring);
    jumpPadRings.push(ring);

    arenaGroup.add(padGroup);
  }

  // 8. Distant Horizon Sky-Spires & Volumetric Cloud Sea
  const skyMonoliths = new THREE.Group();
  const distantSpireGeo = new THREE.CylinderGeometry(0.45, 0.82, 1, 6);
  const distantMat = new THREE.MeshStandardMaterial({
    color: 0x8ea7bc,
    roughness: 0.88,
    metalness: 0.12,
  });
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8fc,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
    flatShading: true,
  });
  geometries.push(distantSpireGeo, cloudGeo);
  materials.push(distantMat, cloudMat);

  const towerCount = 24;
  const towerInst = new THREE.InstancedMesh(distantSpireGeo, distantMat, towerCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < towerCount; i++) {
    const angle = (i / towerCount) * Math.PI * 2 + (i % 3) * 0.14;
    const radius = 115 + (i % 4) * 30;
    const h = 55 + (i % 5) * 28;
    const w = 9 + (i % 3) * 5;
    dummy.position.set(Math.cos(angle) * radius, -36 + h * 0.5, Math.sin(angle) * radius);
    dummy.scale.set(w, h, w);
    dummy.rotation.set(0, angle, 0);
    dummy.updateMatrix();
    towerInst.setMatrixAt(i, dummy.matrix);
  }
  towerInst.instanceMatrix.needsUpdate = true;
  towerInst.computeBoundingSphere();
  skyMonoliths.add(towerInst);

  const cloudCount = 34;
  const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  for (let i = 0; i < cloudCount; i++) {
    const angle = (i / cloudCount) * Math.PI * 2;
    const radius = 28 + (i % 6) * 34;
    dummy.position.set(Math.cos(angle) * radius, -26 - (i % 4) * 7, Math.sin(angle) * radius);
    dummy.scale.set(18 + (i % 4) * 10, 4.5 + (i % 3) * 1.8, 15 + ((i + 1) % 3) * 9);
    dummy.rotation.set(0, angle * 0.7, 0);
    dummy.updateMatrix();
    cloudInst.setMatrixAt(i, dummy.matrix);
  }
  cloudInst.instanceMatrix.needsUpdate = true;
  cloudInst.computeBoundingSphere();
  skyMonoliths.add(cloudInst);
  scene.add(skyMonoliths);

  return {
    portalRayTargets,
    solidMeshes,
    anchorRings,
    jumpPadRings,
    turbineRotors,
    skyMonoliths,
    materials,
    geometries,
  };
}

/**
 * Builds the visible First-Person Humanoid Body (torso, harness, articulated legs & parkour boots)
 * so looking down or power-sliding renders your actual armored runner body!
 */
export function buildPlayerHumanoid(): PlayerBodyRig {
  const root = new THREE.Group();

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.25,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.55,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.35,
    metalness: 0.25,
  });

  const torso = new THREE.Group();
  torso.position.set(0, 1.05, 0.08);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.24), suitMat);
  chest.position.y = 0.12;
  torso.add(chest);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.27), accentMat);
  belt.position.y = -0.12;
  torso.add(belt);
  root.add(torso);

  const makeLeg = (xOff: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.92, 0.06);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.32, 4, 8), suitMat);
    thigh.position.y = -0.22;
    hip.add(thigh);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.16), plateMat);
    kneePad.position.set(0, -0.44, -0.05);
    hip.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.32, 4, 8), suitMat);
    shin.position.y = -0.66;
    hip.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.3), accentMat);
    boot.position.set(0, -0.86, -0.08);
    hip.add(boot);

    return hip;
  };

  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  root.add(leftLeg);
  root.add(rightLeg);

  return { root, torso, leftLeg, rightLeg };
}

/**
 * Builds an enhanced 11-part FPV Kinetic Carbine (with right armored forearm/glove & recoil bolt)
 * + Articulated Left-Arm Tri-Claw Portal Emitter & Web-Gauntlet!
 */
export function buildViewModel(): ViewModelRig {
  const root = new THREE.Group();
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0.28, -0.24, -0.46);
  root.add(gunGroup);

  const matteChassisMat = new THREE.MeshStandardMaterial({
    color: 0x222c38,
    roughness: 0.56,
    metalness: 0.52,
  });
  const brushedAlumMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.88,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x161d26,
    roughness: 0.78,
    metalness: 0.18,
  });
  const orangeTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.35,
    metalness: 0.3,
  });
  const blueCoilMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.8,
    roughness: 0.18,
    metalness: 0.2,
  });
  const orangeCoilMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.8,
    roughness: 0.18,
    metalness: 0.2,
  });

  // Right Armored Forearm & Tactical Glove holding the carbine
  const rightForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.26, 4, 8), gloveMat);
  rightForearm.position.set(0.05, -0.18, 0.26);
  rightForearm.rotation.set(1.18, 0, -0.18);
  gunGroup.add(rightForearm);

  const cuffStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.04, 10), orangeTrimMat);
  cuffStripe.position.set(0.03, -0.14, 0.17);
  cuffStripe.rotation.x = 1.18;
  gunGroup.add(cuffStripe);

  // Sculpted Carbine Receiver & Vented Shroud
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.125, 0.44), matteChassisMat);
  gunGroup.add(receiver);

  const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.058, 0.5), brushedAlumMat);
  shroud.position.set(0, 0.068, -0.07);
  gunGroup.add(shroud);

  // Animated Recoil Bolt Carrier on side
  const boltCarrier = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.032, 0.11), orangeTrimMat);
  boltCarrier.position.set(-0.056, 0.045, 0.02);
  gunGroup.add(boltCarrier);

  // Twin-Stage Precision Barrel & Muzzle Compensator
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.017, 0.022, 0.28, 12),
    brushedAlumMat,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.046, -0.35);
  gunGroup.add(barrel);

  const comp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.07, 8), matteChassisMat);
  comp.rotation.x = Math.PI / 2;
  comp.position.set(0, 0.046, -0.47);
  gunGroup.add(comp);

  // Dual Portal Capacitor Tubes
  const coilGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.24, 10);
  const blueCoil = new THREE.Mesh(coilGeo, blueCoilMat);
  blueCoil.rotation.x = Math.PI / 2;
  blueCoil.position.set(-0.06, 0.012, -0.13);
  gunGroup.add(blueCoil);

  const orangeCoil = new THREE.Mesh(coilGeo, orangeCoilMat);
  orangeCoil.rotation.x = Math.PI / 2;
  orangeCoil.position.set(0.06, 0.012, -0.13);
  gunGroup.add(orangeCoil);

  // Holographic Reflex Sight Housing
  const sightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.048, 0.075), matteChassisMat);
  sightFrame.position.set(0, 0.11, 0.04);
  gunGroup.add(sightFrame);

  const opticRing = new THREE.Mesh(
    new THREE.RingGeometry(0.012, 0.016, 18),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }),
  );
  opticRing.position.set(0, 0.132, 0.04);
  gunGroup.add(opticRing);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.046, -0.52);
  gunGroup.add(muzzlePoint);

  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.095, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.92 }),
  );
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  gunGroup.add(muzzleFlash);

  // ========== LEFT-ARM ARTICULATED TRI-CLAW PORTAL GUN + WEB GAUNTLET ==========
  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.31, -0.28, -0.44);

  // Sleek white-ceramic Aperture-style forearm shell over armored glove
  const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.24, 4, 10), gloveMat);
  leftForearm.rotation.x = Math.PI / 2;
  leftForearm.position.set(0, -0.02, 0.16);
  leftArmGroup.add(leftForearm);

  const emitterShell = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.056, 0.22, 12), brushedAlumMat);
  emitterShell.rotation.x = Math.PI / 2;
  emitterShell.position.set(0, 0.01, -0.02);
  leftArmGroup.add(emitterShell);

  const emitterRing = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 8, 18), matteChassisMat);
  emitterRing.position.set(0, 0.01, -0.13);
  leftArmGroup.add(emitterRing);

  // Glowing central energy core crystal (shifts Blue/Orange on portal fire!)
  const portalCoreMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.6,
    roughness: 0.15,
  });
  const portalCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), portalCoreMat);
  portalCore.position.set(0, 0.01, -0.145);
  leftArmGroup.add(portalCore);

  // 3 Articulated Aperture Claws that flare open & snap back when firing portals!
  const portalClaws: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const clawPivot = new THREE.Group();
    clawPivot.position.set(Math.cos(angle) * 0.044, 0.01 + Math.sin(angle) * 0.044, -0.11);
    clawPivot.rotation.z = angle;

    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.1), matteChassisMat);
    prong.position.set(0.016, 0, -0.045);
    prong.rotation.y = 0.22;
    clawPivot.add(prong);

    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.045), brushedAlumMat);
    tip.position.set(0.006, 0, -0.095);
    tip.rotation.y = -0.35;
    clawPivot.add(tip);

    leftArmGroup.add(clawPivot);
    portalClaws.push(clawPivot);
  }

  const portalEmitterPoint = new THREE.Object3D();
  portalEmitterPoint.position.set(0, 0.01, -0.22);
  leftArmGroup.add(portalEmitterPoint);
  root.add(leftArmGroup);

  return {
    root,
    gunGroup,
    muzzlePoint,
    muzzleFlash,
    boltCarrier,
    blueCoilMat,
    orangeCoilMat,
    leftArmGroup,
    portalClaws,
    portalCore,
    portalCoreMat,
    portalEmitterPoint,
  };
}

/**
 * Builds a composite elliptical Portal Gate with metallic beveled housing, vortex, & expanding shockwave ring.
 */
export function buildPortalMesh(
  color: 'blue' | 'orange',
  textures: ProceduralTextureSet,
): PortalMeshRig {
  const group = new THREE.Group();
  const hex = color === 'blue' ? 0x0ea5e9 : 0xf97316;
  const emissiveHex = color === 'blue' ? 0x0284c7 : 0xea580c;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.3,
    metalness: 0.82,
  });
  const frame = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 10, 32), frameMat);
  frame.scale.set(0.88, 1.24, 1);
  group.add(frame);

  const rimMat = new THREE.MeshStandardMaterial({
    color: hex,
    emissive: emissiveHex,
    emissiveIntensity: 1.5,
    roughness: 0.16,
    metalness: 0.1,
  });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.09, 10, 32), rimMat);
  outerRing.scale.set(0.88, 1.24, 1);
  outerRing.position.z = 0.03;
  group.add(outerRing);

  const vortexMat = new THREE.MeshBasicMaterial({
    map: color === 'blue' ? textures.portalVortexBlue : textures.portalVortexOrange,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const vortex = new THREE.Mesh(new THREE.CircleGeometry(1.24, 28), vortexMat);
  vortex.scale.set(0.88, 1.24, 1);
  vortex.position.z = 0.04;
  group.add(vortex);

  // Expanding shockwave ring animated on portal placement
  const shockRing = new THREE.Mesh(
    new THREE.RingGeometry(1.28, 1.48, 32),
    new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  shockRing.scale.set(0.88, 1.24, 1);
  shockRing.position.z = 0.06;
  group.add(shockRing);

  const light = new THREE.PointLight(hex, 2.2, 11, 2);
  light.position.z = 0.7;
  group.add(light);

  group.visible = false;
  return { group, vortex, outerRing, shockRing, light };
}

/**
 * Builds composite 6-14 part 3D models for all 4 standard enemy archetypes + Anime Final Boss KAZE-ZERO.
 */
export function buildEnemyModel(
  archetype: EnemyArchetype,
  textures: ProceduralTextureSet,
  enableShadows: boolean,
): EnemyMeshRig {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const baseMaterials = new Map<THREE.Mesh, THREE.Material>();

  const registerMesh = (mesh: THREE.Mesh, parent: THREE.Object3D = group, hittable = true) => {
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = enableShadows;
    if (hittable) {
      hitMeshes.push(mesh);
      baseMaterials.set(mesh, mesh.material as THREE.Material);
    }
    parent.add(mesh);
  };

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(1.35, 16), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -1.1;
  group.add(contactShadow);

  let coreMesh: THREE.Mesh;
  let shieldMesh: THREE.Mesh | undefined;
  let telegraphBeam: THREE.Line | undefined;

  if (archetype === 'boss') {
    // ========== FINAL BOSS: KAZE-ZERO (Articulated Anime Mecha-Samurai Seraph) ==========
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x161b24,
      roughness: 0.28,
      metalness: 0.85,
    });
    const ivoryArmorMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.35,
      metalness: 0.45,
    });
    const crimsonBladeMat = new THREE.MeshStandardMaterial({
      color: 0xff2e55,
      emissive: 0xe11d48,
      emissiveIntensity: 2.2,
      roughness: 0.12,
    });
    const goldCrestMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.88,
    });

    const bossTorso = new THREE.Group();
    group.add(bossTorso);

    // Sculpted Armored Chest & Waist
    const chest = new THREE.Mesh(new THREE.OctahedronGeometry(1.35, 1), obsidianMat);
    chest.scale.set(1.15, 1.25, 0.88);
    chest.position.y = 2.6;
    registerMesh(chest, bossTorso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.15, 1.35), ivoryArmorMat);
    chestPlate.position.set(0, 2.9, 0.15);
    registerMesh(chestPlate, bossTorso);

    coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crimsonBladeMat);
    coreMesh.position.set(0, 2.85, 0.86);
    registerMesh(coreMesh, bossTorso);

    // Samurai Crest Helmet & Twin V-Fin Horns
    const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), obsidianMat);
    helm.position.set(0, 4.15, 0.05);
    registerMesh(helm, bossTorso);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.5), crimsonBladeMat);
    visor.position.set(0, 4.16, 0.45);
    registerMesh(visor, bossTorso);

    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.35, 5), goldCrestMat);
      horn.position.set(side * 0.56, 4.78, 0.25);
      horn.rotation.z = -side * 0.55;
      horn.rotation.x = 0.25;
      registerMesh(horn, bossTorso);

      // Floating Layered Samurai Shoulder Pauldrons
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.9, 1.25), ivoryArmorMat);
      pauldron.position.set(side * 1.65, 3.35, 0);
      pauldron.rotation.z = -side * 0.28;
      registerMesh(pauldron, bossTorso);

      // Hovering Armored Thruster Legs
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.16, 2.1, 6), obsidianMat);
      leg.position.set(side * 0.58, 0.95, -0.1);
      leg.rotation.x = 0.15;
      registerMesh(leg, bossTorso);
    }

    // Articulated Right Sword Arm + Giant Glowing Plasma Odachi Katana
    const bossSwordArm = new THREE.Group();
    bossSwordArm.position.set(1.75, 2.95, 0.1);
    const rArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.0, 4, 8), obsidianMat);
    rArm.position.y = -0.55;
    registerMesh(rArm, bossSwordArm);

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.1, 8), goldCrestMat);
    hilt.position.set(0, -1.15, 0.45);
    hilt.rotation.x = Math.PI * 0.42;
    registerMesh(hilt, bossSwordArm);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 5.4), crimsonBladeMat);
    blade.position.set(0, -1.15, 3.4);
    registerMesh(blade, bossSwordArm);
    bossTorso.add(bossSwordArm);

    // Articulated Left Energy-Lance Arm
    const bossLanceArm = new THREE.Group();
    bossLanceArm.position.set(-1.75, 2.95, 0.1);
    const lArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.0, 4, 8), obsidianMat);
    lArm.position.y = -0.55;
    registerMesh(lArm, bossLanceArm);

    const lance = new THREE.Mesh(new THREE.ConeGeometry(0.26, 2.4, 6), ivoryArmorMat);
    lance.rotation.x = Math.PI / 2;
    lance.position.set(0, -1.0, 1.25);
    registerMesh(lance, bossLanceArm);
    bossTorso.add(bossLanceArm);

    // 6 Articulated Anime Seraph Plasma Wing-Blades (3 per side)
    const bossWings: THREE.Group[] = [];
    const featherGeo = new THREE.BoxGeometry(0.14, 3.8, 0.62);
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const wingPivot = new THREE.Group();
      wingPivot.position.set(side * 0.9, 3.25 - idx * 0.25, -0.78);
      wingPivot.rotation.z = side * (0.45 + idx * 0.38);
      wingPivot.rotation.x = -0.2;

      const feather = new THREE.Mesh(featherGeo, crimsonBladeMat);
      feather.position.y = 1.9;
      registerMesh(feather, wingPivot, false);

      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 0.32), goldCrestMat);
      spine.position.y = 1.1;
      registerMesh(spine, wingPivot, false);

      bossTorso.add(wingPivot);
      bossWings.push(wingPivot);
    }

    // Expanding 3D Anime Crescent Slash Wave Mesh (toggled during Zantetsuken Slash!)
    const bossSlashArc = new THREE.Mesh(
      new THREE.TorusGeometry(3.4, 0.28, 8, 28, Math.PI * 0.85),
      new THREE.MeshBasicMaterial({
        color: 0xff2e55,
        transparent: true,
        opacity: 0.92,
      }),
    );
    bossSlashArc.visible = false;
    group.add(bossSlashArc);

    // Anime Power-Up / Flash-Step Shockwave Halo Ring
    const bossAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.65, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    bossAuraRing.position.y = 2.6;
    group.add(bossAuraRing);

    contactShadow.scale.setScalar(2.4);
    contactShadow.position.y = -0.2;

    return {
      group,
      hitMeshes,
      coreMesh,
      contactShadow,
      baseMaterials,
      bossSwordArm,
      bossLanceArm,
      bossWings,
      bossTorso,
      bossSlashArc,
      bossAuraRing,
    };
  }

  if (archetype === 'strider') {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.4, metalness: 0.7 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.62, metalness: 0.18 });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xef4444, emissiveIntensity: 1.3, roughness: 0.14 });

    registerMesh(new THREE.Mesh(new THREE.OctahedronGeometry(0.84, 1), hullMat));
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.72, 0.34, 8), trimMat);
    cowl.position.y = 0.28;
    registerMesh(cowl);

    coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 12), coreMat);
    coreMesh.position.set(0, 0, 0.64);
    registerMesh(coreMesh);

    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 1.38), trimMat);
      wing.position.set(Math.cos(ang) * 0.98, 0.05, Math.sin(ang) * 0.98);
      wing.rotation.y = -ang + Math.PI / 2;
      wing.rotation.z = 0.25;
      registerMesh(wing);
    }
  } else if (archetype === 'aegis') {
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.45 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.28, metalness: 0.78 });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.6, roughness: 0.12 });

    const chassis = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 1.9, 8), armorMat);
    chassis.position.y = 1.05;
    registerMesh(chassis);

    const turretCap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 1.4), brassMat);
    turretCap.position.y = 2.2;
    registerMesh(turretCap);

    for (const side of [-0.65, 0.65]) {
      const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.2, 8), armorMat);
      gun.rotation.x = Math.PI / 2;
      gun.position.set(side, 2.2, 0.75);
      registerMesh(gun);
    }

    coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 12), coreMat);
    coreMesh.position.set(0, 1.35, -1.18);
    coreMesh.userData.isWeakpoint = true;
    registerMesh(coreMesh);

    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.52,
      roughness: 0.1,
      side: THREE.DoubleSide,
    });
    shieldMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 0.14), shieldMat);
    shieldMesh.position.set(0, 1.35, 1.45);
    shieldMesh.userData.isShield = true;
    registerMesh(shieldMesh);

    contactShadow.position.y = 0.03;
    contactShadow.scale.setScalar(1.5);
  } else if (archetype === 'viper') {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.34, metalness: 0.8 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.52, metalness: 0.24 });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf97316, emissiveIntensity: 1.5, roughness: 0.1 });

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.15, 6), hullMat);
    nose.rotation.x = Math.PI / 2;
    registerMesh(nose);

    coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
    coreMesh.position.set(0, 0.22, 0.35);
    registerMesh(coreMesh);

    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.35, 1.92), accentMat);
      blade.position.set(side * 0.92, -0.05, 0.2);
      blade.rotation.y = -side * 0.22;
      registerMesh(blade);

      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.15, 0.65, 8), hullMat);
      thruster.rotation.x = Math.PI / 2;
      thruster.position.set(side * 0.45, 0, -0.95);
      registerMesh(thruster);
    }
  } else {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.58, metalness: 0.28 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.82 });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xe11d48, emissiveIntensity: 1.6, roughness: 0.14 });

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 2.5, 8), bodyMat);
    pillar.position.y = 1.25;
    registerMesh(pillar);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.35), darkMat);
    head.position.y = 2.65;
    registerMesh(head);

    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 2.2), darkMat);
    railL.position.set(-0.26, 2.65, 1.0);
    registerMesh(railL);

    const railR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 2.2), darkMat);
    railR.position.set(0.26, 2.65, 1.0);
    registerMesh(railR);

    coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 12), coreMat);
    coreMesh.position.set(0, 2.65, 0.62);
    registerMesh(coreMesh);

    const beamGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 2.65, 0.8),
      new THREE.Vector3(0, 2.65, 30),
    ]);
    telegraphBeam = new THREE.Line(
      beamGeo,
      new THREE.LineBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.9 }),
    );
    telegraphBeam.visible = false;
    group.add(telegraphBeam);

    contactShadow.position.y = 0.03;
  }

  return {
    group,
    hitMeshes,
    coreMesh,
    shieldMesh,
    telegraphBeam,
    contactShadow,
    baseMaterials,
  };
}
