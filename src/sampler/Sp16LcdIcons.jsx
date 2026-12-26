'use client';

// SP-16 preview, classic view: the small header icons of the LCD (stroke glyphs, 14px grid).
import React from 'react';

export function Ico({ k }) {
  const common = {
    viewBox: '0 0 14 14', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  };
  if (k === 'file') return <svg {...common}><path d="M3.5 1.5h5l2.5 2.5v8.5h-7.5z" /><path d="M8.5 1.5v2.5h2.5" /></svg>;
  if (k === 'arranger') return <svg {...common}><path d="M2 3.5h10M2 7h10M2 10.5h10" /><path d="M3.5 2l2 1.5-2 1.5z" /></svg>;
  if (k === 'folders') return <svg {...common}><path d="M1.5 3.5h4l1.2 1.5h5.8v6.5h-11z" /></svg>;
  if (k === 'mixer') return <svg {...common}><path d="M3 2v10M7 2v10M11 2v10" /><path d="M1.8 9h2.4M5.8 5h2.4M9.8 8h2.4" /></svg>;
  if (k === 'route') return <svg {...common}><path d="M1.5 4h8M7.5 1.5L10 4 7.5 6.5M12.5 10h-8M6.5 7.5L4 10l2.5 2.5" /></svg>;
  if (k === 'fx') return <svg {...common}><path d="M1 8c1.2-5 2.4-5 3.5 0s2.3 5 3.5 0 2.3-5 5 0" /></svg>;
  return <svg {...common}><circle cx="7" cy="7"
    r="2" /><path d="M7 1.5v1.8M7 10.7v1.8M1.5 7h1.8M10.7 7h1.8M3.1 3.1l1.3 1.3M9.6 9.6l1.3 1.3M10.9 3.1L9.6 4.4M4.4 9.6L3.1 10.9" /></svg>;
}
