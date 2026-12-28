import * as THREE from 'three';
import {
  createCrimsonSkyBeamMaterial,
  createPortalRimShaderMaterial,
} from './shaders';
import type { ProceduralTextureSet } from './textures';
import type { EnemyArchetype } from './types';

export interface ViewModelRig {
  root: THREE.Group;
  gunGroup: THREE.Group;
  magazineGroup: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  boltCarrier: THREE.Mesh;
  blueCoilMat: THREE.MeshStandardMaterial;
  orangeCoilMat: THREE.MeshStandardMaterial;
  leftArmGroup: THREE.Group;
  portalClaws: THREE.Group[];
  portalCore: THREE.Mesh;
  portalCoreMat: THREE.MeshStandardMaterial;
  portalEmitterPoint: THREE.Object3D;
  dispose: () => void;
}

export interface PlayerBodyRig {
  root: THREE.Group;
  torso: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  dispose: () => void;
}

export interface PortalMeshRig {
  group: THREE.Group;
  vortex: THREE.Mesh;
  viewMesh: THREE.Mesh;
  viewMat: THREE.MeshBasicMaterial;
  rimHalo: THREE.Mesh;
  rimHaloMat: THREE.ShaderMaterial;
  outerRing: THREE.Mesh;
  shockRing: THREE.Mesh;
  light: THREE.PointLight;
  dispose: () => void;
}

export interface EnemyMeshRig {
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  coreMesh: THREE.Mesh;
  shieldMesh?: THREE.Mesh;
  telegraphBeam?: THREE.Line;
  contactShadow: THREE.Mesh;
  baseMaterials: Map<THREE.Mesh, THREE.Material>;
  bossSwordArm?: THREE.Group;
  bossLanceArm?: THREE.Group;
  bossWings?: THREE.Group[];
  bossTorso?: THREE.Group;
  bossSlashArc?: THREE.Mesh;
  bossAuraRing?: THREE.Mesh;
  bossSkyBeam?: THREE.Mesh;
  bossSkyBeamMat?: THREE.ShaderMaterial;
  bossCoreMat?: THREE.MeshStandardMaterial;
  bossAccentMat?: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
      seenGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && !seenMat.has(m)) {
          seenMat.add(m);
          m.dispose();
        }
      }
    }
  });
}

/**
 * Redesigned Tactical Cyber-Runner First-Person Humanoid Exo-Suit Body:
 * Sculpted carbon undersuit, layered ceramic ballistic chestplate, cyan telemetry core,
 * utility mag rig, and fully articulated 2-segment exo-legs (hip + hinged titanium knee servo + shin greave + magnetic parkour boots).
 */
