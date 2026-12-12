import { useRef, useState } from 'react';
import type { Game, Hud } from '../game/game';
import { input } from '../game/input';

type BtnProps = {
  label: string; cls?: string; style: React.CSSProperties; on?: boolean;
  down?: () => void; up?: () => void; look?: boolean; sub?: string;
};

function Btn({ label, cls = '', style, on, down, up, look, sub }: BtnProps) {
  const [pressed, setPressed] = useState(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className={`tbtn ${cls} ${pressed ? 'down' : ''} ${on ? 'on' : ''}`}
      style={style}
      onPointerDown={(e) => {
        e.preventDefault(); e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setPressed(true); last.current = { x: e.clientX, y: e.clientY };
        down?.();
      }}
      onPointerMove={(e) => {
        if (look && last.current) {
          input.lookDX += (e.clientX - last.current.x) * 1.1; input.lookDY += (e.clientY - last.current.y) * 1.1;
          last.current = { x: e.clientX, y: e.clientY };
        }
      }}
      onPointerUp={() => { setPressed(false); last.current = null; up?.(); }}
      onPointerCancel={() => { setPressed(false); last.current = null; up?.(); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div style={{ textAlign: 'center', lineHeight: 1.05, pointerEvents: 'none' }}>
        <div style={{ fontSize: look ? 15 : 9 }}>{label}</div>
        {sub && <div style={{ fontSize: 14, opacity: 0.9 }}>{sub}</div>}
      </div>
    </div>
  );
}

export default function TouchControls({ game, hud, t, onMap, onInv, onPause }: { game: Game; hud: Hud; t: (k: string) => string; onMap: () => void; onInv: () => void; onPause: () => void }) {
  const [stick, setStick] = useState<{ ox: number; oy: number; x: number; y: number } | null>(null);
  const stickId = useRef(-1);
  const lookId = useRef(-1);
  const lastLook = useRef({ x: 0, y: 0 });
  const [, force] = useState(0);
  const R = 62;
  const S = { sprint: input.sprint, crouch: input.crouch, aim: input.aim };

  const stickMove = (e: React.PointerEvent) => {
    if (e.pointerId !== stickId.current) return;
    setStick((s) => {
      if (!s) return s;
      let dx = e.clientX - s.ox, dy = e.clientY - s.oy;
      const l = Math.hypot(dx, dy);
      if (l > R) { dx = dx / l * R; dy = dy / l * R; }
      input.moveX = dx / R; input.moveY = -dy / R;
      if (-dy / R > 0.92) input.sprint = true;
      return { ...s, x: dx, y: dy };
    });
  };
  const stickEnd = (e: React.PointerEvent) => {
    if (e.pointerId !== stickId.current) return;
    stickId.current = -1; input.moveX = 0; input.moveY = 0; setStick(null);
  };

  const bsz = (n: number) => ({ width: n, height: n });
  return (
    <div className="ui" style={{ touchAction: 'none' }}>
      {/* look area */}
      <div
        className="pe"
        style={{ position: 'absolute', left: '38%', top: 0, right: 0, bottom: 0 }}
        onPointerDown={(e) => {
          if (lookId.current !== -1) return;
          lookId.current = e.pointerId; lastLook.current = { x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== lookId.current) return;
          input.lookDX += e.clientX - lastLook.current.x; input.lookDY += e.clientY - lastLook.current.y;
          lastLook.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => { if (e.pointerId === lookId.current) lookId.current = -1; }}
        onPointerCancel={(e) => { if (e.pointerId === lookId.current) lookId.current = -1; }}
      />
      {/* joystick zone */}
      <div
        className="pe"
        style={{ position: 'absolute', left: 0, top: '25%', width: '38%', bottom: 0 }}
        onPointerDown={(e) => {
          if (stickId.current !== -1) return;
          stickId.current = e.pointerId;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          setStick({ ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
        }}
        onPointerMove={stickMove}
        onPointerUp={stickEnd}
        onPointerCancel={stickEnd}
      />
      {!stick && (
        <div style={{ position: 'absolute', left: 60, bottom: 40, width: 130, height: 130, borderRadius: '50%', border: '2px dashed rgba(255,255,255,.25)', background: 'rgba(255,255,255,.04)', pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', inset: 40, borderRadius: '50%', background: 'rgba(255,255,255,.12)' }} />
        </div>
      )}
      {stick && (
        <div style={{ position: 'absolute', left: stick.ox - 65, top: stick.oy - 65, width: 130, height: 130, borderRadius: '50%', border: '2px solid rgba(255,255,255,.4)', background: 'rgba(255,255,255,.07)', pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', left: 65 - 28 + stick.x, top: 65 - 28 + stick.y, width: 56, height: 56, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, rgba(255,190,110,.95), rgba(255,110,30,.7))', border: '2px solid rgba(255,255,255,.6)' }} />
        </div>
      )}

      {/* right-hand buttons */}
      <Btn label="FIRE" cls="fire" look style={{ right: 26, bottom: 64, ...bsz(92) }} down={() => { input.fire = true; }} up={() => { input.fire = false; }} />
      <Btn label="AIM" sub="⌖" on={S.aim} style={{ right: 132, bottom: 142, ...bsz(62) }} down={() => { input.aim = !input.aim; force((n) => n + 1); }} />
      <Btn label="JUMP" sub="▲" style={{ right: 28, bottom: 172, ...bsz(58) }} down={() => { input.jump = true; }} />
      <Btn label="RELOAD" sub="⟳" style={{ right: 136, bottom: 52, ...bsz(56) }} down={() => { input.reload = true; }} />
      <Btn label="CROUCH" sub="▼" on={S.crouch} style={{ right: 206, bottom: 100, ...bsz(52) }} down={() => { input.crouch = !input.crouch; force((n) => n + 1); }} />
      <Btn label="SPRINT" sub="»" on={S.sprint} style={{ left: 40, bottom: 188, ...bsz(54) }} down={() => { input.sprint = !input.sprint; force((n) => n + 1); }} />
      <Btn label="HEAL" sub="✚" style={{ left: 112, bottom: 200, ...bsz(48) }} down={() => { input.heal = true; }} />
      <Btn label="SWAP" sub="⇄" style={{ right: 112, bottom: 214, ...bsz(46) }} down={() => { input.nextWeapon = true; }} />
      {hud.prompt && <Btn label={t('pickup').toUpperCase()} sub={hud.prompt} cls="on" style={{ right: 200, bottom: 232, width: 84, height: 84, borderColor: '#ffb36a' }} down={() => { input.pick = true; }} />}

      {/* top-right system buttons */}
      <div className="pe" style={{ position: 'absolute', top: 10, right: 12, display: 'flex', gap: 8 }}>
        <button className="btn-small" onClick={onMap}>{t('map')}</button>
        <button className="btn-small" onClick={onInv}>{t('inventory').slice(0, 6)}</button>
        <button className="btn-small" onClick={onPause}>❚❚</button>
      </div>
      {game && null}
    </div>
  );
}
