import { useState } from 'react';
import type { Game, State } from '../game';
import { ICONS, WEAPON_ICONS } from '../core/icons';
import { FLAIR, MODES, POWERS, POWER_IDS, SKILLS, WEAPONS } from '../sim/config';
import { getMap, MAP_IDS } from '../sim/maps/index';
import type { Difficulty, ModeId, WeaponId } from '../sim/types';
import { hex, Icon, Logo, Plan } from './bits';
import { SettingsForm } from './Panels';

type Tab = 'play' | 'guide' | 'settings';
const TABS: [Tab, string][] = [['play', 'Play'], ['guide', 'How to play'], ['settings', 'Settings']];

export function Menu({ game, s }: { game: Game; s: State }): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('play'), map = getMap(s.map), c = s.save.career;
  return (
    <main className={`menu ${tab}`} onPointerDown={() => game.audio.start()} onKeyDown={() => game.audio.start()}>
      <section className="label">
        <Logo />
        <nav aria-label="Main">{TABS.map(([id, name]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { game.audio.play('ui'); setTab(id); }}>{name}</button>)}</nav>
        {tab === 'play' && (
          <div className="setup">
            <p className="lede">Two dye houses, five a side. Swing on thread, slip through eyelets, and unravel the other team.</p>
            <fieldset><legend>Match</legend><div className="seg">{(Object.keys(MODES) as ModeId[]).map((m) => <button key={m} aria-pressed={s.mode === m} onClick={() => game.choose({ mode: m })}>{MODES[m].name}</button>)}</div><p>{MODES[s.mode].note}</p></fieldset>
            <fieldset><legend>Rivals and team-mates</legend><div className="seg">{(Object.keys(SKILLS) as Difficulty[]).map((d) => <button key={d} aria-pressed={s.difficulty === d} onClick={() => game.choose({ difficulty: d })}>{SKILLS[d].label}</button>)}</div><p>{SKILLS[s.difficulty].note}</p></fieldset>
            <button className="go big" data-testid="play" onClick={() => game.play()}>Play {map.name}</button>
            {c.matches > 0 && <p className="career">{c.wins} {c.wins === 1 ? 'win' : 'wins'} from {c.matches} {c.matches === 1 ? 'match' : 'matches'}. Best match: {c.bestKos} knockouts.</p>}
          </div>
        )}
        {tab === 'guide' && <Guide />}
        {tab === 'settings' && <SettingsForm game={game} s={s} />}
      </section>
      {tab === 'play' && (
        <section className="maps" aria-label="Choose a map">
          {MAP_IDS.map((id) => { const m = getMap(id), [a, b, d] = m.look.swatch.map(hex); return (
            <button key={id} className="swatch" aria-pressed={s.map === id} onClick={() => game.choose({ map: id })} style={{ '--a': a, '--b': b, '--d': d } as React.CSSProperties}>
              <Plan map={m} /><strong>{m.name}</strong><span>{m.trait}</span>
            </button>); })}
          <p className="blurb">{map.blurb}</p>
        </section>
      )}
    </main>
  );
}

const KEYS: [string, string, string][] = [
  ['Move', 'W A S D', 'Left stick'], ['Look', 'Mouse or arrow keys', 'Right stick'], ['Jump, double jump, wall-kick', 'Space', 'A'], ['Slide', 'Shift or C', 'B'], ['Swing (hold)', 'Right mouse or E', 'LT'], ['Launch from a swing', 'Space', 'A'],
  ['Shoot', 'Left mouse or J', 'RT'], ['Reload', 'R', 'X'], ['Change weapon', '1 2 3 or wheel', 'Y'], ['Green eyelet, gold eyelet', 'Q, F', 'LB, RB'], ['Scores', 'Tab', 'View'], ['Pause', 'Esc or P', 'Menu'],
];
function Guide(): React.JSX.Element {
  return (
    <div className="guide">
      <h2>Move to hit harder</h2>
      <ul className="bonus">{(['wall', 'swing', 'eyelet', 'threaded'] as const).map((f) => <li key={f}><b>+{Math.round((FLAIR[f].mult - 1) * 100)}%</b>{FLAIR[f].label}</li>)}</ul>
      <p>Threaded means swinging on a rope that runs through an eyelet. Hold the swing and go through.</p>
      <h2>Basic movement</h2>
      <p>Everyone can always run, double jump, slide, wall-run, swing and sew eyelets. Run along any tall wall by jumping at it while holding forward. Red cushions launch you.</p>
      <h2>Powerups</h2>
      <ul className="powers">{POWER_IDS.map((p) => <li key={p}><i style={{ background: hex(POWERS[p].color) }}><Icon d={ICONS[p]} size={22} /></i><span><b>{POWERS[p].name}</b>{POWERS[p].note}, {POWERS[p].time} s</span></li>)}
        <li><i className="mend"><Icon d={ICONS.mend} size={22} /></i><span><b>Mending patch</b>Restores 50 health</span></li></ul>
      <h2>Weapons</h2>
      <ul className="powers">{([0, 1, 2] as WeaponId[]).map((w) => <li key={w}><i className="gun"><Icon d={WEAPON_ICONS[w]} size={22} /></i><span><b>{WEAPONS[w].name}</b>{WEAPONS[w].note}</span></li>)}</ul>
      <h2>Controls</h2>
      <table><thead><tr><th>Action</th><th>Keyboard and mouse</th><th>Gamepad</th></tr></thead><tbody>{KEYS.map(([a, k, g]) => <tr key={a}><td>{a}</td><td>{k}</td><td>{g}</td></tr>)}</tbody></table>
    </div>
  );
}
