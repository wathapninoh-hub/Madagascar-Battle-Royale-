import { useEffect, useRef } from 'react';
import type { Game, Hud } from '../game/game';
import { WEAPONS } from '../game/weapons';
import { input } from '../game/input';

type T = (k: string) => string;

function Minimap({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const c = ref.current; if (!c) return;
      const ctx = c.getContext('2d'); if (!ctx) return;
      try { game.drawMinimap(ctx, c.width); } catch { /* ignore until world ready */ }
    }, 100);
    return () => clearInterval(id);
  }, [game]);
  return (
    <div className="relative" style={{ width: 'min(24vh, 150px)', height: 'min(24vh, 150px)' }}>
      <canvas ref={ref} width={200} height={200} style={{ width: '100%', height: '100%', borderRadius: '50%', border: '3px solid rgba(255,255,255,.35)', boxShadow: '0 0 20px rgba(0,0,0,.6)' }} />
      <div style={{ position: 'absolute', top: -2, left: '50%', transform: 'translateX(-50%)', fontSize: 11, fontWeight: 800, color: '#ff8a1f' }} className="hud-text">N</div>
    </div>
  );
}

function Compass({ yaw }: { yaw: number }) {
  const H = ((yaw * 180 / Math.PI) % 360 + 360) % 360;
  const marks = [];
  for (let a = 0; a < 360; a += 15) {
    let d = a - H; while (d > 180) d -= 360; while (d < -180) d += 360;
    if (Math.abs(d) > 70) continue;
    const lab = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[a as 0];
    marks.push(
      <div key={a} style={{ position: 'absolute', left: `${50 + d / 140 * 100}%`, transform: 'translateX(-50%)', textAlign: 'center', opacity: 1 - Math.abs(d) / 90 }}>
        <div style={{ fontSize: lab ? (a % 90 === 0 ? 16 : 11) : 10, fontWeight: 800, color: a === 0 ? '#ff8a1f' : '#fff' }} className="font-display hud-text">{lab || a}</div>
        <div style={{ width: 2, height: lab ? 8 : 5, background: '#fff', margin: '0 auto', opacity: 0.7 }} />
      </div>
    );
  }
  return (
    <div style={{ position: 'relative', width: 'min(420px, 46vw)', height: 36 }}>
      {marks}
      <div style={{ position: 'absolute', left: '50%', top: 30, transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderBottom: '8px solid #ff8a1f' }} />
    </div>
  );
}

function Crosshair({ hud }: { hud: Hud }) {
  const gap = 5 + hud.spread * 5.5;
  const hide = hud.scope || hud.weaponId === 'antsy' && false;
  const now = performance.now();
  const hit = now - hud.hitT < 220, kill = now - hud.killT < 450;
  if (hide) return null;
  const col = hud.ads > 0.5 ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.9)';
  const line = (s: React.CSSProperties) => <div style={{ position: 'absolute', background: col, boxShadow: '0 0 3px #000', ...s }} />;
  return (
    <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
      {line({ left: -1, top: -gap - 9, width: 2, height: 9 })}
      {line({ left: -1, top: gap, width: 2, height: 9 })}
      {line({ left: -gap - 9, top: -1, width: 9, height: 2 })}
      {line({ left: gap, top: -1, width: 9, height: 2 })}
      {line({ left: -1.5, top: -1.5, width: 3, height: 3, borderRadius: 2, background: '#ff8a1f' })}
      {(hit || kill) && [0, 90, 180, 270].map((r) => (
        <div key={r} style={{ position: 'absolute', left: 0, top: 0, transform: `rotate(${r + 45}deg)` }}>
          <div style={{ position: 'absolute', left: -1.5, top: -20, width: 3, height: 10, background: kill ? '#ff3b30' : hud.hitHead ? '#ff8a1f' : '#fff', boxShadow: '0 0 4px #000' }} />
        </div>
      ))}
    </div>
  );
}

