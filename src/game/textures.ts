import * as THREE from 'three';

export interface ProceduralTextureSet {
  concreteMap: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  steelMap: THREE.CanvasTexture;
  steelNormal: THREE.CanvasTexture;
  steelRoughness: THREE.CanvasTexture;
  portalPanelMap: THREE.CanvasTexture;
  portalPanelNormal: THREE.CanvasTexture;
  portalPanelRoughness: THREE.CanvasTexture;
  wallRunMap: THREE.CanvasTexture;
  wallRunNormal: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  rockRoughness: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  foliageNormal: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  buildingGlassMap: THREE.CanvasTexture;
  buildingGlassNormal: THREE.CanvasTexture;
  buildingGlassRoughness: THREE.CanvasTexture;
  buildingGlassEmissive: THREE.CanvasTexture;
  cloudSprite: THREE.CanvasTexture;
  lightShaftMap: THREE.CanvasTexture;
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

// Fast tileable multi-octave Value FBM noise for photorealistic organic weathering & stone strata
function hashTile2(ix: number, iy: number, periodX: number, periodY: number, seed: number): number {
  const x = ((ix % periodX) + periodX) % periodX;
  const y = ((iy % periodY) + periodY) % periodY;
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileNoiseAniso(u: number, v: number, freqX: number, freqY: number, seed: number): number {
  const x = u * freqX;
  const y = v * freqY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hashTile2(ix, iy, freqX, freqY, seed);
  const b = hashTile2(ix + 1, iy, freqX, freqY, seed);
  const c = hashTile2(ix, iy + 1, freqX, freqY, seed);
  const d = hashTile2(ix + 1, iy + 1, freqX, freqY, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  return tileNoiseAniso(u, v, freq, freq, seed);
}

function tileFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, freq, seed + o * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Generates a seamless tangent-space normal map from a grayscale height canvas using a 3×3 Sobel filter.
 */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 3.2): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [out, outCtx] = makeCanvas(w, h);
  const dstImg = outCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.hypot(dX, dY, 1.0);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dstImg, 0, 0);
  return out;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Carved ancient weathered travertine masonry with FBM mineral pores, damp moss crevices,
 * realistic mortar bevels, and subtle gilded sky-temple bronze trim (Ref #2 & #3).
 */
function createConcretePbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, cCtx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);
  const [rCan, rCtx] = makeCanvas(size, size);

  const cImg = cCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const cd = cImg.data;
  const hd = hImg.data;
  const rd = rImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * 4);
    const seamY = Math.min(Math.abs(v * 4 - Math.round(v * 4)), 1);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const offsetU = (u + (row % 2) * 0.25) % 1;
      const seamX = Math.min(Math.abs(offsetU * 2 - Math.round(offsetU * 2)), 1);

      const nMacro = tileFbm(u, v, 4, 4, 3);
      const nMicro = tileFbm(u, v, 24, 3, 19);
      const mossMask = Math.max(0, tileFbm(u, v, 6, 3, 41) - 0.56) * 2.3;

      // Carved stone mortar crevice factor
      const mortarY = seamY < 0.024 ? 1 - seamY / 0.024 : 0;
      const mortarX = seamX < 0.016 ? 1 - seamX / 0.016 : 0;
      const mortar = Math.max(mortarY, mortarX);

      // Subtle inlaid ancient bronze band along stone course edge (Ref #2)
      const goldBand = seamY > 0.045 && seamY < 0.072 ? 1.0 : 0.0;

      // Base warm travertine limestone
      let r = 198 + (nMacro - 0.5) * 44 + (nMicro - 0.5) * 26;
      let g = 188 + (nMacro - 0.5) * 40 + (nMicro - 0.5) * 24;
      let b = 171 + (nMacro - 0.5) * 36 + (nMicro - 0.5) * 22;

      // Organic emerald-olive moss weathering settling into crevices
      const mAmt = Math.min(0.62, mossMask * (0.35 + mortar * 0.9));
      r = r * (1 - mAmt) + 64 * mAmt;
      g = g * (1 - mAmt) + 92 * mAmt;
      b = b * (1 - mAmt) + 52 * mAmt;

      // Gilded bronze architectural inlay
      if (goldBand > 0.5) {
        r = r * 0.3 + 196 * 0.7;
        g = g * 0.3 + 162 * 0.7;
        b = b * 0.3 + 94 * 0.7;
      }

      // Deep shadowed ambient-occlusion crevices in seams
      const ao = 1 - mortar * 0.58;
      r *= ao;
      g *= ao;
      b *= ao;

      const idx = (y * size + x) * 4;
      cd[idx] = Math.max(0, Math.min(255, r));
      cd[idx + 1] = Math.max(0, Math.min(255, g));
      cd[idx + 2] = Math.max(0, Math.min(255, b));
      cd[idx + 3] = 255;

      const hVal = Math.max(
        0,
        Math.min(255, 168 + (nMacro - 0.5) * 52 + (nMicro - 0.5) * 42 - mortar * 120 + goldBand * 16),
      );
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hVal;
      hd[idx + 3] = 255;

      // Roughness: stone matte (0.85), moss very rough (0.95), gilded inlay smooth metallic (0.36)
      const rVal = goldBand > 0.5 ? 95 : Math.max(120, Math.min(248, 212 + (nMicro - 0.5) * 38 + mortar * 28));
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rVal;
      rd[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(cCan, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(hCan, 3.6), false, anisotropy),
    roughness: configureTexture(rCan, false, anisotropy),
  };
}

