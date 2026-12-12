import './style.css';
import { initVolume } from './volume.js';
import { initFullscreen } from './fullscreen.js';
import { ScreenAwake } from './screen-awake.js';
import { mountApp, themeOptions } from './view.js';
import { icon } from './icons.js';
import { detectLanguage, saveLanguage, translate } from './i18n.js';
import { MediaController, isEngaged, DEFAULT_VOLUME } from './media.js';
import { cameraRatioLabel, cameraModeLabel, loadCameraFormat, saveCameraFormat } from './camera-format.js';
import { initAmbientBackground } from './ambient-background.js';
import { loadAnalytics } from './analytics.js';

let storage;
try { storage = window.localStorage; } catch { /* Storage is optional. */ }
const playbackReminderKey = 'ambient-portal.playback-reminder';
let playbackReminderEnabled = true;
try { playbackReminderEnabled = storage?.getItem(playbackReminderKey) !== 'off'; } catch { /* Keep the reminder enabled. */ }
let playbackReminderSaveFailed = false;
let language = detectLanguage(storage, navigator.languages || [navigator.language]);
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const backgroundMotionKey = 'ambient-portal.background-motion';
let backgroundPaused = false;
try { backgroundPaused = storage?.getItem(backgroundMotionKey) === 'off'; } catch { /* Use the system motion preference. */ }
let stageVisible = true;
let themePreference = document.documentElement.dataset.themePreference || 'system';
const t = (key) => translate(language, key);
mountApp(t);

const $ = (id) => document.getElementById(id);
const disposeAmbientBackground = initAmbientBackground($('standby-art'));
const video = $('preview-video');
const workspace = $('workspace');
const events = new AbortController();
const { signal } = events;
const previewInfo = document.querySelector('.preview-footer');
const wideLayout = matchMedia('(min-width: 1000px), (min-width: 760px) and (orientation: landscape) and (max-height: 550px)');
const capturePanel = $('capture-panel');
let savedCameraFormat = loadCameraFormat(storage);
const media = new MediaController({ video, cameraFormat: savedCameraFormat, onChange: render });
const fullscreen = initFullscreen({ workspace, t, onChange: render, signal });
const volume = initVolume({ media, t, onChange: render, signal });
const awake = new ScreenAwake(navigator.wakeLock, render);
let levelTimer;
let lastSignalTime = -Infinity;
let inputDetected = false;
let playbackConfirmed = false;
let pendingStart = null;
const meters = ['level-meter', 'scene-meter', 'check-meter'].map((id) => $(id));

function renderAwake() {
  const button = $('keep-awake');
  const active = media.camera.status === 'active' || ['active', 'paused'].includes(media.microphone.status);
  button.hidden = !active || !navigator.wakeLock?.request || capturePanel.hidden;
  button.setAttribute('aria-pressed', String(Boolean(awake.lock)));
  button.setAttribute('aria-label', t('keepAwake'));
  button.setAttribute('aria-busy', String(awake.pending));
  button.title = t(awake.pending ? 'awakePending' : awake.lock ? 'awakeOn' : 'keepAwake');
  $('awake-label').textContent = button.title;
  $('awake-notice').hidden = !awake.notice;
  setStatus('awake-notice', awake.notice ? t(awake.notice) : '');
}

function positionPreviewInfo() {
  const inToolbar = wideLayout.matches && !workspace.classList.contains('is-expanded');
  if (inToolbar && previewInfo.parentElement === capturePanel) $('quick-mute').before(previewInfo);
  else if (!inToolbar && previewInfo.parentElement !== capturePanel) capturePanel.prepend(previewInfo);
}
wideLayout.addEventListener('change', positionPreviewInfo, { signal });

function renderBackgroundMotion() {
  const standby = !media.engaged && !media.camera.error && !media.microphone.error && !media.unavailable;
  $('standby-art').hidden = !standby;
  $('standby-art').dataset.paused = String(backgroundPaused || document.hidden || !stageVisible);
  $('background-motion').hidden = !standby || reducedMotion.matches;
  $('background-motion').innerHTML = icon(backgroundPaused ? 'play' : 'pause');
  const name = t(backgroundPaused ? 'resumeBackground' : 'pauseBackground');
  $('background-motion').setAttribute('aria-label', name);
  $('background-motion').title = name;
}