export function HudView({ game, hud, t, touch }: { game: Game; hud: Hud; t: T; touch: boolean; onMap?: () => void; onInv?: () => void; onPause?: () => void }) {
  const now = performance.now();
  const hurt = Math.max(0, 1 - (now - hud.hurtT) / 700);
  const lowHp = hud.hp < 30 ? 0.35 + 0.15 * Math.sin(now / 200) : 0;
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const br = hud.mode === 'br';
  return (
    <div className="ui">
      {/* damage vignettes */}
      <div className="vignette" style={{ boxShadow: `inset 0 0 ${120 + hurt * 120}px rgba(255,0,0,${Math.max(hurt * 0.75, lowHp)})` }} />
      {hud.outside && <div className="vignette" style={{ boxShadow: 'inset 0 0 160px rgba(40,140,255,.55)' }} />}
      {hud.scope && (
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at center, transparent 0, transparent 31vh, #000 31.4vh)' }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, background: 'rgba(0,0,0,.85)' }} />
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, background: 'rgba(0,0,0,.85)' }} />
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 6, height: 6, marginLeft: -3, marginTop: -3, borderRadius: 3, background: '#e22' }} />
        </div>
      )}
      <Crosshair hud={hud} />
      {/* hurt direction */}
      {hud.hurtAngles.map((h, i) => {
        const k = 1 - (now - h.t) / 1600; if (k <= 0) return null;
        return <div key={i} style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transform: `rotate(${-h.a}rad)` }}>
          <div style={{ position: 'absolute', left: -50, top: -150, width: 100, height: 26, opacity: k, background: 'radial-gradient(ellipse at top, rgba(255,40,30,.95), transparent 70%)' }} />
        </div>;
      })}

      {/* top-left: minimap + counters */}
      <div style={{ position: 'absolute', left: 12, top: 10, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <Minimap game={game} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {hud.mode !== 'training' && hud.mode !== 'target' && (
            <div className="glass font-display" style={{ padding: '4px 12px', fontSize: 13, fontWeight: 800 }}>
              <span style={{ color: '#2fd36b' }}>{hud.alive}</span> <span style={{ opacity: 0.7, fontSize: 10 }}>{hud.mode === 'survival' ? 'ENEMIES' : t('alive')}</span>
            </div>
          )}
          <div className="glass font-display" style={{ padding: '4px 12px', fontSize: 13, fontWeight: 800 }}>
            <span style={{ color: '#ff8a1f' }}>{hud.kills}</span> <span style={{ opacity: 0.7, fontSize: 10 }}>{t('kills')}</span>
          </div>
          {hud.mode === 'survival' && <div className="glass font-display" style={{ padding: '4px 12px', fontSize: 12, fontWeight: 800 }}>{t('wave')} {hud.wave} · {hud.score}</div>}
          {hud.mode === 'target' && <div className="glass font-display" style={{ padding: '4px 12px', fontSize: 13, fontWeight: 800, color: '#ffd24a' }}>{t('score')} {hud.score}</div>}
          <div style={{ fontSize: 10, opacity: 0.6 }} className="hud-text">{hud.fps} FPS · {String(Math.floor(hud.hour)).padStart(2, '0')}:{String(Math.floor((hud.hour % 1) * 60)).padStart(2, '0')}</div>
        </div>
      </div>

      {/* top-centre: compass + zone */}
      <div style={{ position: 'absolute', left: '50%', top: 8, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <Compass yaw={hud.yaw} />
        {br && hud.zoneText && (
          <div className="glass font-display" style={{ padding: '4px 14px', fontSize: 12, fontWeight: 700, letterSpacing: '.1em', display: 'flex', gap: 10, alignItems: 'center', borderColor: hud.zoneText === 'zoneShrink' ? 'rgba(255,60,50,.6)' : undefined }}>
            <span style={{ color: hud.zoneText === 'zoneShrink' ? '#ff5a4a' : '#38b6ff' }}>●</span>
            {t(hud.zoneText)} <b style={{ color: '#fff' }}>{mmss(hud.zoneTime)}</b>
          </div>
        )}
        {hud.mode === 'target' && <div className="font-display hud-text" style={{ fontSize: 30, fontWeight: 900, color: hud.timeLeft < 10 ? '#ff5a4a' : '#fff' }}>{Math.ceil(hud.timeLeft)}s</div>}
        {hud.outside && <div className="font-display hud-text pulse" style={{ color: '#ff5a4a', fontWeight: 800, fontSize: 14 }}>⚠ {t('outside')}</div>}
      </div>

      {/* kill feed */}
      <div style={{ position: 'absolute', right: touch ? 12 : 16, top: touch ? 52 : 14, display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end' }}>
        {hud.feed.filter((f) => now - f.t < 6500).map((f, i) => (
          <div key={f.t + '' + i} className="anim-slide hud-text" style={{ padding: '3px 10px', fontSize: 13, fontWeight: 600, background: f.you ? 'rgba(255,138,31,.35)' : 'rgba(0,0,0,.45)', borderRight: `3px solid ${f.you ? '#ff8a1f' : '#2fd36b'}` }}>{f.text}</div>
        ))}
      </div>

      {/* centre messages */}
      {hud.msg && <div className="anim-up font-display hud-text" style={{ position: 'absolute', left: 0, right: 0, top: '24%', textAlign: 'center', fontSize: 'clamp(16px,3.4vh,30px)', fontWeight: 800, letterSpacing: '.1em' }}>{hud.msg}</div>}
      {hud.countdown > 0 && <div className="font-display hud-text" key={hud.countdown} style={{ position: 'absolute', left: 0, right: 0, top: '34%', textAlign: 'center', fontSize: 'clamp(50px,14vh,120px)', fontWeight: 900, color: '#ff8a1f', animation: 'pop .5s both' }}>{hud.countdown}</div>}
      {hud.prompt && !touch && <div className="glass font-display" style={{ position: 'absolute', left: '50%', top: '62%', transform: 'translateX(-50%)', padding: '8px 18px', fontSize: 14, fontWeight: 700 }}><span style={{ color: '#ff8a1f' }}>[E]</span> {t('pickup')} · {hud.prompt}</div>}
      {hud.healProg > 0 && (
        <div style={{ position: 'absolute', left: '50%', top: '66%', transform: 'translateX(-50%)', width: 200, textAlign: 'center' }}>
          <div className="hud-text font-display" style={{ fontSize: 12, marginBottom: 4 }}>{t('healing')}</div>
          <div className="bar"><i style={{ width: `${hud.healProg * 100}%`, background: '#2fd36b' }} /></div>
        </div>
      )}
      {hud.reloadProg > 0 && (
        <div style={{ position: 'absolute', left: '50%', top: '57%', transform: 'translateX(-50%)', width: 120 }}>
          <div className="bar" style={{ height: 6 }}><i style={{ width: `${hud.reloadProg * 100}%`, background: '#ffb347' }} /></div>
        </div>
      )}

      {/* bottom-left: health / armour */}
      <div style={{ position: 'absolute', left: touch ? 204 : 18, bottom: touch ? 8 : 16, width: touch ? 150 : 250 }}>
        <div style={{ display: 'flex', gap: 10, marginBottom: 6 }} className="hud-text font-display">
          <span style={{ fontSize: 12, opacity: 0.85 }}>🩹 {hud.bandage}</span>
          <span style={{ fontSize: 12, opacity: 0.85 }}>✚ {hud.medkit}</span>
          {!touch && <span style={{ fontSize: 10, opacity: 0.5 }}>[H]</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
          <span className="font-display hud-text" style={{ width: 28, fontSize: 18, fontWeight: 900, color: hud.hp < 30 ? '#ff4a3a' : '#fff' }}>{hud.hp}</span>
          <div className="bar" style={{ flex: 1, height: 12 }}><i style={{ width: `${hud.hp}%`, background: hud.hp < 30 ? 'linear-gradient(90deg,#ff2a1a,#ff6a3a)' : 'linear-gradient(90deg,#1fae55,#6bff9a)' }} /></div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="font-display hud-text" style={{ width: 28, fontSize: 14, fontWeight: 800, color: '#6ab7ff' }}>{hud.armor}</span>
          <div className="bar" style={{ flex: 1 }}><i style={{ width: `${hud.armor}%`, background: 'linear-gradient(90deg,#2a7be0,#7cc4ff)' }} /></div>
        </div>
      </div>

      {/* weapon slots */}
      <div style={touch ? { position: 'absolute', left: 364, bottom: 8, display: 'flex', gap: 4 } : { position: 'absolute', left: '50%', bottom: 14, transform: 'translateX(-50%)', display: 'flex', gap: 6 }}>
        {hud.slots.map((s, i) => (
          <div
            key={i}
            className="pe glass"
            onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); input.slot = i; }}
            style={{ width: touch ? 52 : 84, height: touch ? 40 : 54, padding: '3px 6px', opacity: s.id ? 1 : 0.35, borderColor: s.active ? '#ff8a1f' : 'rgba(255,255,255,.1)', borderBottom: `3px solid ${s.active ? '#ff8a1f' : s.color}`, background: s.active ? 'rgba(255,138,31,.22)' : undefined, transform: s.active ? 'translateY(-6px)' : 'none', transition: 'all .12s', cursor: 'pointer' }}
          >
            <div style={{ fontSize: 9, opacity: 0.7 }} className="font-display">{i + 1}</div>
            <div style={{ fontSize: touch ? 9 : 11, fontWeight: 700, lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.id ? s.name.replace(/^[A-Z0-9-]+ /, '') : '—'}</div>
          </div>
        ))}
      </div>

      {/* bottom-right: ammo */}
      {!touch && (
        <div style={{ position: 'absolute', right: 22, bottom: 16, textAlign: 'right' }} className="hud-text">
          <div className="font-display" style={{ fontSize: 12, opacity: 0.8, letterSpacing: '.1em' }}>{hud.weapon}</div>
          {hud.weaponId !== 'antsy' && (
            <div className="font-display" style={{ lineHeight: 1 }}>
              <span style={{ fontSize: 44, fontWeight: 900, color: hud.mag === 0 ? '#ff4a3a' : '#fff' }}>{hud.mag}</span>
              <span style={{ fontSize: 20, opacity: 0.7 }}> / {hud.infinite ? '∞' : hud.reserve}</span>
            </div>
          )}
        </div>
      )}
      {touch && hud.weaponId !== 'antsy' && (
        <div className="hud-text font-display" style={{ position: 'absolute', left: 204, bottom: 76, pointerEvents: 'none' }}>
          <span style={{ fontSize: 22, fontWeight: 900, color: hud.mag === 0 ? '#ff4a3a' : '#fff' }}>{hud.mag}</span>
          <span style={{ fontSize: 12, opacity: 0.7 }}> / {hud.infinite ? '∞' : hud.reserve}</span>
        </div>
      )}
    </div>
  );
}

export function MapOverlay({ game, t, onClose }: { game: Game; t: T; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      const c = ref.current; if (!c) return;
      const r = c.getBoundingClientRect();
      c.width = r.width * 1.5; c.height = r.height * 1.5;
      const ctx = c.getContext('2d'); if (ctx) game.drawMap(ctx, c.width, c.height);
    };
    draw();
    const id = setInterval(draw, 700);
    return () => clearInterval(id);
  }, [game]);
  return (
    <div className="ui pe anim-in" style={{ background: 'rgba(0,0,0,.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <div className="glass" style={{ width: 'min(96vw, 112vh*0.75, 640px)', height: '92vh', maxWidth: 'calc(92vh * 0.75)', position: 'relative', padding: 6 }}>
        <canvas ref={ref} style={{ width: '100%', height: '100%' }} />
        <div className="font-display" style={{ position: 'absolute', left: 14, top: 10, fontSize: 14, fontWeight: 800, letterSpacing: '.2em' }}>🇲🇬 {t('map')}</div>
        <div style={{ position: 'absolute', left: 14, bottom: 10, fontSize: 11, opacity: 0.8 }}><span style={{ color: '#38b6ff' }}>◯</span> zone · <span style={{ color: '#fff' }}>◯</span> next · <span style={{ color: '#ff8a1f' }}>▲</span> you</div>
        <button className="btn-small" style={{ position: 'absolute', right: 10, top: 8 }} onClick={onClose}>{t('close')} ✕</button>
      </div>
    </div>
  );
}

export function InventoryOverlay({ game, hud, t, onClose }: { game: Game; hud: Hud; t: T; onClose: () => void }) {
  const lo = game.player.loadout;
  return (
    <div className="ui pe anim-in" style={{ background: 'rgba(0,0,0,.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, overflow: 'auto' }}>
      <div className="glass" style={{ width: 'min(820px, 96vw)', maxHeight: '94vh', overflow: 'auto', padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div className="font-display" style={{ fontSize: 18, fontWeight: 800, letterSpacing: '.2em' }}>{t('inventory')}</div>
          <button className="btn-small" onClick={onClose}>{t('close')} ✕</button>
        </div>
        <div className="font-display" style={{ fontSize: 11, opacity: 0.6, letterSpacing: '.2em', margin: '6px 0' }}>{t('weapons').toUpperCase()}</div>
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
          {WEAPONS.filter((w) => lo.slots[w.slot] === w.id).map((w) => {
            const cur = lo.slots[lo.cur] === w.id;
            const bar = (v: number, max: number, c: string) => <div className="bar" style={{ height: 5, transform: 'none' }}><i style={{ width: `${Math.min(100, v / max * 100)}%`, background: c }} /></div>;
            return (
              <div key={w.id} className="glass" style={{ padding: 10, borderLeft: `4px solid ${w.color}`, background: cur ? 'rgba(255,138,31,.18)' : undefined }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <b className="font-display" style={{ fontSize: 13 }}>{w.name}</b>
                  <button className="btn-small" style={{ padding: '3px 10px' }} onClick={() => { game.selectSlot(w.slot); onClose(); }}>{cur ? '✔' : 'EQUIP'}</button>
                </div>
                <div style={{ fontSize: 12, opacity: 0.7, margin: '2px 0 6px' }}>{w.desc}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '60px 1fr', gap: '3px 8px', fontSize: 11, alignItems: 'center' }}>
                  <span>DMG</span>{bar(w.dmg * w.pellets * 0.4, 60, '#ff6a3a')}
                  <span>RATE</span>{bar(w.rpm, 800, '#ffb347')}
                  <span>RANGE</span>{bar(w.range, 400, '#38b6ff')}
                  <span>AMMO</span><span>{w.mag ? `${lo.mags[w.id] ?? 0} / ${hud.infinite ? '∞' : lo.reserve[w.ammo]}` : '—'}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="font-display" style={{ fontSize: 11, opacity: 0.6, letterSpacing: '.2em', margin: '14px 0 6px' }}>{t('ammo').toUpperCase()}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {Object.entries(hud.ammo).map(([k, v]) => <div key={k} className="glass font-display" style={{ padding: '6px 14px', fontSize: 13 }}>{k} <b style={{ color: '#ffb347' }}>{hud.infinite ? '∞' : v}</b></div>)}
        </div>
        <div className="font-display" style={{ fontSize: 11, opacity: 0.6, letterSpacing: '.2em', margin: '14px 0 6px' }}>{t('items').toUpperCase()}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="glass" style={{ padding: 10, display: 'flex', gap: 12, alignItems: 'center' }}>🩹 <b>{t('bandage')}</b> ×{hud.bandage}
            <button className="btn-small" onClick={() => { game.useItem('bandage'); onClose(); }}>{t('use')}</button></div>
          <div className="glass" style={{ padding: 10, display: 'flex', gap: 12, alignItems: 'center' }}>✚ <b>{t('medkit')}</b> ×{hud.medkit}
            <button className="btn-small" onClick={() => { game.useItem('medkit'); onClose(); }}>{t('use')}</button></div>
          <div className="glass" style={{ padding: 10, display: 'flex', gap: 12, alignItems: 'center' }}>🛡 <b>{t('vest')}</b> {hud.armor}/100</div>
        </div>
      </div>
    </div>
  );
}

export function OverScreen({ hud, t, onAgain, onMenu }: { hud: Hud; t: T; onAgain: () => void; onMenu: () => void }) {
  const o = hud.over;
  if (!o || !o.result) return null;
  const win = o.result === 'victory';
  const title = o.result === 'time' ? t('gameOver') : win ? t('victory') : t('defeat');
  const col = win ? '#ffd24a' : o.result === 'time' ? '#2fd36b' : '#ff4a3a';
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const rows: [string, string | number][] = [];
  if (o.mode === 'br') rows.push([t('placement'), `#${o.placement} / ${o.total}`]);
  if (o.mode === 'survival') { rows.push([t('wave'), o.wave]); rows.push([t('score'), o.score]); }
  if (o.mode === 'target') { rows.push([t('finalScore'), o.score]); rows.push([t('hits'), o.hits]); }
  rows.push([t('kills'), o.kills], [t('damage'), o.dmg], [t('accuracy'), `${o.acc}%`], [t('headshots'), o.head], [t('survived'), mmss(o.time)]);
  return (
    <div className="ui pe anim-in" style={{ background: `radial-gradient(circle at center, rgba(0,0,0,.55), rgba(0,0,0,.92))`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', width: 'min(560px, 92vw)' }}>
        <div className="font-display anim-up" style={{ fontSize: 'clamp(30px,9vh,72px)', fontWeight: 900, letterSpacing: '.12em', color: col, textShadow: `0 0 40px ${col}88` }}>{title}</div>
        {win && <div className="anim-up font-display" style={{ fontSize: 'clamp(11px,2vh,16px)', letterSpacing: '.2em', color: '#fff', animationDelay: '.2s' }}>{t('champion')}</div>}
        <div className="flag-bar" style={{ margin: '14px auto', width: 220 }} />
        <div className="glass anim-up" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 24px', textAlign: 'left', animationDelay: '.3s' }}>
          {rows.map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,.08)', paddingBottom: 4 }}>
              <span style={{ opacity: 0.7, fontSize: 13 }}>{k}</span><b className="font-display" style={{ fontSize: 15 }}>{v}</b>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 18, justifyContent: 'center' }}>
          <button className="btn-small" style={{ padding: '12px 28px', fontSize: 14, background: '#ff8a1f', color: '#111' }} onClick={onAgain}>{t('playAgain')}</button>
          <button className="btn-small" style={{ padding: '12px 28px', fontSize: 14 }} onClick={onMenu}>{t('menu')}</button>
        </div>
      </div>
    </div>
  );
}
