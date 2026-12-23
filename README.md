# Living ASCII

A browser-based studio that turns photos and videos into animated ASCII art. Built with plain HTML, CSS, and JavaScript, with an interactive canvas renderer and a responsive editing interface.

## Features

- A particle reveal that assembles scattered characters into a portrait.
- Three smoothly blended animation styles: Organic, Wave, and Orbit.
- Breathing, blinking, eye tracking, cursor interaction, and click ripples.
- Six color palettes, adjustable character density and motion speed, and optional glow.
- Local photo and video selection and drag-and-drop, plus a bundled sample portrait.
- Frame-by-frame ASCII video with play/pause, seeking, restart, playback speed, loop, and mute controls.
- PNG export, fullscreen preview, keyboard shortcuts, and reduced-motion support.
- No accounts, photo uploads, API keys, or runtime dependencies.

## Run

Clone the repository and start the local preview with Node.js installed:

```sh
git clone https://github.com/adalamanju06-arch/potrait.git
cd potrait
npm start
```

Open **http://localhost:5173**. No package installation is needed to run the app. You can also open `index.html` directly.

## Deploy to Vercel

Import this GitHub repository into Vercel and keep the **Root Directory** at the repository root (blank or `.`). The committed `vercel.json` configures the project as a static website:

- Framework preset: **Other** (`framework: null`).
- Build command: `npm run build`.
- Output directory: `dist`.

The build copies the homepage, styles, JavaScript, and bundled sample image into `dist`. Vercel serves these files directly; `npm start` is only for local development. Pushes to the connected production branch trigger a new deployment. If you change Vercel project settings, redeploy to apply them.

To check the deployment output locally, run `npm run build` and inspect `dist/index.html`.

## Make a portrait

- Browse for an image, or drop one anywhere on the page. Photos are decoded locally and never uploaded or stored.
- Choose **Organic**, **Wave**, or **Orbit**. Adjust motion speed, character density, six palettes, glow, and cursor interaction.
- Choose **Set eye tracking** and click the screen-left eye, screen-right eye, then chin. Calibration is kept for the current image until you reload or replace it.
- Move over the portrait to gently displace the characters. Click for an expanding ripple.
- **Save a moment** downloads the current canvas as a PNG at the display's pixel density (up to 2×).

Shortcuts: **Space** pause/resume, **R** replay particle reveal, **C** calibrate eyes, **S** save PNG, **Esc** cancel calibration. Shortcuts do not override focused controls.

## Animation

### Video

Drop a browser-supported video (MP4/H.264 and WebM recommended, up to 100 MB) or choose it through the file picker. Video frames are sampled locally at up to 30 frames per second; actual performance depends on your device and character density. Organic mode preserves the video's own movement, while Wave and Orbit add effects. Video keeps the original background rather than applying photo background removal.

Use the timeline to seek, the transport buttons to pause or restart, and the playback menu to change video speed. The motion-speed slider controls added effects separately. Videos start muted and loop by default; use **Unmute** to hear the original audio. Playback pauses in hidden tabs. Reduced-motion preferences start videos paused; press Play to watch.

**Save a moment** exports the current ASCII video frame as a PNG. Exporting a full converted video is not included. Eye calibration is available only for photos; videos already contain natural facial motion. Codec support varies by browser, so an unsupported MOV/HEVC clip may need conversion to H.264 MP4 first.

### Photo effects

The renderer samples image luminance with local contrast enhancement, removes edge-connected white backgrounds, and maps pixels to characters. Deterministic particles follow curved paths into the portrait during a staggered reveal. Time-based breathing, spatially coherent wind, pointer smoothing, bounded ripple propagation, eye blinking, and layered parallax animate the result. Rendering pauses in hidden tabs; reduced-motion preferences disable displacement and the opening reveal. Density is bounded for panoramic images, and photos are downsampled before processing.

The sample is Johannes Vermeer's **Girl with a Pearl Earring**, circa 1665, a public-domain painting in the Mauritshuis collection. [Image and public-domain information on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:1665_Girl_with_a_Pearl_Earring.jpg). The local sample allows the app to run without an image service. Google Fonts is optional; system fallback fonts work offline.

## Checks

```sh
npm run check
npm ci
npx playwright test
```

The syntax check requires only Node.js. Browser tests use Playwright and an installed Google Chrome browser. They cover animation and pause behavior, settings, PNG export, local image loading, eye calibration, invalid image handling, fullscreen, and mobile reduced-motion behavior.

## Project structure

```text
index.html                 Studio interface
style.css                  Responsive styles
app.js                     ASCII rendering, animation, and controls
assets/muse.jpg            Public-domain sample image
assets/sample.js           Embedded sample for direct file opening
server.cjs                 Local development server
build.cjs                  Static production build
vercel.json                Vercel build and output settings
tests/studio.spec.cjs       Browser interaction tests
playwright.config.cjs      Browser test configuration
```

## Privacy and limitations

Selected photos are processed in memory in your browser. They are not sent to a server or saved by the app; refreshing the page resets the image and calibration. Saving a PNG downloads a file to your device. Google Fonts may make a font request; the application also works with fallback fonts offline.

Image limitations: JPG, PNG, WebP and other browser-decodable images up to 20 MB / 60 megapixels. GIF input uses a still frame. Eye tracking is a stylized approximation, not a generated face video. Best photo results come from a clearly lit head-and-shoulders portrait. PNG export is a still image; recording or downloading the full ASCII video is not included.
