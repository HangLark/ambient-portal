import { icon } from './icons.js';
import { DEFAULT_VOLUME, MAX_VOLUME } from './media.js';
import { volumeAnchors } from './volume.js';
import { CAMERA_FORMATS } from './camera-format.js';

export const themeOptions = [['system', 'themeSystem', 'monitor'], ['light', 'themeLight', 'sun'], ['dark', 'themeDark', 'moon']];

export function mountApp(t) {
  const label = (key) => `<span data-i18n="${key}">${t(key)}</span>`;
  const brandMark = `<img class="icon brand-symbol" src="${document.querySelector('link[rel="icon"]').href}" alt="" width="30" height="30" />`;
  const bars = (count) => '<i></i>'.repeat(count);
  const closeButton = () => `<form method="dialog"><button class="text-button dialog-close" type="submit">${label('closeDialog')}</button></form>`;

  document.querySelector('#app').innerHTML = `
    <a class="skip-link" href="#controls">${label('skip')}</a>
    <header class="site-header"><div class="header-inner">
      <div class="header-identity">
        <h1 class="brand-heading" id="heading"><a class="brand" id="brand" href="#heading" aria-label="${t('brandName')}">${brandMark}${label('brandName')}</a></h1>
        <p class="header-description">${label('intro')}</p>
      </div>
      <div class="header-actions">
        <details class="theme-control" id="theme-control">
          <summary class="theme-button" id="theme-button"></summary>
          <fieldset class="theme-options"><legend>${label('theme')}</legend>
            ${themeOptions.map(([value, key, glyph]) => `<label><input type="radio" name="theme" value="${value}" />${icon(glyph)}${label(key)}</label>`).join('')}
          </fieldset>
        </details>
        <button class="language-button" id="language" type="button">${icon('globe')}<span id="language-label"></span></button>
      </div>
    </div></header>
    <main class="main-content">
      <section class="workspace" id="workspace" aria-labelledby="preview-title">
        <div class="panel-toolbar">
          <div class="preview-heading">
            <h2 id="preview-title">${icon('monitor')}<span id="preview-name"></span></h2>
            <span class="status-badge" id="preview-status" role="status"><span class="status-dot"></span><span id="preview-status-text"></span></span>
          </div>
          <button class="icon-button" id="quick-mute" type="button" hidden></button>
          <button class="text-button" id="keep-awake" type="button" aria-pressed="false" hidden>${icon('screenAwake')}<span id="awake-label"></span></button>
          <button class="text-button" id="settings-open" type="button">${icon('settings')}${label('settings')}</button>
          <button class="text-button" id="fullscreen-controls" type="button" aria-expanded="false" aria-controls="capture-panel settings-open keep-awake" hidden>${label('fullscreenControls')}${icon('chevron')}</button>
          <button class="icon-button" id="fullscreen" type="button">${icon('expand')}</button>
        </div>
        <div class="stage" id="stage" data-state="idle">
          <video id="preview-video" autoplay playsinline muted></video>
          <div class="standby-art" id="standby-art" aria-hidden="true">
            <span class="ambient-color ambient-blue"></span>
            <span class="ambient-color ambient-lilac"></span>
            <span class="ambient-color ambient-sage"></span>
            <span class="ambient-color ambient-peach"></span>
            <div class="horizon">
              <span class="setting-sun"></span>
              <svg viewBox="0 0 1200 180" preserveAspectRatio="none" fill="currentColor" focusable="false">
                <path opacity=".42" d="M0 55C145 31 269 149 439 128S677 62 822 91 1072 124 1200 47V180H0Z"/>
                <path opacity=".62" d="M0 98C227 67 332 217 638 144S949 10 1200 31V180H0Z"/>
                <path d="M0 133C198 71 391 139 572 155S969 163 1200 89V180H0Z"/>
              </svg>
            </div>
          </div>
          <div class="empty-state" id="empty-state">
            <div class="empty-intro">
              <div class="preview-placeholder" id="preview-placeholder" aria-hidden="true"></div>
              <h3 id="empty-title" aria-live="polite"></h3><p id="empty-body"></p>
            </div>
            <div class="empty-actions">
              <button class="primary-button" id="start-all" type="button">${icon('play')}<span id="start-label"></span></button>
              <div class="single-input-actions">
                <button class="text-button" id="empty-start" type="button">${icon('camera')}<span id="empty-action"></span></button>
                <button class="text-button" id="empty-listen" type="button">${icon('headphones')}<span id="listen-action"></span></button>
              </div>
            </div>
            <p class="empty-hint" id="empty-hint">${icon('lock')}<span id="hint-text"></span></p>
            <button class="secondary-button" id="cancel-start" type="button" hidden>${label('cancelPending')}</button>
          </div>
          <div class="environment-error" id="environment-error" role="alert" hidden>
            ${icon('alert')}<h3>${label('accessUnavailable')}</h3><p></p>
          </div>
          <div class="audio-scene" id="audio-scene" hidden>
            <div class="audio-symbol" aria-hidden="true">${icon('headphones')}</div>
            <h3 id="audio-scene-title"></h3>
            <p id="audio-source"></p><div class="scene-meter level-meter" id="scene-meter" aria-hidden="true">${bars(40)}</div>
            <p class="scene-caption" id="scene-caption"></p>
            <button class="secondary-button" id="cancel-audio" type="button" hidden>${label('cancelPending')}</button>
            <button class="text-button" id="add-camera" type="button">${icon('camera')}<span id="add-camera-label"></span></button>
          </div>
          <button class="icon-button background-motion" id="background-motion" type="button"></button>
        </div>
        <div id="capture-panel">
          <div class="preview-footer"><span id="preview-detail"></span><span id="camera-source"></span></div>
          <section class="control-panel" id="controls" aria-label="${t('controls')}" tabindex="-1">
            <div class="control-bar">
              <div class="input-controls">
                <button class="camera-button secondary-button" id="camera-button" type="button"><span id="camera-action-icon"></span><span id="camera-action"></span></button>
                <button class="monitor-button" id="microphone-switch" type="button" role="switch" aria-checked="false" aria-describedby="sound-advice">${icon('mic')}<span>${label('listen')}</span><span class="switch-track" aria-hidden="true"><i></i></span></button>
              </div>
              <div class="volume-group">
                <div class="volume-heading"><label for="volume">${label('volume')}</label><output for="volume" id="volume-value" aria-live="off">${DEFAULT_VOLUME * 100}%</output></div>
                <div class="volume-slider">
                  <button class="icon-button mute-button" id="mute-playback" type="button" aria-describedby="playback-muted-help"></button>
                  <div class="range-control" id="volume-track">
                    <span class="range-track" aria-hidden="true"><i></i>${volumeAnchors.map((value) => `<span class="range-mark" data-volume="${value}" style="--position: ${value / MAX_VOLUME}%"></span>`).join('')}</span>
                    <input id="volume" type="range" min="0" max="${MAX_VOLUME * 100}" value="${DEFAULT_VOLUME * 100}" step="1" aria-describedby="sound-advice volume-snap-help" />
                  </div>
                </div>
                <span class="visually-hidden" id="volume-snap-help">${label('volumeSnapHelp')}</span>
              </div>
              <button class="stop-button" id="stop-all" type="button" disabled>${icon('stop')}${label('stopAll')}</button>
            </div>
            <div class="audio-status-row">
              <div class="input-status"><span class="level-meter" id="level-meter" aria-hidden="true">${bars(12)}</span><span id="mic-status"></span></div>
              <span class="playback-status" id="playback-status" role="status"></span>
              <p class="sound-advice" id="sound-advice"></p>
              <button class="text-button resume-button" id="resume-audio" type="button" hidden>${icon('play')}${label('resumeAudio')}</button>
              <button class="text-button sound-help" id="sound-help" type="button">${icon('info')}${label('soundHelp')}</button>
            </div>
            <p class="sound-advice" id="playback-muted-help" hidden>${label('playbackMutedHelp')}</p>
            <p class="notice" id="playback-preference-notice" role="status" hidden>${label('playbackReminderSaveFailed')}</p>
            <p class="notice" id="volume-reset-hint" role="status" hidden>${label('volumeResetHint')}</p>
            <p class="notice" id="volume-boost-hint" role="status" hidden>${label('volumeBoostHint')}</p>
            <div class="error-action" id="mic-failure" hidden>
              <p class="notice" id="mic-error" role="alert"></p>
              <button class="text-button" id="retry-mic" type="button">${label('retryMic')}</button>
            </div>
            <p class="notice" id="awake-notice" role="status" hidden></p>
            <p class="notice" id="camera-error" role="alert" hidden></p>
            <p class="notice" id="picture-notice" role="status" hidden></p>
            <p class="notice" id="fullscreen-error" role="status" hidden></p>
          </section>
        </div>
        <dialog id="playback-dialog" aria-labelledby="playback-title" aria-describedby="playback-intro playback-check playback-warning">
          <div class="dialog-heading">${icon('headphones')}<h2 id="playback-title">${label('playbackTitle')}</h2></div>
          <div class="dialog-body">
            <p id="playback-intro">${label('playbackIntro')}</p>
            <p id="playback-check">${label('playbackCheck')}</p><p id="playback-warning">${label('playbackWarning')}</p>
            <div class="reminder-choice">
              <label class="checkbox-label"><input id="playback-dont-remind" type="checkbox" aria-describedby="playback-dont-remind-help" />${label('dontRemindPlayback')}</label>
              <p id="playback-dont-remind-help">${label('dontRemindPlaybackHelp')}</p>
            </div>
          </div>
          <form method="dialog" class="dialog-actions">
            <button class="text-button" id="playback-cancel" type="submit" autofocus>${label('cancelPlayback')}</button>
            <button class="primary-button" id="playback-confirm" type="button"></button>
          </form>
        </dialog>
        <dialog id="settings-dialog" aria-labelledby="settings-title">
          <div class="dialog-heading">${icon('settings')}<h2 id="settings-title">${label('settingsTitle')}</h2></div>
          <div class="dialog-body">
            <p>${label('qualityDefault')}</p>
            ${['camera', 'microphone'].map((name) => `<section class="settings-section"><h3>${icon(name === 'camera' ? 'camera' : 'mic')}${label(name)}</h3><p class="source-name" id="${name}-source-name"></p><p class="notice" id="${name}-source-status" role="status" hidden></p><div class="source-picker" id="${name}-picker" hidden><label for="${name}-device">${label('sourceLabel')}</label><select id="${name}-device"></select></div>${name === 'camera' ? `
              <div class="format-control"><label for="camera-format">${label('formatLabel')}</label><select id="camera-format" aria-describedby="format-help format-notice">${CAMERA_FORMATS.map(({ id, label: key }) => `<option value="${id}" data-i18n="${key}">${t(key)}</option>`).join('')}</select><p id="format-help">${label('formatHelp')}</p><p class="notice" id="format-notice" role="status" hidden></p><button class="crop-button" id="allow-crop" type="button" aria-describedby="crop-help" hidden></button><p id="crop-help" hidden>${label('formatCropHelp')}</p></div>` : `
              <p class="capture-detail" id="audio-detail" hidden></p>
              <div class="reminder-setting">
                <button class="reminder-toggle" id="playback-reminder" type="button" role="switch" aria-checked="true" aria-describedby="playback-reminder-help">${label('playbackReminder')}<span class="switch-track" aria-hidden="true"><i></i></span></button>
                <p id="playback-reminder-help">${label('playbackReminderHelp')}</p>
                <p class="notice" id="playback-reminder-notice" role="status" hidden>${label('playbackReminderSaveFailed')}</p>
              </div>`}</section>`).join('')}
            <p class="notice" id="devices-error" role="status" hidden>${label('devicesError')}</p><p class="settings-note">${label('sourceHelp')}</p>
          </div>
          ${closeButton()}
        </dialog>
        <dialog id="sound-dialog" aria-labelledby="sound-title">
          <div class="dialog-heading">${icon('headphones')}<h2 id="sound-title">${label('soundHelp')}</h2></div>
          <div class="dialog-body">
            <p>${label('soundIntro')}</p><ol class="sound-checks">
              <li><h3>${label('checkInput')}</h3><p class="check-result" id="check-input" role="status"></p><div class="level-meter" id="check-meter" aria-hidden="true" hidden>${bars(24)}</div><p id="check-input-help"></p><button class="text-button" id="diagnostic-start" type="button" hidden>${icon('mic')}${label('startListening')}</button></li>
              <li><h3>${label('checkPlayback')}</h3><p class="check-result" id="check-playback" role="status"></p><p id="check-playback-help"></p><button class="text-button" id="diagnostic-resume" type="button" hidden>${icon('play')}${label('resumeAudio')}</button><button class="text-button" id="diagnostic-unmute" type="button" hidden>${icon('volume')}${label('restoreVolume')} ${DEFAULT_VOLUME * 100}%</button></li>
              <li><h3>${label('checkRemote')}</h3><p class="check-result">${label('remoteUnknown')}</p><p>${label('checkRemoteHelp')}</p><p>${label('checkSystemMute')}</p></li>
            </ol><div class="dialog-note">${icon('headphones')}<p>${label('soundAdvice')}</p></div>
            <p class="notice" id="sound-playback-preference-notice" role="status" hidden>${label('playbackReminderSaveFailed')}</p>
          </div>
          ${closeButton()}
        </dialog>
      </section>
      <footer class="privacy-row"><p>${icon('shield')}${label('privacyBody')}</p><button class="text-button" id="guide-open" type="button">${label('guide')}${icon('chevron')}</button></footer>
    </main>
    <dialog id="guide-dialog" aria-labelledby="guide-title" aria-describedby="guide-intro">
      <div class="dialog-heading">${brandMark}<h2 id="guide-title">${label('guideTitle')}</h2></div>
      <div class="dialog-body">
        <p id="guide-intro">${label('guideIntro')}</p>
        <ol><li>${label('guideStep1')}</li><li>${label('guideStep2')}</li><li>${label('guideStep3')}</li></ol>
        <div class="dialog-note">${icon('headphones')}<p>${label('guideNote')}</p></div><p>${label('guideAwake')}</p><p>${label('guidePrivacy')}</p>
      </div>
      ${closeButton()}
    </dialog>
  `;
}
