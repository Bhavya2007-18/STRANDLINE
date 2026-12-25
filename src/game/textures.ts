import * as THREE from 'three';

export interface ProceduralTextureSet {
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  steelMap: THREE.CanvasTexture;
  steelBump: THREE.CanvasTexture;
  portalPanelMap: THREE.CanvasTexture;
  wallRunMap: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  portalVortexBlue: THREE.CanvasTexture;
  portalVortexOrange: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createConcreteTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const [c, ctx] = makeCanvas(512, 512);
  // Warm weathered travertine-concrete base gradient
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#dad3c5');
  grad.addColorStop(0.5, '#d0c9ba');
  grad.addColorStop(1, '#ded7ca');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Organic stone aggregate & rain-streak weathering
  for (let i = 0; i < 6500; i++) {
    const x = (i * 137 + (i % 7) * 19) % 512;
    const y = (i * 293 + Math.floor(i / 3)) % 512;
    const shade = 186 + ((i * 53) % 44);
    ctx.fillStyle = `rgba(${shade},${shade - 5},${shade - 13},0.42)`;
    ctx.fillRect(x, y, 2 + (i % 3), 2 + ((i + 1) % 2));
  }

  // Subtle vertical rain patina streaks
  for (let i = 0; i < 42; i++) {
    const x = (i * 41) % 512;
    ctx.fillStyle = 'rgba(84, 78, 70, 0.055)';
    ctx.fillRect(x, 0, 6 + (i % 9), 512);
  }

  // Recessed architectural expansion seams
  ctx.strokeStyle = 'rgba(58, 62, 68, 0.34)';
  ctx.lineWidth = 3;
  for (let y = 0; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 252, 245, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, y + 3);
    ctx.lineTo(512, y + 3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(58, 62, 68, 0.34)';
  }
  for (let x = 0; x < 512; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Formwork tie recesses
  for (let y = 64; y < 512; y += 128) {
    for (let x = 64; x < 512; x += 128) {
      ctx.fillStyle = 'rgba(48, 52, 58, 0.42)';
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(x + 1.5, y + 1.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const [b, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4800; i++) {
    const x = (i * 97) % 256;
    const y = (i * 193) % 256;
    const g = 100 + ((i * 31) % 56);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(x, y, 2, 2);
  }
  bctx.strokeStyle = '#2c2c2c';
  bctx.lineWidth = 2.5;
  for (let y = 0; y < 256; y += 64) {
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(256, y);
    bctx.stroke();
  }

  return {
    map: configureTexture(c, true, anisotropy, 2, 2),
    bump: configureTexture(b, false, anisotropy, 2, 2),
  };
}

function createSteelDeckTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#36414e';
  ctx.fillRect(0, 0, 512, 512);

  // Fine brushed directional titanium grain & wear scuffs
  for (let i = 0; i < 1100; i++) {
    const y = (i * 37) % 512;
    const w = 60 + ((i * 71) % 190);
    const x = (i * 113) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, w, 2);
  }

  // Modular armored deck plates with subtle beveled highlights
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const px = col * 128;
      const py = row * 128;
      ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
      ctx.fillRect(px + 4, py + 4, 120, 120);

      ctx.strokeStyle = '#1f2630';
      ctx.lineWidth = 4;
      ctx.strokeRect(px + 2, py + 2, 124, 124);

      ctx.strokeStyle = 'rgba(220, 232, 245, 0.09)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 6, py + 6, 116, 116);

      // Anti-slip traction diamond tread dashes
      ctx.fillStyle = 'rgba(20, 26, 34, 0.35)';
      for (let ty = 28; ty < 104; ty += 24) {
        for (let tx = 28; tx < 104; tx += 24) {
          ctx.fillRect(px + tx, py + ty, 8, 3);
        }
      }
    }
  }

  // Industrial runway guide line
  ctx.fillStyle = 'rgba(249, 115, 22, 0.58)';
  ctx.fillRect(0, 249, 512, 8);
  ctx.fillStyle = 'rgba(244, 241, 234, 0.28)';
  ctx.fillRect(0, 244, 512, 2);
  ctx.fillRect(0, 260, 512, 2);

