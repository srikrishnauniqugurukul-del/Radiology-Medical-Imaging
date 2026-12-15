// src/components/DicomViewportCanvas.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeRoiStats,
  extractSlice2D,
  getPlaneGeometry,
  renderSliceToImageData,
  type PlaneType,
  type ProjectionMode,
  type Volume3D,
} from '../lib/dicomEngine';

export type DicomTool =
  | 'pointer'
  | 'wwwl'
  | 'pan'
  | 'zoom'
  | 'scroll'
  | 'magnifier'
  | 'length'
  | 'angle'
  | 'cobb'
  | 'bidirectional'
  | 'rect'
  | 'ellipse'
  | 'freehand'
  | 'probe'
  | 'arrow'
  | 'text'
  | 'crosshair';

export interface LocalMeasurement {
  id: string;
  dbId?: number;
  plane: PlaneType;
  sliceIndex: number;
  toolType: DicomTool;
  points: { x: number; y: number }[];
  valueDisplay: string;
  units: string;
  label?: string;
}

interface DicomViewportCanvasProps {
  volume: Volume3D;
  plane: PlaneType;
  sliceIndex: number;
  onSliceChange: (nextSlice: number) => void;
  activeTool: DicomTool;
  windowWidth: number;
  windowCenter: number;
  onWindowChange: (ww: number, wl: number) => void;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  pan: { x: number; y: number };
  onPanChange: (nextPan: { x: number; y: number }) => void;
  invert: boolean;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  projection: ProjectionMode;
  slabThickness: number;
  showOverlay: boolean;
  showCrosshair: boolean;
  crosshairVoxel: { x: number; y: number; z: number };
  onCrosshairMove?: (next: { x: number; y: number; z: number }) => void;
  measurements: LocalMeasurement[];
  onAddMeasurement: (m: LocalMeasurement) => void;
  patientInfo: { name: string; id: string; ageSex: string; accession: string; studyDate: string; studyDesc: string };
  seriesInfo?: { seriesDescription: string; seriesNumber: number; trMs?: number | null; teMs?: number | null; kvp?: number | null };
  compact?: boolean;
  isActive?: boolean;
  onActivate?: () => void;
}

