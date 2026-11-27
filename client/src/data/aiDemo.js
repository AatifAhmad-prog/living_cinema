import { authoredTimeline } from './catalog.js';

// Deterministic demo retrieval; production AI will run on the server.
export function getDemoAnswer(question, position) {
  const q = question.toLowerCase();
  const watchedTo = Math.max(0, Number(position) || 0);
  const eligible = authoredTimeline.filter(event => event.time <= watchedTo && event.type !== 'variation');
  let sources = [];
  let answer = '';

  if (/who|character|mira|theo/.test(q)) {
    sources = eligible.filter(event => event.type === 'character');
    answer = sources.length
      ? 'Those are Mira and Theo, two travelers crossing the valley. The character entry was introduced at 00:23.'
      : 'The travelers have not been introduced in the authored timeline yet. I won’t reveal details from later scenes.';
  } else if (/recap|so far|happen/.test(q)) {
    sources = eligible.filter(event => event.type === 'scene' || event.type === 'character');
    answer = sources.length
      ? 'Here’s what we know so far: ' + sources.map(event => event.text).join(' ')
      : 'We are at the start of the story. No scene notes are available yet.';
  } else if (/planet|where|world/.test(q)) {
    sources = eligible.filter(event => event.id === 'evt-planet');
    answer = sources.length
      ? 'The glowing planet is Solara, according to the authored world-building note at 00:10.'
      : 'The planet has not been identified in the timeline yet. Spoiler Shield keeps future entries hidden.';
  } else if (/word|meaning|afterglow|explain/.test(q)) {
    sources = eligible.filter(event => event.type === 'glossary');
    answer = sources.length
      ? sources[0].text
      : 'That term is explained later in the story, so I’ll avoid spoiling it for now.';
  } else if (/trivia|fact/.test(q)) {
    sources = eligible.filter(event => event.type === 'trivia');
    answer = sources.length
      ? sources[sources.length - 1].text
      : 'No trivia entries are available for the current part of the story.';
  } else {
    sources = eligible.slice(-2);
    answer = sources.length
      ? 'Here is what the timeline supports: ' + sources.map(event => event.text).join(' ')
      : 'There is no authored context for that question at the current timestamp. I won’t make up an answer.';
  }

  return {
    answer,
    sourceEvents: sources.map(event => ({ id: event.id, label: event.source }))
  };
}
