// src/components/viewer/ViewerDropdownToolbar.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Box,
  ChevronDown,
  ChevronRight,
  Columns2,
  Compass,
  Download,
  FlaskConical,
  GitCompare,
  Home,
  Lock,
  Pencil,
  Ruler,
  Shapes,
  Sliders,
  Star,
  SunMedium,
} from 'lucide-react';
import {
  VIEWER_TOOL_REGISTRY,
  type MenuGroup,
  type ViewerToolDefinition,
} from '../../lib/viewerToolRegistry';
import { getToolIcon } from './toolIcons';

const SUBMENU_ICONS: Record<string, string> = {
  'Window Presets': 'wwwl',
  'LUT & Color': 'colormap',
  Orientation: 'rotate_cw',
  'Filters & Display': 'edge_enhance',
  'ROI & Intensity': 'rect',
  'Multiplanar (MPR)': 'mpr_orthogonal',
  Neuroimaging: 'preset_brain',
  'Vascular & Cardiac': 'vasc_stenosis',
  'Orthopedic & Spine': 'ortho_cobb',
  'Oncology & PET/NM': 'onc_recist',
  'Mammo / US / RT Extensions': 'mammo_cad',
};

const MENU_GROUPS: { group: MenuGroup; icon: React.ComponentType<{ className?: string }> }[] = [
  { group: 'Navigate', icon: Compass },
  { group: 'Image', icon: SunMedium },
  { group: 'Measure', icon: Ruler },
  { group: 'Annotate', icon: Pencil },
  { group: 'MPR / 3D', icon: Box },
  { group: 'Segment', icon: Shapes },
  { group: 'Compare', icon: GitCompare },
  { group: 'Specialty', icon: FlaskConical },
  { group: 'Layout', icon: Columns2 },
  { group: 'Export', icon: Download },
];

interface ViewerDropdownToolbarProps {
  activeToolId: string;
  studyModality: string;
  favorites: string[];
  recentTools: string[];
  hiddenGroups: MenuGroup[];
  externalOpenGroup?: MenuGroup | null;
  onExternalOpenHandled?: () => void;
  onToggleFavorite: (toolId: string) => void;
  onToggleGroupVisibility: (group: MenuGroup) => void;
  onSelectTool: (tool: ViewerToolDefinition) => void;
  onNavigateHome: () => void;
}

