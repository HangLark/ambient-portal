// A request belongs to the visible capture session that initiated it. A late
// grant after stop, tab switch or cancellation must be released immediately.
export class ScreenAwake {
  constructor(api, onChange, isVisible = () => !document.hidden) {
    this.api = api;
    this.onChange = onChange;
    this.isVisible = isVisible;
    this.enabled = false;
    this.lock = null;
    this.pending = false;
    this.notice = null;
    this.request = 0;
  }

  update(capturing) {
    this.capturing = capturing;
    if (!capturing) {
      this.enabled = false;
      this.notice = null;
    }
    if (!this.enabled || !this.isVisible()) {
      if (this.pending || this.lock) this.release();
    } else if (!this.lock && !this.pending) {
      void this.acquire();
    }
  }

  toggle() {
    if (!this.capturing || !this.api?.request) return;
    this.enabled = !this.enabled;
    this.notice = null;
    this.update(this.capturing);
    this.onChange();
  }

  release() {
    ++this.request;
    this.pending = false;
    const lock = this.lock;
    this.lock = null;
    if (lock) void lock.release().catch(() => {});
  }

  async acquire() {
    const request = ++this.request;
    this.pending = true;
    try {
      const lock = await this.api.request('screen');
      if (request !== this.request) {
        void lock.release().catch(() => {});
        return;
      }
      if (lock.released) throw new Error('Screen lock already released');
      this.lock = lock;
      lock.addEventListener('release', () => {
        if (lock !== this.lock) return;
        this.lock = null;
        if (this.isVisible()) {
          this.enabled = false;
          this.notice = 'awakeReleased';
        }
        this.onChange();
      }, { once: true });
    } catch {
      if (request !== this.request) return;
      this.enabled = false;
      this.notice = 'awakeFailed';
    }
    this.pending = false;
    this.onChange();
  }
}
