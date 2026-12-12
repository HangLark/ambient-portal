import { DEFAULT_VOLUME, MAX_VOLUME } from './media.js';
import { icon } from './icons.js';

export const volumeAnchors = [DEFAULT_VOLUME * 100, 100];

export function initVolume({ media, t, onChange, signal }) {
  const slider = document.getElementById('volume');
  const value = document.getElementById('volume-value');
  const track = document.getElementById('volume-track');
  const marks = track.querySelectorAll('.range-mark');
  const mute = document.getElementById('mute-playback');
  const quickMute = document.getElementById('quick-mute');
  const help = document.getElementById('playback-muted-help');
  const resetHint = document.getElementById('volume-reset-hint');
  const boostHint = document.getElementById('volume-boost-hint');
  let pointer;

  function updateValue() {
    const percent = Math.round(media.volume * 100);
    const label = percent === DEFAULT_VOLUME * 100 ? t('volumeDefault') : percent === 100 ? t('volumeOriginal') : '';
    if (slider.valueAsNumber !== percent) slider.valueAsNumber = percent;
    slider.setAttribute('aria-valuetext', label ? `${percent}% · ${label}` : `${percent}%`);
    value.textContent = `${percent}%`;
    value.title = label;
    value.classList.toggle('is-anchor', !slider.disabled && Boolean(label));
    track.style.setProperty('--volume', `${media.volume / MAX_VOLUME * 100}%`);
    for (const mark of marks) {
      const anchor = Number(mark.dataset.volume);
      mark.toggleAttribute('data-active', anchor === percent);
      mark.toggleAttribute('data-passed', anchor < percent);
    }
    const reset = !slider.disabled && media.volumeReset;
    if (resetHint.hidden === reset) resetHint.hidden = !reset;
    const boosted = !slider.disabled && media.volume > 1;
    value.classList.toggle('is-boosted', boosted);
    if (boostHint.hidden === boosted) {
      boostHint.hidden = !boosted;
      slider.setAttribute('aria-describedby', boosted ? 'sound-advice volume-snap-help volume-boost-hint' : 'sound-advice volume-snap-help');
    }
  }

  function sync() {
    slider.disabled = !['active', 'paused'].includes(media.microphone.status);
    slider.title = t('volumeSnapHelp');
    track.classList.toggle('is-disabled', slider.disabled);
    updateValue();
    const muted = media.volume === 0;
    const name = muted ? `${t('unmutePlayback')} · ${Math.round(media.unmutedVolume * 100)}%` : t('mutePlayback');
    help.hidden = slider.disabled || !muted;
    for (const button of [mute, quickMute]) {
      button.disabled = slider.disabled;
      button.dataset.muted = String(muted);
      button.setAttribute('aria-label', name);
      if (help.hidden) button.removeAttribute('aria-describedby');
      else button.setAttribute('aria-describedby', help.id);
      button.title = name;
      button.innerHTML = icon(muted ? 'volumeOff' : 'volume');
    }
  }

  function endDrag(event) {
    if (event.pointerId == null || event.pointerId === pointer?.id) pointer = null;
  }
  slider.addEventListener('pointerdown', (event) => {
    if (event.isPrimary && event.button === 0) pointer = { id: event.pointerId, radius: event.pointerType === 'touch' ? 5 : 3 };
  }, { signal });
  for (const event of ['keydown', 'blur', 'lostpointercapture']) slider.addEventListener(event, endDrag, { signal });
  for (const event of ['pointerup', 'pointercancel']) document.addEventListener(event, endDrag, { capture: true, signal });
  window.addEventListener('blur', endDrag, { signal });
  slider.addEventListener('input', () => {
    const requested = slider.valueAsNumber;
    // Keyboard and assistive controls keep every 1% step.
    const next = pointer ? volumeAnchors.find((anchor) => Math.abs(requested - anchor) <= pointer.radius) ?? requested : requested;
    const wasMuted = media.volume === 0;
    media.setVolume(next / 100);
    // Only crossing zero changes other views (audio scene, diagnostics, mute buttons).
    if (wasMuted !== (media.volume === 0)) onChange();
    else updateValue();
  }, { signal });
  for (const button of [mute, quickMute]) {
    button.addEventListener('click', () => media.togglePlaybackMute(), { signal });
  }
  return { sync };
}
