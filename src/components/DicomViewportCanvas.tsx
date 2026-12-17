// src/components/DicomViewportCanvas.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeAbc2VolumeMl,
  computeMidlineShiftMm,
  computeRoiStats,
  computeStenosisPercent,
  DEFAULT_IMAGE_SETTINGS,
  extractCurvedMpr2D,
  extractObliqueSlice2D,
  extractSlice2D,
  getPlaneGeometry,
  renderSliceToImageData,
  sampleClosedSpline,
  type ImageDisplaySettings,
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
  | 'magnifier_adv'
  | 'length'
  | 'angle'
  | 'cobb'
  | 'bidirectional'
  | 'polyline'
  | 'perpendicular'
  | 'parallel'
  | 'rect'
  | 'ellipse'
  | 'circle'
  | 'polygon'
  | 'freehand'
  | 'spline'
  | 'probe'
  | 'calibrate'
  | 'arrow'
  | 'text'
  | 'marker'
  | 'draw'
  | 'landmark'
  | 'contour'
  | 'crosshair'
  | 'cpr_path'
  | 'measure3d'
  | 'seg_brush'
  | 'seg_eraser'
  | 'seg_grow'
  | 'midline_shift'
  | 'evans_index'
  | 'abc2'
  | 'stenosis'
  | 'ctr';

