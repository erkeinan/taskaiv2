'use client';

import { useEffect, useRef } from 'react';

const COLORS = ['#f5b301', '#e0457b', '#2f9e8f', '#6d3a83', '#3a7bd5', '#ff7a45'];
const rand = (a, b) => a + Math.random() * (b - a);

// Different every time. "all" bursts from the middle to every side; "up" and "down" come from that edge.
function makePieces(effect, direction, w, h) {
  const light = effect === 'balloons' || effect === 'bubbles';
  const count = Math.round(Math.min(150, 70 + w / 12) * (effect === 'balloons' ? 0.5 : 1));
  const reach = Math.hypot(w, h);
  return Array.from({ length: count }, (_, i) => {
    let x;
    let y;
    let vx;
    let vy;
    if (direction === 'all') {
      const angle = (i / count) * Math.PI * 2 + rand(-0.25, 0.25);
      const speed = reach * rand(0.35, 1.5);
      x = w / 2 + rand(-20, 20);
      y = h * 0.45 + rand(-20, 20);
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
    } else {
      const up = direction === 'up';
      x = rand(0, w);
      y = up ? h + rand(10, 80) : -rand(10, 80);
      vx = rand(-0.2, 0.2) * w;
      vy = (up ? -1 : 1) * h * rand(0.9, 2);
    }
    return {
      x, y, vx, vy,
      delay: direction === 'all' ? rand(0, 0.12) : rand(0, 0.5),
      size: effect === 'balloons' ? rand(22, 36) : rand(9, 20),
      color: COLORS[i % COLORS.length],
      drag: rand(1.8, 2.8),
      gravity: light ? (direction === 'down' ? 120 : -rand(60, 150)) : direction === 'up' ? rand(40, 120) : rand(220, 420),
      angle: rand(0, 6.3),
      spin: rand(-5, 5) * (light ? 0.1 : 1),
      sway: rand(8, 30),
      phase: rand(0, 6.3),
    };
  });
}

function star(ctx, r) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = (k * Math.PI) / 5 - Math.PI / 2;
    const q = k % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
}

function draw(ctx, effect, p, age) {
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  const r = p.size;
  if (effect === 'confetti') {
    ctx.scale(1, Math.cos(age * 7 + p.phase)); // paper turning in the air
    ctx.fillRect(-r * 0.35, -r * 0.6, r * 0.7, r * 1.2);
  } else if (effect === 'bubbles') {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 6.3);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha *= 0.2;
    ctx.fill();
  } else if (effect === 'balloons') {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.8, r, 0, 0, 6.3);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.quadraticCurveTo(Math.sin(age * 4) * 8, r * 1.6, 0, r * 2.2);
    ctx.stroke();
  } else {
    if (p.color !== '#e0457b' && p.color !== '#ff7a45') ctx.fillStyle = '#f5b301';
    star(ctx, r);
  }
}

// Done celebration: confetti, balloons, stars or bubbles.
export default function Celebration({ effect = 'stars', direction = 'all', onEnd }) {
  const ref = useRef(null);
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (effect === 'none' || still) {
      onEnd();
      return undefined;
    }
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const pieces = makePieces(effect, direction, w, h);
    const total = effect === 'balloons' ? 2.8 : 2.4;
    let frame;
    let start;
    let prev;
    const tick = (ms) => {
      start ??= ms;
      const time = (ms - start) / 1000;
      const dt = Math.min(0.04, (ms - (prev ?? ms)) / 1000);
      prev = ms;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        const age = time - p.delay;
        if (age < 0) continue;
        const slow = Math.exp(-p.drag * dt);
        p.vx *= slow;
        p.vy = p.vy * slow + p.gravity * dt;
        p.x += (p.vx + Math.sin(age * 3 + p.phase) * p.sway) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, age * 10, (total - time) / 0.7));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle * (effect === 'balloons' ? 0.06 : 1));
        draw(ctx, effect, p, age);
        ctx.restore();
      }
      if (time < total) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const end = setTimeout(onEnd, total * 1000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(end);
    };
  }, [effect, direction, onEnd]);

  if (effect === 'none') return null;
  return <canvas ref={ref} className="celebration" aria-hidden="true" />;
}
