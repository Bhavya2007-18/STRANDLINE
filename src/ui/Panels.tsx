import { useState } from 'react';
import type { Game, Hud, Row, State } from '../game';
import type { Quality, Settings } from '../core/settings';
import { MODES, TEAM_NAMES } from '../sim/config';
import { getMap, MAP_IDS } from '../sim/maps/index';
import { useFocusTrap } from './bits';

export function Board({ rows, mode, score }: { rows: Row[]; mode: string; score: [number, number] }): React.JSX.Element {
  return (
    <div className="board">{([0, 1] as const).map((t) => (
      <table key={t} className={`team${t}`}><thead><tr><th>{TEAM_NAMES[t]} <em>{score[t]}</em></th><th>Knockouts</th><th>Downs</th><th>Assists</th><th>{mode === 'patch' ? 'Patch time' : 'Damage'}</th></tr></thead>
        <tbody>{rows.filter((r) => r.team === t).map((r) => <tr key={r.id} className={r.you ? 'you' : undefined}><td>{r.name}</td><td>{r.kos}</td><td>{r.downs}</td><td>{r.assists}</td><td>{mode === 'patch' ? `${r.patch} s` : r.damage}</td></tr>)}</tbody></table>
    ))}</div>
  );
}

export function Paused({ game, s }: { game: Game; s: State }): React.JSX.Element {
  const [settings, setSettings] = useState(false), ref = useFocusTrap(() => (settings ? setSettings(false) : game.resume()));
  return (
    <div className="veil"><div className="panel" ref={ref} role="dialog" aria-modal="true" aria-label="Paused">
      <h2>{settings ? 'Settings' : 'Paused'}</h2>
      {settings ? <><SettingsForm game={game} s={s} /><button className="go" onClick={() => setSettings(false)}>Done</button></> : (
        <div className="stack"><p>{getMap(s.map).name}, {MODES[s.mode].name}</p><button className="go big" data-first onClick={() => game.resume()}>Resume</button><button onClick={() => setSettings(true)}>Settings</button><button onClick={() => game.play()}>Restart match</button><button onClick={() => game.quit()}>Leave match</button></div>
      )}
    </div></div>
  );
}

export function Over({ game, s, hud }: { game: Game; s: State; hud: Hud }): React.JSX.Element {
  const ref = useFocusTrap(), you = hud.rows.find((r) => r.you)!, next = MAP_IDS[(MAP_IDS.indexOf(s.map) + 1) % MAP_IDS.length];
  return (
    <div className="veil over"><div className="panel wide" ref={ref} role="dialog" aria-modal="true" aria-label="Match result">
      <h2 className={s.winner === 0 ? 'won' : undefined}>{s.winner === null ? 'A dead heat' : s.winner === 0 ? 'Madder wins' : 'Woad wins'}</h2>
      <p className="tally"><b className="t0">{hud.score[0]}</b><span>to</span><b className="t1">{hud.score[1]}</b></p>
      <p>You made {you.kos} {you.kos === 1 ? 'knockout' : 'knockouts'} and {you.assists} {you.assists === 1 ? 'assist' : 'assists'}, and went down {you.downs} {you.downs === 1 ? 'time' : 'times'}.</p>
      <Board rows={hud.rows} mode={s.mode} score={hud.score} />
      <div className="row"><button className="go" data-first onClick={() => game.play()}>Play again</button><button onClick={() => { game.choose({ map: next }); game.play(); }}>Next map: {getMap(next).name}</button><button onClick={() => game.quit()}>Main menu</button></div>
    </div></div>
  );
}

function Slide({ label, k, min, max, step, show, game, v }: { label: string; k: keyof Settings; min: number; max: number; step: number; show: (n: number) => string; game: Game; v: Settings }): React.JSX.Element {
  const n = v[k] as number;
  return <label className="slide" htmlFor={`set-${k}`}><span>{label}</span><output>{show(n)}</output><input id={`set-${k}`} type="range" min={min} max={max} step={step} value={n} onChange={(e) => game.settings({ [k]: Number(e.target.value) })} style={{ '--p': `${((n - min) / (max - min)) * 100}%` } as React.CSSProperties} /></label>;
}
function Check({ label, k, game, v }: { label: string; k: keyof Settings; game: Game; v: Settings }): React.JSX.Element {
  return <label className="check"><input id={`set-${k}`} type="checkbox" role="switch" checked={v[k] as boolean} onChange={(e) => game.settings({ [k]: e.target.checked })} /><span>{label}</span></label>;
}
export function SettingsForm({ game, s }: { game: Game; s: State }): React.JSX.Element {
  const v = s.save.settings, pct = (n: number): string => `${Math.round(n * 100)}%`, p = { game, v };
  return (
    <div className="settings">
      <Slide {...p} label="Look sensitivity" k="sensitivity" min={0.1} max={4} step={0.05} show={(n) => n.toFixed(2)} />
      <Slide {...p} label="Field of view" k="fov" min={70} max={120} step={1} show={(n) => `${n}°`} />
      <Slide {...p} label="Overall volume" k="master" min={0} max={1} step={0.05} show={pct} /><Slide {...p} label="Music" k="music" min={0} max={1} step={0.05} show={pct} /><Slide {...p} label="Effects" k="effects" min={0} max={1} step={0.05} show={pct} />
      <fieldset><legend>Graphics</legend><div className="seg">{(['auto', 'low', 'medium', 'high'] as Quality[]).map((q) => <button key={q} type="button" aria-pressed={v.quality === q} onClick={() => game.settings({ quality: q })}>{q[0].toUpperCase() + q.slice(1)}</button>)}</div></fieldset>
      <Check {...p} label="Invert vertical look" k="invertY" /><Check {...p} label="Press once to swing, again to let go" k="swingToggle" /><Check {...p} label="Reduce motion" k="reducedMotion" /><Check {...p} label="Show tips while playing" k="tips" /><Check {...p} label="Show frame rate" k="showFps" />
    </div>
  );
}