/**
 * Photorealistic weathered industrial brushed titanium/steel deck with FBM rust/oil grime,
 * beveled bolted armor seams, micro-scratches, and worn amber safety striping (Ref #1 & #3).
 */
function createSteelPbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, cCtx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);
  const [rCan, rCtx] = makeCanvas(size, size);

  const cImg = cCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const cd = cImg.data;
  const hd = hImg.data;
  const rd = rImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const seamY = Math.min(Math.abs(v * 4 - Math.round(v * 4)), 1);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const seamX = Math.min(Math.abs(u * 4 - Math.round(u * 4)), 1);

      const brushed = tileNoiseAniso(u, v, 6, 64, 71);
      const grime = tileFbm(u, v, 5, 4, 83);
      const rustMask = Math.max(0, tileFbm(u, v, 8, 3, 97) - 0.62) * 2.6;
      const micro = tileNoise(u, v, 64, 109);

      const groove = Math.max(
        seamY < 0.022 ? 1 - seamY / 0.022 : 0,
        seamX < 0.022 ? 1 - seamX / 0.022 : 0,
      );

      // Subtle diamond anti-slip tread ribs
      const tx = (u * 32) % 1;
      const ty = (v * 32) % 1;
      const tread = tx > 0.25 && tx < 0.75 && ty > 0.38 && ty < 0.62 ? 1 : 0;

      // Industrial slate titanium base
      let r = 64 + (brushed - 0.5) * 18 + (grime - 0.5) * 22;
      let g = 76 + (brushed - 0.5) * 18 + (grime - 0.5) * 22;
      let b = 90 + (brushed - 0.5) * 20 + (grime - 0.5) * 24;

      // Oxidized rust patina in corners & joints
      const rAmt = Math.min(0.75, rustMask * (0.45 + groove * 0.8));
      r = r * (1 - rAmt) + 128 * rAmt;
      g = g * (1 - rAmt) + 64 * rAmt;
      b = b * (1 - rAmt) + 40 * rAmt;

      // Subtle painted industrial amber runway guide with chipped wear
      const stripe = Math.abs(v - 0.5) < 0.016 && grime > 0.34 ? 1 : 0;
      if (stripe) {
        r = 216;
        g = 118;
        b = 34;
      }

      const ao = 1 - groove * 0.62;
      r *= ao;
      g *= ao;
      b *= ao;

      const idx = (y * size + x) * 4;
      cd[idx] = Math.max(0, Math.min(255, r));
      cd[idx + 1] = Math.max(0, Math.min(255, g));
      cd[idx + 2] = Math.max(0, Math.min(255, b));
      cd[idx + 3] = 255;

      const hVal = Math.max(0, Math.min(255, 152 + tread * 38 + (micro - 0.5) * 22 - groove * 115));
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hVal;
      hd[idx + 3] = 255;

      // Realistic PBR roughness contrast: brushed metal ~0.32, grime ~0.62, rust ~0.88
      const rVal = Math.max(
        52,
        Math.min(245, 86 + grime * 72 + rAmt * 125 + groove * 60 + (brushed - 0.5) * 28),
      );
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rVal;
      rd[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(cCan, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(hCan, 3.4), false, anisotropy),
    roughness: configureTexture(rCan, false, anisotropy),
  };
}