export function buildPlayerHumanoid(): PlayerBodyRig {
  const root = new THREE.Group();

  const carbonSuitMat = new THREE.MeshStandardMaterial({
    color: 0x161f2b,
    roughness: 0.62,
    metalness: 0.32,
  });
  const ceramicPlateMat = new THREE.MeshStandardMaterial({
    color: 0xeae5dc,
    roughness: 0.34,
    metalness: 0.38,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x6b7b8c,
    roughness: 0.28,
    metalness: 0.85,
  });
  const accentOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0x9a3412,
    emissiveIntensity: 0.3,
    roughness: 0.34,
    metalness: 0.28,
  });
  const cyanStripMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });

  // Sculpted Athletic Exo-Torso & Shoulder Harness
  const torso = new THREE.Group();
  torso.position.set(0, 1.04, 0.08);

  const coreTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.16, 0.52, 12), carbonSuitMat);
  coreTorso.scale.set(1.12, 1, 0.72);
  coreTorso.position.y = 0.12;
  torso.add(coreTorso);

  // Layered ceramic sternum chestplate + glowing telemetry line
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.22), ceramicPlateMat);
  chestPlate.position.set(0, 0.2, -0.05);
  chestPlate.rotation.x = 0.08;
  torso.add(chestPlate);

  const chestTelemetry = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.235), cyanStripMat);
  chestTelemetry.position.set(0, 0.2, -0.052);
  torso.add(chestTelemetry);

  // Armored collar & compact runner shoulder pauldrons
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.036, 8, 18), titaniumMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.38, 0.01);
  torso.add(collar);

  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), ceramicPlateMat);
    sh.scale.set(1.15, 0.75, 1.1);
    sh.position.set(side * 0.25, 0.33, 0.01);
    torso.add(sh);

    // Side tactical magazine pouches on belt
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.11), carbonSuitMat);
    pouch.position.set(side * 0.21, -0.11, -0.04);
    torso.add(pouch);
  }

  // Sculpted utility waist belt & buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.095, 12), titaniumMat);
  belt.scale.set(1.14, 1, 0.78);
  belt.position.y = -0.12;
  torso.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.05), accentOrangeMat);
  buckle.position.set(0, -0.12, -0.145);
  torso.add(buckle);
  root.add(torso);

  // Articulated 2-Segment Exo-Leg Builder (Hip + Hinged Knee + Contoured Shin Greave + Kinetic Boot)
  const makeLeg = (xOff: number): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.92, 0.06);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.3, 6, 10), carbonSuitMat);
    thigh.position.y = -0.21;
    hip.add(thigh);

    const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.24, 0.165), ceramicPlateMat);
    thighPlate.position.set(0, -0.2, -0.025);
    hip.add(thighPlate);

    const thighStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.04, 10), accentOrangeMat);
    thighStrap.position.y = -0.28;
    hip.add(thighStrap);

    // Hinged Titanium Knee Servo & Lower Leg
    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);

    const kneeServo = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.15, 10), titaniumMat);
    kneeServo.rotation.z = Math.PI / 2;
    knee.add(kneeServo);

    const kneeCap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.09), ceramicPlateMat);
    kneeCap.position.set(0, 0.01, -0.07);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 6, 10), carbonSuitMat);
    shin.position.y = -0.22;
    knee.add(shin);

    const shinGreave = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.26, 0.12), ceramicPlateMat);
    shinGreave.position.set(0, -0.21, -0.045);
    knee.add(shinGreave);

    // Sleek Magnetic Parkour Exo-Boot with Glowing Cyan Sole Trim
    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.28), carbonSuitMat);
    bootUpper.position.set(0, -0.41, -0.07);
    knee.add(bootUpper);

    const bootToe = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.065, 0.12), accentOrangeMat);
    bootToe.position.set(0, -0.43, -0.18);
    knee.add(bootToe);

    const bootSoleGlow = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.024, 0.29), cyanStripMat);
    bootSoleGlow.position.set(0, -0.47, -0.07);
    knee.add(bootSoleGlow);

    hip.add(knee);
    return { hip, knee };
  };

  const left = makeLeg(-0.145);
  const right = makeLeg(0.145);
  root.add(left.hip);
  root.add(right.hip);

  return {
    root,
    torso,
    leftLeg: left.hip,
    rightLeg: right.hip,
    leftKnee: left.knee,
    rightKnee: right.knee,
    dispose: () => disposeObjectTree(root),
  };
}

/**
 * High-Detail PBR FPV Kinetic Carbine (weathered machined titanium & ceramic shroud, detachable magazine,
 * holographic optic, dynamic muzzle light) + Articulated Left-Arm Tri-Claw Portal Gun & Web Gauntlet.
 */
