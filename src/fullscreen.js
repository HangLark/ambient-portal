import { icon } from './icons.js';

export function initFullscreen({ workspace, t, onChange, signal }) {
  const toggle = workspace.querySelector('#fullscreen');
  const controls = workspace.querySelector('#fullscreen-controls');
  const panel = workspace.querySelector('#capture-panel');
  const settings = workspace.querySelector('#settings-open');
  const quickMute = workspace.querySelector('#quick-mute');
  const stage = workspace.querySelector('#stage');
  const notice = workspace.querySelector('#fullscreen-error');
  let idleTimer;
  let windowed = false;
  let exitFailed = false;

  function reveal() {
    clearTimeout(idleTimer);
    workspace.classList.remove('toolbar-idle');
    if (panel.hidden) {
      idleTimer = setTimeout(() => workspace.classList.add('toolbar-idle'), 3000);
    }
  }

  function setControls(open) {
    controls.setAttribute('aria-expanded', String(open));
    panel.hidden = settings.hidden = !controls.hidden && !open;
    reveal();
  }

  // Keep the same video node and controls on phones without element fullscreen.
  function fillWindow(enabled) {
    windowed = enabled;
    document.documentElement.classList.toggle('window-preview', enabled);
    for (const node of document.querySelectorAll('.site-header, .skip-link, .privacy-row')) {
      node.inert = enabled;
    }
    toggle.focus({ preventScroll: true });
  }

  async function toggleView() {
    exitFailed = false;
    if (windowed) fillWindow(false);
    else if (document.fullscreenElement === workspace) {
      try { await document.exitFullscreen(); } catch { exitFailed = true; }
    } else if (document.fullscreenEnabled && workspace.requestFullscreen) {
      try { await workspace.requestFullscreen(); } catch { fillWindow(true); }
    } else fillWindow(true);
    onChange();
  }

  function sync({ live, canMute, interrupted }) {
    const native = document.fullscreenElement === workspace;
    const expanded = native || windowed;
    const floating = expanded && live;
    const focus = document.activeElement;
    workspace.classList.toggle('is-expanded', expanded);
    if (floating !== workspace.classList.contains('fullscreen-live')) {
      workspace.classList.toggle('fullscreen-live', floating);
      workspace.scrollTop = 0;
      controls.hidden = !floating;
      // A dialog still needs its opener when switching cameras in settings.
      setControls(floating && Boolean(workspace.querySelector('dialog[open]')));
      if (panel.hidden && workspace.contains(focus)) controls.focus({ preventScroll: true });
      if (!floating && (focus === controls || focus === quickMute)) toggle.focus({ preventScroll: true });
    }
    if (!native) exitFailed = false;
    if (panel.hidden && (interrupted || exitFailed)) setControls(true);
    quickMute.hidden = !panel.hidden || !canMute;
    if (quickMute.hidden && focus === quickMute && floating) controls.focus({ preventScroll: true });

    const action = native ? 'exitFullscreen' : windowed ? 'restoreView'
      : document.fullscreenEnabled ? 'fullscreen' : 'expandView';
    toggle.title = t(action);
    toggle.setAttribute('aria-label', toggle.title);
    toggle.innerHTML = icon(expanded ? 'shrink' : 'expand');
    notice.hidden = !exitFailed;
    notice.textContent = exitFailed ? t('errorFullscreen') : '';
  }

  toggle.addEventListener('click', toggleView, { signal });
  controls.addEventListener('click', () => {
    setControls(panel.hidden);
    onChange();
  }, { signal });
  for (const event of ['pointermove', 'pointerdown', 'focusin']) {
    workspace.addEventListener(event, () => { if (panel.hidden) reveal(); }, { signal });
  }
  stage.addEventListener('click', () => {
    if (controls.hidden || panel.hidden) return;
    controls.focus({ preventScroll: true });
    setControls(false);
    onChange();
  }, { signal });
  stage.addEventListener('dblclick', (event) => {
    if (event.target === stage.querySelector('video') && stage.dataset.state === 'active') void toggleView();
  }, { signal });
  document.addEventListener('fullscreenchange', onChange, { signal });
  document.addEventListener('keydown', (event) => {
    if (!windowed || event.key !== 'Escape' || workspace.querySelector('dialog[open]')) return;
    event.preventDefault();
    void toggleView();
  }, { signal });
  signal.addEventListener('abort', () => {
    clearTimeout(idleTimer);
    if (windowed) fillWindow(false);
  });
  return { sync };
}
