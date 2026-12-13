import { useEffect, useRef } from "react";
import type { Game } from "../game/Game";
import { TOWNS, POIS } from "../game/world";

interface Props {
  game: Game;
  size: number;
  big?: boolean;
}

export function Minimap({ game, size, big = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext("2d")!;
    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 50) return;
      last = t;
      const p = game.player;
      const map = game.world.minimap;
      if (!p || !map) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const S = size;
      ctx.save();
      if (!big) {
        ctx.beginPath();
        ctx.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
        ctx.clip();
      }
      const mode = p.mode;
      const R = big ? 520 : mode === "plane" || mode === "fall" ? 300 : mode === "chute" ? 200 : mode === "car" ? 170 : 125;
      const s = big ? S / 1000 : S / 2 / R;
      const cx = big ? 0 : p.pos.x;
      const cz = big ? 0 : p.pos.z;
      ctx.fillStyle = "#0b3b52";
      ctx.fillRect(0, 0, S, S);
      ctx.translate(S / 2, S / 2);
      if (!big) ctx.rotate(game.camYaw - Math.PI);
      ctx.scale(s, s);
      ctx.translate(-cx, -cz);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(map, -500, -500, 1000, 1000);
      // zone
      const z = game.zone;
      if (z.active || game.phase !== "menu") {
        ctx.beginPath();
        ctx.rect(-2000, -2000, 4000, 4000);
        ctx.arc(z.cx, z.cz, z.r, 0, Math.PI * 2, true);
        ctx.fillStyle = "rgba(70,110,255,0.28)";
        ctx.fill("evenodd");
        ctx.lineWidth = 2 / s;
        ctx.strokeStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(z.cx, z.cz, z.r, 0, Math.PI * 2);
        ctx.stroke();
        if (z.active && z.toR < z.r - 1) {
          ctx.setLineDash([6 / s, 6 / s]);
          ctx.strokeStyle = "rgba(255,255,255,0.8)";
          ctx.beginPath();
          ctx.arc(z.toCx, z.toCz, z.toR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      // vehicles
      ctx.fillStyle = "#ffd24a";
      for (const v of game.vehicles) {
        ctx.fillRect(v.pos.x - 3 / s * 1.2, v.pos.z - 3 / s * 1.2, 6 / s * 1.2, 6 / s * 1.2);
      }
      if (big) {
        ctx.font = `${12 / s}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "rgba(0,0,0,0.8)";
        ctx.lineWidth = 3 / s;
        for (const t of TOWNS) {
          ctx.strokeText(t.name, t.x, t.z - 8 / s);
          ctx.fillText(t.name, t.x, t.z - 8 / s);
        }
        ctx.font = `italic ${11 / s}px sans-serif`;
        for (const t of POIS) {
          ctx.strokeText(t.name, t.x, t.z);
          ctx.fillText(t.name, t.x, t.z);
        }
      }
      // plane
      if (game.planeActive) {
        ctx.save();
        ctx.translate(game.planePos.x, game.planePos.z);
        ctx.rotate(-game.planeYaw + Math.PI);
        ctx.fillStyle = "#fff";
        const k = 1 / s;
        ctx.beginPath();
        ctx.moveTo(0, -9 * k);
        ctx.lineTo(7 * k, 6 * k);
        ctx.lineTo(0, 3 * k);
        ctx.lineTo(-7 * k, 6 * k);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        // flight line
        ctx.strokeStyle = "rgba(255,255,255,0.5)";
        ctx.setLineDash([8 / s, 8 / s]);
        ctx.lineWidth = 1.5 / s;
        ctx.beginPath();
        const dx = Math.sin(game.planeYaw) * 600;
        const dz = Math.cos(game.planeYaw) * 600;
        ctx.moveTo(game.planeStart.x - dx, game.planeStart.z - dz);
        ctx.lineTo(game.planeStart.x + dx * 2, game.planeStart.z + dz * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
      // player marker
      ctx.save();
      ctx.translate(S / 2, S / 2);
      if (big) {
        ctx.translate((p.pos.x * S) / 1000, (p.pos.z * S) / 1000);
        ctx.rotate(Math.PI - game.camYaw);
      }
      ctx.fillStyle = "#34e36b";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      if (!big) {
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(S / 2, S / 2, S / 2 - 1.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        const phi = game.camYaw - Math.PI;
        ctx.fillText("N", S / 2 + Math.sin(phi) * (S / 2 - 10), S / 2 - Math.cos(phi) * (S / 2 - 10) + 3);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [game, size, big]);

  return <canvas ref={ref} style={{ width: size, height: size }} className={big ? "rounded-xl border-2 border-white/70 shadow-2xl" : "rounded-full shadow-lg"} />;
}