export function buildViewModel(textures?: ProceduralTextureSet): ViewModelRig {
  const root = new THREE.Group();
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0.28, -0.24, -0.46);
  root.add(gunGroup);

  const matteChassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e2833,
    normalMap: textures?.steelNormal ?? null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.44,
    metalness: 0.72,
    envMapIntensity: 1.4,
  });
  const brushedTitaniumMat = new THREE.MeshStandardMaterial({
    color: 0xd8e2ec,
    normalMap: textures?.steelNormal ?? null,
    normalScale: new THREE.Vector2(0.2, 0.2),
    roughness: 0.2,
    metalness: 0.92,
    envMapIntensity: 1.6,
  });
  const ceramicWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xefeae0,
    roughness: 0.32,
    metalness: 0.26,
    envMapIntensity: 1.25,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x131921,
    roughness: 0.76,
    metalness: 0.22,
  });
  const orangeTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xc2410c,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.35,
  });
  const blueCoilMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.85,
    roughness: 0.14,
    metalness: 0.2,
  });
  const orangeCoilMat = new THREE.MeshStandardMaterial({
    color: 0xfdba74,
    emissive: 0xea580c,
    emissiveIntensity: 1.85,
    roughness: 0.14,
    metalness: 0.2,
  });

  // Right Armored Forearm, Ceramic Vambrace, Titanium Wrist Cuff & Articulated Tactical Hand
  const rightForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.28, 6, 12), gloveMat);
  rightForearm.position.set(0.05, -0.18, 0.26);
  rightForearm.rotation.set(1.18, 0, -0.18);
  gunGroup.add(rightForearm);

  const forearmPlate = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.036, 0.18), ceramicWhiteMat);
  forearmPlate.position.set(0.05, -0.135, 0.23);
  forearmPlate.rotation.set(-0.32, 0, -0.12);
  gunGroup.add(forearmPlate);

  const forearmLed = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.09), blueCoilMat);
  forearmLed.position.set(0.015, -0.12, 0.22);
  forearmLed.rotation.set(-0.32, 0, -0.12);
  gunGroup.add(forearmLed);

  const cuffStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.04, 12), orangeTrimMat);
  cuffStripe.position.set(0.03, -0.138, 0.165);
  cuffStripe.rotation.x = 1.18;
  gunGroup.add(cuffStripe);

  // Armored Tactical Palm, Knuckle Guard, Thumb & Gripped Fingers around Carbine Handle
  const rightPalm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.072, 0.082), gloveMat);
  rightPalm.position.set(0.018, -0.095, 0.105);
  gunGroup.add(rightPalm);

  const knucklePlate = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.028, 0.036), ceramicWhiteMat);
  knucklePlate.position.set(0.018, -0.078, 0.068);
  gunGroup.add(knucklePlate);

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.045, 4, 8), gloveMat);
  thumb.position.set(-0.025, -0.062, 0.082);
  thumb.rotation.set(0.7, 0.2, 0.5);
  gunGroup.add(thumb);

  for (let f = 0; f < 3; f++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.042, 4, 6), gloveMat);
    finger.position.set(0.01, -0.082 - f * 0.022, 0.062);
    finger.rotation.z = Math.PI / 2;
    gunGroup.add(finger);
  }

  // Sculpted Carbine Receiver, Upper Ceramic Shroud & Cooling Ribs
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.128, 0.45), matteChassisMat);
  gunGroup.add(receiver);

  const upperShroud = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.056, 0.52), ceramicWhiteMat);
  upperShroud.position.set(0, 0.07, -0.07);
  gunGroup.add(upperShroud);

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.016, 0.44), brushedTitaniumMat);
  topRail.position.set(0, 0.102, -0.06);
  gunGroup.add(topRail);

  // Underbarrel Stabilizer Grip & Detachable Magazine
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.12, 0.068), gloveMat);
  grip.position.set(0, -0.095, 0.09);
  grip.rotation.x = 0.26;
  gunGroup.add(grip);

  const magazineGroup = new THREE.Group();
  magazineGroup.position.set(0, -0.095, -0.12);
  const magBody = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.15, 0.082), matteChassisMat);
  magBody.rotation.x = -0.18;
  magazineGroup.add(magBody);
  const magCell = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.025), blueCoilMat);
  magCell.position.set(0, -0.01, -0.028);
  magCell.rotation.x = -0.18;
  magazineGroup.add(magCell);
  gunGroup.add(magazineGroup);

  const boltCarrier = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.034, 0.115), orangeTrimMat);
  boltCarrier.position.set(-0.057, 0.046, 0.02);
  gunGroup.add(boltCarrier);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.023, 0.3, 14),
    brushedTitaniumMat,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.046, -0.36);
  gunGroup.add(barrel);

  const comp = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.08, 10), matteChassisMat);
  comp.rotation.x = Math.PI / 2;
  comp.position.set(0, 0.046, -0.48);
  gunGroup.add(comp);

  const coilGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.26, 12);
  const blueCoil = new THREE.Mesh(coilGeo, blueCoilMat);
  blueCoil.rotation.x = Math.PI / 2;
  blueCoil.position.set(-0.062, 0.012, -0.13);
  gunGroup.add(blueCoil);

  const orangeCoil = new THREE.Mesh(coilGeo, orangeCoilMat);
  orangeCoil.rotation.x = Math.PI / 2;
  orangeCoil.position.set(0.062, 0.012, -0.13);
  gunGroup.add(orangeCoil);

  const sightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.05, 0.08), matteChassisMat);
  sightFrame.position.set(0, 0.125, 0.04);
  gunGroup.add(sightFrame);

  const opticRing = new THREE.Mesh(
    new THREE.RingGeometry(0.013, 0.017, 24),
    new THREE.MeshBasicMaterial({ color: 0x67e8f9, side: THREE.DoubleSide }),
  );
  opticRing.position.set(0, 0.145, 0.04);
  gunGroup.add(opticRing);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.046, -0.54);
  gunGroup.add(muzzlePoint);

  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff5d6, transparent: true, opacity: 0.94 }),
  );
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  gunGroup.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0x7dd3fc, 0, 8, 2);
  muzzleLight.position.copy(muzzlePoint.position);
  gunGroup.add(muzzleLight);

  // ========== LEFT-ARM ARTICULATED TRI-CLAW PORTAL GUN + WEB GAUNTLET ==========
  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.31, -0.28, -0.44);

  const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.26, 6, 12), gloveMat);
  leftForearm.rotation.x = Math.PI / 2;
  leftForearm.position.set(0, -0.02, 0.16);
  leftArmGroup.add(leftForearm);

  const leftCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.036, 12), orangeTrimMat);
  leftCuff.rotation.x = Math.PI / 2;
  leftCuff.position.set(0, -0.015, 0.09);
  leftArmGroup.add(leftCuff);

  // Articulated Left Cyber-Runner Hand & Knuckle Armor gripping underneath the Portal Gauntlet
  const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.044, 0.09), gloveMat);
  leftHand.position.set(0, -0.046, -0.05);
  leftArmGroup.add(leftHand);

  const leftKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.022, 0.045), ceramicWhiteMat);
  leftKnuckle.position.set(0, -0.032, -0.072);
  leftArmGroup.add(leftKnuckle);

  const emitterShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.058, 0.24, 14),
    ceramicWhiteMat,
  );
  emitterShell.rotation.x = Math.PI / 2;
  emitterShell.position.set(0, 0.01, -0.02);
  leftArmGroup.add(emitterShell);

  const emitterRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.048, 0.008, 8, 22),
    matteChassisMat,
  );
  emitterRing.position.set(0, 0.01, -0.14);
  leftArmGroup.add(emitterRing);

  const portalCoreMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.1,
    roughness: 0.12,
  });
  const portalCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), portalCoreMat);
  portalCore.position.set(0, 0.01, -0.15);
  leftArmGroup.add(portalCore);

  const portalClaws: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const clawPivot = new THREE.Group();
    clawPivot.position.set(Math.cos(angle) * 0.045, 0.01 + Math.sin(angle) * 0.045, -0.11);
    clawPivot.rotation.z = angle;

    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.105), matteChassisMat);
    prong.position.set(0.016, 0, -0.045);
    prong.rotation.y = 0.22;
    clawPivot.add(prong);

    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.048), brushedTitaniumMat);
    tip.position.set(0.006, 0, -0.098);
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
    magazineGroup,
    muzzlePoint,
    muzzleFlash,
    muzzleLight,
    boltCarrier,
    blueCoilMat,
    orangeCoilMat,
    leftArmGroup,
    portalClaws,
    portalCore,
    portalCoreMat,
    portalEmitterPoint,
    dispose: () => disposeObjectTree(root),
  };
}

