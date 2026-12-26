import React, {useEffect, useRef} from 'react';
import type {PageEffect, PageFx2} from '../types/book';

interface EffectsCanvasProps {
  pageIndex: number;
  effects: PageEffect[];
  fx2: PageFx2[];
  active: boolean;
  imageRef: React.RefObject<HTMLImageElement | null>;
}

interface ContentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Particle {
  kind: 'snow' | 'sparkle' | 'star' | 'dust' | 'bubble' | 'shoot';
  nx: number;
  ny: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
  rot: number;
  color: string;
  opacity: number;
  progress: number;
  delay: number;
  size: number;
  cx: number;
  cy: number;
  zr: number;
  dx: number;
  dy: number;
  len: number;
}

const SPARKLE_COLORS = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb', '#ffffff'];
const BUBBLE_COLORS = ['#bfe8ff', '#ffffff', '#ffe9a8', '#c8ffe4'];

function clampNumber(value: unknown, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(parsed)) return min;
  return Math.min(max, Math.max(min, parsed));
}

function hexToRgba(hex: string | undefined, alpha: number): string {
  try {
    let value = String(hex || '').replace('#', '').trim();
    if (value.length === 3) {
      value = value
        .split('')
        .map((c) => c + c)
        .join('');
    }
    const num = parseInt(value, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  } catch {
    return `rgba(255, 255, 255, ${alpha})`;
  }
}

function getImageContentRect(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | null
): ContentRect {
  const fullWidth = canvas.clientWidth || 0;
  const fullHeight = canvas.clientHeight || 0;
  const fallback: ContentRect = {left: 0, top: 0, width: fullWidth, height: fullHeight};

  if (!img || !fullWidth || !fullHeight || !img.naturalWidth || !img.naturalHeight) {
    return fallback;
  }

  const canvasRect = canvas.getBoundingClientRect();
  const imgRect = img.getBoundingClientRect();
  if (!imgRect.width || !imgRect.height) return fallback;

  const boxRatio = imgRect.width / imgRect.height;
  const naturalRatio = img.naturalWidth / img.naturalHeight;

  let width: number;
  let height: number;
  let left: number;
  let top: number;

  if (naturalRatio > boxRatio) {
    width = imgRect.width;
    height = imgRect.width / naturalRatio;
    left = 0;
    top = (imgRect.height - height) / 2;
  } else {
    height = imgRect.height;
    width = imgRect.height * naturalRatio;
    left = (imgRect.width - width) / 2;
    top = 0;
  }

  return {
    left: imgRect.left - canvasRect.left + left,
    top: imgRect.top - canvasRect.top + top,
    width,
    height,
  };
}

function randomShootPath(p: Particle) {
  const angle = Math.random() * Math.PI * 2;
  const radius = Math.sqrt(Math.random()) * p.zr;
  p.nx = clampNumber(p.cx + Math.cos(angle) * radius, -0.1, 1.1);
  p.ny = clampNumber(p.cy + Math.sin(angle) * radius, -0.1, 1.1);
  p.dx = (Math.random() < 0.5 ? -1 : 1) * (0.12 + Math.random() * 0.25);
  p.dy = 0.08 + Math.random() * 0.22;
  p.len = 0.1 + Math.random() * 0.18;
}

function buildParticles(
  effects: PageEffect[],
  fx2: PageFx2[],
  rect: ContentRect
): Particle[] {
  const particles: Particle[] = [];
  if (!rect.width || !rect.height) return particles;

  const areaFactor = clampNumber((rect.width * rect.height) / (800 * 600), 0.35, 2.4);

  for (const effect of effects) {
    if (!effect || effect.enabled === false) continue;

    if (effect.type === 'snow') {
      const density = clampNumber(effect.density ?? 0.6, 0, 1);
      const speed = clampNumber(effect.speed ?? 1, 0.2, 3);
      const size = clampNumber(effect.size ?? 1.2, 0.2, 3);
      const opacity = clampNumber(effect.opacity ?? 0.85, 0.1, 1);
      const count = Math.round(density * 130 * areaFactor);

      for (let i = 0; i < count; i++) {
        particles.push({
          kind: 'snow',
          nx: Math.random(),
          ny: Math.random(),
          r: (1 + Math.random() * 2.2) * size,
          speed,
          drift: 0.4 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          rot: 0,
          color: '#ffffff',
          opacity,
          progress: 0,
          delay: 0,
          size: 0,
          cx: 0,
          cy: 0,
          zr: 0,
          dx: 0,
          dy: 0,
          len: 0,
        });
      }
    }

    if (effect.type === 'sparkles') {
      const baseCount = Math.round(clampNumber(effect.count ?? 40, 4, 120));
      const count = Math.round(baseCount * clampNumber(areaFactor, 0.6, 1.6));
      const speed = clampNumber(effect.speed ?? 1, 0.2, 3);
      const size = clampNumber(effect.size ?? 1.5, 0.2, 3);
      const opacity = clampNumber(effect.opacity ?? 0.9, 0.1, 1);

      for (let i = 0; i < count; i++) {
        particles.push({
          kind: 'sparkle',
          nx: Math.random(),
          ny: Math.random(),
          r: (0.8 + Math.random() * 2.4) * size,
          speed,
          drift: 0,
          phase: Math.random() * Math.PI * 2,
          rot: 0,
          color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
          opacity,
          progress: 0,
          delay: 0,
          size: 0,
          cx: 0,
          cy: 0,
          zr: 0,
          dx: 0,
          dy: 0,
          len: 0,
        });
      }
    }
  }

  for (const effect of fx2) {
    if (!effect || effect.enabled === false) continue;

    if (effect.type === 'stars') {
      const count = Math.round(
        clampNumber(effect.count ?? 40, 4, 220) * clampNumber(areaFactor, 0.6, 2.0)
      );
      const speed = clampNumber(effect.speed ?? 0.8, 0.2, 3);
      const size = clampNumber(effect.size ?? 1.8, 0.2, 4);
      const opacity = clampNumber(effect.opacity ?? 0.95, 0.1, 1);
      const color = effect.color || '#fff7d6';

      for (let i = 0; i < count; i++) {
        particles.push({
          kind: 'star',
          nx: Math.random(),
          ny: Math.random(),
          r: (1.6 + Math.random() * 3.8) * size,
          speed,
          drift: 0,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          color,
          opacity,
          progress: 0,
          delay: 0,
          size: 0,
          cx: 0,
          cy: 0,
          zr: 0,
          dx: 0,
          dy: 0,
          len: 0,
        });
      }
    }

    if (effect.type === 'dust') {
      const density = clampNumber(effect.density ?? 0.5, 0, 1);
      const speed = clampNumber(effect.speed ?? 0.8, 0.2, 3);
      const size = clampNumber(effect.size ?? 1.4, 0.2, 4);
      const opacity = clampNumber(effect.opacity ?? 0.85, 0.1, 1);
      const color = effect.color || '#ffd740';
      const count = Math.round(density * 200 * areaFactor);

      for (let i = 0; i < count; i++) {
        particles.push({
          kind: 'dust',
          nx: Math.random(),
          ny: Math.random(),
          r: (0.9 + Math.random() * 2.6) * size,
          speed,
          drift: 0.3 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          rot: 0,
          color,
          opacity,
          progress: 0,
          delay: 0,
          size: 0,
          cx: 0,
          cy: 0,
          zr: 0,
          dx: 0,
          dy: 0,
          len: 0,
        });
      }
    }

    if (effect.type === 'bubbles') {
      const density = clampNumber(effect.density ?? 0.5, 0, 1);
      const speed = clampNumber(effect.speed ?? 0.9, 0.2, 3);
      const size = clampNumber(effect.size ?? 1.4, 0.2, 4);
      const opacity = clampNumber(effect.opacity ?? 0.75, 0.1, 1);
      const count = Math.round(density * 120 * areaFactor);

      for (let i = 0; i < count; i++) {
        particles.push({
          kind: 'bubble',
          nx: Math.random(),
          ny: Math.random(),
          r: (2.2 + Math.random() * 6) * size,
          speed,
          drift: 0,
          phase: Math.random() * Math.PI * 2,
          rot: 0,
          color: BUBBLE_COLORS[i % BUBBLE_COLORS.length],
          opacity,
          progress: 0,
          delay: 0,
          size: 0,
          cx: 0,
          cy: 0,
          zr: 0,
          dx: 0,
          dy: 0,
          len: 0,
        });
      }
    }

    if (effect.type === 'shooting') {
      const frequency = clampNumber(effect.frequency ?? 1, 0.1, 5);
      const speed = clampNumber(effect.speed ?? 1, 0.2, 3);
      const size = clampNumber(effect.size ?? 1.8, 0.2, 3);
      const opacity = clampNumber(effect.opacity ?? 0.95, 0.1, 1);
      const color = effect.color || '#fff7d6';
      const count = Math.max(1, Math.round(frequency * 2 * clampNumber(areaFactor, 0.5, 1.8)));

      for (let i = 0; i < count; i++) {
        const p: Particle = {
          kind: 'shoot',
          nx: 0,
          ny: 0,
          r: 0,
          speed: (0.55 + Math.random() * 0.75) * speed,
          drift: 0,
          phase: 0,
          rot: 0,
          color,
          opacity,
          progress: 0,
          delay: Math.max(0.15, 2.2 / frequency),
          size,
          cx: clampNumber(effect.x ?? 50, 0, 100) / 100,
          cy: clampNumber(effect.y ?? 15, 0, 100) / 100,
          zr: clampNumber(effect.zone ?? 20, 1, 100) / 100,
          dx: 0,
          dy: 0,
          len: 0.15,
        };
        randomShootPath(p);
        p.progress = -Math.random() * p.delay;
        particles.push(p);
      }
    }
  }

  return particles.slice(0, 750);
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
  rotation: number
) {
  if (radius <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const outerAngle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    const innerAngle = outerAngle + Math.PI / 5;
    ctx.lineTo(Math.cos(outerAngle) * radius, Math.sin(outerAngle) * radius);
    ctx.lineTo(Math.cos(innerAngle) * radius * 0.45, Math.sin(innerAngle) * radius * 0.45);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHalo(
  ctx: CanvasRenderingContext2D,
  effect: PageEffect,
  time: number,
  rect: ContentRect
) {
  const x = rect.left + (clampNumber(effect.x ?? 50, 0, 100) / 100) * rect.width;
  const y = rect.top + (clampNumber(effect.y ?? 50, 0, 100) / 100) * rect.height;
  let radius =
    (clampNumber(effect.radius ?? 20, 1, 100) / 100) * Math.min(rect.width, rect.height);
  let opacity = clampNumber(effect.opacity ?? 0.55, 0.05, 1);

  if (radius <= 0) return;

  const speed = clampNumber(effect.speed ?? 1, 0.1, 5);
  if (effect.pulse) {
    const osc = (Math.sin(time * speed * 2) + 1) / 2;
    radius *= 0.88 + osc * 0.24;
    opacity *= 0.7 + osc * 0.4;
  }

  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, hexToRgba(effect.color || '#ffffff', opacity));
  grad.addColorStop(1, hexToRgba(effect.color || '#ffffff', 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawCandle(
  ctx: CanvasRenderingContext2D,
  effect: PageFx2,
  time: number,
  rect: ContentRect,
  scale: number
) {
  const x = rect.left + (clampNumber(effect.x ?? 50, 0, 100) / 100) * rect.width;
  const y = rect.top + (clampNumber(effect.y ?? 50, 0, 100) / 100) * rect.height;
  const baseRadius =
    (clampNumber(effect.size ?? 24, 1, 120) / 100) * Math.min(rect.width, rect.height);
  const intensity = clampNumber(effect.intensity ?? effect.opacity ?? 0.2, 0.05, 1);
  const speed = clampNumber(effect.speed ?? 0.6, 0.2, 3);
  if (baseRadius <= 0) return;

  const flicker =
    0.82 +
    0.14 * Math.sin(time * speed * 8) +
    0.08 * Math.sin(time * speed * 19) +
    0.05 * Math.sin(time * speed * 31);

  const radius = Math.max(1, baseRadius * flicker);
  const alpha = intensity * clampNumber(flicker, 0.55, 1.15);

  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, hexToRgba('#ffdf8e', alpha));
  grad.addColorStop(0.35, hexToRgba('#ffb347', alpha * 0.65));
  grad.addColorStop(1, hexToRgba('#ffb347', 0));

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  const flameH = Math.max(3, baseRadius * 0.22 * scale);
  const flameW = flameH * 0.55;

  ctx.globalAlpha = Math.min(1, alpha * 1.2);
  ctx.fillStyle = '#ff9f1c';
  ctx.beginPath();
  ctx.ellipse(x, y, flameW, flameH, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  ctx.ellipse(x, y - flameH * 0.15, flameW * 0.55, flameH * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
}

export const EffectsCanvas: React.FC<EffectsCanvasProps> = ({
  pageIndex,
  effects,
  fx2,
  active,
  imageRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const activeEffects = (effects || []).filter((e) => e && e.enabled !== false);
    const activeFx2 = (fx2 || []).filter((e) => e && e.enabled !== false);

    if (!active || prefersReduced || (!activeEffects.length && !activeFx2.length)) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let rafId = 0;
    let lastTime = 0;
    let cachedKey = '';
    let particles: Particle[] = [];

    const draw = (timestamp: number) => {
      rafId = requestAnimationFrame(draw);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth || 0;
      const ch = canvas.clientHeight || 0;
      const tw = Math.round(cw * dpr);
      const th = Math.round(ch * dpr);

      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const rect = getImageContentRect(canvas, imageRef.current);
      if (!rect.width || !rect.height) return;

      const key = `${pageIndex}|${Math.round(rect.width)}x${Math.round(rect.height)}`;
      if (key !== cachedKey) {
        cachedKey = key;
        particles = buildParticles(activeEffects, activeFx2, rect);
      }

      const dt = lastTime ? Math.min((timestamp - lastTime) / 1000, 0.05) : 0.016;
      lastTime = timestamp;
      const time = timestamp / 1000;
      const scale = clampNumber(Math.min(rect.width, rect.height) / 600, 0.5, 2.5);

      const marginY = 24 / rect.height;
      const marginX = 24 / rect.width;

      // Additive lights: halos, candles, sparkles, stars, dust, bubbles, shooting stars
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (const eff of activeEffects) {
        if (eff.type === 'halo') drawHalo(ctx, eff, time, rect);
      }

      for (const eff of activeFx2) {
        if (eff.type === 'candle') drawCandle(ctx, eff, time, rect, scale);
      }

      for (const p of particles) {
        if (p.kind === 'sparkle') {
          const twinkle = (Math.sin(time * 2 * p.speed + p.phase) + 1) / 2;
          const alpha = p.opacity * (0.25 + twinkle * 0.75);
          p.ny -= ((4 + p.r * 2 * scale) * p.speed * dt) / rect.height;
          p.nx += (Math.sin(time * p.speed + p.phase) * 4 * dt) / rect.width;
          if (p.ny < -marginY) {
            p.ny = 1 + marginY;
            p.nx = Math.random();
          }
          if (p.nx < -marginX) p.nx = 1 + marginX;
          if (p.nx > 1 + marginX) p.nx = -marginX;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(
            rect.left + p.nx * rect.width,
            rect.top + p.ny * rect.height,
            Math.max(0.3, p.r * scale),
            0,
            Math.PI * 2
          );
          ctx.fill();
        } else if (p.kind === 'star') {
          const twinkle = (Math.sin(time * 2 * p.speed + p.phase) + 1) / 2;
          drawStarShape(
            ctx,
            rect.left + p.nx * rect.width,
            rect.top + p.ny * rect.height,
            Math.max(0.6, p.r * scale * 0.7),
            p.color,
            p.opacity * (0.3 + twinkle * 0.7),
            p.rot + time * 0.15 * p.speed
          );
        } else if (p.kind === 'dust') {
          const twinkle = (Math.sin(time * 3 * p.speed + p.phase) + 1) / 2;
          p.ny += ((12 + p.r * 9 * scale) * p.speed * dt) / rect.height;
          p.nx += (Math.sin(time * p.drift + p.phase) * 12 * dt) / rect.width;
          if (p.ny > 1 + marginY) {
            p.ny = -marginY;
            p.nx = Math.random();
          }
          if (p.nx < -marginX) p.nx = 1 + marginX;
          if (p.nx > 1 + marginX) p.nx = -marginX;
          ctx.globalAlpha = p.opacity * (0.4 + twinkle * 0.6);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(
            rect.left + p.nx * rect.width,
            rect.top + p.ny * rect.height,
            Math.max(0.4, p.r * scale * 0.7),
            0,
            Math.PI * 2
          );
          ctx.fill();
        } else if (p.kind === 'bubble') {
          const alpha = p.opacity * (0.5 + 0.5 * Math.sin(time * 1.7 * p.speed + p.phase));
          p.ny -= ((6 + p.r * 2.2 * scale) * p.speed * dt) / rect.height;
          p.nx += (Math.sin(time * 0.9 * p.speed + p.phase) * 10 * dt) / rect.width;
          if (p.ny < -marginY) {
            p.ny = 1 + marginY;
            p.nx = Math.random();
          }
          if (p.nx < -marginX) p.nx = 1 + marginX;
          if (p.nx > 1 + marginX) p.nx = -marginX;
          const bx = rect.left + p.nx * rect.width;
          const by = rect.top + p.ny * rect.height;
          const br = Math.max(1, p.r * scale * 0.85);
          const grad = ctx.createRadialGradient(bx, by, br * 0.15, bx, by, br);
          grad.addColorStop(0, hexToRgba(p.color, alpha * 0.28));
          grad.addColorStop(0.72, hexToRgba(p.color, alpha * 0.14));
          grad.addColorStop(1, hexToRgba(p.color, 0));
          ctx.globalAlpha = 1;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = alpha * 0.4;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.5, scale * 0.5);
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'shoot') {
          p.progress += dt * p.speed;
          if (p.progress > 1 + p.delay) {
            randomShootPath(p);
            p.progress = -Math.random() * p.delay;
          }
          if (p.progress < 0 || p.progress > 1) continue;
          const hx = rect.left + (p.nx + p.dx * p.progress) * rect.width;
          const hy = rect.top + (p.ny + p.dy * p.progress) * rect.height;
          const tp = Math.max(0, p.progress - p.len);
          const tx = rect.left + (p.nx + p.dx * tp) * rect.width;
          const ty = rect.top + (p.ny + p.dy * tp) * rect.height;
          let fade = 1;
          if (p.progress < 0.12) fade = p.progress / 0.12;
          else if (p.progress > 0.82) fade = Math.max(0, (1 - p.progress) / 0.18);
          const alpha = p.opacity * fade;
          const grad = ctx.createLinearGradient(tx, ty, hx, hy);
          grad.addColorStop(0, hexToRgba(p.color, 0));
          grad.addColorStop(1, hexToRgba(p.color, alpha));
          ctx.globalAlpha = 1;
          ctx.strokeStyle = grad;
          ctx.lineWidth = Math.max(0.6, p.size * scale * 1.4);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(hx, hy, Math.max(0.8, p.size * scale * 1.3), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();

      // Normal blend snow
      for (const p of particles) {
        if (p.kind !== 'snow') continue;
        p.ny += ((28 + p.r * 18 * scale) * p.speed * dt) / rect.height;
        p.nx += (Math.sin(time * p.drift + p.phase) * 14 * dt) / rect.width;
        if (p.ny > 1 + marginY) {
          p.ny = -marginY;
          p.nx = Math.random();
        }
        if (p.nx < -marginX) p.nx = 1 + marginX;
        if (p.nx > 1 + marginX) p.nx = -marginX;
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(
          rect.left + p.nx * rect.width,
          rect.top + p.ny * rect.height,
          Math.max(0.4, p.r * scale),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [pageIndex, effects, fx2, active, imageRef]);

  return (
    <div className="pointer-events-none absolute inset-0 z-[26]">
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
};
