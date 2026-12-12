import { useState } from 'react';
import type { Hud, Mode } from '../game/game';
import { Settings, Lang, Quality, tr } from '../game/config';

type T = (k: string) => string;

export function Logo({ size = 1, delay = 0 }: { size?: number; delay?: number }) {
  const word = 'MADAGASCAR'.split('');
  return (
    <div style={{ textAlign: 'center' }}>
      <div className="logo-main" style={{ fontSize: `calc(${size} * clamp(30px, 9vw, 92px))`, lineHeight: 1 }}>
        {word.map((c, i) => <span key={i} className="logo-letter" style={{ animationDelay: `${delay + i * 0.07}s` }}>{c}</span>)}
      </div>
      <div className="flag-bar" style={{ margin: `${6 * size}px auto`, width: '86%', animationDelay: `${delay + 0.6}s` }} />
      <div className="logo-sub anim-up" style={{ fontSize: `calc(${size} * clamp(14px, 3.6vw, 38px))`, animationDelay: `${delay + 1}s` }}>BATTLE ROYALE</div>
    </div>
  );
}

export function BootScreen({ progress, ready, onEnter, t, err }: { progress: number; ready: boolean; onEnter: () => void; t: T; err: string }) {
  const tips = ['Antananarivo’s Rova sits on a hill — good for sniping.', 'Zebu pastures hide loot. Check every house.', 'The blue wall hurts. Stay inside the safe zone!', 'Crouch + ADS = tightest spread.', 'Night falls during long matches — bring a plan.'];
  const tip = tips[Math.floor(progress * 4.99)];
  return (
    <div className="ui pe" style={{ background: 'radial-gradient(ellipse at 50% 40%, #12201a 0%, #05080a 70%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
      <Logo size={0.9} />
      <div style={{ width: 'min(460px, 80vw)' }} className="anim-in">
        {err ? <div style={{ color: '#ff6a5a', textAlign: 'center', fontSize: 14 }}>{err}</div> : !ready ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }} className="font-display">
              <span style={{ letterSpacing: '.2em', opacity: 0.8 }}>{t('loading')} · {t('building')}</span><b style={{ color: '#ff8a1f' }}>{Math.round(progress * 100)}%</b>
            </div>
            <div style={{ height: 8, marginTop: 6, background: 'rgba(255,255,255,.1)', overflow: 'hidden', transform: 'skewX(-18deg)' }}>
              <div style={{ width: `${progress * 100}%`, height: '100%', background: 'linear-gradient(90deg,#0a7a3a,#2fd36b,#ff8a1f)', transition: 'width .2s' }} />
            </div>
            <div style={{ marginTop: 14, textAlign: 'center', fontSize: 13, opacity: 0.65 }}>💡 {tip}</div>
          </>
        ) : (
          <button className="btn-mil primary pulse" style={{ textAlign: 'center', fontSize: 18, padding: '16px 0', animation: 'pulse 1.4s infinite' }} onClick={onEnter}>{t('tapStart')}</button>
        )}
      </div>
      <div style={{ position: 'absolute', bottom: 10, fontSize: 11, opacity: 0.4 }}>{t('credits')}</div>
    </div>
  );
}

export function IntroOverlay({ hud, t, onSkip }: { hud: Hud; t: T; onSkip: () => void }) {
  const it = hud.introT;
  const caps = ['Hauts-Plateaux · Highlands', 'Antananarivo · Rova', 'Rizières · Rice terraces', 'Forêt tropicale · Rainforest', 'Baobabs · Morondava'];
  const ci = Math.min(caps.length - 1, Math.max(0, Math.floor((it - 5) / 3.6)));
  return (
    <div className="ui pe" onPointerDown={() => { if (it > 1) onSkip(); }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '9vh', background: '#000' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '9vh', background: '#000' }} />
      <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: Math.max(0, 1 - it / 1.6), pointerEvents: 'none' }} />
      {it < 8 && <div style={{ position: 'absolute', left: 0, right: 0, top: '20%', opacity: it > 6.5 ? Math.max(0, 8 - it) / 1.5 : 1 }}><Logo size={1} delay={0.8} /></div>}
      {it >= 8 && it < 24 && (
        <>
          <div key={ci} className="anim-up font-display hud-text" style={{ position: 'absolute', left: '8vw', bottom: '16vh', fontSize: 'clamp(16px,3vw,30px)', fontWeight: 800, letterSpacing: '.2em' }}>
            <span style={{ color: '#ff8a1f' }}>▌</span> {caps[ci]}
          </div>
          <div style={{ position: 'absolute', right: '4vw', top: '12vh', opacity: 0.8 }}><Logo size={0.32} delay={0} /></div>
        </>
      )}
      {it >= 24 && (
        <div className="anim-slide" style={{ position: 'absolute', right: '7vw', bottom: '17vh', textAlign: 'right' }}>
          <div className="font-display" style={{ fontSize: 12, letterSpacing: '.3em', color: '#2fd36b' }}>{t('mission').toUpperCase()} · {t('play').toUpperCase()}</div>
          <div className="font-display" style={{ fontSize: 'clamp(22px,5vw,46px)', fontWeight: 900, color: '#fff' }}>{t('charName')}</div>
          <div style={{ fontSize: 'clamp(12px,2vw,18px)', letterSpacing: '.15em', color: '#ff8a1f' }}>{t('charRole')}</div>
        </div>
      )}
      <button className="btn-small" style={{ position: 'absolute', right: 18, bottom: '11vh' }} onClick={onSkip}>{t('skip')} ▸▸</button>
    </div>
  );
}

