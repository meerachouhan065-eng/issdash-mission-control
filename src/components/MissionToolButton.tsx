import React from 'react';

export const MissionToolButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }> = ({
  active,
  children,
  className = '',
  ...props
}) => (
  <button
    {...props}
    className={`h-9 min-w-9 px-2 border-l border-[#1A1C22] text-zinc-400 hover:text-white hover:bg-[#08090C] flex items-center justify-center gap-1.5 ${active ? 'border-t-2 border-t-white text-white' : ''} ${className}`}
  >
    {children}
  </button>
);
