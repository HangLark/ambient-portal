import test from 'node:test';
import assert from 'node:assert/strict';
import { ScreenAwake } from '../src/screen-awake.js';

function setup() {
  const requests = [];
  let visible = true;
  const api = {
    request(type) {
      assert.equal(type, 'screen');
      const request = Promise.withResolvers();
      requests.push(request);
      return request.promise;
    },
  };
  const awake = new ScreenAwake(api, () => {}, () => visible);
  const grant = async (index) => {
    const lock = Object.assign(new EventTarget(), {
      released: false,
      async release() {
        this.released = true;
        this.dispatchEvent(new Event('release'));
      },
    });
    requests[index].resolve(lock);
    await requests[index].promise;
    return lock;
  };
  return { awake, requests, grant, show(value) { visible = value; awake.update(true); } };
}

test('keeping the screen on requires an active session and an explicit choice', async () => {
  const { awake, show, requests, grant } = setup();
  awake.toggle();
  awake.update(true);
  assert.equal(requests.length, 0);
  awake.toggle();
  awake.update(true);
  assert.equal(requests.length, 1);
  assert.equal(awake.pending, true);
  const first = await grant(0);
  assert.equal(awake.lock, first);
  show(false);
  assert.equal(first.released, true);
  assert.equal(awake.lock, null);
  show(true);
  const next = await grant(1);
  awake.update(false);
  assert.equal(next.released, true);
  awake.update(true);
  assert.equal(awake.enabled, false);
  assert.equal(requests.length, 2);
});

test('a late grant never replaces a newer lock or revives a stopped session', async () => {
  const { awake, grant, show } = setup();
  awake.update(true);
  awake.toggle();
  show(false);
  show(true);
  const current = await grant(1);
  const stale = await grant(0);
  assert.equal(stale.released, true);
  assert.equal(awake.lock, current);
  awake.toggle();
  assert.equal(current.released, true);
  awake.toggle();
  awake.update(false);
  const late = await grant(2);
  assert.equal(late.released, true);
  assert.equal(awake.lock, null);
});

test('denial and system release are reported without retry loops', async () => {
  const { awake, requests, grant } = setup();
  awake.update(true);
  awake.toggle();
  requests[0].reject(new Error('Denied'));
  await assert.rejects(requests[0].promise);
  assert.equal(awake.notice, 'awakeFailed');
  assert.equal(awake.pending, false);
  awake.update(true);
  assert.equal(requests.length, 1);
  awake.toggle();
  assert.equal(awake.notice, null);
  const lock = await grant(1);
  await lock.release();
  assert.equal(awake.enabled, false);
  assert.equal(awake.notice, 'awakeReleased');
  awake.update(true);
  assert.equal(requests.length, 2);
  awake.update(false);
  assert.equal(awake.notice, null);
});
