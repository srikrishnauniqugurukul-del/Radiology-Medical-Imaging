// src/components/BongoLogo.tsx
import React from 'react';

export const BONGO_LOGO_SRC = '/assets/aistudio/ChatGPT_Image_Dec_8__2026__12_32_02_AM_93c5a0da.png';
export const BONGO_BRAIN_HERO_SRC =
  '/assets/aistudio/to5g-ApbBMuzFGUO7KAwaDSgQeTUBKqiBcfyLUN3jXw57Orp48Im0JZbWbL8x0X27tKI80Ie8R6e3vf9hc0Q6CQmKxblcH0kl7IWtoRHYmtBAysDBGH-TPrGJ4P-lBq6rUiWl5-Ly_UqDZ8RTeBk63iN8_CnO3Wcg3DKx75QLuvWZxEIiW_3edf1bca.jpg';

interface BongoLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
}

export function BongoLogo({ variant = 'dark', size = 'md', showSubtitle = false }: BongoLogoProps) {
  const imgClass =
    size === 'sm' ? 'h-7 w-auto' : size === 'lg' ? 'h-12 w-auto' : 'h-9 w-auto';
  const textClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5 select-none shrink-0">
      <img
        src={BONGO_LOGO_SRC}
        alt="Bongo IQ Logo"
        referrerPolicy="no-referrer"
        className={`${imgClass} object-contain shrink-0`}
      />
      <div className="leading-tight">
        <div className={`font-display font-extrabold tracking-tight whitespace-nowrap ${textClass}`}>
          <span className={variant === 'dark' ? 'text-white' : 'text-[#061E30]'}>Bongo </span>
          <span className="text-[#FFAA00]">IQ</span>
        </div>
        {showSubtitle && (
          <div className={`text-[11px] font-medium ${variant === 'dark' ? 'text-slate-300' : 'text-slate-600'}`}>
            Radiology &amp; Neuroimaging Platform
          </div>
        )}
      </div>
    </div>
  );
}