export function ViewerDropdownToolbar({
  activeToolId,
  studyModality,
  favorites,
  recentTools,
  hiddenGroups,
  externalOpenGroup,
  onExternalOpenHandled,
  onToggleFavorite,
  onToggleGroupVisibility,
  onSelectTool,
  onNavigateHome,
}: ViewerDropdownToolbarProps) {
  const [openGroup, setOpenGroup] = useState<MenuGroup | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
  const [showCustomize, setShowCustomize] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (externalOpenGroup) {
      setOpenGroup(externalOpenGroup);
      setOpenSubmenu(null);
      setShowCustomize(false);
      onExternalOpenHandled?.();
    }
  }, [externalOpenGroup, onExternalOpenHandled]);

  // Strict rule: close dropdown on outside click or Escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
        setOpenSubmenu(null);
        setShowCustomize(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenGroup(null);
        setOpenSubmenu(null);
        setShowCustomize(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const isToolAvailableForModality = (tool: ViewerToolDefinition) => {
    if (tool.implementationStatus === 'unsupported') return false;
    if (tool.supportedModalities.includes('ALL')) return true;
    const mod = studyModality.toUpperCase();
    if (mod === 'MRI' && tool.supportedModalities.includes('MR')) return true;
    if ((mod === 'X-RAY' || mod === 'DX' || mod === 'CR') && tool.supportedModalities.some((m) => ['DX', 'CR'].includes(m))) return true;
    return tool.supportedModalities.includes(mod);
  };

  const favoriteToolDefs = useMemo(
    () => favorites.map((id) => VIEWER_TOOL_REGISTRY.find((t) => t.id === id)).filter(Boolean) as ViewerToolDefinition[],
    [favorites],
  );

  const recentToolDefs = useMemo(
    () => recentTools.slice(0, 5).map((id) => VIEWER_TOOL_REGISTRY.find((t) => t.id === id)).filter(Boolean) as ViewerToolDefinition[],
    [recentTools],
  );

  const renderToolRow = (tool: ViewerToolDefinition) => {
    const available = isToolAvailableForModality(tool);
    const isActive = activeToolId === tool.id || (tool.actionToolId && activeToolId === tool.actionToolId);
    const isFav = favorites.includes(tool.id);

    const disabledTooltip =
      tool.implementationStatus === 'unsupported'
        ? tool.disabledReason || 'Not supported on this client'
        : !available
          ? `Disabled for ${studyModality}: supported on ${tool.supportedModalities.join(', ')} only. ${tool.disabledReason || ''}`
          : tool.description;

    return (
      <div
        key={tool.id}
        className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors ${
          !available
            ? 'opacity-45 cursor-not-allowed text-slate-500'
            : isActive
              ? 'bg-[#087CF0]/35 text-[#00D9F5] border border-[#00D9F5]/50 shadow-sm shadow-[#00D9F5]/10'
              : 'text-slate-200 hover:bg-[#082B40] cursor-pointer'
        }`}
        title={disabledTooltip}
      >
        <button
          type="button"
          disabled={!available}
          onClick={() => {
            if (!available) return;
            onSelectTool(tool);
            setOpenGroup(null);
            setOpenSubmenu(null);
          }}
          className="flex-1 flex items-center justify-between gap-3 text-left min-w-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`shrink-0 flex items-center justify-center ${
                !available
                  ? 'text-slate-500'
                  : isActive
                    ? 'text-[#00D9F5]'
                    : tool.validationStatus === 'requires_clinical_validation'
                      ? 'text-[#FFAA00]'
                      : 'text-[#00D9F5]/90 group-hover:text-[#00D9F5]'
              }`}
            >
              {getToolIcon(tool.id, 'w-4 h-4')}
            </span>
            <span className="truncate font-medium">{tool.name}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {tool.implementationStatus === 'unsupported' && (
              <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 flex items-center gap-0.5">
                <Lock className="w-2.5 h-2.5" /> Locked
              </span>
            )}
            {tool.shortcut && (
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#031522] border border-white/10 text-slate-400">
                {tool.shortcut}
              </kbd>
            )}
          </div>
        </button>

        {available && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(tool.id);
            }}
            title={isFav ? 'Remove from Favorites' : 'Pin to Favorites'}
            className={`p-0.5 rounded transition-colors ${
              isFav ? 'text-[#FFAA00]' : 'text-slate-600 opacity-0 group-hover:opacity-100 hover:text-[#FFAA00]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-[#FFAA00]' : ''}`} />
          </button>
        )}
      </div>
    );
  };

  const renderMenuContent = (group: MenuGroup) => {
    const tools = VIEWER_TOOL_REGISTRY.filter((t) => t.menuGroup === group);
    const directTools = tools.filter((t) => !t.submenuGroup);
    const submenus = Array.from(new Set(tools.map((t) => t.submenuGroup).filter(Boolean))) as string[];

    return (
      <div className="absolute left-0 top-full mt-1.5 w-84 bg-[#061E30]/98 backdrop-blur-md border border-[#00D9F5]/45 rounded-xl shadow-2xl shadow-black/80 p-2 z-50">
        <div className="px-2 pb-1.5 mb-1 border-b border-white/10 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
          <span>{group} Tools</span>
          <span className="font-mono text-[#00D9F5]">{tools.filter(isToolAvailableForModality).length} active</span>
        </div>

        {/* Nested Submenus with Icons */}
        {submenus.length > 0 && (
          <div className="space-y-0.5 mb-1.5 pb-1.5 border-b border-white/10">
            {submenus.map((sub) => {
              const subTools = tools.filter((t) => t.submenuGroup === sub);
              const isOpen = openSubmenu === sub;
              const subIconId = SUBMENU_ICONS[sub] || 'pointer';
              return (
                <div
                  key={sub}
                  className="relative"
                  onMouseEnter={() => setOpenSubmenu(sub)}
                >
                  <button
                    type="button"
                    onClick={() => setOpenSubmenu(isOpen ? null : sub)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      isOpen ? 'bg-[#082B40] text-[#00D9F5]' : 'text-slate-200 hover:bg-[#082B40]/70'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="text-[#00D9F5]">{getToolIcon(subIconId, 'w-4 h-4')}</span>
                      <span>{sub}</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>

                  {isOpen && (
                    <div className="sm:absolute sm:left-full sm:top-0 sm:ml-1.5 w-full sm:w-84 bg-[#031522] border border-[#00D9F5]/40 rounded-xl shadow-2xl p-2 z-50 space-y-0.5">
                      <div className="px-2 pb-1 mb-1 border-b border-white/10 text-[10px] uppercase tracking-wider text-[#FFAA00] flex items-center gap-1.5">
                        {getToolIcon(subIconId, 'w-3.5 h-3.5')}
                        <span>{sub}</span>
                      </div>
                      {subTools.map(renderToolRow)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-0.5 max-h-[60vh] overflow-y-auto pr-0.5">
          {directTools.map(renderToolRow)}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={barRef}
      className="h-11 bg-[#031522] border-b border-[#00D9F5]/20 px-2.5 flex items-center justify-between gap-2 shrink-0 select-none relative z-40"
    >
      {/* Left: Home + Compact Single-Row Dropdown Menu Strip */}
      <div className="flex items-center gap-1 flex-wrap sm:flex-nowrap min-w-0">
        <button
          type="button"
          onClick={onNavigateHome}
          title="Return to Worklist / Dashboard"
          className="h-8 px-2.5 rounded-lg bg-[#061E30] border border-[#00D9F5]/30 text-slate-200 hover:text-[#00D9F5] hover:border-[#00D9F5] flex items-center justify-center shrink-0 transition-colors"
        >
          <Home className="w-4 h-4" />
        </button>

        {MENU_GROUPS.filter((g) => !hiddenGroups.includes(g.group)).map(({ group, icon: Icon }) => {
          const isOpen = openGroup === group;
          const groupTools = VIEWER_TOOL_REGISTRY.filter((t) => t.menuGroup === group);
          const hasActiveTool = groupTools.some(
            (t) => t.id === activeToolId || (t.actionToolId && t.actionToolId === activeToolId),
          );

          return (
            <div key={group} className="relative">
              <button
                type="button"
                onClick={() => {
                  setOpenGroup(isOpen ? null : group);
                  setOpenSubmenu(null);
                  setShowCustomize(false);
                }}
                className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  isOpen
                    ? 'bg-gradient-to-b from-[#082B40] to-[#031522] border-[#FFAA00] text-[#FFAA00] shadow-sm shadow-[#FFAA00]/20'
                    : hasActiveTool
                      ? 'bg-[#082B40] border-[#00D9F5]/60 text-[#00D9F5]'
                      : 'bg-[#061E30]/75 border-white/10 text-slate-200 hover:border-[#00D9F5]/40 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{group}</span>
                <ChevronDown className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && renderMenuContent(group)}
            </div>
          );
        })}
      </div>

      {/* Right: Favorites / Recent Quick Bar + Toolbar Preferences */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Pinned Favorites quick buttons (compact with tool icons) */}
        <div className="hidden xl:flex items-center gap-1 bg-[#061E30] border border-white/10 rounded-lg px-1.5 py-0.5">
          <Star className="w-3 h-3 text-[#FFAA00] fill-[#FFAA00] mr-0.5 shrink-0" />
          {favoriteToolDefs.slice(0, 5).map((tool) => {
            const active = activeToolId === tool.id || tool.actionToolId === activeToolId;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool)}
                title={`${tool.name}${tool.shortcut ? ` (${tool.shortcut})` : ''}`}
                className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  active ? 'bg-[#087CF0] text-white' : 'text-slate-300 hover:bg-[#082B40] hover:text-[#00D9F5]'
                }`}
              >
                {getToolIcon(tool.id, 'w-3 h-3 shrink-0')}
                <span>{tool.name.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        {/* Recent Tools & Customize Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowCustomize((v) => !v);
              setOpenGroup(null);
            }}
            title="Recently Used Tools & Customize Toolbar Groups"
            className={`h-8 px-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors ${
              showCustomize
                ? 'border-[#00D9F5] bg-[#082B40] text-[#00D9F5]'
                : 'border-white/10 bg-[#061E30] text-slate-300 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Customize</span>
          </button>

          {showCustomize && (
            <div className="absolute right-0 top-full mt-1.5 w-72 bg-[#061E30] border border-[#00D9F5]/40 rounded-xl shadow-2xl p-3 z-50 space-y-3 text-xs">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1">
                  <Activity className="w-3 h-3 text-[#00D9F5]" /> Recently Used Tools
                </div>
                {recentToolDefs.length === 0 ? (
                  <div className="text-[11px] text-slate-500">Select tools from menus to build recents.</div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {recentToolDefs.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          onSelectTool(t);
                          setShowCustomize(false);
                        }}
                        className="px-2 py-1 rounded bg-[#031522] border border-white/10 text-slate-200 hover:border-[#00D9F5] text-[11px] flex items-center gap-1.5"
                      >
                        <span className="text-[#00D9F5]">{getToolIcon(t.id, 'w-3 h-3')}</span>
                        <span>{t.name.split('(')[0].trim()}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-white/10 pt-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                  Visible Toolbar Menus
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {MENU_GROUPS.map(({ group }) => {
                    const visible = !hiddenGroups.includes(group);
                    return (
                      <label
                        key={group}
                        className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#031522] text-slate-300 cursor-pointer hover:text-white"
                      >
                        <input
                          type="checkbox"
                          checked={visible}
                          onChange={() => onToggleGroupVisibility(group)}
                          className="accent-[#00D9F5]"
                        />
                        <span className="truncate text-[11px]">{group}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
