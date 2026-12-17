// src/components/viewer/toolIcons.tsx
import React from 'react';
import {
  Activity,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpRight,
  Blend,
  Bone,
  Bookmark,
  Box,
  Brain,
  Brush,
  Camera,
  ChevronLeft,
  ChevronRight,
  Circle,
  Columns2,
  Columns3,
  Contrast,
  Crop,
  Crosshair,
  Droplet,
  Eraser,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flame,
  FlipHorizontal2,
  FlipVertical2,
  FolderArchive,
  Fullscreen,
  Gauge,
  GitCompare,
  Grid2x2,
  Grid3x3,
  Hand,
  HeartPulse,
  Image,
  Layers,
  Link2,
  MapPin,
  Maximize2,
  Minimize2,
  Monitor,
  MousePointer2,
  MoveDiagonal,
  Palette,
  PenTool,
  Pipette,
  Printer,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Rows2,
  Ruler,
  Save,
  Scan,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Square,
  SunMedium,
  Target,
  Type,
  Wand2,
  Waves,
  Wind,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface IconProps {
  className?: string;
}

// Custom Crisp Clinical Marking SVGs (matching Bongo IQ Viewer Pro Poster)
const SvgAngle = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M19 19H5L16 5" />
    <path d="M11 19a6 6 0 0 0-2.1-4.6" />
  </svg>
);

const SvgCobb = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 7l15-3" />
    <path d="M11 5.6v5.4" />
    <path d="M5 17l15 3" />
    <path d="M12 18.4V13" />
  </svg>
);

const SvgBidirectional = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 20L20 4" />
    <path d="M9 9l6 6" />
    <circle cx="4" cy="20" r="1.5" fill="currentColor" />
    <circle cx="20" cy="4" r="1.5" fill="currentColor" />
  </svg>
);

const SvgPolyline = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polyline points="4 17 9 7 15 14 20 5" />
    <circle cx="4" cy="17" r="1.5" fill="currentColor" />
    <circle cx="9" cy="7" r="1.5" fill="currentColor" />
    <circle cx="15" cy="14" r="1.5" fill="currentColor" />
    <circle cx="20" cy="5" r="1.5" fill="currentColor" />
  </svg>
);

const SvgPerpendicular = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 18h16" />
    <path d="M12 18V5" />
    <path d="M12 14h4v4" />
  </svg>
);

const SvgParallel = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 9l14-4" />
    <path d="M6 19l14-4" />
    <path d="M11 7l2 10" strokeDasharray="2 2" />
  </svg>
);

const SvgPolygon = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polygon points="12 3 20 9 17 20 7 20 4 9" />
  </svg>
);

const SvgEllipse = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <ellipse cx="12" cy="12" rx="9" ry="5.5" transform="rotate(-20 12 12)" />
  </svg>
);

const SvgFreehand = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M7 18c-3 0-4-4-2-7s5-7 8-6 6 4 5 8-3 6-6 5-3-1-5 0z" />
  </svg>
);

const SvgObliquePlane = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polygon points="4 14 14 4 20 10 10 20" />
    <path d="M9 9l6 6" strokeDasharray="2 2" />
  </svg>
);

const SvgCurvedMpr = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 19c2-9 6-14 15-14" />
    <path d="M9 19c1-5 4-9 10-9" strokeDasharray="2 2" />
  </svg>
);

const SvgMidline = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <ellipse cx="12" cy="12" rx="7" ry="9" />
    <path d="M12 3v18" strokeDasharray="2 2" />
    <path d="M12 11h4" />
    <circle cx="16" cy="11" r="1.2" fill="currentColor" />
  </svg>
);

