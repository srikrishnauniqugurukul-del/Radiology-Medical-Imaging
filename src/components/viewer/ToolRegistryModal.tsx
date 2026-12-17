// src/components/viewer/ToolRegistryModal.tsx
import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, ShieldAlert, X } from 'lucide-react';
import { VIEWER_TOOL_REGISTRY } from '../../lib/viewerToolRegistry';
import { getToolIcon } from './toolIcons';

interface ToolRegistryModalProps {
  open: boolean;
  onClose: () => void;
}

export function ToolRegistryModal({ open, onClose }: ToolRegistryModalProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | 'implemented' | 'unsupported'>('all');

  const counts = useMemo(() => {
    const impl = VIEWER_TOOL_REGISTRY.filter((t) => t.implementationStatus === 'implemented').length;
    const part = VIEWER_TOOL_REGISTRY.filter((t) => t.implementationStatus === 'partial').length;
    const unsup = VIEWER_TOOL_REGISTRY.filter((t) => t.implementationStatus === 'unsupported').length;
    return { total: VIEWER_TOOL_REGISTRY.length, impl, part, unsup };
  }, []);

  const rows = useMemo(
    () =>
      VIEWER_TOOL_REGISTRY.filter((t) =>
        filterStatus === 'all' ? true : t.implementationStatus === filterStatus,
      ),
    [filterStatus],
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[86vh] bg-[#031522] border border-[#00D9F5]/45 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#061E30] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#FFAA00]" />
              <span>Bongo IQ Viewer Pro — Clinical Tool Validation Registry</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Transparent audit of calibrated capabilities, supported modalities, test status, and intentionally disabled features.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#031522] border border-white/10 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-4 py-2.5 bg-[#082B40]/50 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 font-mono">
            <span className="text-slate-300">Total Audited: <strong className="text-white">{counts.total}</strong></span>
            <span className="text-emerald-400">Implemented: <strong>{counts.impl}</strong></span>
            <span className="text-[#FFAA00]">Partial: <strong>{counts.part}</strong></span>
            <span className="text-slate-400">Disabled/Unsupported: <strong>{counts.unsup}</strong></span>
          </div>
          <div className="flex items-center gap-1.5">
            {(['all', 'implemented', 'unsupported'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterStatus(f)}
                className={`px-2.5 py-1 rounded-lg capitalize font-semibold ${
                  filterStatus === f ? 'bg-[#087CF0] text-white' : 'bg-[#031522] text-slate-300 border border-white/10'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-auto p-3">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 px-2">Tool Name</th>
                <th className="py-2 px-2">Menu</th>
                <th className="py-2 px-2">Modalities</th>
                <th className="py-2 px-2">Dependencies</th>
                <th className="py-2 px-2">Status</th>
                <th className="py-2 px-2">Validation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rows.map((tool) => (
                <tr key={tool.id} className="hover:bg-[#061E30]/60">
                  <td className="py-2 px-2 font-medium text-white">
                    <div className="flex items-center gap-2">
                      <span className="text-[#00D9F5] shrink-0">{getToolIcon(tool.id, 'w-4 h-4')}</span>
                      <span>{tool.name}</span>
                    </div>
                    {tool.disabledReason && (
                      <div className="text-[10px] text-amber-300/90 mt-0.5 pl-6">{tool.disabledReason}</div>
                    )}
                  </td>
                  <td className="py-2 px-2 text-slate-300 font-mono text-[11px]">{tool.menuGroup}</td>
                  <td className="py-2 px-2 font-mono text-[11px] text-[#00D9F5]">{tool.supportedModalities.join(', ')}</td>
                  <td className="py-2 px-2 text-slate-400 text-[11px]">{tool.requiredDependencies.join(' · ')}</td>
                  <td className="py-2 px-2">
                    {tool.implementationStatus === 'implemented' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                        <Lock className="w-3.5 h-3.5" /> {tool.implementationStatus}
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-2 font-mono text-[10px] text-slate-300">{tool.validationStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-2.5 bg-[#061E30] border-t border-white/10 text-[11px] text-amber-300/90 flex items-center justify-between">
          <span>
            Clinical Validation Disclaimer: Calibrated geometry requires verified DICOM PixelSpacing tags. Tools marked Unsupported or Requiring Clinical Validation must never be used alone for primary diagnostic sign-off.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-[#087CF0] text-white font-semibold shrink-0 ml-3"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
