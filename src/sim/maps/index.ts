import { v3 } from '../math';
import type { MapDef, MapId } from '../types';
import { Builder } from './builder';

const MADDER = 0xc8473f, WOAD = 0x3d6fc4;
const HOUSE: [number, number] = [MADDER, WOAD];

/** Giant loom over a dais, with two long balconies. The balanced one. */
function loomworks(): MapDef {
  const b = new Builder({
    id: 'loomworks', name: 'Loomworks', blurb: 'A weaving hall built around one colossal loom.', trait: 'Balanced',
    halfX: 46, halfZ: 62, killY: -30,
    look: { skyTop: 0x2e6f8e, skyMid: 0x9fd0cf, skyLow: 0xffe2b0, fog: 0xcfdcc8, fogNear: 70, fogFar: 260, sun: 0xfff0d2, sunPower: 3.1, sunDir: v3(0.55, 0.9, 0.35), fillSky: 0xc4e4ee, fillGround: 0xb8946c, fillPower: 1.7, swatch: [0xb67a45, 0x2f8f86, 0xf0c35a] },
  });
  const oak = 0xb67a45, dark = 0x7d4f2f, teal = 0x2f8f86, straw = 0xe9c46a, plum = 0x6a4a7d;
  b.box(0, -1, 0, 92, 1, 124, 'wood', oak).walls(15, 'canvas', 0xd9c8a4);
  // loom
  b.box(0, 0, 0, 16, 2, 16, 'corduroy', teal).ribbon([0, 0, 11.6], [0, 2, 8], 9, 'corduroy', teal, 0);
  b.box(17, 0, 0, 4, 17, 6, 'wood', dark).box(0, 15, 0, 38, 2.5, 6, 'wood', dark);
  b.box(8.6, 5, 0, 0.7, 10, 15, 'knit', straw);
  // mid cover
  b.spool(12, 0, 20, 2.3, 4.4, straw).spool(-13, 0, 21, 2.3, 4.4, teal).spool(23, 0, 8, 1.8, 3.4, plum);
  b.box(0, 0, 30, 15, 5.5, 2.4, 'quilt', 0xd98c5f).box(21, 0, 33, 2, 8, 13, 'denim', 0x4d7392).box(-21, 0, 33, 2, 8, 13, 'denim', 0x4d7392);
  b.box(6, 0, 19, 4, 1.3, 2.4, 'felt', plum).box(-29, 0, 18, 5, 2.4, 3, 'felt', plum).box(28, 0, 42, 6, 1.3, 2, 'felt', straw);
  // balconies
  b.box(40, 5, 0, 12, 1, 46, 'wood', dark).spool(36, 0, 13, 1.5, 5, teal).spool(36, 0, -13, 1.5, 5, straw);
  b.ribbon([40, 0, 34], [40, 6, 23], 7, 'corduroy', teal, 0).ribbon([40, 0, -34], [40, 6, -23], 7, 'corduroy', teal, 0);
  b.box(35, 6, 17, 1, 1.1, 8, 'felt', 0xd98c5f).box(35, 6, -17, 1, 1.1, 8, 'felt', 0xd98c5f).box(40, 6, 0, 2, 2.6, 4, 'quilt', 0xd98c5f);
  // houses
  b.box(0, 0, 54.5, 44, 3, 15, 'quilt', HOUSE).ribbon([13, 0, 41.6], [13, 3, 47], 7, 'quilt', HOUSE, 0).ribbon([-13, 0, 41.6], [-13, 3, 47], 7, 'quilt', HOUSE, 0);
  b.box(0, 3, 48.5, 11, 1.7, 1.4, 'felt', straw).box(20, 3, 52, 1.4, 4, 9, 'felt', straw).box(-20, 3, 52, 1.4, 4, 9, 'felt', straw);
  for (const x of [-15, -9, -3, 3, 9, 15]) b.spawn(x, 3, 57);
  b.pad([27, 0, 27], [38, 6, 15]).pad([-27, 0, 27], [-38, 6, 15]);
  b.pin(0, 21, 20).pin(13, 17, 32).pin(-13, 17, 32).pin(26, 19, 16).pin(-26, 19, 16).pin(28, 21, 0).pin(0, 16, 43).pin(38, 20, 34).pin(-38, 20, 34);
  b.spot('fight', 0, 2, 0).spot('fight', 0, 0, 25).spot('move', 43.5, 6, 0).spot('move', -30, 0, 36).spot('mend', 27, 0, 0).spot('mend', 15, 0, 38).spot('mend', -38, 0, 10);
  b.patch(0, 2, 0).patch(-28, 0, 27);
  b.eyelet([45.96, 2.1, 50], [-1, 0, 0], [-45.96, 8.1, 9], [1, 0, 0]);
  b.deco('loom', 0, 0, 110, 1.5, dark).deco('loom', 0, 0, -110, 1.5, dark, Math.PI).deco('loom', 95, 0, 10, 1.3, dark, 1.57).deco('loom', -95, 0, -10, 1.3, dark, -1.57);
  b.deco('spool', 78, 0, 70, 9, straw).deco('spool', -76, 0, 74, 12, teal).deco('spool', -80, 0, -66, 9, 0xd98c5f).deco('spool', 76, 0, -74, 12, plum);
  b.deco('yarn', 66, 15, 50, 7, 0xe2725b).deco('yarn', -66, 15, -50, 7, 0x5b8de2).deco('yarn', -64, 14, 30, 5, straw).deco('yarn', 64, 14, -30, 5, straw);
  return b.done();
}