export function getToolIcon(toolId: string, className = 'w-4 h-4'): React.ReactElement {
  switch (toolId) {
    // Navigate
    case 'pointer': return <MousePointer2 className={className} />;
    case 'pan': return <Hand className={className} />;
    case 'zoom': return <Search className={className} />;
    case 'zoom_in': return <ZoomIn className={className} />;
    case 'zoom_out': return <ZoomOut className={className} />;
    case 'magnifier': return <Search className={className} />;
    case 'magnifier_adv': return <ZoomIn className={className} />;
    case 'fit_viewport': return <Maximize2 className={className} />;
    case 'actual_size': return <Scan className={className} />;
    case 'scroll': return <Layers className={className} />;
    case 'first_slice': return <ArrowLeftToLine className={className} />;
    case 'last_slice': return <ArrowRightToLine className={className} />;
    case 'prev_slice': return <ChevronLeft className={className} />;
    case 'next_slice': return <ChevronRight className={className} />;
    case 'jump_slice': return <Target className={className} />;
    case 'reset_view': return <RotateCcw className={className} />;
    case 'fullscreen': return <Fullscreen className={className} />;

    // Image Processing & Window Presets
    case 'wwwl': return <SunMedium className={className} />;
    case 'auto_window': return <Wand2 className={className} />;
    case 'preset_brain': return <Brain className={className} />;
    case 'preset_stroke': return <Activity className={className} />;
    case 'preset_bone': return <Bone className={className} />;
    case 'preset_lung': return <Wind className={className} />;
    case 'preset_mediastinum': return <HeartPulse className={className} />;
    case 'preset_soft': return <Contrast className={className} />;
    case 'preset_liver': return <Droplet className={className} />;
    case 'invert': return <Contrast className={className} />;
    case 'lut_pipeline': return <SlidersHorizontal className={className} />;
    case 'colormap': return <Palette className={className} />;
    case 'gamma_bc': return <Gauge className={className} />;
    case 'rotate_cw': return <RotateCw className={className} />;
    case 'rotate_ccw': return <RotateCcw className={className} />;
    case 'flip_h': return <FlipHorizontal2 className={className} />;
    case 'flip_v': return <FlipVertical2 className={className} />;
    case 'shutter': return <Crop className={className} />;
    case 'overlay': return <Eye className={className} />;
    case 'interpolation': return <Waves className={className} />;
    case 'edge_enhance': return <Sparkles className={className} />;
    case 'noise_reduce': return <Blend className={className} />;

    // Measurements
    case 'length': return <Ruler className={className} />;
    case 'bidirectional': return <SvgBidirectional className={className} />;
    case 'polyline': return <SvgPolyline className={className} />;
    case 'angle': return <SvgAngle className={className} />;
    case 'cobb':
    case 'ortho_cobb': return <SvgCobb className={className} />;
    case 'perpendicular': return <SvgPerpendicular className={className} />;
    case 'parallel': return <SvgParallel className={className} />;
    case 'rect': return <Square className={className} />;
    case 'ellipse': return <SvgEllipse className={className} />;
    case 'circle': return <Circle className={className} />;
    case 'polygon': return <SvgPolygon className={className} />;
    case 'freehand': return <SvgFreehand className={className} />;
    case 'spline': return <Spline className={className} />;
    case 'probe': return <Pipette className={className} />;
    case 'calibrate': return <MoveDiagonal className={className} />;
    case 'ruler_ref': return <Ruler className={className} />;
    case 'pet_suv': return <Flame className={className} />;

    // Annotations
    case 'text': return <Type className={className} />;
    case 'arrow': return <ArrowUpRight className={className} />;
    case 'marker': return <MapPin className={className} />;
    case 'draw': return <PenTool className={className} />;
    case 'landmark': return <Target className={className} />;
    case 'contour': return <SvgFreehand className={className} />;
    case 'key_image': return <Bookmark className={className} />;
    case 'save_pr': return <Save className={className} />;

    // MPR / 3D
    case 'mpr_orthogonal': return <Layers className={className} />;
    case 'crosshair': return <Crosshair className={className} />;
    case 'mpr_oblique': return <SvgObliquePlane className={className} />;
    case 'mpr_curved':
    case 'cpr_path': return <SvgCurvedMpr className={className} />;
    case 'proj_mip': return <Sparkles className={className} />;
    case 'proj_minip': return <Minimize2 className={className} />;
    case 'proj_avgip': return <Layers className={className} />;
    case 'slab_thick': return <Rows2 className={className} />;
    case 'vr_3d': return <Box className={className} />;
    case 'sr_3d': return <ShieldCheck className={className} />;
    case 'clip_3d': return <Scissors className={className} />;
    case 'measure_3d':
    case 'measure3d': return <Ruler className={className} />;

    // Segmentation
    case 'seg_brush': return <Brush className={className} />;
    case 'seg_eraser': return <Eraser className={className} />;
    case 'seg_threshold': return <SlidersHorizontal className={className} />;
    case 'seg_grow': return <Wand2 className={className} />;
    case 'seg_interpolate': return <RefreshCw className={className} />;
    case 'seg_export': return <FileCode2 className={className} />;

    // Comparison
    case 'compare_side': return <GitCompare className={className} />;
    case 'compare_sync': return <Link2 className={className} />;
    case 'compare_fusion': return <Blend className={className} />;
    case 'compare_deformable': return <Waves className={className} />;

    // Specialty Clinical Modules
    case 'neuro_midline':
    case 'midline_shift': return <SvgMidline className={className} />;
    case 'neuro_evans':
    case 'evans_index': return <Brain className={className} />;
    case 'neuro_abc2':
    case 'abc2': return <Droplet className={className} />;
    case 'neuro_ventricle_seg': return <ShapesIcon className={className} />;
    case 'neuro_dti_perf': return <Activity className={className} />;
    case 'vasc_stenosis':
    case 'stenosis': return <HeartPulse className={className} />;
    case 'vasc_ctr':
    case 'ctr': return <HeartPulse className={className} />;
    case 'vasc_calcium': return <Bone className={className} />;
    case 'ortho_joint': return <MoveDiagonal className={className} />;
    case 'ortho_implant': return <Bone className={className} />;
    case 'onc_recist': return <Target className={className} />;
    case 'onc_suv_metrics': return <Flame className={className} />;
    case 'mammo_cad': return <Scan className={className} />;

    // Layouts
    case 'layout_1x1': return <Square className={className} />;
    case 'layout_1x2': return <Columns2 className={className} />;
    case 'layout_2x1': return <Rows2 className={className} />;
    case 'layout_2x2': return <Grid2x2 className={className} />;
    case 'layout_2x3': return <Columns3 className={className} />;
    case 'layout_3x3': return <Grid3x3 className={className} />;
    case 'layout_mpr3': return <Layers className={className} />;
    case 'layout_mpr3d': return <Box className={className} />;
    case 'layout_dual_monitor': return <Monitor className={className} />;

    // Exports
    case 'export_png': return <Camera className={className} />;
    case 'export_key_images': return <FileText className={className} />;
    case 'export_csv': return <FileSpreadsheet className={className} />;
    case 'export_sr_json': return <FileCode2 className={className} />;
    case 'export_deid': return <FolderArchive className={className} />;
    case 'export_send_report': return <Send className={className} />;
    case 'export_print': return <Printer className={className} />;

    default: return <Image className={className} />;
  }
}

function ShapesIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M8 6l4-3 4 3v5l-4 3-4-3z" />
      <circle cx="8" cy="17" r="3" />
      <rect x="14" y="14" width="6" height="6" rx="1" />
    </svg>
  );
}
