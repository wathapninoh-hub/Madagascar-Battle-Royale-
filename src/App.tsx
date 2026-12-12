import { useCallback, useEffect, useRef, useState } from 'react';
import { Game, Mode } from './game/game';
import { Settings, loadSettings, saveSettings, IS_MOBILE } from './game/config';
import { input } from './game/input';
import { audio } from './game/audio';
import TouchControls from './ui/Touch';
import { HudView, InventoryOverlay, MapOverlay, OverScreen } from './ui/Hud';
import { BootScreen, HowTo, IntroOverlay, MainMenu, PauseMenu, SettingsPanel, makeT } from './ui/Screens';

let gamePromise: Promise<Game> | null = null;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [progress, setProgress] = useState(0);
  const [game, setGame] = useState<Game | null>(null);
  const [err, setErr] = useState('');
  const [entered, setEntered] = useState(false);
  const [panel, setPanel] = useState<'' | 'settings' | 'how' | 'map' | 'inv'>('');
  const [, setTick] = useState(0);
  const touch = input.touch;
  const t = makeT(settings.lang);

  // boot the engine once
  useEffect(() => {
    input.touch = IS_MOBILE;
    const onTouch = () => { if (!input.touch) { input.touch = true; setTick((n) => n + 1); } };
    window.addEventListener('touchstart', onTouch, { passive: true });
    if (!gamePromise && canvasRef.current) {
      gamePromise = Game.create(canvasRef.current, settingsRef.current, setProgress);
    }
    let alive = true;
    gamePromise?.then((g) => {
      if (!alive) return;
      g.start();
      (window as any).__game = g;
      setGame(g);
    }).catch((e) => { console.error(e); setErr('WebGL error: ' + (e?.message || e)); });
    return () => { alive = false; window.removeEventListener('touchstart', onTouch); };
  }, []);

  // poll the (mutable) HUD state at 10 Hz
  useEffect(() => {
    const id = setInterval(() => setTick((n) => (n + 1) % 100000), 100);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!game) return;
    game.onToggle = (w) => {
      if (w === 'map' || w === 'inv') { setPanel(w); game.pause(); }
    };
  }, [game]);

  const changeSettings = useCallback((s: Settings) => {
    setSettings(s); saveSettings(s); game?.applySettings(s);
  }, [game]);

  const hud = game?.hud;
  const state = hud?.state ?? 'boot';

  const enter = () => {
    if (!game) return;
    audio.init(); audio.setVolumes(settings.music, settings.sfx);
    if (input.touch) game.requestFullscreen();
    game.startIntro(); setEntered(true);
  };
  const play = (m: Mode) => { setPanel(''); audio.ui(); game?.startMatch(m); };
  const closePanel = () => { const p = panel; setPanel(''); if ((p === 'map' || p === 'inv') && game?.state === 'paused') game.resume(); };
  const quit = () => { setPanel(''); game?.toMenu(); };

  return (
    <>
      <canvas id="game" ref={canvasRef} />
      {(!game || !entered) && <BootScreen progress={progress} ready={!!game} onEnter={enter} t={t} err={err} />}
      {game && hud && entered && (
        <>
          {state === 'intro' && <IntroOverlay hud={hud} t={t} onSkip={() => game.skipIntro()} />}
          {state === 'menu' && panel === '' && (
            <MainMenu t={t} onPlay={play} onSettings={() => setPanel('settings')} onHow={() => setPanel('how')} onFullscreen={() => game.requestFullscreen()} />
          )}
          {(state === 'playing' || state === 'paused' || state === 'over') && (
            <>
              <HudView game={game} hud={hud} t={t} touch={touch} onMap={() => game.onToggle?.('map')} onInv={() => game.onToggle?.('inv')} onPause={() => game.pause()} />
              {state === 'playing' && touch && (
                <TouchControls game={game} hud={hud} t={t} onMap={() => game.onToggle?.('map')} onInv={() => game.onToggle?.('inv')} onPause={() => game.pause()} />
              )}
            </>
          )}
          {state === 'paused' && panel === '' && <PauseMenu t={t} onResume={() => game.resume()} onSettings={() => setPanel('settings')} onQuit={quit} />}
          {panel === 'map' && <MapOverlay game={game} t={t} onClose={closePanel} />}
          {panel === 'inv' && <InventoryOverlay game={game} hud={hud} t={t} onClose={closePanel} />}
          {state === 'over' && hud.over?.result && <OverScreen hud={hud} t={t} onAgain={() => game.startMatch(hud.mode)} onMenu={quit} />}
          {panel === 'settings' && <SettingsPanel s={settings} onChange={changeSettings} onClose={() => setPanel('')} t={t} />}
          {panel === 'how' && <HowTo t={t} onClose={() => setPanel('')} />}
          {state === 'paused' && panel === '' && touch && null}
        </>
      )}
    </>
  );
}