/** Streets below, rooftops above, zips between. Close-quarters. */
function denim(): MapDef {
  const b = new Builder({
    id: 'denim', name: 'Denim Quarter', blurb: 'Streets cut between pocket towers, with zips strung from roof to roof.', trait: 'Close quarters',
    halfX: 50, halfZ: 60, killY: -30,
    look: { skyTop: 0x35297a, skyMid: 0xe0719a, skyLow: 0xffc48a, fog: 0xd98fa0, fogNear: 60, fogFar: 240, sun: 0xffdcb4, sunPower: 3.6, sunDir: v3(-0.7, 0.8, 0.35), fillSky: 0xc8d2f6, fillGround: 0x8a86b8, fillPower: 1.9, swatch: [0x7088b4, 0xe0719a, 0xf2a33c] },
  });
  const indigo = 0x66799c, wash = 0xa4b2c8, ink = 0x525f80, pale = 0xd3dae6, brass = 0xf2b544, patchy = 0xf0718c;
  b.box(0, -1, 0, 100, 1, 120, 'denim', 0xa9b0c0).walls(16, 'denim', ink);
  // four inner pocket towers joined in a ring
  b.box(18, 0, 14, 18, 8, 16, 'denim', indigo).box(-18, 0, 14, 18, 8, 16, 'denim', wash);
  b.box(18, 7.4, 0, 5, 0.6, 12, 'metal', brass).box(0, 7.4, 17, 18, 0.6, 4, 'metal', brass);
  b.box(21, 8, 17, 4, 1.4, 4, 'quilt', patchy).box(-21, 8, 11, 6, 1.4, 1.4, 'quilt', patchy).box(12, 8, 9, 1.4, 2.6, 4, 'denim', pale);
  // outer towers
  b.box(42, 0, 22, 16, 11, 18, 'denim', ink).box(-42, 0, 22, 16, 5, 18, 'denim', pale).box(-44, 5, 24, 10, 5, 10, 'denim', wash);
  b.box(43, 0, 0, 14, 4, 12, 'quilt', patchy);
  // plaza
  b.button(0, 0, 0, 5, 0.5, brass).spool(0, 0.5, 0, 1.9, 5.5, patchy);
  b.box(6, 0, 10, 3, 1.3, 2, 'felt', patchy).box(-7, 0, 5, 2, 1.3, 3, 'felt', pale);
  // stairs up the tower fronts
  b.ribbon([27, 0, 23.6], [10.5, 8, 23.6], 3, 'canvas', pale, 0).ribbon([-27, 0, 23.6], [-10.5, 8, 23.6], 3, 'canvas', pale, 0);
  // house yards
  b.box(20, 0, 37, 14, 5, 7, 'denim', wash).box(-20, 0, 37, 14, 5, 7, 'denim', indigo).box(0, 0, 33, 7, 3, 2, 'felt', patchy);
  b.box(0, 0, 54, 34, 1.5, 11, 'quilt', HOUSE).ribbon([0, 0, 46.9], [0, 1.5, 48.5], 12, 'quilt', HOUSE, 0);
  b.box(11, 1.5, 49.5, 7, 1.6, 1.2, 'felt', brass).box(-11, 1.5, 49.5, 7, 1.6, 1.2, 'felt', brass);
  b.box(33, 0, 44, 6, 1.3, 3, 'felt', pale).box(-34, 0, 44, 3, 3, 6, 'felt', patchy);
  for (const x of [-14, -8.5, -3, 3, 8.5, 14]) b.spawn(x, 1.5, 56);
  b.pad([31.5, 0, 10], [21, 8, 13], 6).pad([-30.5, 0, 36], [-40, 5, 17], 5).pad([30.5, 0, 34], [40, 11, 28.5], 5).pad([-31.5, 0, 6], [-21, 8, 14], 6);
  b.pin(0, 20, 0).pin(0, 19, 27).pin(30.5, 20, 22).pin(-30.5, 18, 20).pin(30.5, 19, 0).pin(0, 17, 44).pin(25, 18, 45).pin(-25, 18, 45).pin(18, 20, 5);
  b.spot('fight', 0, 8, 17).spot('fight', 18, 8, 0).spot('move', 44, 11, 18).spot('move', -30.5, 0, 12).spot('mend', 43, 4, 0).spot('mend', -12, 0, 29).spot('mend', -40, 5, 15.5);
  b.patch(0, 0.5, 0).patch(-32, 0, 29);
  b.eyelet([33.96, 2.1, 28], [-1, 0, 0], [-8.96, 2.1, 10], [1, 0, 0]);
  b.deco('fold', 90, 0, 30, 3, indigo).deco('fold', -92, 0, 40, 3.6, ink).deco('fold', 88, 0, -50, 3.8, wash, 0.4).deco('fold', -88, 0, -36, 3, indigo, 0.3).deco('fold', 20, 0, 105, 4, ink).deco('fold', -24, 0, -106, 4, wash);
  b.deco('button', 70, 26, 84, 9, brass, 0.4).deco('button', -74, 30, -84, 11, patchy, -0.5).deco('needle', -72, 0, 78, 2.4, 0xd9dde6, 0.2).deco('needle', 72, 0, -76, 2.4, 0xd9dde6, -0.2);
  return b.done();
}

