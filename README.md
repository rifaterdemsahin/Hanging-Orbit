# Hanging-Orbit

A dark-mode AI video studio for one template: upload a character image (or pick a preset), optionally describe the setting, and get a 9-second vertical video of the character hanging from a beam by one hand while the camera orbits around them.

## Run

No build step and no dependencies. ES modules need to be served over HTTP:

```bash
python3 -m http.server 5173
open -a "Google Chrome" http://localhost:5173
```

## Structure

| File | Role |
|---|---|
| `index.html` | App shell: sidebar, studio, inspector, modal and toast hosts |
| `css/styles.css` | Theme tokens (`#0E0E10 / #16161A / #1E1E24`, accent `#F25C19`), layout, responsive rules |
| `js/state.js` | Small reactive store that saves credits, plan, videos, uploads and selection to `localStorage` |
| `js/data.js` | Preset characters (56, drawn as SVG), prompt chips, connectors, plans |
| `js/api.js` | **The backend seam**: `buildPrompt()`, `generateVideo()`, cost and duration |
| `js/player.js` | 9:16 player: plays a real `videoUrl`, or draws the hang and orbit motion on a canvas |
| `js/ui.js` | Toasts, modal with focus trap, helpers |
| `js/main.js` | Wiring: nav, character grid, upload checks, create flow, Projects/Assets/Connectors, Share/Upgrade/Connect modals |

Keyboard: `Space`/`K` play or pause, `←`/`→` seek 1s, `M` mute, arrow keys move through the character grid, `Esc` closes modals.

## Wiring real generation

Set `API_BASE` in `js/api.js` and implement two endpoints. The UI already handles progress, errors and refunds.

```
POST /api/hanging-orbit   { image: <dataURL|url>, prompt: <string> }  ->  { jobId }
GET  /api/jobs/:jobId     ->  { status: queued|running|completed|failed, progress: 0..1, stage, videoUrl, durationMs, error }
```

Keep the model key on the server. Your server forwards the request to an **image-to-video** model, using the character image as the start or reference frame and `buildPrompt()` as the text prompt. Models that handle this motion well (camera orbit, consistent identity, 9:16):

- **Kling** (3.0 / 4.0): good at holding the face steady through an orbit. Available on fal.ai, Replicate and the official Kling API.
- **Seedance 2.x** (ByteDance / Jimeng): strong camera-motion control. Available on fal.ai and BytePlus.
- **Google Veo 3**: available through the Gemini API / Vertex AI.
- **Runway Gen-4**: image-to-video through the Runway API.

The usual hosting choice is a small Cloudflare Worker or Node server that calls fal.ai's queue API (`fal.queue.submit` then `fal.queue.status`). That maps one-to-one onto the two endpoints above.

## What's missing

Everything below is mocked or not built yet. The UI for each is in place.

### Needed for a real product
- [ ] **Real video generation.** `generateVideo()` runs a local mock, and the player draws a canvas animation instead of playing a real video. Needs a backend (`API_BASE`) that calls an image-to-video model (see above).
- [ ] **Backend server.** There isn't one yet. It should keep the model API key secret, queue jobs and report job status.
- [ ] **Storage for uploads and videos.** Uploads are shrunk to 768px and saved in `localStorage` (only a few MB fit), and nothing is uploaded. Needs object storage such as S3, R2 or Supabase Storage, with the original upload sent to the model.
- [ ] **Accounts and sign-in.** The user ("Rifat Erdem Sahin") is hard-coded. No auth, and there's one local profile per browser.
- [ ] **Credit system on the server.** Credits are a number in `localStorage` that anyone can edit in devtools. They need to be stored server-side and deducted inside the generation job, with a refund if it fails.
- [ ] **Payments.** The Upgrade plans add credits right away with no checkout. Needs Stripe Checkout, plus a webhook that adds the credits.
- [ ] **Shareable links.** `#v=<id>` only works in the browser that made the video. Needs public video pages and stored video URLs.
- [ ] **Download / export** of the finished MP4. There's no download button yet.

### Features that are UI only
- [ ] **Connect agent / webhooks.** The webhook URL is checked but never saved or called, and the curl example points at an API that doesn't exist yet.
- [ ] **Connectors** (Zapier, Google Drive, Slack, MCP). The cards just open the Connect agent modal.
- [ ] **Scheduled.** Only an empty state; there's no scheduling or batch rendering.
- [ ] **Character checks.** Uploads are checked for file type, size and minimum resolution only. There's no face or person detection, blur check or content moderation.
- [ ] **Preset characters** are SVG drawings. Real reference photos or a character library are needed for photoreal output.
- [ ] **Deleting / renaming** projects and assets.

### Engineering
- [ ] Automated tests (unit tests for `state.js` and `api.js`, an end-to-end test of the create flow)
- [ ] Error tracking and analytics
- [ ] Rate limiting and abuse protection on the generation endpoint
- [ ] Hosting setup (e.g. Cloudflare Pages + Worker) and CI
