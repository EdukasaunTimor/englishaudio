const AUDIO_CACHE = 'edukasaun-audio-v4';
const STORAGE_KEY = 'edukasaun-last-state';

const gradeSelect = document.getElementById('grade-select');
const periodSelect = document.getElementById('period-select');
const trackList = document.getElementById('track-list');
const player = document.getElementById('player');
const nowPlaying = document.getElementById('now-playing');
const videoSection = document.getElementById('video-section');
const videoIframe = document.getElementById('video-iframe');
const cacheStatus = document.getElementById('cache-status');

let allTracks = [];
let currentTrack = null;

function toAbsoluteUrl(relativePath) {
  return new URL(relativePath, window.location.href).href;
}

function loadSavedState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveState(trackId = currentTrack ? currentTrack.id : '') {
  try {
    const state = {
      grade: gradeSelect.value,
      period: periodSelect.value,
      trackId
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors (e.g., strict private browsing)
  }
}

function restoreDropdowns(saved) {
  if (
    saved.grade &&
    Array.from(gradeSelect.options).some((opt) => opt.value === String(saved.grade))
  ) {
    gradeSelect.value = String(saved.grade);
  }
  if (
    saved.period &&
    Array.from(periodSelect.options).some((opt) => opt.value === String(saved.period))
  ) {
    periodSelect.value = String(saved.period);
  }
}

function selectTrack(track, autoPlay = false) {
  currentTrack = track;
  saveState(track ? track.id : '');

  // Highlight active track button
  const buttons = trackList.querySelectorAll('.track-btn');
  buttons.forEach((btn) => {
    const isActive = Boolean(track && btn.dataset.trackId === track.id);
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  if (!track) {
    player.pause();
    player.removeAttribute('src');
    player.load();
    nowPlaying.textContent = 'No track selected';
    videoSection.hidden = true;
    videoIframe.removeAttribute('src');
    return;
  }

  nowPlaying.textContent = track.title;

  const targetSrc = toAbsoluteUrl(track.file);
  if (player.src !== targetSrc) {
    player.src = track.file;
  }

  if (autoPlay) {
    player.play().catch(() => {
      // Browsers may block autoplay until the user taps Play
    });
  } else {
    player.pause();
  }

  // Show optional YouTube preview
  if (track.youtubeId && track.youtubeId.trim()) {
    const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(track.youtubeId.trim())}`;
    if (videoIframe.src !== embedUrl) {
      videoIframe.src = embedUrl;
    }
    videoSection.hidden = false;
  } else {
    videoSection.hidden = true;
    videoIframe.removeAttribute('src');
  }
}

function renderTracks(preferredTrackId = null) {
  const grade = Number(gradeSelect.value);
  const period = Number(periodSelect.value);

  const matchingTracks = allTracks
    .filter((track) => track.grade === grade && track.period === period)
    .sort((a, b) => a.id.localeCompare(b.id));

  trackList.innerHTML = '';

  if (matchingTracks.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'empty-state';
    emptyMessage.textContent =
      grade === 9
        ? 'Available in 2028!'
        : 'No audio files for this selection yet.';
    trackList.appendChild(emptyMessage);
    selectTrack(null);
    return;
  }

  matchingTracks.forEach((track) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'track-btn';
    button.dataset.trackId = track.id;
    button.setAttribute('aria-pressed', 'false');

    button.textContent = track.title;

    button.addEventListener('click', () => {
      const isSameTrack = currentTrack && currentTrack.id === track.id;
      if (isSameTrack) {
        if (player.paused) {
          player.play().catch(() => {});
        } else {
          player.pause();
        }
      } else {
        selectTrack(track, true);
      }
    });

    trackList.appendChild(button);
  });

  const restoredTrack =
    preferredTrackId &&
    matchingTracks.find((track) => track.id === preferredTrackId);
  selectTrack(restoredTrack || matchingTracks[0], false);
}

async function syncOfflineAudio(tracks) {
  if (!('caches' in window)) {
    cacheStatus.textContent = 'Offline storage not supported in this browser';
    return;
  }

  const total = tracks.length;
  if (total === 0) {
    cacheStatus.textContent = 'Offline audio: 0 / 0';
    return;
  }

  const cache = await caches.open(AUDIO_CACHE);
  let cachedCount = 0;
  const uncachedTracks = [];

  for (const track of tracks) {
    const url = toAbsoluteUrl(track.file);
    const match = await cache.match(url);
    if (match) {
      cachedCount += 1;
    } else {
      uncachedTracks.push({ track, url });
    }
  }

  cacheStatus.textContent = `Offline audio: ${cachedCount} / ${total}`;

  // Cache missing audio files one at a time so large catalogs stay responsive
  for (const item of uncachedTracks) {
    try {
      const response = await fetch(item.url);
      if (response.ok && response.status === 200) {
        await cache.put(item.url, response);
        cachedCount += 1;
        cacheStatus.textContent = `Offline audio: ${cachedCount} / ${total}`;
      }
    } catch {
      // Offline or unreachable right now; keep existing cached count
    }
  }
}

async function loadCatalog() {
  try {
    const response = await fetch('./catalog.json');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    allTracks = Array.isArray(data.tracks) ? data.tracks : [];
    const saved = loadSavedState();
    restoreDropdowns(saved);
    renderTracks(saved.trackId);
    syncOfflineAudio(allTracks);
  } catch (error) {
    console.error('Could not load catalog.json:', error);
    trackList.innerHTML = '';
    const errorMessage = document.createElement('p');
    errorMessage.className = 'empty-state';
    errorMessage.textContent = 'Could not load audio catalog.';
    trackList.appendChild(errorMessage);
    selectTrack(null);
    cacheStatus.textContent = 'Offline audio unavailable';
  }
}

// Wire up interactive controls
gradeSelect.addEventListener('change', () => renderTracks());
periodSelect.addEventListener('change', () => renderTracks());

// Register the Service Worker for offline support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        console.log('Service Worker registered with scope:', registration.scope);
      })
      .catch((error) => {
        console.error('Service Worker registration failed:', error);
      });
  });
}

loadCatalog();