/** Patchwork islands over open sky. Falling counts. */
function isles(): MapDef {
  const b = new Builder({
    id: 'isles', name: 'Quilt Isles', blurb: 'Patchwork islands adrift above the cotton clouds. Mind the gaps.', trait: 'Long falls',
    halfX: 56, halfZ: 68, killY: -24,
    look: { skyTop: 0x2878c8, skyMid: 0x74c6f2, skyLow: 0xe4f6ff, fog: 0xc4e7f8, fogNear: 90, fogFar: 300, sun: 0xfffbe8, sunPower: 3.3, sunDir: v3(0.4, 1, -0.45), fillSky: 0xd4efff, fillGround: 0xc4d8d0, fillPower: 1.6, swatch: [0x57b06b, 0xf28fa5, 0x86cdf0] },
  });
  const leaf = 0x57b06b, rose = 0xf08a9f, butter = 0xf6d267, sky = 0x6fb6de, lilac = 0xa78bd6;
  b.box(0, -3, 0, 32, 3, 24, 'quilt', leaf).box(0, 0, 0, 13, 0.5, 13, 'felt', butter).box(0, 0.5, 0, 10.6, 0.5, 10.6, 'felt', rose).box(0, 1, 0, 8.2, 0.5, 8.2, 'felt', butter);
  b.box(10.5, 0, 7.5, 4, 1.4, 1.6, 'felt', lilac).box(-11, 0, 6.5, 1.8, 2.8, 5, 'quilt', sky);
  // house island
  b.box(0, 1, 54, 36, 3, 20, 'quilt', HOUSE).box(10, 4, 62.5, 9, 6, 1.6, 'felt', butter).box(-10, 4, 62.5, 9, 6, 1.6, 'felt', butter).box(0, 4, 46.5, 10, 1.5, 1.4, 'felt', butter);
  // stepping islands
  b.box(22, -1, 30, 18, 3, 16, 'quilt', butter).box(-24, 3, 28, 18, 3, 16, 'quilt', rose);
  b.box(25, 2, 27, 5, 1.4, 1.6, 'felt', leaf).box(-26, 6, 26, 1.6, 2.8, 6, 'felt', leaf);
  b.ribbon([15, 4, 44.5], [15, 2, 37.5], 4, 'canvas', sky).ribbon([-16.5, 4, 44.5], [-16.5, 6, 35.5], 3.4, 'canvas', sky);
  b.ribbon([14, 2, 22.5], [14, 0, 11.5], 4, 'canvas', sky);
  // side islands
  b.box(42, 2, 0, 18, 3, 28, 'quilt', lilac).ribbon([16, 0, 0], [33.5, 5, 0], 4, 'canvas', sky).box(50, 5, 0, 1.6, 6, 9, 'felt', butter).box(36, 5, 8, 1.6, 1.4, 5, 'felt', rose).box(36, 5, -8, 1.6, 1.4, 5, 'felt', rose);
  b.ribbon([-30, 6, 20.5], [-34.5, 6, 20.5], 1, 'canvas', sky).ribbon([-34, 6, 21], [-34, 5, 13.5], 3.4, 'canvas', sky);
  // banners to run along
  b.box(5, 1, 30, 0.7, 9, 15, 'canvas', rose).box(-6, 0, 22, 0.7, 9, 13, 'canvas', lilac);
  // high patch
  b.box(0, 9, 24, 7, 1, 7, 'quilt', sky);
  for (const x of [-13, -8, -3, 3, 8, 13]) b.spawn(x, 4, 58);
  b.pad([27.5, 2, 35], [41, 5, 10], 4).pad([-18, 6, 31], [-1, 10, 24], 3).pad([45, 5, -11], [30, 6, -30.5], 3);
  b.pin(0, 22, 36).pin(0, 21, 11).pin(28, 20, 15).pin(-34, 23, 6).pin(14, 20, 44).pin(-14, 21, 44).pin(34, 21, 30).pin(-13, 21, 20).pin(40, 22, 2);
  b.spot('fight', 0, 1.5, 0).spot('fight', 0, 10, 24).spot('move', 45, 5, 4).spot('move', -29, 6, 33).spot('mend', 27, 2, 24.5).spot('mend', 13, 0, 0).spot('mend', 46, 5, -6);
  b.patch(0, 1.5, 0).patch(22, 2, 31);
  b.eyelet([-10, 6.1, 61.66], [0, 0, -1], [49.16, 7.1, 0], [-1, 0, 0]);
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 62 + ((i * 37) % 90); b.deco('puff', Math.cos(a) * r, -34 - ((i * 13) % 14), Math.sin(a) * r, 13 + ((i * 7) % 12), 0xffffff, a); }
  for (const [x, z, y] of [[0, 22, -30], [34, -40, -31], [-38, 44, -30], [-30, -52, -33], [46, 52, -32], [12, -10, -34]]) b.deco('puff', x, y, z, 17, 0xffffff, x);
  b.deco('puff', 120, 30, -60, 15, 0xffffff, 1).deco('puff', -130, 38, 40, 18, 0xffffff, 2).deco('puff', 60, 44, 140, 15, 0xffffff, 3).deco('button', -100, 20, -90, 10, butter, 0.5).deco('button', 104, 12, 84, 9, rose, -0.4).deco('yarn', 96, -6, 4, 9, rose).deco('yarn', -98, 2, 0, 10, leaf);
  return b.done();
}

