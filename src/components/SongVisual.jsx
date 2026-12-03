import React, { useEffect, useRef, useState } from 'react';
import './SongVisual.css';

export default function SongVisual({ mood = 'chill', art = '', playing = false, enabled = true }) {
  const video = useRef(null);
  const [failed, setFailed] = useState(false);
  const calm =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    setFailed(false);
  }, [mood]);

  useEffect(() => {
    if (!video.current || !enabled) return;
    if (playing) {
      video.current.play().catch(() => {});
    } else {
      video.current.pause();
    }
  }, [playing, mood, failed, enabled]);

  if (!enabled) {
    return (
      <div className="visual">
        <div className="w-full h-full bg-gradient-to-b from-[#121614] to-[#080909]" />
      </div>
    );
  }

  return (
    <div className="visual">
      {failed || calm ? (
        <img src={art} alt="" className={playing && !calm ? 'zoom' : ''} />
      ) : (
        <video
          ref={video}
          key={mood}
          src={`/visuals/${mood}.mp4`}
          poster={art}
          muted
          loop
          playsInline
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