/**
 * Composite Elliptical Portal Gate with beveled mechanical collar, animated GLSL plasma rim halo,
 * live render-target portal view surface, fallback vortex, and expanding placement shockwave.
 */
export function buildPortalMesh(
  color: 'blue' | 'orange',
  textures: ProceduralTextureSet,
): PortalMeshRig {
  const group = new THREE.Group();
  const hex = color === 'blue' ? 0x0ea5e9 : 0xf97316;
  const emissiveHex = color === 'blue' ? 0x0284c7 : 0xea580c;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1b2430,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.5,
  });
  const frame = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.13, 12, 40), frameMat);
  frame.scale.set(0.88, 1.24, 1);
  group.add(frame);

  const rimMat = new THREE.MeshStandardMaterial({
    color: hex,
    emissive: emissiveHex,
    emissiveIntensity: 2.3,
    roughness: 0.14,
    metalness: 0.12,
  });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.27, 0.09, 12, 40), rimMat);
  outerRing.scale.set(0.88, 1.24, 1);
  outerRing.position.z = 0.035;
  group.add(outerRing);

  const viewMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.FrontSide,
  });
  const viewMesh = new THREE.Mesh(new THREE.CircleGeometry(1.23, 36), viewMat);
  viewMesh.scale.set(0.88, 1.24, 1);
  viewMesh.position.z = 0.045;
  viewMesh.visible = false;
  group.add(viewMesh);

  const vortexMat = new THREE.MeshBasicMaterial({
    map: color === 'blue' ? textures.portalVortexBlue : textures.portalVortexOrange,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const vortex = new THREE.Mesh(new THREE.CircleGeometry(1.25, 36), vortexMat);
  vortex.scale.set(0.88, 1.24, 1);
  vortex.position.z = 0.055;
  group.add(vortex);

  // Animated GLSL plasma border distortion halo
  const rimHaloMat = createPortalRimShaderMaterial(color);
  const rimHalo = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 3.1), rimHaloMat);
  rimHalo.scale.set(0.88, 1.24, 1);
  rimHalo.position.z = 0.062;
  group.add(rimHalo);

  const shockRing = new THREE.Mesh(
    new THREE.RingGeometry(1.3, 1.54, 36),
    new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  shockRing.scale.set(0.88, 1.24, 1);
  shockRing.position.z = 0.07;
  group.add(shockRing);

  const light = new THREE.PointLight(hex, 3.4, 16, 2);
  light.position.z = 0.9;
  group.add(light);

  group.visible = false;
  return {
    group,
    vortex,
    viewMesh,
    viewMat,
    rimHalo,
    rimHaloMat,
    outerRing,
    shockRing,
    light,
    dispose: () => disposeObjectTree(group),
  };
}

