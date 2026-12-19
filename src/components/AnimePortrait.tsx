import { useEffect, useRef } from 'react';
import {
  AnimeCharSpec,
  charBlink,
  drawAnimeChar,
  DrawCharOptions,
  HEAD_CY,
} from '../anime/animeKit';

interface AnimePortraitProps {
  spec: AnimeCharSpec;
  size?: number;
  width?: number;
  height?: number;
  mode?: 'bust' | 'full';
  bg?: string;
  options?: DrawCharOptions;
  className?: string;
  animate?: boolean;
  label?: string;
}

export function AnimePortrait({
  spec,
  size,
  width,
  height,
  mode = 'bust',
  bg = '#EFE8D8',
  options,
  className = '',
  animate = false,
  label,
}: AnimePortraitProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const w = width ?? size ?? 64;
  const h = height ?? size ?? 64;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));

    let rafId = 0;

    const draw = (timeSec: number) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Soft warm classroom backdrop inside portrait box
      if (bg && bg !== 'transparent') {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, bg);
        grad.addColorStop(1, '#DED5C1');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.clearRect(0, 0, w, h);
      }

      const opts: DrawCharOptions = {
        ...options,
      };
      if (animate && charBlink(timeSec, spec.id) && opts.eyes !== 'stressed_shut') {
        opts.eyes = 'closed';
      }
      if (animate) {
        opts.bob = (opts.bob ?? 0) + Math.sin(timeSec * 2.1 + spec.id.length) * 1.6;
      }

      if (mode === 'bust') {
        // Center crown + shoulders cleanly inside square/portrait frame
        // HEAD_CY = -427, crown ~ -545, shoulders ~ -300
        const scale = Math.min(w / 215, h / 250) * 1.02;
        const targetY = h * 0.44 - HEAD_CY * scale + 2 * scale;
        drawAnimeChar(ctx, w / 2, targetY, scale, spec, {
          ...opts,
          arms: ['down', 'down'],
          props: ['none', 'none'],
          hideLegs: true,
        });
      } else {
        const scale = Math.min(w / 260, h / 565) * 0.96;
        drawAnimeChar(ctx, w / 2, h * 0.96, scale, spec, opts);
      }

      ctx.restore();
    };

    if (!animate) {
      draw(0);
      return;
    }

    const start = performance.now();
    const tick = (now: number) => {
      draw((now - start) / 1000);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [spec, w, h, mode, bg, options, animate]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label ?? spec.name}
      style={{ width: w, height: h }}
      className={`block shrink-0 ${className}`}
    />
  );
}
