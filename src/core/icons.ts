import type { PickupKind, WeaponId } from '../sim/types';

/** Line icons on a 24 x 24 grid, shared by the HUD (SVG) and the pickup medallions (canvas). */
export const ICONS: Record<PickupKind, string> = {
  rush: 'M9 5h10M9 19h10M11 5v14M17 5v14M11 9h6M11 12h6M11 15h6M2 8h4M1 12h5M2 16h4',
  spring: 'M7 21h10M7 21l10-3.5L7 14l10-3.5M12 8V2M8.5 5.5L12 2l3.5 3.5',
  long: 'M20 3L10 13M20 3l-1.500 4.500L17 5.500zM10 13c-3 3 2 5-1 7s-6-1-6-4 3-4 5-2',
  feather: 'M20 3C11 3 6 8 6 15l-2 6M6 15c8 1 13-4 14-12M8.500 12.500L15 8M7 16c4-1 6-2 8-4',
  thimble: 'M7 20h10l-1.500-12a3.500 3.500 0 0 0-7 0zM6 20h12M10 9v.01M14 9v.01M12 12v.01M9.500 15v.01M14.500 15v.01',
  double: 'M3 7l7 10M10 7L3 17M14 7l7 10M21 7l-7 10',
  fan: 'M12 21V5M12 21L4 7M12 21l8-14M12 3.500v.01M3.500 5.500v.01M20.500 5.500v.01',
  moth: 'M12 7v12M12 9C9 3 2 4 3 9c.6 3 4 5 9 4M12 9c3-6 10-5 9 0-.6 3-4 5-9 4M12 13c-5 0-6 5-3 6 2 .5 3-2 3-4M12 13c5 0 6 5 3 6-2 .5-3-2-3-4M12 7l-2-3M12 7l2-3',
  mend: 'M5 5h14v14H5zM12 9v6M9 12h6M3 9h3M3 15h3M18 9h3M18 15h3',
};
export const WEAPON_ICONS: Record<WeaponId, string> = {
  0: 'M3 10h13l5 1.500-5 1.500H3zM6 13v5h3v-5M11 7.500h4v2.500h-4z',
  1: 'M8 8m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M17 11m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M11 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M7 8v.01M9 8v.01M17 11v.01M11 17v.01',
  2: 'M3 21L19 5M19 5l2-2M16 5.500l2.500 2.500M5 17l2 2',
};