/**
 * Ultra-Detailed Sculpted PBR Enemy Models & Ref #4-Inspired KAZE-ZERO Colossus.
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
    opacity: 0.5,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 16), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -1.1;
  group.add(contactShadow);

  let coreMesh: THREE.Mesh;
  let shieldMesh: THREE.Mesh | undefined;
  let telegraphBeam: THREE.Line | undefined;

  if (archetype === 'boss') {
    // ========== FINAL BOSS: KAZE-ZERO (Ref #4 Sculpted Obsidian-Titanium Colossus + Molten Crimson Furnace) ==========
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x161b23,
      normalMap: textures.steelNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.steelRoughness,
      roughness: 0.34,
      metalness: 0.9,
      envMapIntensity: 1.65,
    });
    const gunmetalPlateMat = new THREE.MeshStandardMaterial({
      color: 0x525d6b,
      normalMap: textures.steelNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.32,
      metalness: 0.84,
      envMapIntensity: 1.55,
    });
    const ceramicCarapaceMat = new THREE.MeshStandardMaterial({
      color: 0xcbd3dc,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.38,
      metalness: 0.52,
      envMapIntensity: 1.35,
    });
    const crimsonCoreMat = new THREE.MeshStandardMaterial({
      color: 0xff3b5c,
      emissive: 0xe11d48,
      emissiveIntensity: 3.4,
      roughness: 0.08,
    });
    const moltenWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xfff1f2,
      emissive: 0xff4d6d,
      emissiveIntensity: 4.0,
      roughness: 0.05,
    });
    const amberAccentMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xea580c,
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.72,
    });

    const bossTorso = new THREE.Group();
    group.add(bossTorso);

    // Sculpted Curved Carapace Shell using LatheGeometry (Ref #4 organic heavy-mecha hull!)
    const hullPts = [
      new THREE.Vector2(0.4, 0),
      new THREE.Vector2(1.25, 0.35),
      new THREE.Vector2(1.68, 1.1),
      new THREE.Vector2(1.52, 2.05),
      new THREE.Vector2(0.92, 2.55),
      new THREE.Vector2(0.2, 2.75),
    ];
    const chestHull = new THREE.Mesh(new THREE.LatheGeometry(hullPts, 20), obsidianMat);
    chestHull.scale.set(1.12, 1.05, 0.96);
    chestHull.position.y = 1.6;
    registerMesh(chestHull, bossTorso);

    // Massive Curved Dorsal Engine Carapace Shell (Ref #4 iconic rounded heavy-steel back dome!)
    const dorsalDome = new THREE.Mesh(new THREE.SphereGeometry(2.05, 22, 16), ceramicCarapaceMat);
    dorsalDome.scale.set(1.05, 0.92, 1.32);
    dorsalDome.position.set(0, 3.65, -1.55);
    registerMesh(dorsalDome, bossTorso);

    const dorsalSpine = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.18, 10, 28, Math.PI), gunmetalPlateMat);
    dorsalSpine.position.set(0, 3.7, -1.55);
    dorsalSpine.rotation.y = Math.PI / 2;
    registerMesh(dorsalSpine, bossTorso);

    // Recessed Multi-Ring Molten Crimson Optical Reactor Furnace (Ref #4 focal point!)
    const outerCollar = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.24, 12, 28), gunmetalPlateMat);
    outerCollar.position.set(0, 3.05, 1.25);
    registerMesh(outerCollar, bossTorso);

    const midIris = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.12, 10, 24), crimsonCoreMat);
    midIris.position.set(0, 3.05, 1.38);
    registerMesh(midIris, bossTorso);

    coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 2), moltenWhiteMat);
    coreMesh.position.set(0, 3.05, 1.35);
    registerMesh(coreMesh, bossTorso);

    // 6 Radiating Optical Lenses ringing the molten core (Ref #4 multi-optic furnace eye!)
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), crimsonCoreMat);
      lens.position.set(Math.cos(a) * 0.85, 3.05 + Math.sin(a) * 0.85, 1.48);
      registerMesh(lens, bossTorso, false);
    }

    // Kabuto Armored Head & Swept Golden-Amber Horns
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.82, 16, 14), obsidianMat);
    helm.scale.set(1.05, 0.9, 1.15);
    helm.position.set(0, 4.65, 0.2);
    registerMesh(helm, bossTorso);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 0.62), crimsonCoreMat);
    visor.position.set(0, 4.64, 0.72);
    registerMesh(visor, bossTorso);

    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.75, 8), amberAccentMat);
      horn.position.set(side * 0.68, 5.4, 0.36);
      horn.rotation.z = -side * 0.52;
      horn.rotation.x = 0.25;
      registerMesh(horn, bossTorso);

      // Heavy Curved Shoulder Pauldrons with Glowing Amber Hydraulic Channels (Ref #4!)
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(1.05, 16, 12), gunmetalPlateMat);
      pauldron.scale.set(1.15, 0.78, 1.25);
      pauldron.position.set(side * 2.15, 3.78, 0.05);
      pauldron.rotation.z = -side * 0.32;
      registerMesh(pauldron, bossTorso);

      const pStrip = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.18, 0.96), amberAccentMat);
      pStrip.position.set(side * 2.18, 3.92, 0.28);
      pStrip.rotation.z = -side * 0.32;
      registerMesh(pStrip, bossTorso);

      // Articulated Heavy Thruster Legs + Glowing Amber Hydraulic Strips
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.32, 1.5, 10), obsidianMat);
      thigh.position.set(side * 0.85, 1.4, -0.05);
      thigh.rotation.x = 0.18;
      registerMesh(thigh, bossTorso);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.18, 1.4, 10), gunmetalPlateMat);
      shin.position.set(side * 0.9, 0.45, -0.2);
      registerMesh(shin, bossTorso);

      const kneeChannel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.68, 0.46), amberAccentMat);
      kneeChannel.position.set(side * 0.88, 1.15, 0.28);
      registerMesh(kneeChannel, bossTorso);
    }

    // Articulated Right Sword Arm + Colossal Plasma Odachi Katana
    const bossSwordArm = new THREE.Group();
    bossSwordArm.position.set(2.25, 3.25, 0.15);
    const rArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.2, 6, 10), obsidianMat);
    rArm.position.y = -0.62;
    registerMesh(rArm, bossSwordArm);

    const rChannel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.8, 0.44), amberAccentMat);
    rChannel.position.set(0.24, -0.62, 0.12);
    registerMesh(rChannel, bossSwordArm);

    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 12), amberAccentMat);
    guard.position.set(0, -1.28, 0.85);
    guard.rotation.x = Math.PI / 2;
    registerMesh(guard, bossSwordArm);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.44, 6.8), crimsonCoreMat);
    blade.position.set(0, -1.28, 4.35);
    registerMesh(blade, bossSwordArm);
    bossTorso.add(bossSwordArm);

    // Articulated Left Energy-Lance Arm
    const bossLanceArm = new THREE.Group();
    bossLanceArm.position.set(-2.25, 3.25, 0.15);
    const lArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.2, 6, 10), obsidianMat);
    lArm.position.y = -0.62;
    registerMesh(lArm, bossLanceArm);

    const lChannel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.8, 0.44), amberAccentMat);
    lChannel.position.set(-0.24, -0.62, 0.12);
    registerMesh(lChannel, bossLanceArm);

    const lance = new THREE.Mesh(new THREE.ConeGeometry(0.34, 3.1, 8), ceramicCarapaceMat);
    lance.rotation.x = Math.PI / 2;
    lance.position.set(0, -1.15, 1.58);
    registerMesh(lance, bossLanceArm);
    bossTorso.add(bossLanceArm);

    // 6 Articulated Seraph Plasma Wing-Blades
    const bossWings: THREE.Group[] = [];
    const featherGeo = new THREE.BoxGeometry(0.16, 4.9, 0.72);
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const wingPivot = new THREE.Group();
      wingPivot.position.set(side * 1.12, 3.6 - idx * 0.3, -1.1);
      wingPivot.rotation.z = side * (0.45 + idx * 0.38);
      wingPivot.rotation.x = -0.2;

      const feather = new THREE.Mesh(featherGeo, crimsonCoreMat);
      feather.position.y = 2.45;
      registerMesh(feather, wingPivot, false);

      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 0.4), amberAccentMat);
      spine.position.y = 1.4;
      registerMesh(spine, wingPivot, false);

      bossTorso.add(wingPivot);
      bossWings.push(wingPivot);
    }

    const bossSlashArc = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.34, 10, 32, Math.PI * 0.88),
      new THREE.MeshBasicMaterial({ color: 0xff2e55, transparent: true, opacity: 0.94 }),
    );
    bossSlashArc.visible = false;
    group.add(bossSlashArc);

    const bossAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(2.5, 3.2, 40),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    bossAuraRing.position.y = 3.0;
    group.add(bossAuraRing);

    // Colossal Custom GLSL Volumetric Molten Crimson Sky-Beam Pillar (Ref #4 centerpiece!)
    const bossSkyBeamMat = createCrimsonSkyBeamMaterial();
    const bossSkyBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 2.1, 140, 20, 1, true),
      bossSkyBeamMat,
    );
    bossSkyBeam.position.y = 70;
    bossSkyBeam.visible = false;
    group.add(bossSkyBeam);

    // Boss core crimson dynamic point light for dramatic high-contrast reflections on nearby armor & decks!
    const bossGlowLight = new THREE.PointLight(0xff2e55, 6.5, 28, 2);
    bossGlowLight.position.set(0, 3.1, 2.0);
    bossTorso.add(bossGlowLight);

    contactShadow.scale.setScalar(3.2);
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
      bossSkyBeam,
      bossSkyBeamMat,
      bossCoreMat: crimsonCoreMat,
      bossAccentMat: amberAccentMat,
      dispose: () => disposeObjectTree(group),
    };
  }

  // Standard 4 Enemy Archetypes with Upgraded PBR Metalness/Normals
  if (archetype === 'strider') {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x202a36,
      normalMap: textures.steelNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.32,
      metalness: 0.84,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.3 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xef4444,
      emissiveIntensity: 2.2,
      roughness: 0.12,
    });

    registerMesh(new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 2), hullMat));
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 0.78, 0.36, 10), trimMat);
    cowl.position.y = 0.28;
    registerMesh(cowl);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.065, 8, 26), hullMat);
    halo.rotation.x = Math.PI / 2;
    registerMesh(halo);

    coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 14), coreMat);
    coreMesh.position.set(0, 0, 0.68);
    registerMesh(coreMesh);

    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.58, 1.48), trimMat);
      wing.position.set(Math.cos(ang) * 1.02, 0.05, Math.sin(ang) * 1.02);
      wing.rotation.y = -ang + Math.PI / 2;
      wing.rotation.z = 0.26;
      registerMesh(wing);
    }
  } else if (archetype === 'aegis') {
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x2a3644,
      normalMap: textures.steelNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.48,
      metalness: 0.68,
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a24c, roughness: 0.24, metalness: 0.88 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.4,
      roughness: 0.1,
    });

    const chassis = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.45, 1.98, 10), armorMat);
    chassis.position.y = 1.05;
    registerMesh(chassis);

    const turretCap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.48), brassMat);
    turretCap.position.y = 2.24;
    registerMesh(turretCap);

    for (const side of [-0.66, 0.66]) {
      const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.32, 10), armorMat);
      gun.rotation.x = Math.PI / 2;
      gun.position.set(side, 2.24, 0.82);
      registerMesh(gun);
    }

    coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 16), coreMat);
    coreMesh.position.set(0, 1.38, -1.2);
    coreMesh.userData.isWeakpoint = true;
    registerMesh(coreMesh);

    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.5,
      roughness: 0.06,
      side: THREE.DoubleSide,
    });
    shieldMesh = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.5, 0.14), shieldMat);
    shieldMesh.position.set(0, 1.36, 1.5);
    shieldMesh.userData.isShield = true;
    registerMesh(shieldMesh);

    contactShadow.position.y = 0.03;
    contactShadow.scale.setScalar(1.6);
  } else if (archetype === 'viper') {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x19202a,
      normalMap: textures.steelNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.28,
      metalness: 0.88,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xc2410c,
      emissiveIntensity: 0.75,
      roughness: 0.36,
      metalness: 0.3,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf97316,
      emissiveIntensity: 2.3,
      roughness: 0.08,
    });

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.32, 8), hullMat);
    nose.rotation.x = Math.PI / 2;
    registerMesh(nose);

    coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 1), coreMat);
    coreMesh.position.set(0, 0.24, 0.38);
    registerMesh(coreMesh);

    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 2.1), accentMat);
      blade.position.set(side * 0.98, -0.05, 0.2);
      blade.rotation.y = -side * 0.22;
      registerMesh(blade);

      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.72, 10), hullMat);
      thruster.rotation.x = Math.PI / 2;
      thruster.position.set(side * 0.48, 0, -0.98);
      registerMesh(thruster);
    }
  } else {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xe6e1d6,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.46,
      metalness: 0.34,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a2330, roughness: 0.26, metalness: 0.88 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xe11d48,
      emissiveIntensity: 2.4,
      roughness: 0.12,
    });

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.92, 2.58, 10), bodyMat);
    pillar.position.y = 1.29;
    registerMesh(pillar);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.76, 1.46), darkMat);
    head.position.y = 2.7;
    registerMesh(head);

    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 2.45), darkMat);
    railL.position.set(-0.27, 2.7, 1.08);
    registerMesh(railL);

    const railR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 2.45), darkMat);
    railR.position.set(0.27, 2.7, 1.08);
    registerMesh(railR);

    coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.39, 14, 14), coreMat);
    coreMesh.position.set(0, 2.7, 0.65);
    registerMesh(coreMesh);

    const beamGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 2.7, 0.85),
      new THREE.Vector3(0, 2.7, 30),
    ]);
    telegraphBeam = new THREE.Line(
      beamGeo,
      new THREE.LineBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.96 }),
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
    dispose: () => disposeObjectTree(group),
  };
}