export interface LocalMeasurement {
  id: string;
  dbId?: number;
  plane: PlaneType;
  sliceIndex: number;
  toolType: DicomTool;
  points: { x: number; y: number; z?: number }[];
  valueDisplay: string;
  units: string;
  label?: string;
  color?: string;
  hidden?: boolean;
  locked?: boolean;
  selectedForReport?: boolean;
  roiSamples?: number[];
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
  // Optional Pro Extensions (backward compatible with RadiologistWorkstationPage)
  imageSettings?: ImageDisplaySettings;
  obliquePitch?: number;
  obliqueRoll?: number;
  isCPR?: boolean;
  cprPath?: { x: number; y: number }[];
  onUpdateCprPath?: (pts: { x: number; y: number }[]) => void;
  showReferenceRuler?: boolean;
  segMask?: Uint8Array | null;
  segMaskVersion?: number;
  segColor?: string;
  segOpacity?: number;
  segBrushRadius?: number;
  onPaintSegmentation?: (plane: PlaneType, sliceIndex: number, vx: number, vy: number, erase: boolean) => void;
  onSeedRegionGrow?: (plane: PlaneType, sliceIndex: number, vx: number, vy: number) => void;
  onCalibrateSpacing?: (factor: number) => void;
  fusionVolume?: Volume3D | null;
  fusionOpacity?: number;
  fusionOffset?: { x: number; y: number };
  onDropSeries?: (seriesIndex: number, plane: PlaneType) => void;
  canvasExportRef?: React.MutableRefObject<HTMLCanvasElement | null>;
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
  imageSettings = DEFAULT_IMAGE_SETTINGS,
  obliquePitch = 0,
  obliqueRoll = 0,
  isCPR = false,
  cprPath = [],
  onUpdateCprPath,
  showReferenceRuler = false,
  segMask = null,
  segMaskVersion = 0,
  segColor = '#00D9F5',
  segOpacity = 0.45,
  onPaintSegmentation,
  onSeedRegionGrow,
  onCalibrateSpacing,
  fusionVolume = null,
  fusionOpacity = 0,
  fusionOffset = { x: 0, y: 0 },
  onDropSeries,
  canvasExportRef,
}: DicomViewportCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const fusionOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const segOffscreenRef = useRef<HTMLCanvasElement | null>(null);

  const geom = useMemo(() => getPlaneGeometry(volume, plane), [volume, plane]);
  const sliceData = useMemo(() => {
    if (isCPR) {
      return extractCurvedMpr2D(volume, cprPath);
    }
    if (Math.abs(obliquePitch) >= 0.5 || Math.abs(obliqueRoll) >= 0.5) {
      return extractObliqueSlice2D(volume, plane, sliceIndex, obliquePitch, obliqueRoll);
    }
    return extractSlice2D(volume, plane, sliceIndex, projection, slabThickness);
  }, [volume, plane, sliceIndex, projection, slabThickness, obliquePitch, obliqueRoll, isCPR, cprPath]);

  const fusionSlice = useMemo(() => {
    if (!fusionVolume || fusionOpacity <= 0.01) return null;
    return extractSlice2D(fusionVolume, plane, sliceIndex, 'Normal', 1);
  }, [fusionVolume, fusionOpacity, plane, sliceIndex]);

  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{
    sx: number;
    sy: number;
    ww: number;
    wl: number;
    panX: number;
    panY: number;
    zoom: number;
    slice: number;
  } | null>(null);
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number; z?: number }[]>([]);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; val: number; sx: number; sy: number } | null>(null);
  const [measure3dFirst, setMeasure3dFirst] = useState<{ x: number; y: number; z: number } | null>(null);

  // Convert pointer screen coords inside container to DICOM slice voxel coordinates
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

    const rad = (-rotation * Math.PI) / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    dx = flipH ? -rx : rx;
    dy = flipV ? -ry : ry;

    const vx = ((dx + drawW / 2) / drawW) * sliceData.cols;
    const vy = ((dy + drawH / 2) / drawH) * sliceData.rows;
    return { x: vx, y: vy, sx, sy };
  };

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

  // Main Render Pass
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    if (canvasExportRef && isActive) {
      canvasExportRef.current = canvas;
    }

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

    if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas');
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
      { ...imageSettings, photometricInterpretation: volume.photometricInterpretation },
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
    ctx.imageSmoothingEnabled = imageSettings.interpolation;
    ctx.imageSmoothingQuality = imageSettings.interpolation ? 'high' : 'low';
    ctx.drawImage(off, -drawW / 2, -drawH / 2, drawW, drawH);

    // Secondary / Prior Overlay Fusion with Hot Iron pseudo-color & rigid X/Y offset
    if (fusionSlice && fusionVolume && fusionOpacity > 0.01) {
      if (!fusionOffscreenRef.current) fusionOffscreenRef.current = document.createElement('canvas');
      const fOff = fusionOffscreenRef.current;
      fOff.width = fusionSlice.cols;
      fOff.height = fusionSlice.rows;
      const fCtx = fOff.getContext('2d');
      if (fCtx) {
        const fImg = renderSliceToImageData(
          fCtx,
          fusionSlice.values,
          fusionSlice.cols,
          fusionSlice.rows,
          fusionVolume.defaultWW,
          fusionVolume.defaultWL,
          false,
          { colorMap: 'hot_iron', photometricInterpretation: fusionVolume.photometricInterpretation },
        );
        fCtx.putImageData(fImg, 0, 0);
        ctx.globalAlpha = fusionOpacity;
        ctx.drawImage(fOff, -drawW / 2 + fusionOffset.x, -drawH / 2 + fusionOffset.y, drawW, drawH);
        ctx.globalAlpha = 1;
      }
    }

    // Segmentation Labelmap Overlay
    if (segMask && !isCPR) {
      if (!segOffscreenRef.current) segOffscreenRef.current = document.createElement('canvas');
      const sOff = segOffscreenRef.current;
      sOff.width = sliceData.cols;
      sOff.height = sliceData.rows;
      const sCtx = sOff.getContext('2d');
      if (sCtx) {
        const sImg = sCtx.createImageData(sliceData.cols, sliceData.rows);
        const sBuf = sImg.data;
        const hex = segColor.replace('#', '');
        const sr = parseInt(hex.slice(0, 2), 16) || 0;
        const sg = parseInt(hex.slice(2, 4), 16) || 217;
        const sb = parseInt(hex.slice(4, 6), 16) || 245;
        const alpha = Math.round(segOpacity * 255);
        const { width: W, height: H, depth: D } = volume;

        for (let r = 0; r < sliceData.rows; r++) {
          for (let c = 0; c < sliceData.cols; c++) {
            let vIdx = 0;
            if (plane === 'Axial') vIdx = sliceIndex * W * H + r * W + c;
            else if (plane === 'Sagittal') vIdx = (D - 1 - r) * W * H + c * W + sliceIndex;
            else vIdx = (D - 1 - r) * W * H + sliceIndex * W + c;

            if (segMask[vIdx] > 0) {
              const p = (r * sliceData.cols + c) * 4;
              sBuf[p] = sr;
              sBuf[p + 1] = sg;
              sBuf[p + 2] = sb;
              sBuf[p + 3] = alpha;
            }
          }
        }
        sCtx.putImageData(sImg, 0, 0);
        ctx.drawImage(sOff, -drawW / 2, -drawH / 2, drawW, drawH);
      }
    }
    ctx.restore();

    // Calibrated 50mm Reference Ruler along bottom-right edge above HUD
    if (showReferenceRuler && volume.calibrated && !isCPR) {
      const pxPerMm = drawW / (sliceData.cols * geom.spacingX);
      const rulerPx = 50 * pxPerMm;
      const rx = cw - 20;
      const ry0 = ch / 2 - rulerPx / 2;
      ctx.save();
      ctx.strokeStyle = '#00D9F5';
      ctx.fillStyle = '#00D9F5';
      ctx.lineWidth = 1.5;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.beginPath();
      ctx.moveTo(rx, ry0);
      ctx.lineTo(rx, ry0 + rulerPx);
      for (let t = 0; t <= 5; t++) {
        const ty = ry0 + (t / 5) * rulerPx;
        ctx.moveTo(rx - (t % 5 === 0 ? 8 : 5), ty);
        ctx.lineTo(rx, ty);
      }
      ctx.stroke();
      ctx.fillText('50 mm', rx - 42, ry0 - 6);
      ctx.restore();
    }

    // CPR Centerline Overlay on Axial View
    if (!isCPR && plane === 'Axial' && cprPath.length > 0 && activeTool === 'cpr_path') {
      const sPts = cprPath.map((p) => voxelToScreen(p.x, p.y, cw, ch));
      ctx.save();
      ctx.strokeStyle = '#FFAA00';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      sPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      sPts.forEach((p) => {
        ctx.fillStyle = '#00D9F5';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Linked MPR Crosshair
    if (showCrosshair && !isCPR) {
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

    // Render all calibrated measurements & annotations
    const drawShape = (
      tool: DicomTool,
      pts: { x: number; y: number }[],
      label: string,
      color: string,
    ) => {
      if (pts.length === 0) return;
      const sPts = pts.map((p) => voxelToScreen(p.x, p.y, cw, ch));
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.7;
      ctx.font = '600 11px "JetBrains Mono", monospace';

      const drawLabelTag = (tx: number, ty: number, txt: string) => {
        if (!txt) return;
        ctx.fillStyle = 'rgba(3, 21, 34, 0.88)';
        const tw = ctx.measureText(txt).width;
        ctx.fillRect(tx - 3, ty - 11, tw + 8, 15);
        ctx.fillStyle = color;
        ctx.fillText(txt, tx + 1, ty);
      };

      if (['length', 'calibrate', 'measure3d'].includes(tool) && sPts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        ctx.lineTo(sPts[1].x, sPts[1].y);
        ctx.stroke();
        for (const p of sPts.slice(0, 2)) {
          ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
        }
        drawLabelTag(sPts[1].x + 8, sPts[1].y - 6, label);
      } else if (tool === 'arrow' && sPts.length >= 2) {
        const p0 = sPts[0], p1 = sPts[1];
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        // Arrowhead at p1
        const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        const head = 10;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p1.x - head * Math.cos(ang - 0.4), p1.y - head * Math.sin(ang - 0.4));
        ctx.lineTo(p1.x - head * Math.cos(ang + 0.4), p1.y - head * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
        drawLabelTag(p0.x + 6, p0.y - 6, label);
      } else if (tool === 'bidirectional' && sPts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        ctx.lineTo(sPts[1].x, sPts[1].y);
        const mx = (sPts[0].x + sPts[1].x) / 2;
        const my = (sPts[0].y + sPts[1].y) / 2;
        const dx = (sPts[1].x - sPts[0].x) * 0.35;
        const dy = (sPts[1].y - sPts[0].y) * 0.35;
        ctx.moveTo(mx - dy, my + dx);
        ctx.lineTo(mx + dy, my - dx);
        ctx.stroke();
        drawLabelTag(sPts[1].x + 8, sPts[1].y - 6, label);
      } else if (tool === 'perpendicular' && sPts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        ctx.lineTo(sPts[1].x, sPts[1].y);
        ctx.stroke();
        if (sPts.length >= 3) {
          // Project p2 onto segment p0-p1
          const vx = sPts[1].x - sPts[0].x, vy = sPts[1].y - sPts[0].y;
          const len2 = vx * vx + vy * vy || 1;
          const t = ((sPts[2].x - sPts[0].x) * vx + (sPts[2].y - sPts[0].y) * vy) / len2;
          const projX = sPts[0].x + t * vx;
          const projY = sPts[0].y + t * vy;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(sPts[2].x, sPts[2].y);
          ctx.lineTo(projX, projY);
          ctx.stroke();
          ctx.setLineDash([]);
          drawLabelTag(sPts[2].x + 6, sPts[2].y - 6, label);
        }
      } else if ((tool === 'parallel' || tool === 'evans_index' || tool === 'stenosis' || tool === 'ctr') && sPts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        ctx.lineTo(sPts[1].x, sPts[1].y);
        if (sPts.length >= 4) {
          ctx.moveTo(sPts[2].x, sPts[2].y);
          ctx.lineTo(sPts[3].x, sPts[3].y);
        } else if (sPts.length === 3 && tool === 'parallel') {
          const dx = sPts[1].x - sPts[0].x;
          const dy = sPts[1].y - sPts[0].y;
          ctx.moveTo(sPts[2].x - dx / 2, sPts[2].y - dy / 2);
          ctx.lineTo(sPts[2].x + dx / 2, sPts[2].y + dy / 2);
        }
        ctx.stroke();
        sPts.forEach((p) => {
          ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
        });
        const anchor = sPts[sPts.length - 1];
        drawLabelTag(anchor.x + 8, anchor.y - 6, label);
      } else if (tool === 'midline_shift' && sPts.length >= 2) {
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        ctx.lineTo(sPts[1].x, sPts[1].y);
        ctx.stroke();
        ctx.setLineDash([]);
        if (sPts.length >= 3) {
          const vx = sPts[1].x - sPts[0].x, vy = sPts[1].y - sPts[0].y;
          const len2 = vx * vx + vy * vy || 1;
          const t = ((sPts[2].x - sPts[0].x) * vx + (sPts[2].y - sPts[0].y) * vy) / len2;
          ctx.strokeStyle = '#FFAA00';
          ctx.beginPath();
          ctx.moveTo(sPts[2].x, sPts[2].y);
          ctx.lineTo(sPts[0].x + t * vx, sPts[0].y + t * vy);
          ctx.stroke();
          drawLabelTag(sPts[2].x + 8, sPts[2].y - 6, label);
        }
      } else if (tool === 'abc2' && sPts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        ctx.lineTo(sPts[1].x, sPts[1].y);
        if (sPts.length >= 4) {
          ctx.moveTo(sPts[2].x, sPts[2].y);
          ctx.lineTo(sPts[3].x, sPts[3].y);
        }
        ctx.stroke();
        const anchor = sPts[sPts.length - 1];
        drawLabelTag(anchor.x + 8, anchor.y - 6, label);
      } else if (tool === 'angle' || tool === 'cobb' || tool === 'polyline' || tool === 'draw' || tool === 'cpr_path') {
        ctx.beginPath();
        sPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
        if (tool !== 'draw') {
          for (const p of sPts) {
            ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
          }
        }
        if (label && sPts.length >= 2) {
          const anchor = tool === 'polyline' ? sPts[sPts.length - 1] : sPts[1];
          drawLabelTag(anchor.x + 8, anchor.y - 6, label);
        }
      } else if (tool === 'rect' && sPts.length >= 2) {
        const x = Math.min(sPts[0].x, sPts[1].x);
        const y = Math.min(sPts[0].y, sPts[1].y);
        const w = Math.abs(sPts[1].x - sPts[0].x);
        const h = Math.abs(sPts[1].y - sPts[0].y);
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = 'rgba(0, 217, 245, 0.08)';
        ctx.fillRect(x, y, w, h);
        drawLabelTag(x, y - 5, label);
      } else if (tool === 'ellipse' && sPts.length >= 2) {
        const cx = (sPts[0].x + sPts[1].x) / 2;
        const cy = (sPts[0].y + sPts[1].y) / 2;
        const rx = Math.max(2, Math.abs(sPts[1].x - sPts[0].x) / 2);
        const ry = Math.max(2, Math.abs(sPts[1].y - sPts[0].y) / 2);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0, 217, 245, 0.08)';
        ctx.fill();
        drawLabelTag(cx - 25, cy - ry - 6, label);
      } else if (tool === 'circle' && sPts.length >= 2) {
        const r = Math.max(3, Math.hypot(sPts[1].x - sPts[0].x, sPts[1].y - sPts[0].y));
        ctx.beginPath();
        ctx.arc(sPts[0].x, sPts[0].y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0, 217, 245, 0.08)';
        ctx.fill();
        drawLabelTag(sPts[0].x - 20, sPts[0].y - r - 6, label);
      } else if (['freehand', 'polygon', 'spline', 'contour'].includes(tool) && sPts.length >= 2) {
        const renderPts = tool === 'spline' && sPts.length >= 3 ? sampleClosedSpline(sPts, 6) : sPts;
        ctx.beginPath();
        renderPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        if (tool !== 'contour' || sPts.length >= 4) ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 170, 0, 0.1)';
        ctx.fill();
        drawLabelTag(sPts[0].x, sPts[0].y - 5, label);
      } else if (['probe', 'text', 'marker', 'landmark'].includes(tool)) {
        const p = sPts[0];
        ctx.beginPath();
        if (tool === 'marker' || tool === 'landmark') {
          ctx.moveTo(p.x - 6, p.y); ctx.lineTo(p.x + 6, p.y);
          ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x, p.y + 6);
          ctx.stroke();
          ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.stroke();
        }
        drawLabelTag(p.x + 10, p.y - 2, label);
      }
      ctx.restore();
    };

    measurements
      .filter((m) => !m.hidden && m.plane === plane && m.sliceIndex === sliceIndex)
      .forEach((m) => drawShape(m.toolType, m.points, m.label || m.valueDisplay, m.color || '#FFAA00'));

    if (draftPoints.length > 0) {
      drawShape(activeTool, draftPoints, '', '#00D9F5');
    }

    // Standard (2x) & Advanced (4x Crisp) Magnifier Lens
    if ((activeTool === 'magnifier' || activeTool === 'magnifier_adv') && hoverInfo) {
      const isAdv = activeTool === 'magnifier_adv';
      const magR = isAdv ? 68 : 54;
      const srcSize = isAdv ? 14 : 26;
      ctx.save();
      ctx.beginPath();
      ctx.arc(hoverInfo.sx, hoverInfo.sy, magR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#000';
      ctx.fillRect(hoverInfo.sx - magR, hoverInfo.sy - magR, magR * 2, magR * 2);
      ctx.imageSmoothingEnabled = !isAdv;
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
      ctx.strokeStyle = isAdv ? '#FFAA00' : '#00D9F5';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }, [
    sliceData,
    fusionSlice,
    fusionVolume,
    fusionOpacity,
    fusionOffset,
    segMask,
    segMaskVersion,
    segColor,
    segOpacity,
    windowWidth,
    windowCenter,
    zoom,
    pan,
    invert,
    rotation,
    flipH,
    flipV,
    imageSettings,
    showCrosshair,
    crosshairVoxel,
    measurements,
    draftPoints,
    activeTool,
    hoverInfo,
    plane,
    sliceIndex,
    volume,
    geom.spacingX,
    showReferenceRuler,
    isCPR,
    cprPath,
    isActive,
    canvasExportRef,
  ]);

  const finalizeMeasurement = (pts: { x: number; y: number; z?: number }[], tool: DicomTool) => {
    const calTag = volume.calibrated ? '' : ' (uncal)';
    const unitIntensity = volume.isCT ? 'HU' : 'SI';

    if (tool === 'length' && pts.length >= 2) {
      const dist = Math.hypot((pts[1].x - pts[0].x) * geom.spacingX, (pts[1].y - pts[0].y) * geom.spacingY);
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'length',
        points: pts.slice(0, 2),
        valueDisplay: `${dist.toFixed(1)} mm${calTag}`,
        units: 'mm',
      });
    } else if (tool === 'calibrate' && pts.length >= 2) {
      const pxDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const currentMm = Math.hypot((pts[1].x - pts[0].x) * geom.spacingX, (pts[1].y - pts[0].y) * geom.spacingY);
      if (pxDist > 2) {
        const known = window.prompt(`Measured ${currentMm.toFixed(1)} mm. Enter true physical distance (mm) to recalibrate spacing:`, currentMm.toFixed(1));
        const parsedMm = known ? parseFloat(known) : NaN;
        if (Number.isFinite(parsedMm) && parsedMm > 0) {
          onCalibrateSpacing?.(parsedMm / currentMm);
        }
      }
    } else if (tool === 'bidirectional' && pts.length >= 2) {
      const major = Math.hypot((pts[1].x - pts[0].x) * geom.spacingX, (pts[1].y - pts[0].y) * geom.spacingY);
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
    } else if (tool === 'polyline' && pts.length >= 2) {
      let total = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        total += Math.hypot((pts[i + 1].x - pts[i].x) * geom.spacingX, (pts[i + 1].y - pts[i].y) * geom.spacingY);
      }
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'polyline',
        points: pts,
        valueDisplay: `${total.toFixed(1)} mm${calTag}`,
        units: 'mm',
      });
    } else if (tool === 'perpendicular' && pts.length >= 3) {
      const perpMm = computeMidlineShiftMm(pts[0], pts[1], pts[2], geom.spacingX, geom.spacingY);
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'perpendicular',
        points: pts.slice(0, 3),
        valueDisplay: `⊥ ${perpMm.toFixed(1)} mm${calTag}`,
        units: 'mm',
      });
    } else if (tool === 'midline_shift' && pts.length >= 3) {
      const shiftMm = computeMidlineShiftMm(pts[0], pts[1], pts[2], geom.spacingX, geom.spacingY);
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'midline_shift',
        points: pts.slice(0, 3),
        valueDisplay: `Midline Shift: ${shiftMm.toFixed(1)} mm${calTag}`,
        units: 'mm',
        color: '#FFAA00',
      });
    } else if (tool === 'parallel' && pts.length >= 3) {
      const gapMm = computeMidlineShiftMm(pts[0], pts[1], pts[2], geom.spacingX, geom.spacingY);
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'parallel',
        points: pts.slice(0, 3),
        valueDisplay: `Parallel Gap: ${gapMm.toFixed(1)} mm${calTag}`,
        units: 'mm',
      });
    } else if (tool === 'evans_index' && pts.length >= 4) {
      const d1 = Math.hypot((pts[1].x - pts[0].x) * geom.spacingX, (pts[1].y - pts[0].y) * geom.spacingY);
      const d2 = Math.hypot((pts[3].x - pts[2].x) * geom.spacingX, (pts[3].y - pts[2].y) * geom.spacingY);
      const evans = d2 > 0 ? d1 / d2 : 0;
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'evans_index',
        points: pts.slice(0, 4),
        valueDisplay: `Evans Index: ${evans.toFixed(2)} (${evans > 0.3 ? '>0.30 Ventriculomegaly' : 'Normal'})`,
        units: 'ratio',
        color: evans > 0.3 ? '#F43F5E' : '#34D399',
      });
    } else if (tool === 'ctr' && pts.length >= 4) {
      const d1 = Math.hypot((pts[1].x - pts[0].x) * geom.spacingX, (pts[1].y - pts[0].y) * geom.spacingY);
      const d2 = Math.hypot((pts[3].x - pts[2].x) * geom.spacingX, (pts[3].y - pts[2].y) * geom.spacingY);
      const ctr = d2 > 0 ? d1 / d2 : 0;
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'ctr',
        points: pts.slice(0, 4),
        valueDisplay: `CTR: ${ctr.toFixed(2)} (${(ctr * 100).toFixed(0)}%)`,
        units: 'ratio',
      });
    } else if (tool === 'stenosis' && pts.length >= 4) {
      const refMm = Math.hypot((pts[1].x - pts[0].x) * geom.spacingX, (pts[1].y - pts[0].y) * geom.spacingY);
      const minMm = Math.hypot((pts[3].x - pts[2].x) * geom.spacingX, (pts[3].y - pts[2].y) * geom.spacingY);
      const pct = computeStenosisPercent(refMm, minMm);
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'stenosis',
        points: pts.slice(0, 4),
        valueDisplay: `Stenosis: ${pct.toFixed(0)}% (${minMm.toFixed(1)}/${refMm.toFixed(1)} mm)`,
        units: '%',
        color: pct >= 70 ? '#F43F5E' : '#FFAA00',
      });
    } else if (tool === 'abc2' && pts.length >= 4) {
      const aMm = Math.hypot((pts[1].x - pts[0].x) * geom.spacingX, (pts[1].y - pts[0].y) * geom.spacingY);
      const bMm = Math.hypot((pts[3].x - pts[2].x) * geom.spacingX, (pts[3].y - pts[2].y) * geom.spacingY);
      const sliceCountStr = window.prompt(`Axes A=${aMm.toFixed(1)}mm, B=${bMm.toFixed(1)}mm. Enter hematoma slice count (each ${geom.sliceThickness.toFixed(1)}mm):`, '4');
      const slicesN = Math.max(1, parseFloat(sliceCountStr || '4') || 4);
      const cMm = slicesN * geom.sliceThickness;
      const volMl = computeAbc2VolumeMl(aMm, bMm, cMm);
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'abc2',
        points: pts.slice(0, 4),
        valueDisplay: `ABC/2 Vol: ${volMl.toFixed(1)} mL (${aMm.toFixed(0)}×${bMm.toFixed(0)}×${cMm.toFixed(0)} mm)`,
        units: 'mL',
        color: '#F43F5E',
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
    } else if ((tool === 'rect' || tool === 'ellipse' || tool === 'circle') && pts.length >= 2) {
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
        roiSamples: stats.samples,
      });
    } else if (['freehand', 'polygon', 'spline', 'contour'].includes(tool) && pts.length >= 3) {
      const finalPts = tool === 'spline' ? sampleClosedSpline(pts, 4) : pts;
      const stats = computeRoiStats(
        sliceData.values,
        sliceData.cols,
        sliceData.rows,
        0, 0, 0, 0,
        'polygon',
        geom.spacingX,
        geom.spacingY,
        finalPts,
      );
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: tool,
        points: pts,
        valueDisplay: `${stats.areaMm2.toFixed(1)} mm² (P:${stats.perimeterMm.toFixed(1)}mm) · μ ${stats.mean.toFixed(0)} ${unitIntensity}`,
        units: 'mm2',
        roiSamples: stats.samples,
      });
    } else if (tool === 'draw' && pts.length >= 2) {
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'draw',
        points: pts,
        valueDisplay: 'Freehand Sketch',
        units: 'note',
        color: '#00D9F5',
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
      const note = window.prompt('Arrow Annotation label:', 'Key Finding') || 'Key Finding';
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: 'arrow',
        points: pts.slice(0, 2),
        valueDisplay: note,
        label: note,
        units: 'note',
        color: '#00D9F5',
      });
    } else if (['text', 'marker', 'landmark'].includes(tool) && pts.length >= 1) {
      const defaultTxt = tool === 'landmark' ? 'L4 / AC-PC' : tool === 'marker' ? 'Point' : 'Note';
      const note = window.prompt(`Enter ${tool} label:`, defaultTxt) || defaultTxt;
      onAddMeasurement({
        id: `m-${Date.now()}`,
        plane,
        sliceIndex,
        toolType: tool,
        points: [pts[0]],
        valueDisplay: note,
        label: note,
        units: 'note',
        color: '#00D9F5',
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

    if ((activeTool === 'seg_brush' || activeTool === 'seg_eraser') && onPaintSegmentation) {
      setDragging(true);
      onPaintSegmentation(plane, sliceIndex, pos.x, pos.y, activeTool === 'seg_eraser');
      return;
    }

    if (activeTool === 'seg_grow' && onSeedRegionGrow) {
      onSeedRegionGrow(plane, sliceIndex, pos.x, pos.y);
      return;
    }

    if (activeTool === 'cpr_path' && onUpdateCprPath) {
      const next = [...cprPath, { x: pos.x, y: pos.y }];
      onUpdateCprPath(next);
      return;
    }

    if (activeTool === 'measure3d') {
      if (!measure3dFirst) {
        setMeasure3dFirst({ x: pos.x, y: pos.y, z: sliceIndex });
      } else {
        const dx = (pos.x - measure3dFirst.x) * geom.spacingX;
        const dy = (pos.y - measure3dFirst.y) * geom.spacingY;
        const dz = (sliceIndex - measure3dFirst.z) * geom.sliceThickness;
        const d3 = Math.hypot(dx, dy, dz);
        onAddMeasurement({
          id: `m-${Date.now()}`,
          plane,
          sliceIndex,
          toolType: 'measure3d',
          points: [{ x: measure3dFirst.x, y: measure3dFirst.y }, { x: pos.x, y: pos.y }],
          valueDisplay: `3D: ${d3.toFixed(1)} mm (Δz=${Math.abs(dz).toFixed(1)}mm)`,
          units: 'mm',
          color: '#00D9F5',
        });
        setMeasure3dFirst(null);
      }
      return;
    }

    if (['probe', 'text', 'marker', 'landmark'].includes(activeTool)) {
      finalizeMeasurement([{ x: pos.x, y: pos.y }], activeTool);
      return;
    }

    if (['angle', 'cobb', 'perpendicular', 'parallel', 'midline_shift'].includes(activeTool)) {
      const nextPts = [...draftPoints, { x: pos.x, y: pos.y }];
      if (nextPts.length >= 3) {
        finalizeMeasurement(nextPts, activeTool);
        setDraftPoints([]);
      } else {
        setDraftPoints(nextPts);
      }
      return;
    }

    if (['evans_index', 'abc2', 'stenosis', 'ctr'].includes(activeTool)) {
      const nextPts = [...draftPoints, { x: pos.x, y: pos.y }];
      if (nextPts.length >= 4) {
        finalizeMeasurement(nextPts, activeTool);
        setDraftPoints([]);
      } else {
        setDraftPoints(nextPts);
      }
      return;
    }

    if (['polyline', 'polygon', 'spline', 'contour'].includes(activeTool)) {
      setDraftPoints((prev) => [...prev, { x: pos.x, y: pos.y }]);
      return;
    }

    if (['length', 'calibrate', 'bidirectional', 'rect', 'ellipse', 'circle', 'arrow', 'freehand', 'draw'].includes(activeTool)) {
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

  const handleDoubleClick = () => {
    if (['polyline', 'polygon', 'spline', 'contour'].includes(activeTool) && draftPoints.length >= 2) {
      finalizeMeasurement(draftPoints, activeTool);
      setDraftPoints([]);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const pos = screenToVoxel(e.clientX, e.clientY);
    const ix = Math.max(0, Math.min(sliceData.cols - 1, Math.round(pos.x)));
    const iy = Math.max(0, Math.min(sliceData.rows - 1, Math.round(pos.y)));
    const val = sliceData.values[iy * sliceData.cols + ix];
    setHoverInfo({ x: pos.x, y: pos.y, val, sx: pos.sx, sy: pos.sy });

    if (!dragging) return;

    if ((activeTool === 'seg_brush' || activeTool === 'seg_eraser') && onPaintSegmentation) {
      onPaintSegmentation(plane, sliceIndex, pos.x, pos.y, activeTool === 'seg_eraser');
      return;
    }

    if (['length', 'calibrate', 'bidirectional', 'rect', 'ellipse', 'circle', 'arrow'].includes(activeTool)) {
      setDraftPoints((prev) => (prev.length > 0 ? [prev[0], { x: pos.x, y: pos.y }] : prev));
      return;
    }
    if (activeTool === 'freehand' || activeTool === 'draw') {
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
      onZoomChange(Math.max(0.4, Math.min(8, Number((dragStart.zoom * (1 - dy * 0.005)).toFixed(2)))));
    } else if (activeTool === 'scroll') {
      const deltaSlices = Math.round(dy / 6);
      const next = Math.max(0, Math.min(geom.maxSlice, dragStart.slice + deltaSlices));
      if (next !== sliceIndex) onSliceChange(next);
    }
  };

  const handleMouseUp = () => {
    if (dragging && ['length', 'calibrate', 'bidirectional', 'rect', 'ellipse', 'circle', 'arrow', 'freehand', 'draw'].includes(activeTool)) {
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
      onDoubleClick={handleDoubleClick}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        setHoverInfo(null);
        handleMouseUp();
      }}
      onWheel={handleWheel}
      onDragOver={(e) => {
        if (onDropSeries) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!onDropSeries) return;
        const raw = e.dataTransfer.getData('application/x-bongo-series');
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          onDropSeries(parsed.seriesIndex, parsed.plane);
        } catch {
          // ignore
        }
      }}
      className={`relative w-full h-full bg-black select-none overflow-hidden border ${
        isActive ? 'border-[#00D9F5]/75' : 'border-slate-800'
      }`}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />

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

          <div className="pointer-events-none absolute top-2.5 left-3 font-mono text-[11px] leading-snug text-slate-200/90 space-y-0.5">
            <div className="font-bold text-white">{patientInfo.studyDesc}</div>
            <div>
              {isCPR ? 'Curved MPR (CPR)' : plane} · {seriesInfo?.seriesDescription || volume.modality}
              {projection !== 'Normal' ? ` · ${projection} (${slabThickness})` : ''}
              {(Math.abs(obliquePitch) >= 0.5 || Math.abs(obliqueRoll) >= 0.5) ? ` · Oblique (${obliquePitch}°/${obliqueRoll}°)` : ''}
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
              <div className="tabular-nums text-slate-300">kVp: {seriesMetaFallback(seriesInfo)} · CT Scale: HU</div>
            )}
          </div>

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

          <div className="pointer-events-none absolute bottom-2.5 left-3 font-mono text-[11px] leading-snug text-slate-200/90 tabular-nums space-y-0.5">
            <div>
              W: {windowWidth} · L: {windowCenter} · Zoom: {Math.round(zoom * 100)}%
              {imageSettings.colorMap !== 'grayscale' ? ` · ${imageSettings.colorMap}` : ''}
              {imageSettings.edgeEnhance ? ' · Edge+' : ''}
              {imageSettings.noiseReduce ? ' · Smooth' : ''}
            </div>
            {!compact && (
              <div className="text-slate-400">
                Loc: {slicePosMm} mm · Thk: {geom.sliceThickness.toFixed(1)} mm · FOV: {fovMm} mm · {sliceData.cols}×{sliceData.rows} ·{' '}
                <span className={volume.isRealDicom ? 'text-emerald-400' : 'text-amber-300'}>
                  {volume.isRealDicom ? 'Real DICOM' : 'Demo Volume'}
                </span>
              </div>
            )}
          </div>

          <div className="pointer-events-none absolute bottom-2.5 right-3 font-mono text-[11px] text-right tabular-nums space-y-0.5">
            {hoverInfo && (
              <div className="text-[#FFAA00]">
                ({Math.round(hoverInfo.x)}, {Math.round(hoverInfo.y)}) · {hoverInfo.val}{' '}
                {volume.isCT ? 'HU' : 'SI'}
              </div>
            )}
            {measure3dFirst && (
              <div className="text-[#00D9F5]">3D Pt1 set @ Im#{measure3dFirst.z + 1} — Click Pt2</div>
            )}
            {['polyline', 'polygon', 'spline', 'contour'].includes(activeTool) && draftPoints.length > 0 && (
              <div className="text-[#00D9F5]">Click vertices · Double-click to close/finish</div>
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

function seriesMetaFallback(info?: { kvp?: number | null }) {
  return info?.kvp ?? '—';
}
