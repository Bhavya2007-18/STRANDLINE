import type { FeedItem, Game, Hud } from '../game';
import type { Settings } from '../core/settings';
import { ICONS, WEAPON_ICONS } from '../core/icons';
import { FLAIR, POWERS, TEAM_NAMES, WEAPONS } from '../sim/config';
import type { DownCause, WeaponId } from '../sim/types';
import { hex, Icon } from './bits';
import { Board } from './Panels';

const FALL = 'M12 3v15M6 12l6 6 6-6M4 21h16';
const causeIcon = (c: DownCause): string => (c === 'fall' ? FALL : WEAPON_ICONS[c]);
const clock = (s: number): string => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

export function HudView({ game, hud: h, settings }: { game: Game; hud: Hud; settings: Settings }): React.JSX.Element {
  const mark = (id: string) => (el: HTMLElement | null): void => { game.markers[id] = el; };
  const status = h.mode === 'patch' ? (h.phase !== 'live' ? 'Hold the marked patch' : h.contested ? 'Contested' : h.holder === null ? 'Patch is open' : `${TEAM_NAMES[h.holder]} holds the patch`) : `First to ${h.target}`;
  return (
    <div className="hud" data-alive={h.alive}>
      <div ref={mark('pin')} className="pinmark" />
      <div ref={mark('goal')} className={`goal ${h.contested ? 'both' : h.holder === null ? '' : `t${h.holder}`}`}><i /><b /></div>
      {h.hp < 35 && h.alive && <div className="fray" />}
      <div ref={mark('bearing')} className="bearing" />

      <header className="score"><Pips h={h} team={0} /><b className="t0">{h.score[0]}</b><div><time>{clock(h.clock)}</time><span>{h.overtime ? 'Sudden death' : status}</span></div><b className="t1">{h.score[1]}</b><Pips h={h} team={1} /></header>
      <ol className="feed">{h.feed.map((f) => <Feed key={f.key} f={f} />)}</ol>
      {settings.showFps && <p className="fps">{h.fps} fps, {h.calls} draws</p>}

      {h.alive && h.phase !== 'over' && (
        <div className="aim" aria-hidden="true"><i className={h.eyelets[0] ? 'l on' : 'l'} /><i className={h.eyelets[1] ? 'r on' : 'r'} /><u />
          <div ref={mark('hit')} className="hit"><s /><s /><s /><s /></div>
          {h.reload > 0 ? <em className="note">Reloading</em> : h.ammo === 0 ? <em className="note warn">Empty</em> : h.flair !== 'none' && <em className={`note flair ${h.flair}`}>{FLAIR[h.flair].label} +{Math.round((FLAIR[h.flair].mult - 1) * 100)}%</em>}
        </div>
      )}
      {h.phase === 'countdown' && <p className="count" key={h.count}>{h.count > 3 ? 'Get ready' : h.count}</p>}
      {h.toast && <div className="toast" key={h.toast.key} role="status" style={{ '--c': hex(h.toast.tint) } as React.CSSProperties}><b>{h.toast.title}</b>{h.toast.note && <span>{h.toast.note}</span>}</div>}
      {!h.alive && h.phase === 'live' && <div className="downed"><b>{h.killer ? <>Unravelled by <em className={`t${h.killerTeam}`}>{h.killer}</em></> : 'You fell off the map'}</b><span>{h.cause !== null && h.cause !== 'fall' && `${WEAPONS[h.cause].name}. `}Back in {Math.ceil(h.respawn)}</span></div>}

      {h.alive && (
        <footer>
          <div className="body">
            {h.powers.length > 0 && <ul className="lit">{h.powers.map((p) => <li key={p.id} style={{ '--c': hex(POWERS[p.id].color), '--t': `${(p.left / p.total) * 360}deg` } as React.CSSProperties}><i><Icon d={ICONS[p.id]} size={26} /></i><span>{POWERS[p.id].name}</span></li>)}</ul>}
            <div className={`life ${h.hp < 35 ? 'low' : ''}`} role="meter" aria-label="Health" aria-valuenow={h.hp} aria-valuemin={0} aria-valuemax={100}><b>{h.hp}</b><div>{h.shield > 0 && <p className="armour">{Array.from({ length: 15 }, (_, i) => <i key={i} className={h.shield > i * 5 ? 'on' : ''} />)}</p>}<p>{Array.from({ length: 20 }, (_, i) => <i key={i} className={h.hp > i * 5 ? 'on' : ''} />)}</p></div></div>
          </div>
          {h.tip && <p className="tip"><kbd>{h.tip.keys}</kbd>{h.tip.text}</p>}
          <div className="arms">
            <ul>{([0, 1, 2] as WeaponId[]).map((w) => <li key={w} className={h.weapon === w ? 'on' : ''}><small>{w + 1}</small><Icon d={WEAPON_ICONS[w]} size={26} /></li>)}</ul>
            <p><b className={h.ammo <= h.mag * 0.2 ? 'low' : ''}>{h.ammo}</b><span>of {h.mag}<br />{WEAPONS[h.weapon].name}</span></p>
            <div className="mag"><i style={{ width: `${(h.reload > 0 ? h.reload : h.ammo / h.mag) * 100}%` }} /></div>
          </div>
        </footer>
      )}
      {h.board && <div className="peek"><Board rows={h.rows} mode={h.mode} score={h.score} /></div>}
      {!h.locked && !h.pad && h.phase !== 'over' && <p className="lockhint">Click to capture the mouse</p>}
    </div>
  );
}
function Pips({ h, team }: { h: Hud; team: 0 | 1 }): React.JSX.Element { return <span className={`pips t${team}`}>{h.rows.filter((r) => r.team === team).sort((a, b) => a.id - b.id).map((r) => <i key={r.id} className={r.alive ? 'on' : ''} />)}</span>; }
function Feed({ f }: { f: FeedItem }): React.JSX.Element { return <li className={f.mine ? 'mine' : undefined}>{f.by && <b className={`t${f.byTeam}`}>{f.by}</b>}<Icon d={causeIcon(f.cause)} size={18} />{f.flair === 'threaded' && <em>Threaded</em>}<b className={`t${f.whoTeam}`}>{f.who}</b></li>; }