// Avoid announcing the same status on every device refresh or meter change.
function setStatus(id, text) {
  const region = $(id);
  if (region.textContent !== text) region.textContent = text;
}

function inputKey() {
  const mic = media.microphone;
  if (mic.status === 'error') return mic.error;
  if (mic.status === 'requesting') return 'requesting';
  if (!isEngaged(mic)) return 'monitoringOff';
  if (mic.muted) return 'inputInterrupted';
  if (mic.status === 'paused') return 'inputUnmeasured';
  return inputDetected ? 'inputDetected' : 'inputQuiet';
}

function playbackKey() {
  const mic = media.microphone;
  if (mic.status === 'paused') return 'paused';
  if (mic.status !== 'active') return 'playbackOff';
  if (media.volume === 0) return 'playbackMuted';
  return 'playbackRunning';
}

function renderInputStatus() {
  const mic = media.microphone;
  const input = inputKey();
  $('mic-status').textContent = t(mic.error ? 'error' : input);
  $('mic-status').dataset.state = mic.error ? 'error' : input;
  setStatus('check-input', t(input));
  $('check-input').dataset.state = mic.error ? 'error' : input;
  $('scene-caption').textContent = t(mic.status === 'requesting' ? 'micPendingBody' : input);
}

function renderSound() {
  const mic = media.microphone;
  const playback = playbackKey();
  renderInputStatus();
  setStatus('playback-status', ['active', 'paused'].includes(mic.status) ? t(playback) : '');
  $('playback-status').dataset.state = playback;
  setStatus('check-playback', t(playback));
  $('check-playback').dataset.state = playback;
  const inputHelp = mic.error ? 'checkInputError' : mic.status === 'requesting' ? 'micPendingBody'
    : !isEngaged(mic) ? 'checkInputStart' : mic.muted ? 'checkInputInterrupted'
      : mic.status === 'paused' ? 'checkInputPaused' : 'checkInputHelp';
  $('check-input-help').textContent = t(inputHelp);
  $('check-playback-help').textContent = t({ playbackOff: 'checkPlaybackOff', playbackMuted: 'checkPlaybackMuted', paused: 'checkPlaybackPaused', playbackRunning: 'checkPlaybackHelp' }[playback]);
  $('diagnostic-start').hidden = isEngaged(mic) || Boolean(media.unavailable);
  $('diagnostic-resume').hidden = mic.status !== 'paused';
  $('diagnostic-unmute').hidden = mic.status !== 'active' || media.volume !== 0;
  const sceneTitle = mic.status === 'requesting' ? 'micPendingTitle' : mic.muted ? 'inputInterrupted'
    : mic.status === 'paused' ? 'paused' : media.volume === 0 ? 'playbackMutedTitle' : 'listeningTitle';
  $('audio-scene-title').textContent = t(sceneTitle);
  $('audio-scene').dataset.state = mic.muted ? 'inputInterrupted' : playback;
  $('scene-meter').hidden = mic.status === 'requesting';
  $('check-meter').hidden = mic.status !== 'active' || mic.muted;
  $('cancel-audio').hidden = mic.status !== 'requesting';
  $('add-camera').hidden = mic.status === 'requesting';
}

