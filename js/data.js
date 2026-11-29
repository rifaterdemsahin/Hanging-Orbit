// Preset character catalog. Portraits are generated SVG illustrations so the
// app ships with zero binary assets; swap `image` for real URLs when you have them.

const SKIN = ['#F2D0B5', '#E0B08A', '#C68A5E', '#8D5A3B', '#5E3A26', '#F5DCC8'];
const HAIR = ['#1B1410', '#3B2416', '#7A4A23', '#C99A5B', '#E8D3A2', '#5A1E1E', '#2B2B33'];
const TOP = ['#F25C19', '#3A6FF2', '#2EB67D', '#C2185B', '#6D4AFF', '#E0A100', '#22232A', '#E6E6EA'];
const BG = [['#2A2A33', '#141418'], ['#3A2A22', '#18120F'], ['#22303A', '#10161B'], ['#332238', '#140F18'], ['#2B3324', '#12160F']];

function portraitSVG({ skin, hair, top, bg, long }) {
  const hairBack = long
    ? `<path d="M30 70 Q28 30 60 26 Q92 30 90 70 L94 118 L26 118 Z" fill="${hair}"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs>
    <rect width="120" height="160" fill="url(#g)"/>
    ${hairBack}
    <path d="M18 160 Q20 118 60 112 Q100 118 102 160 Z" fill="${top}"/>
    <rect x="52" y="92" width="16" height="22" rx="6" fill="${skin}"/>
    <ellipse cx="60" cy="68" rx="24" ry="29" fill="${skin}"/>
    <path d="M35 64 Q34 36 60 36 Q86 36 85 64 Q78 48 60 47 Q44 47 35 64 Z" fill="${hair}"/>
    <ellipse cx="51" cy="70" rx="2.4" ry="2.8" fill="#1a1a1a"/>
    <ellipse cx="69" cy="70" rx="2.4" ry="2.8" fill="#1a1a1a"/>
    <path d="M53 84 Q60 88 67 84" stroke="#7a3b2e" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function makeCharacter(id, name, seed, overrides = {}) {
  const pick = (arr, n) => arr[(seed * 7 + n * 13) % arr.length];
  const look = {
    skin: pick(SKIN, 1), hair: pick(HAIR, 2), top: pick(TOP, 3), bg: pick(BG, 4), long: seed % 2 === 0,
    ...overrides,
  };
  return { id, name, image: portraitSVG(look), colors: look, preset: true };
}

export const FEATURED = [
  makeCharacter('elena', 'Elena', 2, { skin: SKIN[0], hair: HAIR[2], top: TOP[0], long: true }),
  makeCharacter('chloe-1', 'Chloe-Look 1', 4, { skin: SKIN[5], hair: HAIR[4], top: TOP[3], long: true }),
  makeCharacter('ethan', 'Ethan', 5, { skin: SKIN[1], hair: HAIR[1], top: TOP[1], long: false }),
  makeCharacter('imani', 'Imani', 6, { skin: SKIN[4], hair: HAIR[0], top: TOP[5], long: true }),
];

const MORE_NAMES = [
  'Aiko', 'Mateo', 'Sofia', 'Liam', 'Zara', 'Noah', 'Priya', 'Lucas', 'Amara', 'Kai', 'Freya', 'Omar', 'Mila',
  'Diego', 'Hana', 'Leo', 'Nadia', 'Ravi', 'Isla', 'Jonas', 'Yara', 'Theo', 'Lena', 'Malik', 'Chloe-Look 2',
  'Chloe-Look 3', 'Sven', 'Aria', 'Kenji', 'Selin', 'Marcus', 'Elif', 'Tariq', 'Nora', 'Felix', 'Ines', 'Arjun',
  'Maya', 'Emre', 'Luna', 'Dante', 'Ayla', 'Hugo', 'Sana', 'Bruno', 'Ivy', 'Rafael', 'Mei', 'Oscar', 'Defne',
  'Ezra', 'Lior',
];

export const ALL_CHARACTERS = [
  ...FEATURED,
  ...MORE_NAMES.map((n, i) => makeCharacter(n.toLowerCase().replace(/\s+/g, '-'), n, i + 11)),
];

export const PROMPT_SUGGESTIONS = [
  'Golden hour sunset',
  'Neon city at night',
  'Rainy rooftop',
  'Misty forest bridge',
  'Leather jacket outfit',
  'Slow camera orbit',
];

export const CONNECTORS = [
  { id: 'webhook', name: 'Webhook', icon: '🔗', desc: 'POST finished videos to any URL.' },
  { id: 'zapier', name: 'Zapier', icon: '⚡', desc: 'Trigger zaps on new renders.' },
  { id: 'drive', name: 'Google Drive', icon: '📁', desc: 'Auto-save renders to a folder.' },
  { id: 'slack', name: 'Slack', icon: '💬', desc: 'Post renders to a channel.' },
  { id: 'mcp', name: 'MCP agent', icon: '🤖', desc: 'Let an AI agent create videos.' },
];

export const PLANS = [
  { id: 'starter', name: 'Starter', price: '$9', credits: 60, note: '5 videos / mo' },
  { id: 'pro', name: 'Pro', price: '$24', credits: 200, note: '16 videos / mo', hot: true },
  { id: 'studio', name: 'Studio', price: '$59', credits: 600, note: '50 videos / mo' },
];
