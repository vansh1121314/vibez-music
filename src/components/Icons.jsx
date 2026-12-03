import React from 'react';

export const IconHome = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z" /></svg>;
export const IconSearch = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>;
export const IconLibrary = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M4 19.5V4.5M9 19.5V4.5M14 4.5l6 15" /></svg>;
export const IconPlay = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M8 5v14l11-7z" /></svg>;
export const IconPause = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M6 5h4v14H6zm8 0h4v14h-4z" /></svg>;
export const IconPrev = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" /></svg>;
export const IconNext = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" /></svg>;
export const IconHeart = ({ filled = false, className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" className={className}>
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
  </svg>
);
export const IconMic = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
    <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8" />
  </svg>
);
export const IconShuffle = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>;
export const IconRepeat = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" /></svg>;
export const IconVolume = ({ muted = false, className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
    <path d="M11 5L6 9H2v6h4l5 4V5z" />
    {muted ? <path d="M23 9l-6 6M17 9l6 6" /> : <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />}
  </svg>
);
export const IconQueue = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M4 6h16M4 12h12M4 18h8M17 15l4 3-4 3v-6z" /></svg>;
export const IconMore = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;
export const IconSettings = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);
export const IconChevronDown = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M6 9l6 6 6-6" /></svg>;
export const IconLyrics = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M4 6h16M4 12h12M4 18h8" /></svg>;
export const IconClose = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}><path d="M18 6L6 18M6 6l12 12" /></svg>;