function renderSource(name, source) {
  const device = media[name];
  const statusKey = device.error || (device.status === 'requesting' ? 'connecting' : device.muted ? 'interrupted' : device.status === 'paused' ? 'paused' : null)
    || (name === 'microphone' && media.volumeReset ? 'volumeResetHint' : null);
  $(`${name}-source-status`).hidden = !statusKey;
  $(`${name}-source-status`).textContent = statusKey ? t(statusKey) : '';
  $(`${name}-source-status`).dataset.state = device.error ? 'error' : device.status;
  const devices = media.devices[name];
  $(`${name}-source-name`).textContent = source.label || t(isEngaged(device) && device.status !== 'requesting' ? 'sourceUnnamed' : 'sourcePending');
  const picker = $(`${name}-device`);
  // The browser can resolve “default” to a physical id. Keep the preference
  // separate so choosing an explicit device (and reverting) actually works.
  const value = media.selectedDevices[name];
  const defaultLabel = !value && source.label ? `${t('defaultSource')} · ${source.label}` : t('defaultSource');
  const choices = [{ id: '', label: defaultLabel }, ...devices];
  if (value && !devices.some(({ id }) => id === value)) choices.push({ id: value, label: `${source.label || t(name)} · ${t(source.missing ? 'sourceMissing' : 'sourceCurrent')}` });
  // Do not recreate native options on meter ticks or while a picker is being used.
  const signature = JSON.stringify(choices);
  if (picker.dataset.options !== signature) {
    picker.replaceChildren(...choices.map(({ id, label: text }) => new Option(text, id)));
    picker.dataset.options = signature;
  }
  picker.value = value;
  picker.disabled = Boolean(media.unavailable);
  const hidePicker = devices.length < 2 && !source.missing;
  if (hidePicker && document.activeElement === picker) {
    const nextFocus = name === 'camera' ? $('camera-format') : $('settings-dialog').querySelector('form button');
    nextFocus.focus({ preventScroll: true });
  }
  $(`${name}-picker`).hidden = hidePicker;
  $(`${name}-source-name`).hidden = !hidePicker;
}

function renderStandby() {
  const { camera, microphone: mic, cameraFormatState: format, engaged } = media;
  const starting = camera.status === 'requesting';
  const micFailed = mic.error && !engaged;
  const bothFailed = micFailed && camera.error;
  const showError = !engaged && Boolean(camera.error || mic.error);
  const [title, body, hint] = starting
    ? [format.busy ? 'formatPendingTitle' : 'pendingTitle', format.busy ? 'formatPendingBody' : 'pendingBody', 'pendingHint']
    : camera.muted ? ['pausedTitle', 'pausedBody']
    : bothFailed ? ['bothErrorTitle', camera.error]
    : camera.error ? ['errorTitle', camera.error]
    : micFailed ? ['micErrorTitle', mic.error]
    : ['emptyTitle', 'emptyBody', 'emptyHint'];
  const placeholder = $('preview-placeholder');
  placeholder.hidden = !starting && !showError && !camera.muted;
  placeholder.innerHTML = icon(starting ? 'camera' : bothFailed ? 'alert' : micFailed ? 'micOff' : 'cameraOff');
  placeholder.classList.toggle('is-pending', starting);
  setStatus('empty-title', t(title));
  $('empty-body').textContent = bothFailed && camera.error !== mic.error
    ? [`${t('camera')} · ${t(camera.error)}`, `${t('microphone')} · ${t(mic.error)}`].join('\n') : t(body);
  $('hint-text').textContent = hint ? t(hint) : '';
  $('empty-hint').hidden = !hint;
  $('cancel-start').hidden = !starting;
  $('start-all').hidden = engaged || (showError && !bothFailed);
  $('start-label').textContent = t(bothFailed ? 'retryBoth' : 'startTogether');
  $('empty-action').textContent = t(camera.error ? 'retryCamera' : 'cameraOnly');
  $('listen-action').textContent = t(micFailed ? 'retryMic' : 'listenOnly');
  for (const id of ['empty-start', 'empty-listen']) {
    const primary = !bothFailed && (id === 'empty-start' ? camera.error : micFailed);
    $(id).className = primary ? 'primary-button' : 'text-button';
    $(id).hidden = engaged;
  }
}

function previewStatus(cameraState, audioOnly) {
  const mic = media.microphone;
  if (media.unavailable || (!media.engaged && mic.error)) return ['error', 'inputsUnavailable'];
  if (audioOnly) {
    if (mic.status === 'requesting') return ['requesting', 'connecting'];
    if (mic.muted) return ['paused', 'interrupted'];
    if (mic.status === 'paused') return ['paused', 'paused'];
    if (media.volume === 0) return ['paused', 'playbackMutedShort'];
    return ['active', 'listening'];
  }
  if (media.cameraFormatState.busy) return ['requesting', 'formatSwitching'];
  const labels = { idle: 'standby', requesting: 'connecting', active: 'live', paused: 'interrupted', error: 'needsAttention' };
  return [cameraState, labels[cameraState]];
}