/** One great cushion to fight up, in the round, at night. */
function pincushion(): MapDef {
  const b = new Builder({
    id: 'pincushion', name: 'Pincushion', blurb: 'A velvet hill stuck with glowing pins. Whoever holds the top is seen by everyone.', trait: 'King of the hill',
    halfX: 52, halfZ: 54, killY: -30,
    look: { skyTop: 0x0d0a2c, skyMid: 0x3a2a78, skyLow: 0x9a4a9c, fog: 0x3e2c70, fogNear: 50, fogFar: 230, sun: 0xbfc8ff, sunPower: 2.2, sunDir: v3(0.3, 0.9, 0.6), fillSky: 0x8f7be0, fillGround: 0x5a2b62, fillPower: 2.1, swatch: [0x8e2f6b, 0x4b3aa8, 0xffcf5c] },
  });
  const wine = 0x9c3675, violet = 0x5f4cc0, gold = 0xe8b54a, dusk = 0x43357f, mint = 0x4fb8a4;
  b.box(0, -1, 0, 104, 1, 108, 'velvet', dusk).walls(16, 'velvet', 0x33276a);
  for (let i = 0; i < 10; i++) { const w = 34 - i * 2.5; b.box(0, i * 0.5, 0, w, 0.5, w, 'velvet', i % 2 ? wine : 0xb5437f); }
  b.box(0, 5, 0, 2.4, 1.3, 2.4, 'felt', gold);
  // ring of cover
  b.spool(25, 0, 10, 2.4, 5, gold).spool(-24, 0, 12, 2.4, 5, mint).spool(9, 0, 27, 2.2, 4, violet).box(-9, 0, 27, 7, 3.2, 2, 'quilt', violet);
  b.box(27, 0, 25, 2, 8, 12, 'velvet', violet).box(-27, 0, 27, 12, 8, 2, 'velvet', violet).box(34, 0, 0, 5, 1.3, 5, 'felt', mint);
  // rim walk
  b.box(46, 5, 0, 12, 1, 54, 'corduroy', wine).ribbon([46, 0, 40], [46, 6, 27], 7, 'corduroy', violet, 0).ribbon([46, 0, -40], [46, 6, -27], 7, 'corduroy', violet, 0);
  b.spool(42, 0, 16, 1.5, 5, gold).spool(42, 0, -16, 1.5, 5, mint).box(41, 6, 9, 1.2, 1.2, 7, 'felt', gold).box(41, 6, -9, 1.2, 1.2, 7, 'felt', gold).box(47, 6, 17, 3, 2.6, 2, 'quilt', violet).box(47, 6, -17, 3, 2.6, 2, 'quilt', violet);
  // houses
  b.box(0, 0, 47.5, 42, 2, 13, 'quilt', HOUSE).ribbon([10, 0, 37.4], [10, 2, 41], 8, 'quilt', HOUSE, 0).ribbon([-10, 0, 37.4], [-10, 2, 41], 8, 'quilt', HOUSE, 0);
  b.box(0, 2, 42.5, 9, 1.6, 1.4, 'felt', gold).box(18, 2, 44, 1.4, 3.5, 6, 'felt', gold).box(-18, 2, 44, 1.4, 3.5, 6, 'felt', gold);
  for (const x of [-15, -9, -3, 3, 9, 15]) b.spawn(x, 2, 50);
  b.pad([33, 0, 13], [45, 6, 4]).pad([-33, 0, 10], [-45, 6, 2]).pad([0, 0, 33], [0, 5, 3.4], 5);
  b.pin(0, 27, 0).pin(17, 20, 17).pin(-17, 20, 17).pin(33, 20, 6).pin(-33, 21, 20).pin(0, 18, 35).pin(36, 20, 34).pin(22, 21, -2);
  b.spot('fight', 0, 5, 3.6).spot('move', 46, 6, 0).spot('move', 0, 0, 22).spot('fight', -34, 0, 34).spot('mend', 21, 0, 30).spot('mend', -33, 0, 4).spot('mend', 48, 6, 22);
  b.patch(0, 5, 0).patch(-33, 0, 18);
  b.eyelet([51.96, 2.1, 47], [-1, 0, 0], [-51.96, 8.1, 0], [1, 0, 0]);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283 + 0.2, r = 88 + (i % 3) * 16; b.deco('needle', Math.cos(a) * r, 0, Math.sin(a) * r, 2.2 + (i % 4) * 0.7, [0xff7a90, 0xffcf5c, 0x66d9c4, 0x8fa4ff][i % 4], Math.sin(i * 3) * 0.3); }
  b.deco('thimble', 84, 0, 26, 16, 0xb9c0d8).deco('thimble', -86, 0, -20, 20, 0xb9c0d8).deco('yarn', -74, 10, 62, 13, wine).deco('yarn', 74, 10, -62, 13, mint);
  return b.done();
}

