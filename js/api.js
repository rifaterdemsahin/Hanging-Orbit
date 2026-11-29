// Generation API seam.
//
// Everything the UI needs from a video backend lives here. The default
// implementation is a local mock that simulates a queued render job. To wire a
// real model (Kling / Seedance / Veo / Runway image-to-video, etc.), set
// `API_BASE` to your server and implement the two endpoints described in
// README.md — the UI does not need to change.

export const COST_PER_VIDEO = 12;
export const DURATION_MS = 9000;
const API_BASE = null; // e.g. 'http://localhost:8787'

export const BASE_TEMPLATE =
  'The character from the reference image hangs from an overhead concrete beam by ONE hand, ' +
  'body relaxed with a subtle pendulum sway, free arm loose at their side. ' +
  'The camera performs a smooth continuous orbit around the character at chest height. ' +
  'Photoreal, cinematic lighting, shallow depth of field, vertical 9:16, 9 seconds. ' +
  'Keep the face, hair and outfit identical to the reference.';

export function buildPrompt(userPrompt) {
  const extra = (userPrompt || '').trim();
  return extra ? `${BASE_TEMPLATE}\nScene / style changes: ${extra}` : BASE_TEMPLATE;
}

/** Derive a visual theme for the mock renderer from the user's free text. */
export function themeFromPrompt(text = '') {
  const t = text.toLowerCase();
  if (/neon|cyber|night city|nightclub/.test(t)) return 'neon';
  if (/sunset|golden|dusk|sunrise|warm/.test(t)) return 'sunset';
  if (/forest|jungle|tree|mist|fog/.test(t)) return 'forest';
  if (/rain|storm|wet/.test(t)) return 'rain';
  if (/night|moon|dark/.test(t)) return 'night';
  if (/snow|winter|ice/.test(t)) return 'snow';
  return 'concrete';
}

const STAGES = [
  [0.00, 'Queued'],
  [0.08, 'Analyzing character reference'],
  [0.22, 'Building scene & lighting'],
  [0.40, 'Simulating one-hand hang pose'],
  [0.62, 'Rendering camera orbit'],
  [0.85, 'Upscaling & encoding'],
  [0.97, 'Finalizing'],
];

function stageFor(p) {
  let label = STAGES[0][1];
  for (const [at, l] of STAGES) if (p >= at) label = l;
  return label;
}

/**
 * Start a generation job.
 * @param {{ character: {id,name,image}, prompt: string }} input
 * @param {(u: {progress:number, stage:string}) => void} onProgress
 * @returns {Promise<{ id, prompt, theme, durationMs, videoUrl: string|null }>}
 */
export async function generateVideo(input, onProgress = () => {}) {
  if (API_BASE) return generateRemote(input, onProgress);
  return generateMock(input, onProgress);
}

function generateMock({ prompt }, onProgress) {
  const total = 6500 + Math.random() * 2000;
  const start = performance.now();
  return new Promise((resolve) => {
    const tick = () => {
      const p = Math.min(1, (performance.now() - start) / total);
      const eased = 1 - Math.pow(1 - p, 1.6);
      onProgress({ progress: eased, stage: stageFor(eased) });
      if (p < 1) return setTimeout(tick, 120);
      resolve({
        id: 'vid_' + Math.random().toString(36).slice(2, 10),
        prompt: buildPrompt(prompt),
        theme: themeFromPrompt(prompt),
        durationMs: DURATION_MS,
        videoUrl: null, // mock: the canvas renderer draws the preview
      });
    };
    tick();
  });
}

async function generateRemote({ character, prompt }, onProgress) {
  const res = await fetch(`${API_BASE}/api/hanging-orbit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: character.image, prompt: buildPrompt(prompt) }),
  });
  if (!res.ok) throw new Error(`Generation failed (${res.status})`);
  const { jobId } = await res.json();

  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    const s = await fetch(`${API_BASE}/api/jobs/${jobId}`).then((r) => r.json());
    onProgress({ progress: s.progress ?? 0, stage: s.stage ?? 'Rendering' });
    if (s.status === 'failed') throw new Error(s.error || 'Generation failed');
    if (s.status === 'completed') {
      return { id: jobId, prompt: buildPrompt(prompt), theme: themeFromPrompt(prompt), durationMs: s.durationMs ?? DURATION_MS, videoUrl: s.videoUrl };
    }
  }
}
