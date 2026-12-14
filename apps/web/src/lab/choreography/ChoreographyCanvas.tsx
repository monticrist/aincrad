import { useEffect, useRef } from 'react';
import { fieldLayout } from '../../components/game/fieldScene.ts';
import {
  renderChoreographyFrame,
  sampleChoreographyAt,
  type ChoreographyFrame,
  type CompiledChoreography,
  type QualityTier,
} from '../../choreography/index.ts';

interface Props {
  compiled: CompiledChoreography;
  simTimeMs: number;
  presentationTimeMs: number;
  vfxEnabled: boolean;
  showDebugOverlay: boolean;
  qualityTier: QualityTier;
  reducedMotion: boolean;
  badge?: string;
  onFrameEvaluated?: (frame: ChoreographyFrame, frameCostMs: number) => void;
}

export function ChoreographyCanvas({
  compiled,
  simTimeMs,
  presentationTimeMs,
  vfxEnabled,
  showDebugOverlay,
  qualityTier,
  reducedMotion,
  badge,
  onFrameEvaluated,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      const w = Math.max(280, Math.floor(wrap.clientWidth));
      const h = Math.round(Math.max(240, Math.min(390, w * 0.56)));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const t0 = performance.now();
      const layout = fieldLayout(w, h);
      const frame = sampleChoreographyAt(compiled, simTimeMs, layout, {
        reducedMotion,
        presentationTimeMs,
      });
      renderChoreographyFrame(ctx, w, h, frame, {
        vfxEnabled,
        showDebugOverlay,
        qualityTier,
        reducedMotion,
        scene: compiled.encounter.scene,
      });
      const cost = performance.now() - t0;
      onFrameEvaluated?.(frame, cost);
    };

    let rafId = 0;
    draw();
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(draw);
    });
    ro.observe(wrap);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [compiled, simTimeMs, presentationTimeMs, vfxEnabled, showDebugOverlay, qualityTier, reducedMotion, onFrameEvaluated]);

  return (
    <div className="clab-canvas-wrap" ref={wrapRef}>
      {badge && <span className="clab-canvas-badge">{badge}</span>}
      <canvas
        ref={canvasRef}
        className="clab-canvas"
        role="img"
        aria-label={`전투 안무 시연 캔버스 — ${compiled.encounter.encounterId}`}
      />
    </div>
  );
}
