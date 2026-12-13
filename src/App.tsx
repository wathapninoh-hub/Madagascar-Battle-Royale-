import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type GameEvent, type HudState, type Quality } from "./game/Game";
import { WEAPONS } from "./game/weapons";
import { Controls } from "./ui/Controls";
import { Minimap } from "./ui/Minimap";

interface Feed {
  id: number;
  text: string;
  mine?: boolean;
}

const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [feed, setFeed] = useState<Feed[]>([]);
  const [toast, setToast] = useState<{ id: number; text: string; zone?: boolean } | null>(null);
  const [hero, setHero] = useState(0);
  const [quality, setQuality] = useState<Quality>("high");
  const [autoQ, setAutoQ] = useState(true);
  const [sound, setSound] = useState(true);
  const [bigMap, setBigMap] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const idRef = useRef(0);

  // create the engine
  useEffect(() => {
    const canvas = canvasRef.current!;
    let disposed = false;
    const g = new Game(canvas);
    gameRef.current = g;
    setQuality(g.quality);
    setAutoQ(g.autoQuality);
    g.onEvent = (e: GameEvent) => {
      const id = ++idRef.current;
      if (e.type === "kill") {
        setFeed((f) => [...f.slice(-4), { id, text: e.text, mine: e.mine }]);
        setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), 7000);
      } else {
        setToast({ id, text: e.text, zone: e.type === "zone" });
        setTimeout(() => setToast((t) => (t && t.id === id ? null : t)), 2600);
      }
    };
    void g.init().then(() => {
      if (!disposed) setGame(g);
    });
    setGame(g);
    return () => {
      disposed = true;
      g.dispose();
      gameRef.current = null;
    };
  }, []);

  // poll HUD
  useEffect(() => {
    if (!game) return;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const gap = game.phase === "intro" ? 33 : 90;
      if (t - last < gap) return;
      last = t;
      setHud({ ...game.hud, weapons: [...game.hud.weapons] });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game]);

  useEffect(() => {
    const check = () => setPortrait(window.innerHeight > window.innerWidth * 1.05 && "ontouchstart" in window);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const start = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    try {
      void document.documentElement.requestFullscreen?.();
      void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape");
    } catch {
      /* ignore */
    }
    g.sfx.setEnabled(sound);
    g.startIntroThenMatch(hero);
  }, [hero, sound]);

  const again = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    setFeed([]);
    g.sfx.init();
    g.startMatch();
  }, []);

  const toMenu = useCallback(() => {
    gameRef.current?.quitToMenu();
    setFeed([]);
    setBigMap(false);
  }, []);

  const phase = hud?.phase ?? "loading";
  const playing = phase === "plane" || phase === "play";

  return (
    <div className="fixed inset-0 overflow-hidden bg-black text-white">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {phase === "loading" && <Loading hud={hud} />}
      {phase === "menu" && game && (
        <Menu
          hero={hero}
          setHero={setHero}
          quality={quality}
          setQuality={(q) => {
            setQuality(q);
            setAutoQ(false); // manual tier choice disables auto
            game.setQualityManual(q);
          }}
          autoQ={autoQ}
          setAutoQ={(on) => {
            setAutoQ(on);
            game.setAutoQuality(on);
          }}
          sound={sound}
          setSound={setSound}
          onStart={start}
        />
      )}
      {phase === "intro" && hud && <Intro hud={hud} onSkip={() => game?.skipIntro()} />}

      {(playing || phase === "dead" || phase === "won") && hud && game && (
        <>
          <Hud game={game} hud={hud} feed={feed} toast={toast} bigMap={bigMap} setBigMap={setBigMap} onQuit={toMenu} sound={sound} setSound={(v) => { setSound(v); game.sfx.setEnabled(v); }} />
          {game.isTouch && playing && <Controls game={game} hud={hud} />}
        </>
      )}
      {phase === "dead" && hud && <EndScreen win={false} hud={hud} onAgain={again} onMenu={toMenu} />}
      {phase === "won" && hud && <EndScreen win hud={hud} onAgain={again} onMenu={toMenu} />}

      {portrait && (
        <div className="absolute inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-black/90 p-8 text-center">
          <div className="text-6xl">📱↻</div>
          <div className="text-xl font-bold">Aridio any amin'ny «landscape» ny findainao</div>
          <div className="text-sm text-white/60">Rotate your phone to landscape for the best experience.</div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- screens
function Loading({ hud }: { hud: HudState | null }) {
  const p = hud?.loadP ?? 0;
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-[#0b2416] to-[#06100a]">
      <Logo />
      <div className="mt-8 h-2 w-64 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-gradient-to-r from-red-500 via-white to-green-500 transition-all" style={{ width: `${Math.max(4, p * 100)}%` }} />
      </div>
      <div className="mt-3 text-sm text-white/70">{hud?.loadLabel || "Mampiditra…"}</div>
    </div>
  );
}

function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className="text-center">
      <div className={`font-black italic tracking-tight ${small ? "text-3xl" : "text-5xl sm:text-6xl"}`} style={{ textShadow: "0 3px 0 #7a1010, 0 6px 14px rgba(0,0,0,.6)" }}>
        <span className="text-[#ff3b4e]">BATTLE</span> <span className="text-white">ROYALE</span>
      </div>
      <div className={`mt-1 font-extrabold tracking-[0.35em] ${small ? "text-sm" : "text-xl sm:text-2xl"}`} style={{ color: "#3ddc6a", textShadow: "0 2px 6px rgba(0,0,0,.7)" }}>
        MADAGASIKARA
      </div>
      <div className="mx-auto mt-2 flex h-1.5 w-40 overflow-hidden rounded-full">
        <div className="w-1/3 bg-white" />
        <div className="flex w-2/3 flex-col">
          <div className="h-1/2 bg-[#e1263b]" />
          <div className="h-1/2 bg-[#1c9a3e]" />
        </div>
      </div>
    </div>
  );
}

function Menu(props: {
  hero: number;
  setHero: (n: number) => void;
  quality: Quality;
  setQuality: (q: Quality) => void;
  autoQ: boolean;
  setAutoQ: (on: boolean) => void;
  sound: boolean;
  setSound: (b: boolean) => void;
  onStart: () => void;
}) {
  const heroes = [
    { name: "RABE", role: "Mpiady • Soldier", icon: "🧑🏾‍✈️" },
    { name: "SOA", role: "Mpiady • Scout", icon: "👩🏾‍✈️" },
  ];
  return (
    <div className="absolute inset-0 z-40 flex bg-gradient-to-r from-black/75 via-black/30 to-transparent">
      <div className="flex w-full max-w-xl flex-col justify-center gap-3 overflow-y-auto p-4 sm:gap-5 sm:p-10">
        <Logo />
        <div className="rounded-2xl border border-white/15 bg-black/40 p-4 backdrop-blur-sm">
          <div className="mb-2 text-xs font-bold uppercase tracking-widest text-white/60">Safidio ny mpiady</div>
          <div className="flex gap-3">
            {heroes.map((h, i) => (
              <button
                key={h.name}
                onClick={() => props.setHero(i)}
                className={`flex flex-1 items-center gap-3 rounded-xl border-2 p-3 text-left transition ${props.hero === i ? "border-amber-400 bg-amber-400/15" : "border-white/15 bg-white/5 hover:bg-white/10"}`}
              >
                <span className="text-4xl">{h.icon}</span>
                <span>
                  <span className="block text-lg font-black leading-none">{h.name}</span>
                  <span className="text-[11px] text-white/60">{h.role}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs">
            <span className="text-white/60">Graphics</span>
            {(["low", "med", "high"] as Quality[]).map((q) => (
              <button key={q} onClick={() => props.setQuality(q)} className={`rounded-md px-2.5 py-1 font-bold uppercase ${props.quality === q ? "bg-white text-black" : "bg-white/10 text-white/70"}`}>
                {q}
              </button>
            ))}
            <button
              onClick={() => props.setAutoQ(!props.autoQ)}
              className={`rounded-md px-2.5 py-1 font-bold ${props.autoQ ? "bg-green-500 text-black" : "bg-white/10 text-white/70"}`}
              title="Auto quality (smooth) • Qualité automatique (fluide)"
            >
              AUTO {props.autoQ ? "ON" : "OFF"}
            </button>
            <button onClick={() => props.setSound(!props.sound)} className="ml-auto rounded-md bg-white/10 px-2.5 py-1 font-bold">
              {props.sound ? "🔊 ON" : "🔇 OFF"}
            </button>
          </div>
          <div className="mt-1 text-[10px] text-white/45">Kalitao mandeha ho azy (tsy mram) • Auto quality (smooth) • Qualité automatique (fluide)</div>
        </div>
        <button
          onClick={props.onStart}
          className="group relative shrink-0 overflow-hidden rounded-2xl bg-gradient-to-b from-orange-400 to-red-600 px-8 py-3 text-2xl font-black italic tracking-wide shadow-2xl shadow-red-900/50 transition active:scale-95"
        >
          <span className="relative z-10">▶ HANOMBOKA</span>
          <span className="absolute inset-0 -translate-x-full bg-white/30 skew-x-12 transition-transform duration-700 group-hover:translate-x-full" />
        </button>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[11px] text-white/65 [@media(max-height:620px)]:hidden">
          <span>🎬 Video fampidirana (afaka ny hanidina)</span>
          <span>✈️ Fiaramanidina • parasute</span>
          <span>🚙 Jeep, Pickup, Taxi-brousse, Renault 4L</span>
          <span>🎯 Camera toa ny Free Fire</span>
          <span className="col-span-2 hidden text-white/45 sm:block">PC: WASD • Mouse • Space (tsodrano) • C • R • F (fiara) • Q (medkit) • 1-2-3 • Shift (frein)</span>
        </div>
      </div>
    </div>
  );
}

function Intro({ hud, onSkip }: { hud: HudState; onSkip: () => void }) {
  const p = hud.introT / hud.introTotal;
  return (
    <div className="absolute inset-0 z-40 overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-[11%] bg-black" />
      <div className="absolute inset-x-0 bottom-0 h-[13%] bg-black" />
      <div key={hud.introTitle} className="cap-in absolute bottom-[17%] left-[6%] max-w-[80%]">
        <div className="text-3xl font-black italic text-white hud-text sm:text-6xl" style={{ textShadow: "0 3px 0 rgba(120,10,10,.9), 0 6px 20px rgba(0,0,0,.7)" }}>
          {hud.introTitle}
        </div>
        <div className="mt-1 text-sm font-bold tracking-[0.2em] text-amber-300 hud-text sm:text-xl">{hud.introSub}</div>
      </div>
      <div className="absolute inset-0 bg-black transition-opacity duration-75" style={{ opacity: hud.introFade }} />
      <div className="absolute bottom-[4.5%] left-[6%] right-[6%] h-[3px] overflow-hidden rounded bg-white/15">
        <div className="h-full bg-gradient-to-r from-red-500 via-white to-green-500" style={{ width: `${p * 100}%` }} />
      </div>
      <button onClick={onSkip} className="absolute bottom-[3%] right-[3%] rounded-lg border border-white/50 bg-black/60 px-4 py-2 text-sm font-bold tracking-widest backdrop-blur hover:bg-white/20">
        SKIP ▶▶
      </button>
      <div className="absolute left-[3%] top-[2%] text-xs font-bold tracking-[0.4em] text-white/70">● REC</div>
    </div>
  );
}

function EndScreen({ win, hud, onAgain, onMenu }: { win: boolean; hud: HudState; onAgain: () => void; onMenu: () => void }) {
  return (
    <div className={`absolute inset-0 z-50 flex flex-col items-center justify-center gap-5 ${win ? "bg-gradient-to-b from-amber-500/30 via-black/60 to-black/80" : "bg-gradient-to-b from-red-900/40 via-black/70 to-black/85"}`}>
      {win ? (
        <div className="pop text-center">
          <div className="text-7xl font-black italic sm:text-9xl" style={{ color: "#ffd23a", textShadow: "0 5px 0 #a35a00, 0 10px 30px rgba(255,170,0,.6)" }}>
            BOOYAH!
          </div>
          <div className="mt-2 text-lg font-bold tracking-[0.3em] text-white">TAFITA ! 🏆</div>
        </div>
      ) : (
        <div className="pop text-center">
          <div className="text-5xl font-black italic text-red-400 sm:text-7xl" style={{ textShadow: "0 4px 0 #5a0a0a" }}>
            NATAO FAHASOAVANA
          </div>
          <div className="mt-2 text-lg font-bold tracking-widest text-white/80">Eliminated • Voaongotra</div>
        </div>
      )}
      <div className="flex gap-4">
        <Stat label="RANK" value={`#${win ? 1 : hud.rank || "-"}`} />
        <Stat label="KILLS" value={String(hud.kills)} />
        <Stat label="PLAYERS" value="30" />
      </div>
      <div className="flex gap-3">
        <button onClick={onAgain} className="rounded-xl bg-gradient-to-b from-orange-400 to-red-600 px-7 py-3 text-lg font-black italic shadow-xl active:scale-95">
          ⟳ HILALAO INDRAY
        </button>
        <button onClick={onMenu} className="rounded-xl border border-white/40 bg-white/10 px-6 py-3 text-lg font-bold backdrop-blur active:scale-95">
          MENU
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-[88px] rounded-xl border border-white/20 bg-black/50 px-4 py-2 text-center backdrop-blur">
      <div className="text-3xl font-black">{value}</div>
      <div className="text-[10px] font-bold tracking-widest text-white/60">{label}</div>
    </div>
  );
}

// ---------------------------------------------------------------- HUD
function useFlash(tick: number, ms: number) {
  const [on, setOn] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setOn(true);
    const t = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(t);
  }, [tick, ms]);
  return on;
}

function Hud({
  game,
  hud,
  feed,
  toast,
  bigMap,
  setBigMap,
  onQuit,
  sound,
  setSound,
}: {
  game: Game;
  hud: HudState;
  feed: Feed[];
  toast: { id: number; text: string; zone?: boolean } | null;
  bigMap: boolean;
  setBigMap: (b: boolean) => void;
  onQuit: () => void;
  sound: boolean;
  setSound: (b: boolean) => void;
}) {
  const hitOn = useFlash(hud.hitTick, 160);
  const headOn = useFlash(hud.headTick, 220);
  const dmgOn = useFlash(hud.dmgTick, 350);
  const killOn = useFlash(hud.killTick, 1400);
  const foot = hud.mode === "foot";
  const scoped = hud.scoped;
  const sniperScope = scoped && hud.weaponId === "sniper";
  const mapSize = game.isTouch ? 118 : 150;
  const w = hud.weaponId ? WEAPONS[hud.weaponId] : null;
  const low = hud.health < 30 && hud.health > 0;

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {/* vignettes */}
      {dmgOn && <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 140px 30px rgba(255,0,0,.55)" }} />}
      {low && <div className="pulse-red absolute inset-0" style={{ boxShadow: "inset 0 0 160px 40px rgba(200,0,0,.6)" }} />}
      {hud.outside && <div className="absolute inset-0 pulse-red" style={{ boxShadow: "inset 0 0 200px 30px rgba(60,100,255,.7)" }} />}
      {dmgOn && (
        <div className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${(-hud.dmgAngle * 180) / Math.PI + 180}deg)` }}>
          <div className="absolute -left-14 -top-44 h-8 w-28 rounded-b-full bg-red-500/80 blur-[2px]" />
        </div>
      )}

      {/* sniper scope */}
      {sniperScope && (
        <div className="absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 0, transparent 30vmin, rgba(0,0,0,.97) 31vmin)" }}>
          <div className="absolute left-0 right-0 top-1/2 h-px bg-black/80" />
          <div className="absolute bottom-0 left-1/2 top-0 w-px bg-black/80" />
        </div>
      )}

      {/* crosshair */}
      {foot && !sniperScope && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-10 w-10">
            <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_3px_#000]" />
            {[0, 90, 180, 270].map((r) => (
              <div key={r} className="absolute left-1/2 top-1/2 h-[10px] w-[2px] bg-white/90 shadow-[0_0_2px_#000]" style={{ transform: `rotate(${r}deg) translateY(-14px)`, transformOrigin: "0 0" }} />
            ))}
          </div>
          {hitOn && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ color: headOn ? "#ff3b3b" : "#fff" }}>
              <svg width="38" height="38" viewBox="0 0 38 38" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <path d="M6 6l8 8M32 6l-8 8M6 32l8-8M32 32l-8-8" />
              </svg>
            </div>
          )}
        </div>
      )}

      {/* top-left minimap & info */}
      <div className="pointer-events-auto absolute left-2 top-2 flex items-start gap-2 sm:left-4 sm:top-4" onClick={() => setBigMap(true)}>
        <Minimap game={game} size={mapSize} />
      </div>
      {hud.place && (
        <div className="absolute left-2 top-[calc(0.5rem+var(--ms))] hud-text rounded bg-black/40 px-2 py-0.5 text-[11px] font-bold tracking-wider sm:left-4" style={{ ["--ms" as string]: `${mapSize + 6}px` }}>
          📍 {hud.place}
        </div>
      )}

      {/* top-center */}
      <div className="absolute left-1/2 top-2 flex -translate-x-1/2 flex-col items-center gap-1 sm:top-3">
        <div className="flex items-center gap-2">
          <Pill>👥 <b>{hud.alive}</b></Pill>
          <Pill>💀 <b>{hud.kills}</b></Pill>
        </div>
        <div className={`rounded-md px-3 py-0.5 text-[11px] font-bold tracking-wide hud-text ${hud.zoneDanger ? "bg-blue-600/70" : "bg-black/45"}`}>{hud.zoneText}</div>
      </div>

      {/* top-right: feed + settings */}
      <div className="absolute right-2 top-2 flex flex-col items-end gap-1 sm:right-4 sm:top-3">
        <div className="pointer-events-auto flex gap-1.5">
          <button onClick={() => setSound(!sound)} className="rounded-md bg-black/50 px-2 py-1 text-xs backdrop-blur">{sound ? "🔊" : "🔇"}</button>
          <button onClick={() => setBigMap(true)} className="rounded-md bg-black/50 px-2 py-1 text-xs backdrop-blur">🗺️</button>
          <button onClick={onQuit} className="rounded-md bg-black/50 px-2 py-1 text-xs backdrop-blur">✕</button>
        </div>
        <div className="mt-1 flex max-w-[46vw] flex-col items-end gap-1">
          {feed.map((f) => (
            <div key={f.id} className={`slide-in truncate rounded px-2 py-0.5 text-[11px] font-semibold hud-text ${f.mine ? "bg-amber-500/60" : "bg-black/50"}`}>
              {f.text}
            </div>
          ))}
        </div>
        <div className="text-[10px] text-white/40">{hud.fps} fps</div>
      </div>

      {/* toast */}
      {toast && (
        <div key={toast.id} className="pop absolute left-1/2 top-[22%] -translate-x-1/2">
          <div className={`rounded-lg px-4 py-1.5 text-sm font-bold hud-text sm:text-base ${toast.zone ? "bg-blue-600/80" : "bg-black/60"}`}>{toast.text}</div>
        </div>
      )}
      {killOn && (
        <div className="pop absolute left-1/2 top-[32%] -translate-x-1/2 text-3xl font-black italic text-red-400 hud-text sm:text-5xl" style={{ textShadow: "0 3px 0 #500" }}>
          ELIMINATED!
        </div>
      )}

      {/* plane banner */}
      {hud.mode === "plane" && (
        <div className="absolute left-1/2 top-[34%] -translate-x-1/2 text-center hud-text">
          <div className="text-lg font-black tracking-widest sm:text-2xl">✈ FIARAMANIDINA</div>
          <div className="mx-auto mt-1 h-1.5 w-56 overflow-hidden rounded-full bg-white/20">
            <div className="h-full bg-orange-400" style={{ width: `${hud.planeP * 100}%` }} />
          </div>
          {!game.isTouch && <div className="mt-2 text-xs text-white/70">[ESPACE] hitsambo • mouse: hamerina ny camera</div>}
        </div>
      )}
      {(hud.mode === "fall" || hud.mode === "chute") && (
        <div className="absolute right-[6%] top-[38%] text-right hud-text">
          <div className="text-3xl font-black">{Math.round(hud.altitude)}<span className="text-sm"> m</span></div>
          <div className="text-xs font-bold text-white/70">{hud.mode === "fall" ? "TOMBO LAVA • FREEFALL" : "PARASUTE"}</div>
          {hud.mode === "fall" && !game.isTouch && <div className="text-[11px] text-white/60">[ESPACE] hanokatra parasute</div>}
        </div>
      )}

      {/* bottom center: health */}
      {(hud.mode === "foot" || hud.mode === "car" || hud.mode === "chute" || hud.mode === "fall") && (
        <div className="absolute bottom-2 left-1/2 w-[34vw] min-w-[220px] max-w-[360px] -translate-x-1/2 sm:bottom-4">
          <div className="mb-1 flex items-center justify-between text-[11px] font-bold hud-text">
            <span>❤ {hud.health}</span>
            {hud.armor > 0 && <span className="text-sky-300">🛡 {hud.armor}</span>}
            {hud.healing > 0 && <span className="text-emerald-300">+HP…</span>}
          </div>
          <div className="relative h-3 overflow-hidden rounded-full border border-white/40 bg-black/55">
            <div className="h-full bg-gradient-to-r from-green-500 to-lime-300 transition-[width]" style={{ width: `${hud.health}%` }} />
            {hud.armor > 0 && <div className="absolute inset-x-0 top-0 h-[4px] bg-sky-400/90" style={{ width: `${hud.armor}%` }} />}
          </div>
        </div>
      )}

      {/* weapon / ammo */}
      {foot && w && (
        <div className="absolute bottom-[3%] right-[26%] hidden" />
      )}
      {foot && w && (
        <div className="absolute right-3 top-[40%] text-right hud-text sm:right-5">
          <div className="text-xs font-bold tracking-wider" style={{ color: hex(w.color) }}>{w.name}</div>
          <div className="text-3xl font-black leading-none">
            {hud.mag}
            <span className="text-base text-white/60"> / {hud.reserve}</span>
          </div>
          {hud.reloading && <div className="text-xs font-bold text-amber-300">RELOADING…</div>}
        </div>
      )}

      {/* vehicle HUD */}
      {hud.mode === "car" && (
        <div className="absolute bottom-[4%] left-[8%] hud-text">
          <div className="text-5xl font-black italic leading-none">{Math.round(hud.speedKmh)}</div>
          <div className="text-xs font-bold tracking-widest text-white/70">KM/H</div>
          {!game.isTouch && <div className="mt-1 text-[11px] text-white/60">[F] hivoaka • [Shift] frein • [X] klaxon</div>}
        </div>
      )}
      {!game.isTouch && foot && hud.canEnter && (
        <div className="absolute bottom-[22%] left-1/2 -translate-x-1/2 rounded-lg bg-black/60 px-4 py-2 text-sm font-bold">
          [F] Miditra ao amin'ny {hud.nearVehicle} 🚙
        </div>
      )}
      {!game.isTouch && foot && (
        <div className="absolute bottom-1 left-2 text-[10px] text-white/40">WASD • Mouse • LMB tifitra • RMB zoom • Space • C • R • Q • 1/2/3</div>
      )}

      {/* big map */}
      {bigMap && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/70" onClick={() => setBigMap(false)}>
          <div className="relative">
            <Minimap game={game} size={Math.min(window.innerHeight * 0.88, window.innerWidth * 0.9)} big />
            <div className="absolute -top-0 left-2 top-2 rounded bg-black/60 px-2 py-1 text-xs font-bold">🗺️ Nosy Madagasikara — tsindrio hanidiana</div>
          </div>
        </div>
      )}
    </div>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return <div className="rounded-full bg-black/55 px-3 py-0.5 text-sm font-semibold backdrop-blur hud-text">{children}</div>;
}