  const [b, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  bctx.strokeStyle = '#242424';
  bctx.lineWidth = 3;
  for (let p = 0; p < 256; p += 64) {
    bctx.beginPath();
    bctx.moveTo(p, 0);
    bctx.lineTo(p, 256);
    bctx.moveTo(0, p);
    bctx.lineTo(256, p);
    bctx.stroke();
  }
  bctx.fillStyle = '#a8a8a8';
  for (let y = 14; y < 256; y += 12) {
    for (let x = 14; x < 256; x += 12) {
      bctx.fillRect(x, y, 4, 2);
    }
  }

  return {
    map: configureTexture(c, true, anisotropy, 3, 3),
    bump: configureTexture(b, false, anisotropy, 3, 3),
  };
}

function createPortalPanelTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  // Realistic architectural white composite moon-ceramic acoustic panels
  ctx.fillStyle = '#eeeae0';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3200; i++) {
    const x = (i * 131) % 512;
    const y = (i * 257) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(165,160,150,0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Chamfered architectural tile bevels
  for (let y = 0; y < 512; y += 128) {
    for (let x = 0; x < 512; x += 128) {
      ctx.strokeStyle = 'rgba(54, 66, 80, 0.24)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, y + 1.5, 125, 125);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 4, y + 4, 120, 120);
    }
  }

  // Subtle cyan portal-conductive micro-reticles at panel junctions
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.42)';
  ctx.lineWidth = 2;
  for (let y = 128; y < 512; y += 128) {
    for (let x = 128; x < 512; x += 128) {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  return configureTexture(c, true, anisotropy, 2, 2);
}

function createWallRunTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  // Carbon-slate kinetic runner surface with luminous amber grip chevrons
  ctx.fillStyle = '#1b2733';
  ctx.fillRect(0, 0, 512, 512);

  // Horizontal carbon-fiber grip slats
  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? '#243442' : '#16202a';
    ctx.fillRect(0, y, 512, 10);
  }

  // Top & bottom architectural trim bands
  ctx.fillStyle = '#f97316';
  ctx.fillRect(0, 16, 512, 20);
  ctx.fillRect(0, 476, 512, 20);

  // Bold tapered chevrons
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 16;
  ctx.lineCap = 'square';
  for (let x = -64; x < 576; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 146);
    ctx.lineTo(x + 78, 256);
    ctx.lineTo(x, 366);
    ctx.stroke();
  }

  return configureTexture(c, true, anisotropy, 2, 1);
}

function createRockBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const x = (i * 73) % 256;
    const y = (i * 151) % 256;
    const v = 55 + ((i * 47) % 145);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 4 + (i % 5), 3 + (i % 4));
  }
  return configureTexture(c, false, anisotropy, 2, 2);
}

function createPortalVortexTexture(
  primaryHex: string,
  midHex: string,
  coreHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;
  ctx.clearRect(0, 0, 256, 256);

  const bgGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
  bgGrad.addColorStop(0, coreHex);
  bgGrad.addColorStop(0.52, midHex);
  bgGrad.addColorStop(0.86, primaryHex);
  bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  for (let arm = 0; arm < 10; arm++) {
    ctx.rotate((Math.PI * 2) / 10);
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(255,255,255,0.72)' : primaryHex;
    ctx.lineWidth = arm % 2 === 0 ? 4.5 : 7.5;
    ctx.beginPath();
    for (let t = 0; t < 34; t++) {
      const r = 12 + t * 3.1;
      const ang = t * 0.16;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10, 16, 24, 0.65)');
  grad.addColorStop(0.55, 'rgba(10, 16, 24, 0.28)');
  grad.addColorStop(1, 'rgba(10, 16, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const concrete = createConcreteTextures(maxAniso);
  const steel = createSteelDeckTextures(maxAniso);
  const portalPanelMap = createPortalPanelTexture(maxAniso);
  const wallRunMap = createWallRunTexture(maxAniso);
  const rockBump = createRockBumpTexture(maxAniso);
  const portalVortexBlue = createPortalVortexTexture('#0284c7', '#0ea5e9', '#e0f2fe', maxAniso);
  const portalVortexOrange = createPortalVortexTexture('#ea580c', '#f97316', '#ffedd5', maxAniso);
  const contactShadow = createContactShadowTexture();

  return {
    concreteMap: concrete.map,
    concreteBump: concrete.bump,
    steelMap: steel.map,
    steelBump: steel.bump,
    portalPanelMap,
    wallRunMap,
    rockBump,
    portalVortexBlue,
    portalVortexOrange,
    contactShadow,
    dispose() {
      concrete.map.dispose();
      concrete.bump.dispose();
      steel.map.dispose();
      steel.bump.dispose();
      portalPanelMap.dispose();
      wallRunMap.dispose();
      rockBump.dispose();
      portalVortexBlue.dispose();
      portalVortexOrange.dispose();
      contactShadow.dispose();
    },
  };
}