export function MainMenu({ t, onPlay, onSettings, onHow, onFullscreen }: { t: T; onPlay: (m: Mode) => void; onSettings: () => void; onHow: () => void; onFullscreen: () => void }) {
  const items: [Mode, string, string, boolean][] = [
    ['br', 'solo', 'soloD', true], ['training', 'training', 'trainingD', false], ['survival', 'survival', 'survivalD', false], ['target', 'target', 'targetD', false],
  ];
  return (
    <div className="ui pe" style={{ background: 'linear-gradient(90deg, rgba(3,6,5,.92) 0%, rgba(3,6,5,.55) 38%, transparent 62%)' }}>
      <div style={{ position: 'absolute', left: 'max(3vw, 18px)', top: '4vh', width: 'min(440px, 52vw)', bottom: '3vh', display: 'flex', flexDirection: 'column', overflow: 'auto' }}>
        <div className="anim-in" style={{ marginBottom: 14, textAlign: 'left' }}>
          <div className="logo-main" style={{ fontSize: 'clamp(24px, 5.6vh + 1vw, 54px)', lineHeight: 1.05, textAlign: 'left' }}>MADAGASCAR</div>
          <div className="flag-bar" style={{ width: '100%', margin: '6px 0' }} />
          <div className="logo-sub" style={{ fontSize: 'clamp(13px, 2.6vh + .6vw, 26px)', textAlign: 'left' }}>BATTLE ROYALE <span style={{ color: '#fff', WebkitTextFillColor: '#fff', letterSpacing: '.1em' }}>3D</span></div>
          <div style={{ fontSize: 12, letterSpacing: '.3em', opacity: 0.6, marginTop: 4 }}>{t('tagline').toUpperCase()}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.map(([m, k, d, primary], i) => (
            <button key={m} className={`btn-mil ${primary ? 'primary' : ''} anim-slide`} style={{ animationDelay: `${0.1 + i * 0.08}s` }} onClick={() => onPlay(m)}>
              {t(k)}<small>{t(d)}</small>
            </button>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <button className="btn-mil anim-slide" style={{ animationDelay: '.45s', padding: '10px 18px' }} onClick={onSettings}>⚙ {t('settings')}</button>
            <button className="btn-mil anim-slide" style={{ animationDelay: '.5s', padding: '10px 18px' }} onClick={onHow}>? {t('howto')}</button>
            <button className="btn-mil anim-slide" style={{ animationDelay: '.55s', padding: '10px 18px', width: 'auto' }} onClick={onFullscreen}>⛶</button>
          </div>
        </div>
      </div>
      <div className="anim-slide hud-text" style={{ position: 'absolute', right: '3vw', bottom: '5vh', textAlign: 'right', animationDelay: '.6s' }}>
        <div className="font-display" style={{ fontSize: 11, letterSpacing: '.3em', color: '#2fd36b' }}>● ONLINE · OFFLINE READY</div>
        <div className="font-display" style={{ fontSize: 'clamp(18px,3vw,30px)', fontWeight: 900 }}>{t('charName')}</div>
        <div style={{ fontSize: 14, letterSpacing: '.15em', color: '#ff8a1f' }}>{t('charRole')}</div>
      </div>
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,.07)' }}>
    <span className="font-display" style={{ fontSize: 12, letterSpacing: '.1em', opacity: 0.85 }}>{label}</span>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', minWidth: 140 }}>{children}</div>
  </div>
);

export function SettingsPanel({ s, onChange, onClose, t }: { s: Settings; onChange: (s: Settings) => void; onClose: () => void; t: T }) {
  const set = (p: Partial<Settings>) => onChange({ ...s, ...p });
  const langs: [Lang, string][] = [['mg', 'Malagasy'], ['fr', 'Français'], ['en', 'English']];
  const qs: Quality[] = ['low', 'medium', 'high', 'ultra'];
  const fps = [30, 45, 60, 0];
  return (
    <div className="ui pe anim-in" style={{ background: 'rgba(0,0,0,.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 10 }}>
      <div className="glass" style={{ width: 'min(560px, 96vw)', maxHeight: '94vh', overflow: 'auto', padding: '16px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="font-display" style={{ fontSize: 18, fontWeight: 800, letterSpacing: '.2em' }}>⚙ {t('settings')}</div>
          <button className="btn-small" onClick={onClose}>{t('back')}</button>
        </div>
        <Row label={t('language')}>{langs.map(([k, n]) => <button key={k} className={`chip ${s.lang === k ? 'on' : ''}`} onClick={() => set({ lang: k })}>{n}</button>)}</Row>
        <Row label={t('graphics')}>{qs.map((q) => <button key={q} className={`chip ${s.quality === q ? 'on' : ''}`} onClick={() => set({ quality: q, autoQuality: false })}>{t(q)}</button>)}</Row>
        <Row label={t('fpsLimit')}>{fps.map((f) => <button key={f} className={`chip ${s.fps === f ? 'on' : ''}`} onClick={() => set({ fps: f })}>{f || t('unlimited')}</button>)}</Row>
        <Row label={t('adaptive')}><button className={`chip ${s.adaptive ? 'on' : ''}`} onClick={() => set({ adaptive: !s.adaptive })}>{s.adaptive ? 'ON' : 'OFF'}</button></Row>
        <Row label={t('autoQuality')}><button className={`chip ${s.autoQuality ? 'on' : ''}`} onClick={() => set({ autoQuality: !s.autoQuality })}>{s.autoQuality ? 'ON' : 'OFF'}</button></Row>
        <Row label={t('dayCycle')}><button className={`chip ${s.dayCycle ? 'on' : ''}`} onClick={() => set({ dayCycle: !s.dayCycle })}>{s.dayCycle ? 'ON' : 'OFF'}</button></Row>
        <Row label={`${t('sens')} ${s.sens.toFixed(1)}`}><input type="range" min={0.3} max={3} step={0.1} value={s.sens} onChange={(e) => set({ sens: +e.target.value })} /></Row>
        <Row label={`${t('fov')} ${s.fov}°`}><input type="range" min={60} max={100} step={1} value={s.fov} onChange={(e) => set({ fov: +e.target.value })} /></Row>
        <Row label={t('music')}><input type="range" min={0} max={1} step={0.05} value={s.music} onChange={(e) => set({ music: +e.target.value })} /></Row>
        <Row label={t('sfx')}><input type="range" min={0} max={1} step={0.05} value={s.sfx} onChange={(e) => set({ sfx: +e.target.value })} /></Row>
        <div style={{ fontSize: 11, opacity: 0.55, marginTop: 10 }}>Ultra + Auto = beaux graphismes qui restent fluides : la résolution baisse d'abord, puis ombres/herbe/vue si besoin, pour tenir 30 FPS. Choisir un niveau manuellement désactive Auto.</div>
      </div>
    </div>
  );
}

export function HowTo({ t, onClose }: { t: T; onClose: () => void }) {
  return (
    <div className="ui pe anim-in" style={{ background: 'rgba(0,0,0,.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 10 }}>
      <div className="glass" style={{ width: 'min(620px, 96vw)', maxHeight: '92vh', overflow: 'auto', padding: 22 }}>
        <div className="font-display" style={{ fontSize: 18, fontWeight: 800, letterSpacing: '.2em', marginBottom: 12 }}>{t('howto')}</div>
        <div style={{ display: 'grid', gap: 10, fontSize: 15, lineHeight: 1.35 }}>
          <div>🖥 <b>{t('ctrlMove')}</b></div><div>🖱 {t('ctrlLook')}</div><div>🔫 {t('ctrlFire')}</div><div>⌨ {t('ctrlMisc')}</div>
          <div>📱 {t('ctrlTouch')}</div>
          <div style={{ opacity: 0.75 }}>🔵 {t('soloD')} · {t('zoneSafe')}</div>
        </div>
        <button className="btn-small" style={{ marginTop: 18 }} onClick={onClose}>{t('back')}</button>
      </div>
    </div>
  );
}

export function PauseMenu({ t, onResume, onSettings, onQuit }: { t: T; onResume: () => void; onSettings: () => void; onQuit: () => void }) {
  return (
    <div className="ui pe anim-in" style={{ background: 'rgba(0,0,0,.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 'min(360px, 86vw)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="font-display" style={{ fontSize: 28, fontWeight: 900, letterSpacing: '.3em', textAlign: 'center', marginBottom: 8 }}>{t('paused')}</div>
        <button className="btn-mil primary" onClick={onResume}>{t('resume')}</button>
        <button className="btn-mil" onClick={onSettings}>{t('settings')}</button>
        <button className="btn-mil" onClick={onQuit}>{t('quit')}</button>
      </div>
    </div>
  );
}

export const makeT = (lang: Lang): T => (k) => tr(lang, k);
export { useState };