/**
 * Ancient alabaster / moon-ceramic portal-conductive panels with beveled architectural tiles,
 * inlaid golden geometry, and subtle luminous cyan conduit rings (Ref #2 & #3).
 */
function createPortalPanelPbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, cCtx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);
  const [rCan, rCtx] = makeCanvas(size, size);

  cCtx.fillStyle = '#ece6da';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#9e9e9e';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#8e8e8e';
  rCtx.fillRect(0, 0, size, size);

  // Subtle FBM stone marbling
  const cImg = cCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const f = tileFbm(x / size, y / size, 6, 4, 131);
      const idx = (y * size + x) * 4;
      const delta = (f - 0.5) * 28;
      cImg.data[idx] = Math.max(0, Math.min(255, 234 + delta));
      cImg.data[idx + 1] = Math.max(0, Math.min(255, 228 + delta));
      cImg.data[idx + 2] = Math.max(0, Math.min(255, 217 + delta));
      const rv = Math.max(70, Math.min(210, 128 + (f - 0.5) * 56));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Precision chamfered ceramic panels + gilded ancient temple filigree
  for (let y = 0; y < size; y += 128) {
    for (let x = 0; x < size; x += 128) {
      cCtx.strokeStyle = 'rgba(42, 52, 66, 0.34)';
      cCtx.lineWidth = 3;
      cCtx.strokeRect(x + 2, y + 2, 124, 124);

      cCtx.strokeStyle = 'rgba(202, 166, 94, 0.42)';
      cCtx.lineWidth = 2;
      cCtx.strokeRect(x + 14, y + 14, 100, 100);

      hCtx.strokeStyle = '#242424';
      hCtx.lineWidth = 4;
      hCtx.strokeRect(x + 2, y + 2, 124, 124);
      hCtx.strokeStyle = '#d4d4d4';
      hCtx.lineWidth = 2;
      hCtx.strokeRect(x + 14, y + 14, 100, 100);
    }
  }

  // Cyan portal-conductive circular micro-nodes
  cCtx.strokeStyle = 'rgba(14, 165, 233, 0.58)';
  cCtx.lineWidth = 2.5;
  for (let y = 128; y < size; y += 128) {
    for (let x = 128; x < size; x += 128) {
      cCtx.beginPath();
      cCtx.arc(x, y, 9, 0, Math.PI * 2);
      cCtx.stroke();
      cCtx.beginPath();
      cCtx.arc(x, y, 3.5, 0, Math.PI * 2);
      cCtx.fillStyle = 'rgba(56, 189, 248, 0.65)';
      cCtx.fill();
    }
  }

  return {
    map: configureTexture(cCan, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(hCan, 2.8), false, anisotropy),
    roughness: configureTexture(rCan, false, anisotropy),
  };
}

/**
 * Carbon-fiber kinetic wall-run armor panels with machined grip ribs & amber directional chevrons.
 */
function createWallRunPbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, ctx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#16202b';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#707070';
  hCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? '#202e3d' : '#121b24';
    ctx.fillRect(0, y, size, 10);
    hCtx.fillStyle = y % 32 === 0 ? '#b0b0b0' : '#4a4a4a';
    hCtx.fillRect(0, y, size, 10);
  }

  ctx.fillStyle = '#f97316';
  ctx.fillRect(0, 14, size, 18);
  ctx.fillRect(0, size - 32, size, 18);

  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 16;
  ctx.lineCap = 'square';
  hCtx.strokeStyle = '#ececec';
  hCtx.lineWidth = 14;
  for (let x = -64; x < size + 64; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 148);
    ctx.lineTo(x + 76, 256);
    ctx.lineTo(x, 364);
    ctx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(x, 148);
    hCtx.lineTo(x + 76, 256);
    hCtx.lineTo(x, 364);
    hCtx.stroke();
  }

  return {
    map: configureTexture(cCan, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(hCan, 3.0), false, anisotropy),
  };
}

/**
 * Stratified volcanic basalt & mossy cliff face with rich sedimentary strata & mineral cracks (Ref #2).
 */
function createRockPbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, cCtx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);
  const [rCan, rCtx] = makeCanvas(size, size);

  const cImg = cCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Warped horizontal sedimentary cliff strata
      const warp = tileFbm(u, v, 4, 3, 151) * 0.14;
      const strata = Math.sin((v + warp) * Math.PI * 16) * 0.5 + 0.5;
      const crag = tileFbm(u, v, 10, 4, 163);
      const micro = tileFbm(u, v, 32, 2, 179);
      const moss = v < 0.36 ? Math.max(0, tileFbm(u, v, 8, 3, 191) - 0.45) * 1.9 : 0;

      let r = 82 + strata * 34 + (crag - 0.5) * 46 + (micro - 0.5) * 20;
      let g = 80 + strata * 30 + (crag - 0.5) * 42 + (micro - 0.5) * 18;
      let b = 78 + strata * 26 + (crag - 0.5) * 38 + (micro - 0.5) * 16;

      // Top ridge emerald-moss transition
      const m = Math.min(0.85, moss * (1 - v * 2.2));
      r = r * (1 - m) + 74 * m;
      g = g * (1 - m) + 104 * m;
      b = b * (1 - m) + 56 * m;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.max(0, Math.min(255, r));
      cImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      cImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      cImg.data[idx + 3] = 255;

      const hVal = Math.max(0, Math.min(255, 110 + strata * 68 + (crag - 0.5) * 90 + (micro - 0.5) * 44));
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hVal;
      hImg.data[idx + 3] = 255;

      const rVal = Math.max(170, Math.min(252, 224 + (crag - 0.5) * 34));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(cCan, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(hCan, 4.2), false, anisotropy),
    roughness: configureTexture(rCan, false, anisotropy),
  };
}

/**
 * Photorealistic layered botanical fern / jungle canopy frond cluster with deep shadowed interior
 * leaves, sunlit golden-green outer tips, central woody stems, and normal map (Ref #1).
 */
function createFoliagePbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, ctx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  hCtx.fillStyle = '#000000';
  hCtx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.52;

  // Draw 18 radiating compound fern/foliage branches with serrated leaflets
  for (let b = 0; b < 18; b++) {
    const baseAng = (b / 18) * Math.PI * 2 + (b % 3) * 0.14;
    const len = 135 + (b % 4) * 28;
    const depthShade = 0.55 + (b / 18) * 0.5;

    ctx.save();
    hCtx.save();
    ctx.translate(cx, cy);
    hCtx.translate(cx, cy);
    ctx.rotate(baseAng);
    hCtx.rotate(baseAng);

    // Woody branch stem
    ctx.strokeStyle = `rgb(${Math.round(48 * depthShade)}, ${Math.round(64 * depthShade)}, ${Math.round(34 * depthShade)})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, (b % 2 ? 1 : -1) * 14, len, 0);
    ctx.stroke();

    // Paired botanical leaflets along stem
    for (let s = 1; s <= 11; s++) {
      const t = s / 11;
      const sx = t * len;
      const leafL = (1 - t * 0.55) * 44;
      const leafW = (1 - t * 0.45) * 14;
      const sunlit = t > 0.6 ? 1.24 : 0.92;

      for (const side of [-1, 1]) {
        const gCol = Math.min(185, Math.round((86 + (s % 3) * 14) * depthShade * sunlit));
        const rCol = Math.min(145, Math.round((46 + (t > 0.65 ? 26 : 6)) * depthShade * sunlit));
        const bCol = Math.min(90, Math.round(32 * depthShade));

        ctx.save();
        ctx.translate(sx, 0);
        ctx.rotate(side * (0.62 - t * 0.22));
        ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(leafL * 0.5, side * leafW, leafL, 0);
        ctx.quadraticCurveTo(leafL * 0.5, -side * leafW * 0.65, 0, 0);
        ctx.fill();
        ctx.restore();

        hCtx.save();
        hCtx.translate(sx, 0);
        hCtx.rotate(side * (0.62 - t * 0.22));
        const hv = Math.round(130 + t * 105);
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.beginPath();
        hCtx.ellipse(leafL * 0.5, 0, leafL * 0.48, leafW * 0.55, 0, 0, Math.PI * 2);
        hCtx.fill();
        hCtx.restore();
      }
    }

    ctx.restore();
    hCtx.restore();
  }

  return {
    map: configureTexture(cCan, true, anisotropy, true),
    normal: configureTexture(heightToNormalCanvas(hCan, 2.2), false, anisotropy, true),
  };
}

function createAsphaltPbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, ctx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);
  const [rCan, rCtx] = makeCanvas(size, size);

  const cImg = ctx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = tileFbm(u, v, 24, 3, 211);
      const wear = tileFbm(u, v, 4, 3, 223);
      const base = 44 + (grain - 0.5) * 18 + (wear - 0.5) * 14;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = base;
      cImg.data[idx + 1] = base + 2;
      cImg.data[idx + 2] = base + 5;
      cImg.data[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, 128 + (grain - 0.5) * 70));
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;

      // Subtle glossy tire tracks & damp sheen variation
      const rv = Math.max(115, Math.min(242, 185 + (wear - 0.5) * 65));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(cImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Clean city avenue double-amber center divider + dashed white lane markings
  ctx.fillStyle = 'rgba(230, 174, 62, 0.85)';
  ctx.fillRect(247, 0, 6, size);
  ctx.fillRect(259, 0, 6, size);

  ctx.fillStyle = 'rgba(235, 238, 242, 0.78)';
  for (let y = 16; y < size; y += 96) {
    ctx.fillRect(124, y, 6, 48);
    ctx.fillRect(382, y, 6, 48);
  }
  // Curb edge stripes
  ctx.fillStyle = 'rgba(218, 222, 228, 0.52)';
  ctx.fillRect(10, 0, 8, size);
  ctx.fillRect(size - 18, 0, 8, size);

  return {
    map: configureTexture(cCan, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(hCan, 1.8), false, anisotropy),
    roughness: configureTexture(rCan, false, anisotropy),
  };
}

/**
 * Modern Architectural Skyscraper Curtain-Wall Glass & Structural Steel Mullion PBR Texture.
 */
function createBuildingGlassPbr(anisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCan, ctx] = makeCanvas(size, size);
  const [hCan, hCtx] = makeCanvas(size, size);
  const [rCan, rCtx] = makeCanvas(size, size);
  const [eCan, eCtx] = makeCanvas(size, size);

  // Dark anodized steel spandrel frame
  ctx.fillStyle = '#252f3c';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#d0d0d0';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#909090';
  rCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const px = col * cellW;
      const py = row * cellH;
      const seed = hashTile2(col, row, cols, rows, 307);
      const lit = seed > 0.62;
      const warm = seed > 0.78;

      // Reflective tinted office window pane
      const grad = ctx.createLinearGradient(px + 4, py + 6, px + 4, py + cellH - 8);
      if (lit) {
        grad.addColorStop(0, warm ? '#ffe5b8' : '#c7e8ff');
        grad.addColorStop(1, warm ? '#cfa062' : '#7cb5d9');
      } else {
        grad.addColorStop(0, '#364b60');
        grad.addColorStop(0.5, '#253545');
        grad.addColorStop(1, '#1c2836');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(px + 5, py + 8, cellW - 10, cellH - 18);

      // Recessed window height & mirror-smooth glass roughness
      hCtx.fillStyle = '#484848';
      hCtx.fillRect(px + 5, py + 8, cellW - 10, cellH - 18);
      rCtx.fillStyle = '#1e1e1e';
      rCtx.fillRect(px + 5, py + 8, cellW - 10, cellH - 18);

      if (lit) {
        eCtx.fillStyle = warm ? 'rgba(255, 206, 138, 0.72)' : 'rgba(136, 212, 255, 0.56)';
        eCtx.fillRect(px + 7, py + 10, cellW - 14, cellH - 22);
      }
    }

    // Horizontal concrete/steel floor slab band
    ctx.fillStyle = '#333e4c';
    ctx.fillRect(0, row * cellH, size, 6);
  }

  return {
    map: configureTexture(cCan, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(hCan, 2.2), false, anisotropy),
    roughness: configureTexture(rCan, false, anisotropy),
    emissive: configureTexture(eCan, true, anisotropy),
  };
}

function createCloudSprite(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const puffs: [number, number, number, string][] = [
    [128, 134, 92, 'rgba(255, 241, 220, 0.55)'],
    [82, 146, 68, 'rgba(244, 232, 224, 0.5)'],
    [176, 144, 70, 'rgba(255, 232, 206, 0.52)'],
    [118, 102, 74, 'rgba(255, 250, 242, 0.72)'],
    [154, 114, 62, 'rgba(255, 245, 232, 0.65)'],
  ];
  for (const [px, py, r, color] of puffs) {
    const grad = ctx.createRadialGradient(px, py - r * 0.2, r * 0.1, px, py, r);
    grad.addColorStop(0, color);
    grad.addColorStop(0.6, 'rgba(235, 232, 236, 0.25)');
    grad.addColorStop(1, 'rgba(235, 232, 236, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTexture(c, true, anisotropy, true);
}

function createLightShaftTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
  hGrad.addColorStop(0, 'rgba(255, 236, 198, 0)');
  hGrad.addColorStop(0.5, 'rgba(255, 244, 214, 0.55)');
  hGrad.addColorStop(1, 'rgba(255, 236, 198, 0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 128, 256);
  return configureTexture(c, true, anisotropy, true);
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
  for (let arm = 0; arm < 12; arm++) {
    ctx.rotate((Math.PI * 2) / 12);
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(255,255,255,0.78)' : primaryHex;
    ctx.lineWidth = arm % 2 === 0 ? 4.2 : 7.0;
    ctx.beginPath();
    for (let t = 0; t < 36; t++) {
      const r = 10 + t * 3.0;
      const ang = t * 0.16;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  return configureTexture(c, true, anisotropy, true);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10, 16, 24, 0.68)');
  grad.addColorStop(0.55, 'rgba(10, 16, 24, 0.28)');
  grad.addColorStop(1, 'rgba(10, 16, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  const concrete = createConcretePbr(maxAniso);
  const steel = createSteelPbr(maxAniso);
  const portalPanel = createPortalPanelPbr(maxAniso);
  const wallRun = createWallRunPbr(maxAniso);
  const rock = createRockPbr(maxAniso);
  const foliage = createFoliagePbr(maxAniso);
  const asphalt = createAsphaltPbr(maxAniso);
  const buildingGlass = createBuildingGlassPbr(maxAniso);
  const cloudSprite = createCloudSprite(maxAniso);
  const lightShaftMap = createLightShaftTexture(maxAniso);
  const portalVortexBlue = createPortalVortexTexture('#0284c7', '#0ea5e9', '#e0f2fe', maxAniso);
  const portalVortexOrange = createPortalVortexTexture('#ea580c', '#f97316', '#ffedd5', maxAniso);
  const contactShadow = createContactShadowTexture();

  const all: THREE.CanvasTexture[] = [
    concrete.map,
    concrete.normal,
    concrete.roughness,
    steel.map,
    steel.normal,
    steel.roughness,
    portalPanel.map,
    portalPanel.normal,
    portalPanel.roughness,
    wallRun.map,
    wallRun.normal,
    rock.map,
    rock.normal,
    rock.roughness,
    foliage.map,
    foliage.normal,
    asphalt.map,
    asphalt.normal,
    asphalt.roughness,
    buildingGlass.map,
    buildingGlass.normal,
    buildingGlass.roughness,
    buildingGlass.emissive,
    cloudSprite,
    lightShaftMap,
    portalVortexBlue,
    portalVortexOrange,
    contactShadow,
  ];

  return {
    concreteMap: concrete.map,
    concreteNormal: concrete.normal,
    concreteRoughness: concrete.roughness,
    steelMap: steel.map,
    steelNormal: steel.normal,
    steelRoughness: steel.roughness,
    portalPanelMap: portalPanel.map,
    portalPanelNormal: portalPanel.normal,
    portalPanelRoughness: portalPanel.roughness,
    wallRunMap: wallRun.map,
    wallRunNormal: wallRun.normal,
    rockMap: rock.map,
    rockNormal: rock.normal,
    rockRoughness: rock.roughness,
    foliageMap: foliage.map,
    foliageNormal: foliage.normal,
    asphaltMap: asphalt.map,
    asphaltNormal: asphalt.normal,
    asphaltRoughness: asphalt.roughness,
    buildingGlassMap: buildingGlass.map,
    buildingGlassNormal: buildingGlass.normal,
    buildingGlassRoughness: buildingGlass.roughness,
    buildingGlassEmissive: buildingGlass.emissive,
    cloudSprite,
    lightShaftMap,
    portalVortexBlue,
    portalVortexOrange,
    contactShadow,
    dispose() {
      for (const tex of all) tex.dispose();
    },
  };
}
