import { useEffect, useRef } from 'react';

let youtubeLoader;

// Load the iframe API once, even if multiple rooms mount a player.
function loadYouTubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);

  if (!youtubeLoader) {
    youtubeLoader = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT);
      };

      if (!document.querySelector('script[data-living-youtube]')) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.dataset.livingYoutube = 'true';
        script.onerror = () => {
          script.remove();
          reject(new Error('Could not load the YouTube player API.'));
        };
        document.head.appendChild(script);
      }
    }).catch(error => {
      youtubeLoader = null;
      throw error;
    });
  }

  return youtubeLoader;
}

export function youtubeId(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;

    const host = url.hostname.toLowerCase();
    let id;

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      id = url.pathname.split('/')[1];
    } else if ([
      'youtube.com', 'www.youtube.com', 'm.youtube.com',
      'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'
    ].includes(host)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else if (/^\/(embed|shorts|live)\//.test(url.pathname)) {
        id = url.pathname.split('/')[2];
      }
    }

    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
}

export default function YouTubePlayer({
  src, playback, clockOffset = 0, isHost, onHostChange,
  onProgress, onDuration, onError, onPlaying, onPaused,
  onAutoplayBlocked, playTrigger = 0
}) {
  const container = useRef(null);
  const player = useRef(null);
  const latest = useRef({});
  const suppressState = useRef({ state: null, until: 0 });
  const suppressSeekUntil = useRef(0);
  const lastSample = useRef(null);
  const lastHostCommand = useRef(null);
  const wantedPlaying = useRef(Boolean(playback?.playing));

  // Event handlers read fresh React props without rebuilding the iframe.
  latest.current = {
    playback, clockOffset, isHost, onHostChange, onProgress,
    onDuration, onError, onPlaying, onPaused, onAutoplayBlocked
  };

  const id = youtubeId(src);

  // Native YouTube actions are the source of truth for the host.
  function reportHost(position, playing) {
    const now = Date.now();
    const next = {
      position: Math.max(0, Number(position) || 0),
      playing: Boolean(playing)
    };
    const previous = lastHostCommand.current;
    if (previous && now - previous.at < 600 &&
        previous.playing === next.playing &&
        Math.abs(previous.position - next.position) < 0.8) return;

    lastHostCommand.current = { ...next, at: now };
    latest.current.onHostChange?.(next);
  }

  // Apply a room update only when it differs enough from the local player.
  function applyPlayback(state, offset = 0) {
    const instance = player.current;
    if (!instance?.getCurrentTime || !state) return;

    const now = Date.now();
    const updatedAt = Number(state.updatedAt) || now;
    const target = Math.max(0, (Number(state.position) || 0) +
      (state.playing ? Math.max(0, now + (Number(offset) || 0) - updatedAt) / 1000 : 0));

    const at = Number(instance.getCurrentTime()) || 0;
    const currentState = instance.getPlayerState?.();
    const desired = Boolean(state.playing);
    wantedPlaying.current = desired;

    if (Math.abs(at - target) > 2.2) {
      suppressSeekUntil.current = now + 1700;
      suppressState.current = { state: desired ? 1 : 2, until: now + 1400 };
      instance.seekTo(target, true);
      lastSample.current = { at: now, position: target, playing: desired };
    }

    if (desired && currentState !== 1 && currentState !== 3) {
      suppressState.current = { state: 1, until: now + 1400 };
      instance.playVideo();
    } else if (!desired && (currentState === 1 || currentState === 3)) {
      suppressState.current = { state: 2, until: now + 1400 };
      instance.pauseVideo();
    }
  }

  // Recreate the player when the video or host role changes.
  useEffect(() => {
    if (!id || !container.current) return undefined;

    let active = true;
    let localPlayer;
    const mount = container.current;
    lastSample.current = null;
    lastHostCommand.current = null;
    suppressSeekUntil.current = 0;

    loadYouTubeAPI().then(YT => {
      if (!active) return;

      const placeholder = document.createElement('div');
      mount.replaceChildren(placeholder);

      localPlayer = new YT.Player(placeholder, {
        videoId: id,
        width: '100%',
        height: '100%',
        playerVars: {
          controls: isHost ? 1 : 0,
          disablekb: isHost ? 0 : 1,
          fs: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin
        },
        events: {
          onReady: () => {
            if (!active) return;
            player.current = localPlayer;
            applyPlayback(latest.current.playback, latest.current.clockOffset);
          },
          onAutoplayBlocked: () => latest.current.onAutoplayBlocked?.(),
          onError: event => latest.current.onError?.(
            `YouTube cannot play this embed (error ${event.data}). Check whether embedding is allowed.`
          ),
          onStateChange: event => {
            const state = event.data;
            const playing = state === YT.PlayerState.PLAYING;
            const paused = state === YT.PlayerState.PAUSED || state === YT.PlayerState.ENDED;

            if (playing) latest.current.onPlaying?.();
            if (paused) latest.current.onPaused?.();
            if (!latest.current.isHost || (!playing && !paused)) return;

            const guard = suppressState.current;
            if (Date.now() < guard.until &&
                (state === guard.state || (state === YT.PlayerState.ENDED && guard.state === 2))) {
              return;
            }

            wantedPlaying.current = playing;
            const at = Number(localPlayer.getCurrentTime?.()) || 0;
            lastSample.current = { at: Date.now(), position: at, playing };
            reportHost(at, playing);
          }
        }
      });
    }).catch(error => {
      if (active) latest.current.onError?.(error.message);
    });

    // YouTube has no native seek event; spot jumps in the current timestamp.
    const ticker = window.setInterval(() => {
      const instance = player.current;
      if (!active || !instance?.getCurrentTime) return;

      const now = Date.now();
      const position = Number(instance.getCurrentTime()) || 0;
      const state = instance.getPlayerState?.();
      latest.current.onProgress?.(position);

      const duration = instance.getDuration?.();
      if (duration > 0) latest.current.onDuration?.(duration);

      if (latest.current.isHost) {
        const previous = lastSample.current;
        if (previous && now >= suppressSeekUntil.current &&
            now - previous.at < 1500 && [1, 2, 3].includes(state)) {
          const expected = previous.position +
            (previous.playing ? (now - previous.at) / 1000 : 0);

          if (Math.abs(position - expected) > 2.2) {
            reportHost(position, wantedPlaying.current);
          }
        }
      } else {
        applyPlayback(latest.current.playback, latest.current.clockOffset);
      }

      lastSample.current = {
        at: now,
        position,
        playing: state === 1
      };
    }, 500);

    return () => {
      active = false;
      window.clearInterval(ticker);
      if (player.current === localPlayer) player.current = null;
      try { localPlayer?.destroy?.(); } catch { /* The iframe may already be gone. */ }
      mount.replaceChildren();
    };
  }, [id, isHost]);

  // Follow explicit room commands, but ignore the host's own echoed events.
  useEffect(() => {
    if (!playback) return;

    const last = lastHostCommand.current;
    if (isHost && last && Date.now() - last.at < 5000 &&
        last.playing === Boolean(playback.playing) &&
        Math.abs(last.position - (Number(playback.position) || 0)) < 1.5) return;

    applyPlayback(playback, clockOffset);
  }, [playback, clockOffset, isHost]);

  // Let participants retry playback after the browser blocks autoplay.
  useEffect(() => {
    if (playTrigger > 0 && latest.current.playback?.playing) {
      player.current?.playVideo?.();
    }
  }, [playTrigger]);

  return (
    <div className="youtube-player-frame" aria-label="YouTube video player">
      <div ref={container} className="youtube-player-slot" />
    </div>
  );
}