function render() {
  renderBackgroundMotion();
  const camera = media.camera;
  const mic = media.microphone;
  const format = media.cameraFormatState;
  const cameraActive = camera.status === 'active';
  const cameraBusy = camera.status === 'requesting';
  const micEngaged = isEngaged(mic);
  const audioOnly = !cameraActive && !cameraBusy && micEngaged;
  const cameraState = camera.muted && cameraActive ? 'paused' : camera.status;
  const micOnlyError = !media.engaged && mic.error && !camera.error;
  $('stage').dataset.state = media.unavailable || micOnlyError ? 'error' : cameraState;
  const interrupted = (mic.error && $('mic-failure').hidden) || (mic.status === 'paused' && $('resume-audio').hidden)
    || (mic.muted && $('mic-status').dataset.state !== 'inputInterrupted')
    || (awake.notice && $('awake-notice').hidden);
  fullscreen.sync({ live: cameraState === 'active', canMute: mic.status === 'active', interrupted });
  awake.update(media.engaged);
  renderAwake();
  positionPreviewInfo();
  $('preview-name').textContent = t(audioOnly || micOnlyError ? 'audioOnly' : 'preview');
  const [status, stageKey] = previewStatus(cameraState, audioOnly);
  $('preview-status').dataset.state = status;
  setStatus('preview-status-text', t(stageKey));
  $('empty-state').hidden = Boolean(media.unavailable) || (cameraActive && !camera.muted) || audioOnly;
  $('audio-scene').hidden = !audioOnly;
  previewInfo.hidden = !cameraActive;
  document.querySelector('.input-status').hidden = audioOnly;
  if (!$('empty-state').hidden) renderStandby();
  $('add-camera-label').textContent = t(camera.error ? 'retryCamera' : 'addCamera');
  const cameraSource = media.getSource('camera');
  const audioSource = media.getSource('microphone');
  const settings = cameraSource.settings;
  const frameRate = settings?.frameRate ? `${Math.round(settings.frameRate * 10) / 10} ${t('fps')}` : '';
  $('preview-detail').textContent = cameraActive && settings?.width && settings?.height
    ? [`${settings.width} × ${settings.height}`, frameRate, cameraRatioLabel(settings), t(cameraModeLabel(settings))].filter(Boolean).join(' · ') : t('captureUnknown');
  $('preview-detail').title = cameraActive ? t('formatModeHelp') : '';
  $('camera-source').textContent = cameraActive ? cameraSource.label : '';
  $('camera-source').title = $('camera-source').textContent;
  $('audio-source').textContent = audioSource.label || t('sourceUnnamed');
  $('audio-source').title = audioSource.label;
  $('audio-source').hidden = mic.status === 'requesting' && !audioSource.label;
  renderSource('camera', cameraSource);
  renderSource('microphone', audioSource);
  $('devices-error').hidden = !media.deviceListError;
  $('camera-format').value = format.selected;
  $('camera-format').disabled = Boolean(media.unavailable);
  $('camera-format').setAttribute('aria-busy', String(format.busy));
  $('format-help').textContent = t(format.busy ? 'formatSwitching' : 'formatHelp');
  $('format-notice').hidden = !format.notice;
  $('format-notice').textContent = format.notice ? [format.fallback, t(format.notice)].filter(Boolean).join(' · ') : '';
  $('picture-notice').hidden = !format.notice;
  $('picture-notice').textContent = $('format-notice').textContent;
  $('allow-crop').hidden = !format.fallback;
  $('crop-help').hidden = !format.fallback;
  $('allow-crop').textContent = `${t('formatAllowCrop')}${format.fallback ? ` · ${format.fallback}` : ''}`;
  if (!format.busy && media.cameraFormat !== savedCameraFormat) {
    savedCameraFormat = media.cameraFormat;
    saveCameraFormat(storage, savedCameraFormat);
  }
  $('camera-action').textContent = t(cameraBusy ? 'cancel' : cameraActive ? 'stopCamera' : camera.error ? 'retryCamera' : 'startCamera');
  $('camera-action-icon').innerHTML = icon(cameraBusy ? 'x' : cameraActive ? 'cameraOff' : 'camera');
  $('camera-button').disabled = Boolean(media.unavailable);
  $('camera-button').setAttribute('aria-busy', String(cameraBusy));
  $('microphone-switch').setAttribute('aria-checked', String(micEngaged));
  $('microphone-switch').setAttribute('aria-busy', String(mic.status === 'requesting'));
  $('microphone-switch').setAttribute('aria-label', t(mic.status === 'requesting' ? 'cancelMic' : micEngaged ? 'stopMic' : 'startMic'));
  $('microphone-switch').disabled = Boolean(media.unavailable);
  const audioSettings = audioSource.settings;
  const audioDetails = [audioSettings.sampleRate && `${audioSettings.sampleRate / 1000} kHz`, audioSettings.sampleSize && `${audioSettings.sampleSize} ${t('bitDepth')}`, audioSettings.channelCount && `${audioSettings.channelCount} ${t('channels')}`].filter(Boolean);
  $('audio-detail').hidden = !['active', 'paused'].includes(mic.status) || !audioDetails.length;
  $('audio-detail').textContent = audioDetails.join(' · ');
  volume.sync();
  $('resume-audio').hidden = mic.status !== 'paused';
  $('sound-advice').textContent = t(micEngaged ? 'outputRoute' : 'volumeIdle');
  $('playback-reminder').setAttribute('aria-checked', String(playbackReminderEnabled));
  $('playback-confirm').textContent = t(pendingStart === 'both' ? 'confirmTogether' : 'confirmPlayback');
  for (const id of ['playback-preference-notice', 'playback-reminder-notice', 'sound-playback-preference-notice']) $(id).hidden = !playbackReminderSaveFailed;
  $('mic-failure').hidden = !mic.error || (!cameraActive && !cameraBusy);
  setStatus('mic-error', mic.error ? t(mic.error) : '');
  $('camera-error').hidden = !camera.error || !audioOnly;
  setStatus('camera-error', camera.error ? t(camera.error) : '');
  $('stop-all').disabled = !media.engaged;
  $('stop-all').title = t(media.engaged ? 'stopAll' : 'allOff');
  $('environment-error').hidden = !media.unavailable;
  $('environment-error').querySelector('p').textContent = media.unavailable ? t(media.unavailable) : '';
  updateMeter();
  renderSound();
}

