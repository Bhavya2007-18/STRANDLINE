import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Game } from '../game';
import { HudView } from './Hud';
import { Menu } from './Menu';
import { Over, Paused } from './Panels';

declare global { interface Window { __strandline?: Game } }

export function App(): React.JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null), [game, setGame] = useState<Game | null>(null), [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let g: Game | null = null, gone = false;
    // name tags and badges are painted with the web font, so wait for it briefly
    void Promise.race([document.fonts.load('700 30px "Hanken Grotesk Variable"'), new Promise((r) => setTimeout(r, 1500))]).then(() => {
      if (gone) return;
      try { g = new Game(canvas.current!); if (new URLSearchParams(location.search).has('testhooks')) window.__strandline = g; setGame(g); }
      catch (e) { console.warn(e); setFailed('STRANDLINE needs WebGL 2. Turn on hardware acceleration in your browser settings, or try a current version of Chrome, Edge, Firefox or Safari.'); }
    });
    return () => { gone = true; g?.dispose(); delete window.__strandline; };
  }, []);
  return (
    <div className="app">
      <canvas ref={canvas} className="stage" aria-label="STRANDLINE game view" />
      {failed ? <Notice title="This browser can't draw the game" text={failed} /> : game ? <Screens game={game} /> : <p className="loading" role="status">Threading the needle…</p>}
    </div>
  );
}

function Screens({ game }: { game: Game }): React.JSX.Element {
  const s = useSyncExternalStore(game.subscribe, game.snapshot);
  useEffect(() => { document.body.dataset.screen = s.screen; }, [s.screen]);
  if (s.error) return <Notice title="The game stopped" text={s.error} reload />;
  return (
    <>
      {s.screen === 'menu' && <Menu game={game} s={s} />}
      {(s.screen === 'play' || s.screen === 'paused') && s.hud && <HudView game={game} hud={s.hud} settings={s.save.settings} />}
      {s.screen === 'paused' && <Paused game={game} s={s} />}
      {s.screen === 'over' && s.hud && <Over game={game} s={s} hud={s.hud} />}
    </>
  );
}

function Notice({ title, text, reload }: { title: string; text: string; reload?: boolean }): React.JSX.Element {
  return <div className="veil"><div className="panel notice" role="alert"><h2>{title}</h2><p>{text}</p>{reload && <button className="go" onClick={() => location.reload()}>Reload</button>}</div></div>;
}
