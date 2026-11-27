import test from 'node:test';
import assert from 'node:assert/strict';
import { validVideoUrl, youtubeVideoId, playbackAt, answerFromTimeline, validTimeline, cleanRoomCode } from '../server/lib/logic.js';

test('accept direct media and valid YouTube links, not arbitrary webpages', () => {
  assert.equal(validVideoUrl('https://example.org/film.mp4'), true);
  assert.equal(validVideoUrl('https://cdn.example.org/master.m3u8?token=abc'), true);
  assert.equal(validVideoUrl('https://www.youtube.com/watch?v=1234'), false);
  assert.equal(validVideoUrl('https://youtu.be/tOkYukXiG9Q?si=abc'), true);
  assert.equal(validVideoUrl('https://www.youtube.com/watch?v=tOkYukXiG9Q'), true);
  assert.equal(youtubeVideoId('https://youtu.be/tOkYukXiG9Q?si=abc'), 'tOkYukXiG9Q');
  assert.equal(validVideoUrl('https://www.youtube.com/evil.com/watch?v=tOkYukXiG9Q'), false);
  assert.equal(validVideoUrl('https://google.com/watch?v=tOkYukXiG9Q'), false);
  assert.equal(validVideoUrl('javascript:alert(1)'), false);
  assert.equal(validVideoUrl('http://insecure.example.org/file.mp4'), false);
});

test('server playback position grows only when playing', () => {
  assert.equal(playbackAt({ src: '/movie.mp4', position: 4, playing: true, updatedAt: 1_000 }, 2_500).position, 5.5);
  assert.equal(playbackAt({ position: 4, playing: false, updatedAt: 1_000 }, 2_500).position, 4);
  assert.equal(playbackAt({ src: '', position: 0, playing: false, updatedAt: 1_000 }, 2_500).src, '');
});

test('AI retrieval is grounded and does not leak future scenes', () => {
  const early = answerFromTimeline('Who is the character?', 12);
  assert.deepEqual(early.sourceEvents, []);
  const late = answerFromTimeline('Who is the character?', 30);
  assert.deepEqual(late.sourceEvents.map(entry => entry.id), ['evt-character']);
});

test('admin timeline validation rejects duplicate and out-of-order markers', () => {
  const good = [{ id: 'scene-1', time: 0, type: 'scene', title: 'Intro', text: 'Opening' }];
  assert.equal(validTimeline(good, 72), null);
  assert.match(validTimeline([...good, { ...good[0] }], 72), /unique/);
  assert.match(validTimeline([{ ...good[0], time: 80 }], 72), /timestamps/);
  assert.equal(cleanRoomCode('ab-cd12?'), 'ABCD12');
});
