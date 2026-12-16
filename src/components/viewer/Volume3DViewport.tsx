// src/components/viewer/Volume3DViewport.tsx
import React, { useEffect, useRef, useState } from 'react';
import { Box, RotateCcw } from 'lucide-react';
import type { Render3DPreset, Volume3D } from '../../lib/dicomEngine';

interface Volume3DViewportProps {
  volume: Volume3D;
  preset: Render3DPreset;
  onChangePreset: (p: Render3DPreset) => void;
  surfaceMode: boolean; // false = Volume Raycast (VR), true = Shaded Surface Rendering (SSD)
  onToggleSurfaceMode: (surface: boolean) => void;
  clipZ: number; // 0..100 % clipping from top
  onChangeClipZ: (v: number) => void;
  clipX: number; // 0..100 % clipping from right
  onChangeClipX: (v: number) => void;
  opacityScale: number; // 0.3 .. 2.0
  onChangeOpacityScale: (v: number) => void;
  compact?: boolean;
}

export function Volume3DViewport({
  volume,
  preset,
  onChangePreset,
  surfaceMode,
  onToggleSurfaceMode,
  clipZ,
  onChangeClipZ,
  clipX,
  onChangeClipX,
  opacityScale,
  onChangeOpacityScale,
  compact = false,
}: Volume3DViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [yaw, setYaw] = useState(28);
  const [pitch, setPitch] = useState(-18);
  const [zoom3d, setZoom3d] = useState(1.1);
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, yaw: 0, pitch: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderW = compact ? 132 : 188;
    const renderH = compact ? 132 : 188;
    canvas.width = renderW;
    canvas.height = renderH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(renderW, renderH);
    const buf = img.data;

    const { width: W, height: H, depth: D, data, isCT } = volume;
    const yawRad = (yaw * Math.PI) / 180;
    const pitchRad = (pitch * Math.PI) / 180;
    const cosY = Math.cos(yawRad), sinY = Math.sin(yawRad);
    const cosP = Math.cos(pitchRad), sinP = Math.sin(pitchRad);

    const zRatio = Math.max(0.4, (D * volume.sliceThickness) / (W * volume.pixelSpacingX));
    const maxAllowedX = Math.floor((W * clipX) / 100);
    const maxAllowedZ = Math.floor((D * clipZ) / 100);

    // Transfer Function Parameters strictly matched to real CT HU / MRI SI ranges
    const tfLookup = (val: number): [number, number, number, number] => {
      if (isCT) {
        if (preset === 'bone') {
          if (val < 220) return [0, 0, 0, 0];
          const t = Math.min(1, (val - 220) / 700);
          return [240, 225 - t * 25, 195 - t * 35, 0.25 + t * 0.65];
        }
        if (preset === 'vascular') {
          if (val < 120) return [0, 0, 0, 0];
          if (val > 450) return [245, 240, 220, 0.55];
          const t = (val - 120) / 330;
          return [220, 45 + t * 40, 40, 0.22 + t * 0.4];
        }
        if (preset === 'soft_tissue') {
          if (val < -60) return [0, 0, 0, 0];
          if (val > 220) return [250, 245, 230, 0.6];
          const t = (val + 60) / 280;
          return [195 + t * 40, 125 + t * 45, 105 + t * 30, 0.08 + t * 0.16];
        }
        // Brain surface CT
        if (val < 15) return [0, 0, 0, 0];
        if (val > 180) return [245, 215, 150, 0.42];
        return [210, 155, 70, 0.18];
      } else {
        // MRI Signal Intensity
        if (preset === 'bone') {
          if (val < 480) return [0, 0, 0, 0];
          const t = Math.min(1, (val - 480) / 550);
          return [245, 210, 125, 0.2 + t * 0.55];
        }
        if (preset === 'vascular') {
          if (val < 720) return [0, 0, 0, 0];
          const t = Math.min(1, (val - 720) / 400);
          return [0, 217, 245, 0.25 + t * 0.5];
        }
        if (preset === 'soft_tissue') {
          if (val < 240) return [0, 0, 0, 0];
          const t = Math.min(1, (val - 240) / 700);
          return [225, 155, 95, 0.08 + t * 0.18];
        }
        // Golden Brain Surface matching poster visual
        if (val < 360) return [0, 0, 0, 0];
        if (val > 880) return [0, 217, 245, 0.16]; // CSF highlight
        const t = Math.min(1, (val - 360) / 420);
        return [240, 168 + t * 40, 35 + t * 35, 0.15 + t * 0.24];
      }
    };

    const steps = compact ? 52 : 76;
    const stepSize = 2.2 / steps;
    const fovScale = 1 / zoom3d;
    const surfaceThreshold = isCT ? (preset === 'bone' ? 260 : 40) : 450;

    for (let py = 0; py < renderH; py++) {
      const sy = ((py / renderH) * 2 - 1) * fovScale;
      for (let px = 0; px < renderW; px++) {
        const sx = ((px / renderW) * 2 - 1) * fovScale;

        let accR = 0, accG = 0, accB = 0, accA = 0;
        let maxVal = -32768;

        for (let s = 0; s < steps; s++) {
          const rayT = -1.1 + s * stepSize;
          // Rotate ray coordinate into volume normalized space [-1..1]
          const rx0 = sx;
          const ry0 = sy * cosP - rayT * sinP;
          const rz0 = sy * sinP + rayT * cosP;

          const vxNorm = rx0 * cosY + rz0 * sinY;
          const vyNorm = ry0;
          const vzNorm = (-rx0 * sinY + rz0 * cosY) / zRatio;

          if (Math.abs(vxNorm) > 1 || Math.abs(vyNorm) > 1 || Math.abs(vzNorm) > 1) continue;

          const vx = Math.floor(((vxNorm + 1) * 0.5) * (W - 1));
          const vy = Math.floor(((vyNorm + 1) * 0.5) * (H - 1));
          const vz = Math.floor(((1 - vzNorm) * 0.5) * (D - 1));

          if (vx >= maxAllowedX || vz >= maxAllowedZ) continue;
          const idx = vz * W * H + vy * W + vx;
          const val = data[idx];

          if (val > maxVal) maxVal = val;

          if (surfaceMode) {
            if (val >= surfaceThreshold && vx > 1 && vx < W - 2 && vy > 1 && vy < H - 2 && vz > 1 && vz < D - 2) {
              // Central-difference gradient Phong shading
              const gx = data[idx + 1] - data[idx - 1];
              const gy = data[idx + W] - data[idx - W];
              const gz = data[idx + W * H] - data[idx - W * H];
              const gLen = Math.hypot(gx, gy, gz) + 1e-5;
              const light = Math.max(0.18, (-gx * 0.5 - gy * 0.6 + gz * 0.62) / gLen);
              const [tr, tg, tb] = tfLookup(val);
              accR = Math.min(255, tr * light * 1.15);
              accG = Math.min(255, tg * light * 1.15);
              accB = Math.min(255, tb * light * 1.15);
              accA = 1;
              break;
            }
          } else {
            const [tr, tg, tb, ta] = tfLookup(val);
            if (ta <= 0.005) continue;
            const alpha = Math.min(1, ta * opacityScale * 0.48);
            const rem = 1 - accA;
            accR += rem * alpha * tr;
            accG += rem * alpha * tg;
            accB += rem * alpha * tb;
            accA += rem * alpha;
            if (accA > 0.96) break;
          }
        }

        const p = (py * renderW + px) * 4;
        buf[p] = Math.min(255, Math.round(accR));
        buf[p + 1] = Math.min(255, Math.round(accG));
        buf[p + 2] = Math.min(255, Math.round(accB));
        buf[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [volume, preset, surfaceMode, clipX, clipZ, opacityScale, yaw, pitch, zoom3d, compact]);

  return (
    <div
      className="relative w-full h-full bg-black border border-[#00D9F5]/40 select-none overflow-hidden flex flex-col"
      onMouseDown={(e) => {
        setDragging(true);
        dragOrigin.current = { x: e.clientX, y: e.clientY, yaw, pitch };
      }}
      onMouseMove={(e) => {
        if (!dragging) return;
        const dx = e.clientX - dragOrigin.current.x;
        const dy = e.clientY - dragOrigin.current.y;
        setYaw((dragOrigin.current.yaw + dx * 0.7) % 360);
        setPitch(Math.max(-85, Math.min(85, dragOrigin.current.pitch + dy * 0.6)));
      }}
      onMouseUp={() => setDragging(false)}
      onMouseLeave={() => setDragging(false)}
      onWheel={(e) => {
        e.preventDefault();
        setZoom3d((z) => Math.max(0.6, Math.min(2.4, Number((z - e.deltaY * 0.001).toFixed(2)))));
      }}
    >
      <canvas ref={canvasRef} className="w-full h-full object-contain cursor-grab active:cursor-grabbing" />

      {/* Top Overlay Badge */}
      <div className="pointer-events-none absolute top-2 left-2.5 right-2.5 flex items-start justify-between gap-2 text-[10px] font-mono">
        <div>
          <div className="text-[#FFAA00] font-bold flex items-center gap-1">
            <Box className="w-3 h-3" />
            <span>{surfaceMode ? '3D Shaded Surface (SSD)' : '3D Volume Raycast (VR)'}</span>
          </div>
          <div className="text-slate-400">
            Preset: {preset.replace('_', ' ')} · Yaw {Math.round(yaw)}° · Pitch {Math.round(pitch)}°
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setYaw(28);
            setPitch(-18);
            setZoom3d(1.1);
            onChangeClipX(100);
            onChangeClipZ(100);
          }}
          className="pointer-events-auto p-1 rounded bg-[#031522]/85 border border-white/15 text-slate-300 hover:text-[#00D9F5]"
          title="Reset 3D Camera & Clipping"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>

      {/* Non-Diagnostic 3D Verification Notice */}
      {!compact && (
        <div className="pointer-events-none absolute top-11 left-2.5 text-[9px] font-mono text-amber-300/80 bg-[#031522]/75 px-1.5 py-0.5 rounded border border-amber-500/20">
          3D Visualization Aid — Confirm measurements on calibrated 2D orthogonal slices
        </div>
      )}

      {/* Interactive Bottom Controls */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute bottom-2 left-2 right-2 bg-[#031522]/90 backdrop-blur-sm border border-[#00D9F5]/25 rounded-lg p-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[10px]"
      >
        <div className="flex items-center gap-1">
          {(['brain_surface', 'bone', 'vascular', 'soft_tissue'] as Render3DPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChangePreset(p)}
              className={`px-1.5 py-0.5 rounded font-semibold capitalize transition-colors ${
                preset === p ? 'bg-[#087CF0] text-white' : 'bg-[#061E30] text-slate-300 hover:text-white'
              }`}
            >
              {p.replace('_surface', '')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleSurfaceMode(!surfaceMode)}
            className={`px-1.5 py-0.5 rounded border font-mono ${
              surfaceMode ? 'border-[#FFAA00] text-[#FFAA00] bg-[#082B40]' : 'border-white/15 text-slate-300'
            }`}
          >
            {surfaceMode ? 'SSD' : 'VR'}
          </button>

          {!compact && (
            <>
              <label className="flex items-center gap-1 text-slate-300">
                <span>Op</span>
                <input
                  type="range"
                  min={0.3}
                  max={2.0}
                  step={0.1}
                  value={opacityScale}
                  onChange={(e) => onChangeOpacityScale(Number(e.target.value))}
                  className="w-12 accent-[#00D9F5]"
                />
              </label>
              <label className="flex items-center gap-1 text-slate-300" title="Clip Superior-Inferior Z">
                <span>ClipZ</span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={clipZ}
                  onChange={(e) => onChangeClipZ(Number(e.target.value))}
                  className="w-12 accent-[#FFAA00]"
                />
              </label>
              <label className="flex items-center gap-1 text-slate-300" title="Clip Right-Left X">
                <span>ClipX</span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={clipX}
                  onChange={(e) => onChangeClipX(Number(e.target.value))}
                  className="w-12 accent-[#FFAA00]"
                />
              </label>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