/** Bright pattern-cutting table. Long lanes under a raised blade. */
function cutting(): MapDef {
  const b = new Builder({
    id: 'cutting', name: 'Cutting Floor', blurb: 'Open pattern paper under a pair of giant shears. Steel refuses eyelets.', trait: 'Long sight lines',
    halfX: 48, halfZ: 66, killY: -30,
    look: { skyTop: 0x3f9d9a, skyMid: 0xa6ddd0, skyLow: 0xfdf3d0, fog: 0xd5ebdf, fogNear: 90, fogFar: 300, sun: 0xffffff, sunPower: 3, sunDir: v3(-0.45, 1, 0.5), fillSky: 0xdff6f0, fillGround: 0xa4cfbc, fillPower: 1.6, swatch: [0x2f8d78, 0xf3e2ae, 0xff7043] },
  });
  const mat = 0x2f8d78, paper = 0xf1e0ac, chalk = 0xe9f1f0, steel = 0xb8c4d2, coral = 0xff7a4d, navy = 0x2d4a78;
  b.box(0, -1, 0, 96, 1, 132, 'canvas', mat).walls(14, 'paper', paper);
  // the shears: a ramp from each side up to a raised blade
  b.ribbon([0, 0, 33], [0, 7, 15], 6, 'metal', steel).box(0, 6, 0, 12, 1, 31, 'metal', steel);
  b.box(4.8, 0, 12, 2.2, 6, 2.2, 'metal', steel).box(-4.8, 0, 12, 2.2, 6, 2.2, 'metal', steel).button(0, 7, 0, 1.7, 1.3, coral);
  b.box(5.3, 7, 8, 1, 1.2, 5, 'felt', coral).box(-5.3, 7, 8, 1, 1.2, 5, 'felt', coral);
  // folded pattern paper
  b.box(17, 0, 8, 1, 7, 13, 'paper', paper).box(-17, 0, 20, 1, 7, 13, 'paper', chalk).box(23, 0, 24, 11, 7, 1, 'paper', chalk).box(-11, 0, 34, 9, 5, 1, 'paper', paper).box(12, 0, 38, 9, 5, 1, 'paper', paper);
  b.box(8, 0, 22, 3, 1.3, 3, 'felt', coral).box(-28, 0, 33, 4, 1.3, 2, 'felt', navy).box(28, 0, 36, 2, 2.6, 5, 'felt', navy).box(11, 0, 0, 2, 1.3, 6, 'felt', navy);
  // bolts of cloth down each side
  b.box(41, 0, 0, 14, 5, 34, 'corduroy', navy).box(44, 5, 0, 8, 4, 16, 'corduroy', coral);
  b.ribbon([41, 0, 27], [41, 5, 17], 7, 'canvas', chalk, 0).ribbon([41, 0, -27], [41, 5, -17], 7, 'canvas', chalk, 0);
  b.box(35.5, 5, 9, 1, 1.2, 5, 'felt', paper).box(35.5, 5, -9, 1, 1.2, 5, 'felt', paper);
  // houses
  b.box(0, 0, 58.5, 46, 2.5, 15, 'quilt', HOUSE).ribbon([0, 0, 46.5], [0, 2.5, 51], 9, 'quilt', HOUSE, 0).box(13, 2.5, 52.5, 9, 1.6, 1.4, 'felt', paper).box(-13, 2.5, 52.5, 9, 1.6, 1.4, 'felt', paper);
  b.box(36, 0, 52, 2, 6, 12, 'paper', chalk).box(-36, 0, 52, 2, 6, 12, 'paper', chalk);
  for (const x of [-16, -10, -4, 4, 10, 16]) b.spawn(x, 2.5, 61.5);
  b.pad([26, 0, 14], [39, 5, 11]).pad([-26, 0, 14], [-39, 5, 11]).pad([24, 0, -2], [3, 7, -4], 4).pad([41, 5, 15], [44, 9, 4], 3);
  b.pin(0, 21, 0).pin(0, 19, 24).pin(20, 19, 15).pin(-20, 19, 15).pin(30, 20, 32).pin(-30, 20, 32).pin(0, 17, 43).pin(30, 21, 0).pin(40, 22, 20);
  b.spot('fight', 0, 7, 4).spot('fight', 0, 0, 7).spot('move', 44, 9, 0).spot('move', -24, 0, 27).spot('mend', 38, 5, 0).spot('mend', -33, 0, 42).spot('mend', 24, 0, 8);
  b.patch(0, 7, 0).patch(-25, 0, 21);
  b.eyelet([47.96, 2.1, 46], [-1, 0, 0], [-47.96, 2.1, 30], [1, 0, 0]);
  b.deco('scissors', 0, 24, 128, 5, steel, 0.2).deco('scissors', 0, 24, -128, 5, steel, 3.34).deco('spool', 84, 0, 50, 12, coral).deco('spool', -84, 0, -50, 12, navy).deco('spool', 80, 0, -58, 8, 0xf0c35a).deco('spool', -80, 0, 58, 8, 0xf0c35a);
  b.deco('thimble', -80, 0, 8, 15, steel).deco('thimble', 82, 0, -6, 13, steel).deco('button', 62, 22, 90, 9, coral, 0.6).deco('button', -62, 22, -90, 9, navy, -0.5);
  return b.done();
}

const BUILD: Record<MapId, () => MapDef> = { loomworks, denim, isles, pincushion, cutting };
export const MAP_IDS = Object.keys(BUILD) as MapId[];
const made = new Map<MapId, MapDef>();
export function getMap(id: MapId): MapDef {
  let m = made.get(id);
  if (!m) { m = BUILD[id](); made.set(id, m); }
  return m;
}