function drawMeter() {
  const now = performance.now();
  const level = media.getLevel();
  if (level > 0.02) lastSignalTime = now;
  const detected = !media.microphone.muted && now - lastSignalTime < 1200;
  for (const meter of meters) {
    if (meter.closest('[hidden], dialog:not([open])')) continue;
    const count = Math.round(level * meter.children.length);
    if (Number(meter.dataset.level) === count) continue;
    meter.dataset.level = count;
    [...meter.children].forEach((bar, index) => bar.classList.toggle('lit', index < count));
  }
  if (detected !== inputDetected) { inputDetected = detected; renderInputStatus(); }
}

function updateMeter() {
  const mic = media.microphone;
  const measuring = mic.status === 'active' && !mic.muted && !document.hidden && !capturePanel.hidden;
  if (measuring && !levelTimer) {
    drawMeter();
    levelTimer = setInterval(drawMeter, 80);
  } else if (!measuring && levelTimer) {
    clearInterval(levelTimer);
    levelTimer = null;
    inputDetected = false;
    lastSignalTime = -Infinity;
    for (const meter of meters) {
      delete meter.dataset.level;
      meter.querySelectorAll('.lit').forEach((bar) => bar.classList.remove('lit'));
    }
  }
}

function applyTheme() {
  const root = document.documentElement;
  const theme = themePreference === 'system' ? (systemTheme.matches ? 'dark' : 'light') : themePreference;
  root.dataset.themePreference = themePreference;
  root.dataset.theme = theme;
  const [, key, glyph] = themeOptions.find(([value]) => value === themePreference);
  const current = `${t('theme')}: ${t(key)}${themePreference === 'system' ? ` · ${t(theme === 'dark' ? 'themeDark' : 'themeLight')}` : ''}`;
  $('theme-button').innerHTML = icon(glyph);
  $('theme-button').setAttribute('aria-label', current);
  $('theme-button').title = current;
  document.querySelectorAll('input[name="theme"]').forEach((input) => { input.checked = input.value === themePreference; });
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--page-bg').trim();
}

