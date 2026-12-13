import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Game, HudState } from "../game/Game";
import { WEAPONS } from "../game/weapons";

interface Props {
  game: Game;
  hud: HudState;
}

const STICK_R = 62;

/** Floating joystick + look zone + action buttons for touch devices. */
export function Controls({ game, hud }: Props) {
  const [stick, setStick] = useState<{ ox: number; oy: number; x: number; y: number } | null>(null);
  const stickId = useRef<number | null>(null);
  const lookId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const fireId = useRef<number | null>(null);
  const fireLast = useRef({ x: 0, y: 0 });
  const [aimOn, setAimOn] = useState(false);
  const [firing, setFiring] = useState(false);

  useEffect(() => {
    game.input.mx = 0;
    game.input.my = 0;
    return () => {
      game.input.mx = 0;
      game.input.my = 0;
      game.input.fire = false;
    };
  }, [game]);

  useEffect(() => {
    if (hud.mode !== "foot") {
      setAimOn(false);
      game.input.aim = false;
    }
  }, [hud.mode, game]);

  const onStickDown = (e: React.PointerEvent) => {
    if (stickId.current !== null) return;
    stickId.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setStick({ ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY });
  };
  const onStickMove = (e: React.PointerEvent) => {
    if (e.pointerId !== stickId.current) return;
    setStick((s) => {
      if (!s) return s;
      let dx = e.clientX - s.ox;
      let dy = e.clientY - s.oy;
      const d = Math.hypot(dx, dy);
      if (d > STICK_R) {
        dx = (dx / d) * STICK_R;
        dy = (dy / d) * STICK_R;
      }
      game.input.mx = dx / STICK_R;
      game.input.my = -dy / STICK_R;
      return { ...s, x: s.ox + dx, y: s.oy + dy };
    });
  };
  const onStickUp = (e: React.PointerEvent) => {
    if (e.pointerId !== stickId.current) return;
    stickId.current = null;
    game.input.mx = 0;
    game.input.my = 0;
    setStick(null);
  };

  const onLookDown = (e: React.PointerEvent) => {
    if (lookId.current !== null) return;
    lookId.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    lookLast.current = { x: e.clientX, y: e.clientY };
  };
  const onLookMove = (e: React.PointerEvent) => {
    if (e.pointerId !== lookId.current) return;
    game.input.lookDX += e.clientX - lookLast.current.x;
    game.input.lookDY += e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
  };
  const onLookUp = (e: React.PointerEvent) => {
    if (e.pointerId === lookId.current) lookId.current = null;
  };

  const onFireDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    fireId.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    fireLast.current = { x: e.clientX, y: e.clientY };
    game.input.fire = true;
    setFiring(true);
  };
  const onFireMove = (e: React.PointerEvent) => {
    if (e.pointerId !== fireId.current) return;
    game.input.lookDX += e.clientX - fireLast.current.x;
    game.input.lookDY += e.clientY - fireLast.current.y;
    fireLast.current = { x: e.clientX, y: e.clientY };
  };
  const onFireUp = (e: React.PointerEvent) => {
    if (e.pointerId !== fireId.current) return;
    fireId.current = null;
    game.input.fire = false;
    setFiring(false);
  };

  const press = (fn: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      fn();
    },
  });

  const mode = hud.mode;
  const inCar = mode === "car";
  const onFoot = mode === "foot";

  return (
    <div className="absolute inset-0 z-30 touch-none select-none" style={{ touchAction: "none" }}>
      {/* look zone */}
      <div
        className="absolute right-0 top-0 h-full w-[58%]"
        onPointerDown={onLookDown}
        onPointerMove={onLookMove}
        onPointerUp={onLookUp}
        onPointerCancel={onLookUp}
      />
      {/* stick zone */}
      {(onFoot || inCar || mode === "fall" || mode === "chute") && (
        <div
          className="absolute bottom-0 left-0 h-[78%] w-[42%]"
          onPointerDown={onStickDown}
          onPointerMove={onStickMove}
          onPointerUp={onStickUp}
          onPointerCancel={onStickUp}
        />
      )}
      {/* stick visual */}
      {stick ? (
        <>
          <div
            className="pointer-events-none fixed rounded-full border-2 border-white/40 bg-white/10"
            style={{ left: stick.ox - STICK_R, top: stick.oy - STICK_R, width: STICK_R * 2, height: STICK_R * 2 }}
          />
          <div
            className="pointer-events-none fixed rounded-full border border-white/60 bg-white/40 shadow-lg"
            style={{ left: stick.x - 26, top: stick.y - 26, width: 52, height: 52 }}
          />
        </>
      ) : (
        (onFoot || inCar) && (
          <div className="pointer-events-none absolute bottom-[18%] left-[9%] h-[124px] w-[124px] rounded-full border-2 border-white/25 bg-white/5">
            <div className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40 bg-white/20" />
          </div>
        )
      )}

      {/* plane / sky buttons */}
      {mode === "plane" && (
        <Btn className="bottom-[16%] right-[8%] h-24 w-24 !bg-orange-500/90 text-lg font-black" {...press(() => (game.input.jump = true))}>
          TOMBO
          <span className="text-[10px] font-semibold">JUMP</span>
        </Btn>
      )}
      {mode === "fall" && (
        <Btn className="bottom-[16%] right-[8%] h-24 w-24 !bg-sky-500/90 text-base font-black" {...press(() => (game.input.jump = true))}>
          PARASUTE
        </Btn>
      )}

      {/* foot buttons */}
      {onFoot && (
        <>
          <div
            className={`absolute bottom-[10%] right-[6%] flex h-[104px] w-[104px] items-center justify-center rounded-full border-4 text-3xl font-black text-white shadow-xl ${firing ? "scale-95 border-white bg-red-600" : "border-white/70 bg-red-500/70"}`}
            onPointerDown={onFireDown}
            onPointerMove={onFireMove}
            onPointerUp={onFireUp}
            onPointerCancel={onFireUp}
          >
            <svg viewBox="0 0 24 24" className="h-10 w-10" fill="currentColor">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          <Btn className="bottom-[40%] right-[7%] h-14 w-14" {...press(() => (game.input.jump = true))}>
            ⤒
          </Btn>
          <Btn className="bottom-[52%] right-[15%] h-12 w-12 text-sm" {...press(() => (game.input.crouch = true))}>
            {hud.crouch ? "▲" : "▼"}
          </Btn>
          <Btn className="bottom-[10%] right-[24%] h-12 w-12 text-xs" {...press(() => (game.input.reload = true))}>
            ⟳
          </Btn>
          <Btn
            className={`bottom-[30%] right-[22%] h-12 w-12 text-xs ${aimOn ? "!bg-amber-500/90" : ""}`}
            {...press(() => {
              game.input.aim = !game.input.aim;
              setAimOn(game.input.aim);
            })}
          >
            ◎
          </Btn>
          <Btn className="bottom-[46%] right-[24%] h-11 w-11 text-xs" {...press(() => (game.input.swap = true))}>
            ⇄
          </Btn>
          {hud.medkits > 0 && hud.health < 100 && (
            <Btn className="bottom-[2%] left-[40%] h-12 w-12 !bg-emerald-600/80 text-lg" {...press(() => (game.input.heal = true))}>
              ✚<span className="absolute -right-1 -top-1 rounded-full bg-black/80 px-1 text-[10px]">{hud.medkits}</span>
            </Btn>
          )}
          {/* weapon slots */}
          <div className="absolute bottom-[3%] right-[26%] flex gap-1.5">
            {hud.weapons.map((w, i) => (
              <button
                key={i}
                className={`h-9 min-w-[44px] rounded-md border px-1.5 text-[10px] font-bold ${i === hud.slot ? "border-amber-400 bg-black/70 text-amber-300" : "border-white/20 bg-black/40 text-white/70"} ${w ? "" : "opacity-30"}`}
                style={w && i === hud.slot ? { borderColor: "#" + WEAPONS[w].color.toString(16).padStart(6, "0") } : undefined}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  game.input.slot = i;
                }}
              >
                {w ? WEAPONS[w].id.toUpperCase() : "—"}
              </button>
            ))}
          </div>
        </>
      )}

      {/* vehicle enter */}
      {onFoot && hud.canEnter && (
        <Btn className="bottom-[58%] right-[34%] h-16 w-16 !bg-amber-500/95 text-[11px] font-black" {...press(() => (game.input.interact = true))}>
          🚗
          <span>ENTER</span>
        </Btn>
      )}
      {inCar && (
        <>
          <Btn className="bottom-[12%] right-[8%] h-24 w-24 !bg-red-600/85 text-base font-black" onPointerDown={(e) => { e.stopPropagation(); game.input.brake = true; }} onPointerUp={() => (game.input.brake = false)} onPointerCancel={() => (game.input.brake = false)} onPointerLeave={() => (game.input.brake = false)}>
            BRAKE
          </Btn>
          <Btn className="bottom-[52%] right-[8%] h-14 w-14 !bg-amber-500/95 text-[11px] font-black" {...press(() => (game.input.interact = true))}>
            EXIT
          </Btn>
          <Btn className="bottom-[40%] right-[22%] h-12 w-12 text-lg" {...press(() => (game.input.horn = true))}>
            📯
          </Btn>
        </>
      )}
    </div>
  );
}

function Btn({ className = "", children, ...rest }: { className?: string; children?: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={`absolute flex flex-col items-center justify-center rounded-full border-2 border-white/60 bg-black/45 font-bold leading-none text-white shadow-lg backdrop-blur-[1px] active:scale-90 active:bg-white/30 ${className}`}
    >
      {children}
    </div>
  );
}
