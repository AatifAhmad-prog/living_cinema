import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { catalog, authoredTimeline, formatTime } from '../client/src/data/catalog.js';
import { getDemoAnswer } from '../client/src/data/aiDemo.js';

test('original catalog contains unique playable and artwork-only titles', () => {
  assert.equal(catalog.length, 6);
  assert.equal(new Set(catalog.map(title => title.id)).size, catalog.length);
  for (const title of catalog) {
    assert.ok(fs.existsSync(new URL(`../client/public${title.image}`, import.meta.url)));
  }
  assert.ok(fs.existsSync(new URL('../client/public/media/afterglow-demo.mp4', import.meta.url)));
});

test('authored timeline markers are ordered and valid for the demo video', () => {
  assert.ok(authoredTimeline.length >= 5);
  assert.deepEqual(authoredTimeline.map(event => event.time), [...authoredTimeline.map(event => event.time)].sort((a,b)=>a-b));
  assert.ok(authoredTimeline.every(event => event.time >= 0 && event.time <= 72));
});

test('spoiler shield excludes future character details', () => {
  const before = getDemoAnswer('Who is this character?', 12);
  assert.equal(before.sourceEvents.length, 0);
  assert.ok(!before.answer.includes('Mira'));
  const after = getDemoAnswer('Who is this character?', 30);
  assert.deepEqual(after.sourceEvents.map(event => event.id), ['evt-character']);
});

test('spoiler shield only reveals the planet after its scene', () => {
  assert.equal(getDemoAnswer('What planet is this?', 9).sourceEvents.length, 0);
  assert.deepEqual(getDemoAnswer('What planet is this?', 11).sourceEvents.map(event => event.id), ['evt-planet']);
});

test('recap sources are always in the already-watched interval', () => {
  const time = 40;
  const recap = getDemoAnswer('Recap so far', time);
  for (const source of recap.sourceEvents) {
    const event = authoredTimeline.find(item => item.id === source.id);
    assert.ok(event.time <= time);
  }
});

test('timestamp helper formats seconds', () => {
  assert.equal(formatTime(72), '01:12');
  assert.equal(formatTime(-10), '00:00');
});
