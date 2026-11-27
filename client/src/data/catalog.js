// Original demo titles and authored timeline metadata; no Netflix assets or data.

export const catalog = [
  {
    id: 'afterglow',
    title: 'Afterglow',
    subtitle: 'A journey worth sharing',
    year: 2026,
    duration: 72,
    displayDuration: '1 min demo',
    genre: 'Sci-Fi',
    genres: ['Sci-Fi', 'Adventure'],
    image: 'https://images.unsplash.com/photo-1454789548928-9efd52dc4031?auto=format&fit=crop&w=1200&q=85',
    tone: 'amber',
    match: null,
    description: 'Two wanderers follow the last light across a world beyond the stars.',
    featured: true
  },
  {
    id: 'moonwater',
    title: 'Moonwater',
    subtitle: 'Some tides bring us home',
    year: 2026,
    duration: 82,
    displayDuration: '1h 43m',
    genre: 'Mystery',
    genres: ['Mystery', 'Drama'],
    image: 'https://images.unsplash.com/photo-1761108583840-14a7e1f870dc?auto=format&fit=crop&w=1200&q=85',
    tone: 'teal',
    match: null,
    description: 'On a distant coastline, every reflection holds a secret.'
  },
  {
    id: 'wildflower',
    title: 'Wildflower Season',
    subtitle: 'Little things, big feelings',
    year: 2025,
    duration: 93,
    displayDuration: '1h 31m',
    genre: 'Romance',
    genres: ['Romance', 'Drama'],
    image: 'https://images.unsplash.com/photo-1783816297535-183d87ff5ccb?auto=format&fit=crop&w=1200&q=85',
    tone: 'coral',
    match: null,
    description: 'An unexpected friendship rewrites the summer.'
  },
  {
    id: 'parallel',
    title: 'Parallel Lines',
    subtitle: 'Two worlds. One choice.',
    year: 2026,
    duration: 107,
    displayDuration: '1h 47m',
    genre: 'Sci-Fi',
    genres: ['Sci-Fi', 'Thriller'],
    image: 'https://images.unsplash.com/photo-1672872476232-da16b45c9001?auto=format&fit=crop&w=1200&q=85',
    tone: 'violet',
    match: null,
    description: 'A signal from another world changes everything.'
  },
  {
    id: 'midnight',
    title: 'Midnight Letters',
    subtitle: 'The stories we never sent',
    year: 2025,
    duration: 99,
    displayDuration: '1h 39m',
    genre: 'Drama',
    genres: ['Drama', 'Mystery'],
    image: 'https://images.unsplash.com/photo-1769522993580-3b797e0d8f8b?auto=format&fit=crop&w=1200&q=85',
    tone: 'amber',
    match: null,
    description: 'A forgotten letter brings a sleeping town back to life.'
  },
  {
    id: 'ember',
    title: 'The Last Ember',
    subtitle: 'Stay for the sunrise',
    year: 2026,
    duration: 116,
    displayDuration: '1h 56m',
    genre: 'Adventure',
    genres: ['Adventure', 'Fantasy'],
    image: 'https://images.unsplash.com/photo-1600096785756-b2adcf502f33?auto=format&fit=crop&w=1200&q=85',
    tone: 'coral',
    match: null,
    description: 'After the lights go out, a small spark can lead the way.'
  }
];

export const demoTitle = catalog[0];
export const authoredTimeline = [
  { id:'evt-intro', time:0, type:'scene', title:'The First Light', text:'Two wanderers reach the edge of a quiet valley.', source:'Scene 01 · 00:00' },
  { id:'evt-planet', time:10, type:'trivia', title:'A world painted by light', text:'The glowing planet above the valley is called Solara in this original demo story.', source:'World-building note · 00:10' },
  { id:'evt-character', time:23, type:'character', title:'Meet the wanderers', text:'Mira and Theo are the two travelers shown on the ridge.', source:'Character entry · 00:23' },
  { id:'evt-glossary', time:37, type:'glossary', title:'What is Afterglow?', text:'Afterglow is the last band of sunlight that lingers on the horizon after sunset.', source:'Glossary · 00:37' },
  { id:'evt-vote', time:51, type:'variation', title:'Choose the final line', text:'This variation changes a pre-authored subtitle line, not the video.', source:'Variation point · 00:51', choices:['We found our way home.','The light was with us all along.'] },
  { id:'evt-outro', time:64, type:'scene', title:'One more horizon', text:'The travelers watch the light settle across the valley.', source:'Scene 02 · 01:04' }
];
export const moods = [
  {id:'cozy',name:'Cozy Night',emoji:'🕯️',color:'#FFB454'},
  {id:'hype',name:'Hype Mode',emoji:'⚡',color:'#FF6B8A'},
  {id:'starlit',name:'Starlit',emoji:'✨',color:'#B69CFF'},
  {id:'horror',name:'Horror Night',emoji:'🌙',color:'#76D6CD'}
];
export const people = [
  {id:'you', name:'You', initials:'YO', color:'peach', host:true, status:'watching'},
  {id:'ali', name:'Ali', initials:'AL', color:'violet', status:'watching'},
  {id:'sara', name:'Sara', initials:'SA', color:'coral', status:'watching'},
  {id:'ravi', name:'Ravi', initials:'RA', color:'teal', status:'watching'}
];
export const sampleMessages = [
  {id:1, name:'Sara', text:'Okay this is already SO beautiful 🌌', time:'8:41', color:'coral'},
  {id:2, name:'Ali', text:'The lighting is unreal', time:'8:41', color:'violet'},
  {id:3, name:'Ravi', text:'Wait until you see what happens next 👀', time:'8:42', color:'teal'}
];
export const formatTime = seconds => {
  const n = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`;
};