function applyLanguage() {
  document.documentElement.lang = language;
  document.title = t('pageTitle');
  document.querySelector('meta[name="description"]').content = t('pageDescription');
  document.querySelectorAll('[data-i18n]').forEach((element) => { element.textContent = t(element.dataset.i18n); });
  $('brand').setAttribute('aria-label', t('brandName'));
  $('language-label').textContent = language === 'en-US' ? '中文' : 'EN';
  $('language').setAttribute('aria-label', t('language'));
  $('language').title = t('language');
  $('controls').setAttribute('aria-label', t('controls'));
  video.setAttribute('aria-label', t('preview'));
  applyTheme();
  render();
}

document.querySelectorAll('input[name="theme"]').forEach((input) => input.addEventListener('change', () => {
  themePreference = input.value;
  try { storage?.setItem('ambient-portal.theme', themePreference); } catch { /* Keep the choice for this session. */ }
  applyTheme();
}));
const followSystemTheme = () => { if (themePreference === 'system') applyTheme(); };
systemTheme.addEventListener('change', followSystemTheme);
const dismissTheme = (event) => { if (!$('theme-control').contains(event.target)) $('theme-control').open = false; };
const closeThemeWithEscape = (event) => {
  if (event.key === 'Escape' && $('theme-control').open) {
    $('theme-control').open = false;
    $('theme-button').focus({ preventScroll: true });
  }
};
document.addEventListener('click', dismissTheme);
document.addEventListener('keydown', closeThemeWithEscape);
$('theme-control').addEventListener('focusout', (event) => {
  if (event.relatedTarget && !$('theme-control').contains(event.relatedTarget)) $('theme-control').open = false;
});
$('language').addEventListener('click', () => { language = language === 'en-US' ? 'zh-CN' : 'en-US'; saveLanguage(storage, language); applyLanguage(); });
$('camera-button').addEventListener('click', () => isEngaged(media.camera) ? media.stopCamera() : media.startCamera());
for (const id of ['empty-start', 'add-camera']) $(id).addEventListener('click', () => { $('camera-button').focus({ preventScroll: true }); void media.startCamera(); });
$('camera-format').addEventListener('change', (event) => { void media.setCameraFormat(event.target.value); });
$('allow-crop').addEventListener('click', () => { $('camera-format').focus({ preventScroll: true }); void media.allowCameraCrop(); });
for (const name of ['camera', 'microphone']) $(`${name}-device`).addEventListener('change', (event) => { void media.selectDevice(name, event.target.value); });
function startListening(mode = 'microphone') {
  // The confirmation click retains user activation for AudioContext.resume().
  const focusTarget = mode === 'both' ? $('camera-button')
    : $('sound-dialog').open ? $('sound-dialog').querySelector('form button') : $('microphone-switch');
  focusTarget.focus({ preventScroll: true });
  void media.startMicrophone();
  // Start both within this gesture; each input keeps its own permission and failure path.
  if (mode === 'both') void media.startCamera();
}

function requestListening(mode = 'microphone') {
  if (!playbackReminderEnabled || playbackConfirmed) startListening(mode);
  else {
    pendingStart = mode;
    render();
    $('playback-dont-remind').checked = false;
    showDialog($('playback-dialog'));
  }
}

function setPlaybackReminder(enabled) {
  playbackReminderEnabled = enabled;
  if (enabled) playbackConfirmed = false;
  playbackReminderSaveFailed = true;
  try {
    if (storage) {
      storage.setItem(playbackReminderKey, enabled ? 'on' : 'off');
      playbackReminderSaveFailed = false;
    }
  } catch { /* Keep the choice for this page and explain that it was not saved. */ }
  render();
}

