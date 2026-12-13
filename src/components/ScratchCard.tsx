import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface ScratchCardProps {
  imageSrc: string;
  alt: string;
  crestSrc: string;
  text?: string;
  /** Line that fades in under the card once the portrait is revealed. */
  revealedText?: string;
}

const ease = [0.22, 1, 0.36, 1] as const;
const BRUSH = 26;
const GRID = 14; // coarse grid used to estimate how much foil is gone
const REVEAL_AT = 0.45;
const FLAKES = ['#F6E7BE', '#D9BC7C', '#B8934E', '#FFF6DC'];

interface Flake {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  color: string;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

/** Paints the champagne-gold foil with engraved crest and lettering. */
const paintFoil = (ctx: CanvasRenderingContext2D, w: number, h: number, crest: HTMLImageElement | null, text: string) => {
  const foil = ctx.createLinearGradient(0, 0, w, h);
  foil.addColorStop(0, '#B99655');
  foil.addColorStop(0.22, '#E9D3A0');
  foil.addColorStop(0.42, '#CBA968');
  foil.addColorStop(0.58, '#F4E5BF');
  foil.addColorStop(0.78, '#C9A663');
  foil.addColorStop(1, '#A98445');
  ctx.fillStyle = foil;
  ctx.fillRect(0, 0, w, h);

  // Brushed-metal grain
  for (let i = 0; i < h * 1.5; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,250,230,0.09)' : 'rgba(90,62,20,0.05)';
    ctx.fillRect(Math.random() * w - w * 0.3, Math.random() * h, w * (0.2 + Math.random() * 0.5), 0.6);
  }

  // Soft glow in the middle, darker towards the rim
  const glow = ctx.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h / 2, h * 0.55);
  glow.addColorStop(0, 'rgba(255,248,224,0.45)');
  glow.addColorStop(0.6, 'rgba(255,248,224,0)');
  glow.addColorStop(1, 'rgba(84,56,16,0.32)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Engraved double border
  [{ inset: 10, width: 1 }, { inset: 14, width: 0.5 }].forEach(({ inset, width }) => {
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2 - inset, h / 2 - inset, 0, 0, Math.PI * 2);
    ctx.lineWidth = width;
    ctx.strokeStyle = 'rgba(94,67,26,0.6)';
    ctx.stroke();
  });

  if (crest) {
    const cw = w * 0.42;
    const ch = cw * (crest.height / crest.width);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.72;
    ctx.drawImage(crest, (w - cw) / 2, h * 0.17, cw, ch);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#4A3312';
  ctx.shadowColor = 'rgba(255,248,224,0.8)';
  ctx.shadowOffsetY = 1;
  ctx.font = `${w * 0.135}px "Pinyon Script", cursive`;
  ctx.fillText(text, w / 2, h * 0.685);
  ctx.shadowColor = 'transparent';
  ctx.shadowOffsetY = 0;

  // Small ornamental divider
  const y = h * 0.775;
  ctx.strokeStyle = 'rgba(74,51,18,0.65)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(w * 0.34, y);
  ctx.lineTo(w * 0.465, y);
  ctx.moveTo(w * 0.535, y);
  ctx.lineTo(w * 0.66, y);
  ctx.moveTo(w / 2, y - 3.5);
  ctx.lineTo(w / 2 + 3.5, y);
  ctx.lineTo(w / 2, y + 3.5);
  ctx.lineTo(w / 2 - 3.5, y);
  ctx.closePath();
  ctx.stroke();
};

