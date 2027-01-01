import { useEffect, useRef } from 'react';
import type { MapDef } from '../sim/types';

export function Icon({ d, size = 24 }: { d: string; size?: number }): React.JSX.Element {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
export { hex };

/** The name with a thread stitched through an eyelet. */
export function Logo(): React.JSX.Element {
  return (
    <div className="logo"><h1>Strandline</h1>
      <svg viewBox="0 0 460 46" aria-hidden="true"><path d="M4 20 C70 44 120 2 190 20 S300 40 352 22" /><path className="behind" d="M352 22 C372 14 388 14 404 22" /><path d="M404 22 C420 30 440 26 456 12" /><ellipse cx="378" cy="21" rx="15" ry="20" /></svg>
    </div>
  );
}

/** Top-down plan drawn from the same solids the game collides with. */
export function Plan({ map }: { map: MapDef }): React.JSX.Element {
  const X = map.halfX, Z = map.halfZ, list = map.solids.filter((s) => s.maxX - s.minX < X * 1.9 || s.maxZ - s.minZ < Z * 1.9).filter((s) => Math.abs(s.minX) <= X && Math.abs(s.maxX) <= X && Math.abs(s.minZ) <= Z && Math.abs(s.maxZ) <= Z).sort((a, b) => a.maxY - b.maxY);
  return (
    <svg className="plan" viewBox={`${-Z} ${-X} ${Z * 2} ${X * 2}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {list.map((s) => <rect key={s.id} x={s.minZ} y={s.minX} width={s.maxZ - s.minZ} height={s.maxX - s.minX} rx="1" fill={hex(s.color)} stroke="#211a3d" strokeWidth=".5" strokeOpacity=".45" />)}
      {map.anchors.map((a, i) => <circle key={i} cx={a.z} cy={a.x} r="1.5" fill="#ffc62e" stroke="#211a3d" strokeWidth=".6" />)}
    </svg>
  );
}

/** Moves focus into a dialog and keeps Tab inside it. */
export function useFocusTrap(onEscape?: () => void): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null), esc = useRef(onEscape); esc.current = onEscape;
  useEffect(() => {
    const el = ref.current!; el.querySelector<HTMLElement>('[data-first], button, input')?.focus();
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { esc.current?.(); return; }
      if (e.key !== 'Tab') return;
      const f = [...el.querySelectorAll<HTMLElement>('button, input, select')].filter((x) => x.offsetParent && !(x as HTMLButtonElement).disabled); if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    };
    el.addEventListener('keydown', key); return () => el.removeEventListener('keydown', key);
  }, []);
  return ref;
}