$('playback-confirm').addEventListener('click', () => {
  const mode = pendingStart || 'microphone';
  pendingStart = null;
  playbackConfirmed = true;
  if ($('playback-dont-remind').checked) setPlaybackReminder(false);
  $('playback-dialog').close();
  startListening(mode);
});
$('playback-dialog').addEventListener('close', () => {
  if (!$('playback-dialog').open) pendingStart = null;
});
$('playback-reminder').addEventListener('click', () => setPlaybackReminder(!playbackReminderEnabled));
$('microphone-switch').addEventListener('click', () => isEngaged(media.microphone) ? media.stopMicrophone() : requestListening());
$('start-all').addEventListener('click', () => requestListening('both'));
$('background-motion').addEventListener('click', () => {
  backgroundPaused = !backgroundPaused;
  try { storage?.setItem(backgroundMotionKey, backgroundPaused ? 'off' : 'on'); } catch { /* Session-only preference. */ }
  renderBackgroundMotion();
});
reducedMotion.addEventListener('change', renderBackgroundMotion);
const stageObserver = new IntersectionObserver(([entry]) => {
  stageVisible = entry.isIntersecting;
  renderBackgroundMotion();
});
stageObserver.observe($('stage'));
$('empty-listen').addEventListener('click', () => requestListening());
$('retry-mic').addEventListener('click', () => requestListening());
$('cancel-audio').addEventListener('click', () => {
  media.stopMicrophone();
  $('microphone-switch').focus({ preventScroll: true });
});
$('cancel-start').addEventListener('click', () => {
  if (media.microphone.status === 'requesting') media.stopMicrophone(false);
  media.stopCamera();
  $('camera-button').focus({ preventScroll: true });
});
$('stop-all').addEventListener('click', () => {
  media.stopAll();
  $('start-all').focus({ preventScroll: true });
});
$('diagnostic-start').addEventListener('click', () => requestListening());
$('diagnostic-unmute').addEventListener('click', () => {
  $('sound-dialog').querySelector('form button').focus({ preventScroll: true });
  media.setVolume(DEFAULT_VOLUME);
  render();
});
for (const id of ['resume-audio', 'diagnostic-resume']) $(id).addEventListener('click', () => {
  const nextFocus = id === 'diagnostic-resume' ? $('sound-dialog').querySelector('form button') : $('sound-help');
  nextFocus.focus({ preventScroll: true });
  void media.resumeAudio();
});
$('keep-awake').addEventListener('click', () => awake.toggle());
video.addEventListener('resize', render);

function showDialog(dialog) {
  dialog.showModal();
  dialog.querySelector('.dialog-body').scrollTop = 0;
}
for (const [trigger, dialog] of [['guide-open', 'guide-dialog'], ['settings-open', 'settings-dialog'], ['sound-help', 'sound-dialog']]) {
  $(trigger).addEventListener('click', () => {
    if (dialog === 'settings-dialog') void media.refreshDevices();
    showDialog($(dialog));
  });
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
}
document.addEventListener('visibilitychange', () => {
  awake.update(media.engaged);
  renderAwake();
  updateMeter();
  renderSound();
  renderBackgroundMotion();
  if (!document.hidden) void media.refreshDevices();
}, { signal });
window.addEventListener('pagehide', () => {
  playbackConfirmed = false;
  pendingStart = null;
  $('playback-dialog').close();
  media.stopAll();
}, { signal });
if (import.meta.hot) import.meta.hot.dispose(() => {
  events.abort();
  disposeAmbientBackground();
  awake.update(false);
  media.dispose();
  clearInterval(levelTimer);
  stageObserver.disconnect();
  reducedMotion.removeEventListener('change', renderBackgroundMotion);
  systemTheme.removeEventListener('change', followSystemTheme);
  document.removeEventListener('click', dismissTheme);
  document.removeEventListener('keydown', closeThemeWithEscape);
});
applyLanguage();
void media.watchPermissions();
void media.watchDevices();
loadAnalytics();