export const ScratchCard: React.FC<ScratchCardProps> = ({
  imageSrc,
  alt,
  crestSrc,
  text = 'Scratch to reveal',
  revealedText,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const cleared = useRef(new Set<number>());
  const flakeId = useRef(0);
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [flakes, setFlakes] = useState<Flake[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    let painted = '';

    Promise.all([
      loadImage(crestSrc),
      document.fonts.load('30px "Pinyon Script"').catch(() => []),
    ]).then(([crest]) => {
      if (cancelled) return;
      const paint = () => {
        const w = canvas.offsetWidth;
        const h = canvas.offsetHeight;
        // Mobile browsers fire resizes while scrolling; only repaint when the size really changes
        if (!w || !h || painted === `${w}x${h}`) return;
        painted = `${w}x${h}`;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.scale(dpr, dpr);
        cleared.current.clear();
        paintFoil(ctx, w, h, crest, text);
        setReady(true);
      };
      paint();
      observer = new ResizeObserver(paint);
      observer.observe(canvas);
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [crestSrc, text]);

  const addFlakes = useCallback((x: number, y: number, count: number, spread: number) => {
    const next = Array.from({ length: count }, () => ({
      id: flakeId.current++,
      x,
      y,
      dx: (Math.random() - 0.5) * spread,
      dy: spread * (0.2 + Math.random() * 0.6) * (spread > 100 && Math.random() > 0.5 ? -1 : 1),
      size: 2 + Math.random() * 3,
      color: FLAKES[Math.floor(Math.random() * FLAKES.length)],
    }));
    setFlakes((prev) => [...prev, ...next].slice(-60));
  }, []);

  const reveal = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    last.current = null;
    setRevealed(true);
    addFlakes(canvas.offsetWidth / 2, canvas.offsetHeight / 2, 36, 300);
  }, [addFlakes]);

  const scratchTo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !last.current || revealed) return;

    const rect = canvas.getBoundingClientRect();
    const w = canvas.offsetWidth;
    const h = canvas.offsetHeight;
    const x = ((e.clientX - rect.left) / rect.width) * w;
    const y = ((e.clientY - rect.top) / rect.height) * h;
    const from = last.current;

    // Soft-edged strokes, interpolated so quick swipes leave no gaps
    ctx.globalCompositeOperation = 'destination-out';
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (BRUSH / 4)));
    for (let i = 1; i <= steps; i++) {
      const px = from.x + ((x - from.x) * i) / steps;
      const py = from.y + ((y - from.y) * i) / steps;
      const brush = ctx.createRadialGradient(px, py, BRUSH * 0.55, px, py, BRUSH);
      brush.addColorStop(0, 'rgba(0,0,0,1)');
      brush.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = brush;
      ctx.fillRect(px - BRUSH, py - BRUSH, BRUSH * 2, BRUSH * 2);

      for (let c = 0; c < GRID * GRID; c++) {
        const nx = ((c % GRID) + 0.5) / GRID;
        const ny = (Math.floor(c / GRID) + 0.5) / GRID;
        const insideOval = (nx - 0.5) ** 2 + (ny - 0.5) ** 2 <= 0.25;
        if (insideOval && Math.hypot(nx * w - px, ny * h - py) < BRUSH * 0.8) cleared.current.add(c);
      }
    }
    last.current = { x, y };

    if (Math.random() > 0.5) addFlakes(x, y, 2, 60);
    if (cleared.current.size / (GRID * GRID * (Math.PI / 4)) >= REVEAL_AT) reveal();
  };

  const stop = () => {
    last.current = null;
  };

  return (
    <div className="relative w-full h-full">
      {/* Halo that blooms on reveal */}
      <motion.div
        aria-hidden
        initial={false}
        animate={revealed ? { opacity: [0, 1, 0.45], scale: [0.85, 1.2, 1.1] } : { opacity: 0, scale: 0.85 }}
        transition={{ duration: 2.2, ease }}
        className="absolute inset-[-14%] rounded-[50%] pointer-events-none"
        style={{ background: 'radial-gradient(closest-side, rgba(226,190,112,0.75) 55%, rgba(226,190,112,0) 100%)' }}
      />

      <div className="relative w-full h-full rounded-[50%] overflow-hidden isolate bg-[#D9BC7C] shadow-[inset_0_0_0_1px_rgba(168,131,63,0.6)]">
        <motion.img
          src={imageSrc}
          alt={revealed ? alt : ''}
          draggable={false}
          initial={false}
          animate={{ scale: revealed ? 1 : 1.12, opacity: ready ? 1 : 0 }}
          transition={{ scale: { duration: 2.4, ease }, opacity: { duration: 0.3 } }}
          className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
        />

        <canvas
          ref={canvasRef}
          role="button"
          tabIndex={revealed ? -1 : 0}
          aria-label={text}
          aria-hidden={revealed}
          onKeyDown={(e) => {
            if (!revealed && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              reveal();
            }
          }}
          onPointerDown={(e) => {
            if (revealed) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const rect = e.currentTarget.getBoundingClientRect();
            last.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
            setStarted(true);
            scratchTo(e);
          }}
          onPointerMove={scratchTo}
          onPointerUp={stop}
          onPointerCancel={stop}
          className={`absolute inset-0 w-full h-full touch-none select-none cursor-grab active:cursor-grabbing transition-[opacity,transform] duration-[1400ms] ease-out ${
            revealed ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100'
          }`}
        />

        {/* Light passing over the foil while it waits, and once over the portrait on reveal */}
        {ready && (!started || revealed) && (
          <motion.div
            key={revealed ? 'reveal' : 'idle'}
            aria-hidden
            initial={{ x: '-130%' }}
            animate={{ x: '130%' }}
            transition={
              revealed
                ? { duration: 1.8, ease: 'easeInOut', delay: 0.5 }
                : { duration: 2.6, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1.6 }
            }
            className="absolute inset-0 pointer-events-none"
            style={{ background: 'linear-gradient(110deg, transparent 35%, rgba(255,252,238,0.65) 50%, transparent 65%)' }}
          />
        )}

        {/* Inner vignette to seat the portrait in its frame */}
        <div className="absolute inset-0 rounded-[50%] pointer-events-none shadow-[inset_0_0_22px_rgba(70,45,12,0.35)]" />
      </div>

      {/* Gold flakes */}
      <div aria-hidden className="absolute inset-0 pointer-events-none">
        {flakes.map((f) => (
          <motion.span
            key={f.id}
            initial={{ x: f.x, y: f.y, opacity: 1, rotate: 0 }}
            animate={{ x: f.x + f.dx, y: f.y + f.dy, opacity: 0, rotate: 200 }}
            transition={{ duration: 1.3, ease: 'easeOut' }}
            onAnimationComplete={() => setFlakes((prev) => prev.filter((p) => p.id !== f.id))}
            className="absolute left-0 top-0 rounded-[1px]"
            style={{ width: f.size, height: f.size * 1.5, background: f.color, boxShadow: '0 0 5px rgba(214,184,120,0.8)' }}
          />
        ))}
      </div>

      <AnimatePresence>
        {revealed && revealedText && (
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1.4, ease, delay: 0.9 }}
            className="absolute top-full left-1/2 -translate-x-1/2 mt-5 whitespace-nowrap font-script text-[1.9rem] leading-none text-[#5E431A]"
          >
            {revealedText}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
};