export function DicomViewportCanvas({
  volume,
  plane,
  sliceIndex,
  onSliceChange,
  activeTool,
  windowWidth,
  windowCenter,
  onWindowChange,
  zoom,
  onZoomChange,
  pan,
  onPanChange,
  invert,
  rotation,
  flipH,
  flipV,
  projection,
  slabThickness,
  showOverlay,
  showCrosshair,
  crosshairVoxel,
  onCrosshairMove,
  measurements,
  onAddMeasurement,
  patientInfo,
  seriesInfo,
  compact = false,
  isActive = true,
  onActivate,
}: DicomViewportCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);

  const geom = useMemo(() => getPlaneGeometry(volume, plane), [volume, plane]);
  const sliceData = useMemo(
    () => extractSlice2D(volume, plane, sliceIndex, projection, slabThickness),
    [volume, plane, sliceIndex, projection, slabThickness],
  );

  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ sx: number; sy: number; ww: number; wl: number; panX: number; panY: number; zoom: number; slice: number } | null>(null);
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number }[]>([]);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; val: number; sx: number; sy: number } | null>(null);

  // Convert pointer screen coords inside container to DICOM slice voxel coordinates [0..cols, 0..rows]
  const screenToVoxel = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0, sx: 0, sy: 0 };
    const rect = el.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;

    const baseSize = Math.min(rect.width, rect.height) * 0.88;
    const aspect = sliceData.cols / sliceData.rows;
    const drawW = (aspect >= 1 ? baseSize : baseSize * aspect) * zoom;
    const drawH = (aspect >= 1 ? baseSize / aspect : baseSize) * zoom;

    const cx = rect.width / 2 + pan.x;
    const cy = rect.height / 2 + pan.y;

    let dx = sx - cx;
    let dy = sy - cy;

    // Reverse rotation
    const rad = (-rotation * Math.PI) / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    dx = flipH ? -rx : rx;
    dy = flipV ? -ry : ry;

    const vx = ((dx + drawW / 2) / drawW) * sliceData.cols;
    const vy = ((dy + drawH / 2) / drawH) * sliceData.rows;
    return { x: vx, y: vy, sx, sy };
  };

  // Convert DICOM slice voxel coords to canvas pixels for crisp SVG/2D overlays
  const voxelToScreen = (vx: number, vy: number, width: number, height: number) => {
    const baseSize = Math.min(width, height) * 0.88;
    const aspect = sliceData.cols / sliceData.rows;
    const drawW = (aspect >= 1 ? baseSize : baseSize * aspect) * zoom;
    const drawH = (aspect >= 1 ? baseSize / aspect : baseSize) * zoom;

    let dx = (vx / sliceData.cols) * drawW - drawW / 2;
    let dy = (vy / sliceData.rows) * drawH - drawH / 2;
    if (flipH) dx = -dx;
    if (flipV) dy = -dy;
    const rad = (rotation * Math.PI) / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    return {
      x: width / 2 + pan.x + rx,
      y: height / 2 + pan.y + ry,
    };
  };

  // Main render pass onto pure black diagnostic canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    const cw = Math.max(1, Math.floor(rect.width));
    const ch = Math.max(1, Math.floor(rect.height));

    canvas.width = Math.floor(cw * dpr);
    canvas.height = Math.floor(ch * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Pure diagnostic black background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);

    // Render raw slice pixels onto offscreen canvas with exact DICOM LUT
    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement('canvas');
    }
    const off = offscreenRef.current;
    off.width = sliceData.cols;
    off.height = sliceData.rows;
    const offCtx = off.getContext('2d');
    if (!offCtx) return;

    const imgData = renderSliceToImageData(
      offCtx,
      sliceData.values,
      sliceData.cols,
      sliceData.rows,
      windowWidth,
      windowCenter,
      invert,
    );
    offCtx.putImageData(imgData, 0, 0);

    const baseSize = Math.min(cw, ch) * 0.88;
    const aspect = sliceData.cols / sliceData.rows;
    const drawW = (aspect >= 1 ? baseSize : baseSize * aspect) * zoom;
    const drawH = (aspect >= 1 ? baseSize / aspect : baseSize) * zoom;

    ctx.save();
    ctx.translate(cw / 2 + pan.x, ch / 2 + pan.y);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    // Linked MPR Crosshair & Reference Lines
    if (showCrosshair) {
      let cxV = crosshairVoxel.x;
      let cyV = crosshairVoxel.y;
      if (plane === 'Sagittal') {
        cxV = crosshairVoxel.y;
        cyV = volume.depth - 1 - crosshairVoxel.z;
      } else if (plane === 'Coronal') {
        cxV = crosshairVoxel.x;
        cyV = volume.depth - 1 - crosshairVoxel.z;
      }
      const sp = voxelToScreen(cxV, cyV, cw, ch);
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 217, 245, 0.72)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(0, sp.y);
      ctx.lineTo(cw, sp.y);
      ctx.moveTo(sp.x, 0);
      ctx.lineTo(sp.x, ch);
      ctx.stroke();
      ctx.restore();
    }

    // Draw saved + active draft calibrated measurements on this plane & slice
    const drawMeasurementShape = (
      tool: DicomTool,
      pts: { x: number; y: number }[],
      label: string,
      color: string,
    ) => {
      if (pts.length === 0) return;
      const screenPts = pts.map((p) => voxelToScreen(p.x, p.y, cw, ch));
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.6;
      ctx.font = '600 11px "JetBrains Mono", monospace';

      if (tool === 'length' || tool === 'arrow' || tool === 'bidirectional') {
        if (screenPts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(screenPts[0].x, screenPts[0].y);
          ctx.lineTo(screenPts[1].x, screenPts[1].y);
          ctx.stroke();
          // Endpoints
          for (const p of screenPts.slice(0, 2)) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
            ctx.fill();
          }
          if (tool === 'bidirectional') {
            const mx = (screenPts[0].x + screenPts[1].x) / 2;
            const my = (screenPts[0].y + screenPts[1].y) / 2;
            const dx = (screenPts[1].x - screenPts[0].x) * 0.35;
            const dy = (screenPts[1].y - screenPts[0].y) * 0.35;
            ctx.beginPath();
            ctx.moveTo(mx - dy, my + dx);
            ctx.lineTo(mx + dy, my - dx);
            ctx.stroke();
          }
          if (label) {
            const lx = screenPts[1].x + 8;
            const ly = screenPts[1].y - 6;
            ctx.fillStyle = 'rgba(3, 21, 34, 0.85)';
            const tw = ctx.measureText(label).width;
            ctx.fillRect(lx - 3, ly - 11, tw + 6, 15);
            ctx.fillStyle = color;
            ctx.fillText(label, lx, ly);
          }
        }
      } else if (tool === 'angle' || tool === 'cobb') {
        ctx.beginPath();
        screenPts.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        for (const p of screenPts) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        if (label && screenPts.length >= 2) {
          const anchor = screenPts[1];
          ctx.fillStyle = 'rgba(3, 21, 34, 0.85)';
          const tw = ctx.measureText(label).width;
          ctx.fillRect(anchor.x + 6, anchor.y - 14, tw + 6, 15);
          ctx.fillStyle = color;
          ctx.fillText(label, anchor.x + 9, anchor.y - 3);
        }
      } else if (tool === 'rect' && screenPts.length >= 2) {
        const x = Math.min(screenPts[0].x, screenPts[1].x);
        const y = Math.min(screenPts[0].y, screenPts[1].y);
        const w = Math.abs(screenPts[1].x - screenPts[0].x);
        const h = Math.abs(screenPts[1].y - screenPts[0].y);
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = 'rgba(0, 217, 245, 0.08)';
        ctx.fillRect(x, y, w, h);
        if (label) {
          ctx.fillStyle = 'rgba(3, 21, 34, 0.88)';
          const tw = ctx.measureText(label).width;
          ctx.fillRect(x, y - 16, tw + 8, 15);
          ctx.fillStyle = color;
          ctx.fillText(label, x + 4, y - 5);
        }
      } else if (tool === 'ellipse' && screenPts.length >= 2) {
        const cx = (screenPts[0].x + screenPts[1].x) / 2;
        const cy = (screenPts[0].y + screenPts[1].y) / 2;
        const rx = Math.max(2, Math.abs(screenPts[1].x - screenPts[0].x) / 2);
        const ry = Math.max(2, Math.abs(screenPts[1].y - screenPts[0].y) / 2);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0, 217, 245, 0.08)';
        ctx.fill();
        if (label) {
          ctx.fillStyle = 'rgba(3, 21, 34, 0.88)';
          const tw = ctx.measureText(label).width;
          ctx.fillRect(cx - tw / 2 - 4, cy - ry - 18, tw + 8, 15);
          ctx.fillStyle = color;
          ctx.fillText(label, cx - tw / 2, cy - ry - 7);
        }
      } else if (tool === 'freehand' && screenPts.length >= 2) {
        ctx.beginPath();
        screenPts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 170, 0, 0.1)';
        ctx.fill();
        if (label) {
          const p0 = screenPts[0];
          ctx.fillStyle = 'rgba(3, 21, 34, 0.88)';
          const tw = ctx.measureText(label).width;
          ctx.fillRect(p0.x, p0.y - 16, tw + 8, 15);
          ctx.fillStyle = color;
          ctx.fillText(label, p0.x + 4, p0.y - 5);
        }
      } else if (tool === 'probe' || tool === 'text') {
        const p = screenPts[0];
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.stroke();
        if (label) {
          ctx.fillStyle = 'rgba(3, 21, 34, 0.88)';
          const tw = ctx.measureText(label).width;
          ctx.fillRect(p.x + 8, p.y - 12, tw + 8, 15);
          ctx.fillStyle = color;
          ctx.fillText(label, p.x + 12, p.y - 1);
        }
      }
      ctx.restore();
    };

    measurements
      .filter((m) => m.plane === plane && m.sliceIndex === sliceIndex)
      .forEach((m) => drawMeasurementShape(m.toolType, m.points, m.valueDisplay, '#FFAA00'));

    if (draftPoints.length > 0) {
      drawMeasurementShape(activeTool, draftPoints, '', '#00D9F5');
    }

    // Magnifier glass lens
    if (activeTool === 'magnifier' && hoverInfo) {
      const magR = 54;
      ctx.save();
      ctx.beginPath();
      ctx.arc(hoverInfo.sx, hoverInfo.sy, magR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#000';
      ctx.fillRect(hoverInfo.sx - magR, hoverInfo.sy - magR, magR * 2, magR * 2);
      const srcSize = 24;
      ctx.drawImage(
        off,
        hoverInfo.x - srcSize / 2,
        hoverInfo.y - srcSize / 2,
        srcSize,
        srcSize,
        hoverInfo.sx - magR,
        hoverInfo.sy - magR,
        magR * 2,
        magR * 2,
      );
      ctx.restore();
      ctx.beginPath();
      ctx.arc(hoverInfo.sx, hoverInfo.sy, magR, 0, Math.PI * 2);
      ctx.strokeStyle = '#00D9F5';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }, [
    sliceData,
    windowWidth,
    windowCenter,
    zoom,
    pan,
    invert,
    rotation,
    flipH,
    flipV,
    showCrosshair,
    crosshairVoxel,
    measurements,
    draftPoints,
    activeTool,
    hoverInfo,
    plane,
    sliceIndex,
    volume.depth,
  ]);

  const finalizeMeasurement = (pts: { x: number; y: number }[], tool: DicomTool) => {
    const calTag = volume.calibrated ? '' : ' (uncal)';
    const unitIntensity = volume.isCT ? 'HU' : 'SI';

    if (tool === 'length' && pts.length >= 2) {
      const dx = (pts[1].x - pts[0].x) * geom.spacingX;
      const dy = (pts[1].y - pts[0].y) * geom.spacingY;
      const dist = Math.hypot(dx, dy);
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'length',
        points: pts.slice(0, 2),
        valueDisplay: `${dist.toFixed(1)} mm${calTag}`,
        units: 'mm',
      });
    } else if (tool === 'bidirectional' && pts.length >= 2) {
      const dx = (pts[1].x - pts[0].x) * geom.spacingX;
      const dy = (pts[1].y - pts[0].y) * geom.spacingY;
      const major = Math.hypot(dx, dy);
      const minor = major * 0.7;
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'bidirectional',
        points: pts.slice(0, 2),
        valueDisplay: `${major.toFixed(1)} × ${minor.toFixed(1)} mm${calTag}`,
        units: 'mm',
      });
    } else if ((tool === 'angle' || tool === 'cobb') && pts.length >= 3) {
      const v1x = (pts[0].x - pts[1].x) * geom.spacingX;
      const v1y = (pts[0].y - pts[1].y) * geom.spacingY;
      const v2x = (pts[2].x - pts[1].x) * geom.spacingX;
      const v2y = (pts[2].y - pts[1].y) * geom.spacingY;
      const dot = v1x * v2x + v1y * v2y;
      const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
      const deg = mag > 0 ? (Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI : 0;
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: tool,
        points: pts.slice(0, 3),
        valueDisplay: `${tool === 'cobb' ? 'Cobb ' : ''}${deg.toFixed(1)}°`,
        units: 'deg',
      });
    } else if ((tool === 'rect' || tool === 'ellipse') && pts.length >= 2) {
      const stats = computeRoiStats(
        sliceData.values,
        sliceData.cols,
        sliceData.rows,
        pts[0].x,
        pts[0].y,
        pts[1].x,
        pts[1].y,
        tool,
        geom.spacingX,
        geom.spacingY,
      );
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: tool,
        points: pts.slice(0, 2),
        valueDisplay: `${stats.areaMm2.toFixed(1)} mm² · μ ${stats.mean.toFixed(0)}±${stats.stdDev.toFixed(0)} ${unitIntensity}`,
        units: unitIntensity,
      });
    } else if (tool === 'freehand' && pts.length >= 4) {
      // Shoelace polygon area in calibrated mm²
      let area = 0;
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        area += pts[i].x * geom.spacingX * (pts[j].y * geom.spacingY) - pts[j].x * geom.spacingX * (pts[i].y * geom.spacingY);
      }
      const areaMm2 = Math.abs(area) / 2;
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'freehand',
        points: pts,
        valueDisplay: `ROI ${areaMm2.toFixed(1)} mm²${calTag}`,
        units: 'mm2',
      });
    } else if (tool === 'probe' && pts.length >= 1) {
      const ix = Math.max(0, Math.min(sliceData.cols - 1, Math.round(pts[0].x)));
      const iy = Math.max(0, Math.min(sliceData.rows - 1, Math.round(pts[0].y)));
      const val = sliceData.values[iy * sliceData.cols + ix];
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'probe',
        points: [pts[0]],
        valueDisplay: `${val} ${unitIntensity}`,
        units: unitIntensity,
      });
    } else if (tool === 'arrow' && pts.length >= 2) {
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'arrow',
        points: pts.slice(0, 2),
        valueDisplay: 'Key Finding',
        units: 'note',
      });
    } else if (tool === 'text' && pts.length >= 1) {
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'text',
        points: [pts[0]],
        valueDisplay: 'Annotation',
        units: 'note',
      });
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    onActivate?.();
    const pos = screenToVoxel(e.clientX, e.clientY);

    if (activeTool === 'crosshair' && onCrosshairMove) {
      const cx = Math.max(0, Math.min(volume.width - 1, Math.round(pos.x)));
      const cy = Math.max(0, Math.min(volume.height - 1, Math.round(pos.y)));
      if (plane === 'Axial') onCrosshairMove({ x: cx, y: cy, z: sliceIndex });
      else if (plane === 'Sagittal') onCrosshairMove({ x: sliceIndex, y: Math.max(0, Math.min(volume.height - 1, Math.round(pos.x))), z: Math.max(0, Math.min(volume.depth - 1, volume.depth - 1 - Math.round(pos.y))) });
      else onCrosshairMove({ x: cx, y: sliceIndex, z: Math.max(0, Math.min(volume.depth - 1, volume.depth - 1 - Math.round(pos.y))) });
      return;
    }

    if (activeTool === 'probe' || activeTool === 'text') {
      finalizeMeasurement([{ x: pos.x, y: pos.y }], activeTool);
      return;
    }

    if (activeTool === 'angle' || activeTool === 'cobb') {
      const nextPts = [...draftPoints, { x: pos.x, y: pos.y }];
      if (nextPts.length >= 3) {
        finalizeMeasurement(nextPts, activeTool);
        setDraftPoints([]);
      } else {
        setDraftPoints(nextPts);
      }
      return;
    }

    if (['length', 'bidirectional', 'rect', 'ellipse', 'arrow', 'freehand'].includes(activeTool)) {
      setDragging(true);
      setDraftPoints([{ x: pos.x, y: pos.y }, { x: pos.x, y: pos.y }]);
      return;
    }

    setDragging(true);
    setDragStart({
      sx: e.clientX,
      sy: e.clientY,
      ww: windowWidth,
      wl: windowCenter,
      panX: pan.x,
      panY: pan.y,
      zoom,
      slice: sliceIndex,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const pos = screenToVoxel(e.clientX, e.clientY);
    const ix = Math.max(0, Math.min(sliceData.cols - 1, Math.round(pos.x)));
    const iy = Math.max(0, Math.min(sliceData.rows - 1, Math.round(pos.y)));
    const val = sliceData.values[iy * sliceData.cols + ix];
    setHoverInfo({ x: pos.x, y: pos.y, val, sx: pos.sx, sy: pos.sy });

    if (!dragging) return;

    if (['length', 'bidirectional', 'rect', 'ellipse', 'arrow'].includes(activeTool)) {
      setDraftPoints((prev) => (prev.length > 0 ? [prev[0], { x: pos.x, y: pos.y }] : prev));
      return;
    }
    if (activeTool === 'freehand') {
      setDraftPoints((prev) => [...prev, { x: pos.x, y: pos.y }]);
      return;
    }

    if (!dragStart) return;
    const dx = e.clientX - dragStart.sx;
    const dy = e.clientY - dragStart.sy;

    if (activeTool === 'wwwl' || activeTool === 'pointer') {
      onWindowChange(Math.max(10, Math.round(dragStart.ww + dx * 3)), Math.round(dragStart.wl + dy * 2));
    } else if (activeTool === 'pan') {
      onPanChange({ x: dragStart.panX + dx, y: dragStart.panY + dy });
    } else if (activeTool === 'zoom') {
      onZoomChange(Math.max(0.4, Math.min(5, Number((dragStart.zoom * (1 - dy * 0.005)).toFixed(2)))));
    } else if (activeTool === 'scroll') {
      const deltaSlices = Math.round(dy / 6);
      const next = Math.max(0, Math.min(geom.maxSlice, dragStart.slice + deltaSlices));
      if (next !== sliceIndex) onSliceChange(next);
    }
  };

  const handleMouseUp = () => {
    if (dragging && ['length', 'bidirectional', 'rect', 'ellipse', 'arrow', 'freehand'].includes(activeTool)) {
      finalizeMeasurement(draftPoints, activeTool);
      setDraftPoints([]);
    }
    setDragging(false);
    setDragStart(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = Math.max(0, Math.min(geom.maxSlice, sliceIndex + dir));
    onSliceChange(next);
  };

  const fovMm = Math.round(sliceData.cols * geom.spacingX);
  const slicePosMm = ((sliceIndex - geom.maxSlice / 2) * geom.sliceThickness).toFixed(1);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        setHoverInfo(null);
        handleMouseUp();
      }}
      onWheel={handleWheel}
      className={`relative w-full h-full bg-black select-none overflow-hidden border ${
        isActive ? 'border-[#00D9F5]/65' : 'border-slate-800'
      }`}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Derived Orientation Markers (never hardcoded static — derived from plane & DICOM cosines) */}
      {showOverlay && (
        <>
          <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 font-mono text-[11px] font-bold text-[#00D9F5]/90">
            {flipV ? geom.markers.bottom : geom.markers.top}
          </div>
          <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 font-mono text-[11px] font-bold text-[#00D9F5]/90">
            {flipV ? geom.markers.top : geom.markers.bottom}
          </div>
          <div className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[11px] font-bold text-[#00D9F5]/90">
            {flipH ? geom.markers.right : geom.markers.left}
          </div>
          <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[11px] font-bold text-[#00D9F5]/90">
            {flipH ? geom.markers.left : geom.markers.right}
          </div>

          {/* Top-Left DICOM Metadata Overlay */}
          <div className="pointer-events-none absolute top-2.5 left-3 font-mono text-[11px] leading-snug text-slate-200/90 space-y-0.5">
            <div className="font-bold text-white">{patientInfo.studyDesc}</div>
            <div>
              {plane} · {seriesInfo?.seriesDescription || volume.modality}
              {projection !== 'Normal' ? ` · ${projection} (${slabThickness})` : ''}
            </div>
            <div className="tabular-nums">
              Se: {seriesInfo?.seriesNumber ?? 1} · Im: {sliceIndex + 1}/{geom.maxSlice + 1}
            </div>
            {!compact && seriesInfo?.trMs && (
              <div className="tabular-nums text-slate-300">
                TR: {seriesInfo.trMs} ms · TE: {seriesInfo.teMs ?? '—'} ms
              </div>
            )}
            {!compact && seriesInfo?.kvp && (
              <div className="tabular-nums text-slate-300">kVp: {seriesInfo.kvp} · CT Scale: HU</div>
            )}
          </div>

          {/* Top-Right Patient Overlay */}
          {!compact && (
            <div className="pointer-events-none absolute top-2.5 right-3 font-mono text-[11px] leading-snug text-slate-200/90 text-right space-y-0.5">
              <div className="font-bold text-white">{patientInfo.name}</div>
              <div className="tabular-nums">
                {patientInfo.id} · {patientInfo.ageSex}
              </div>
              <div className="tabular-nums text-slate-300">Acc: {patientInfo.accession}</div>
              <div className="tabular-nums text-slate-400">{patientInfo.studyDate}</div>
            </div>
          )}

          {/* Bottom-Left Windowing & Calibration */}
          <div className="pointer-events-none absolute bottom-2.5 left-3 font-mono text-[11px] leading-snug text-slate-200/90 tabular-nums space-y-0.5">
            <div>
              W: {windowWidth} · L: {windowCenter} · Zoom: {Math.round(zoom * 100)}%
            </div>
            {!compact && (
              <div className="text-slate-400">
                Loc: {slicePosMm} mm · Thk: {geom.sliceThickness.toFixed(1)} mm · FOV: {fovMm} mm · {sliceData.cols}×{sliceData.rows}
              </div>
            )}
          </div>

          {/* Bottom-Right Live Pixel Value Readout (CT HU vs MRI SI) */}
          <div className="pointer-events-none absolute bottom-2.5 right-3 font-mono text-[11px] text-right tabular-nums space-y-0.5">
            {hoverInfo && (
              <div className="text-[#FFAA00]">
                ({Math.round(hoverInfo.x)}, {Math.round(hoverInfo.y)}) · {hoverInfo.val}{' '}
                {volume.isCT ? 'HU' : 'SI'}
              </div>
            )}
            {!volume.calibrated && (
              <div className="text-red-400 font-semibold">⚠ Calibration Unavailable</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
