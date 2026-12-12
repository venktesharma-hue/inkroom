# Inkroom · Photo and Video Studio

A browser-based photo and video studio built with React, Vite, TypeScript and Tailwind CSS. Drop in a photograph, choose one of 21 styles, drag the comparison handle, and download the finished PNG. Switch to **Video editor** to assemble a movie from local clips. The bundled Alpine photograph and two sample shots let you try both workspaces immediately.

## Run the prebuilt studio

Extract **inkroom-static.zip**, open a terminal in the folder containing its `index.html`, and serve the files on loopback. With Python installed:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open **http://127.0.0.1:8000/**. This serves the bundled assets even while disconnected from the internet. Photos, masks, rendering and PNG encoding stay in the browser. Use localhost or HTTPS so browser module workers and WebAssembly load correctly.

## Run from source

Use Node.js 22 or newer and npm. From the extracted source folder:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The first setup needs internet access to install packages and fetch the pinned model and WASM files. The preparation script verifies SHA-256 checksums and reuses valid cached files. No account, API key, image upload service or runtime CDN is involved.

```sh
npm run check
npm run build
npm run preview
```

The production build writes all static assets to `dist/`. Vite uses a relative base, so the same build works at a domain root or a repository subpath.

## Publish to GitHub Pages

With Git and GitHub CLI installed, run these commands **from the source directory containing package.json**. They create a new public repository named `inkroom-studio` under your GitHub account. The hosting account is only for publishing.

```sh
gh auth login
git init -b main
git add .
git commit -m "Add local image style studio"
gh repo create inkroom-studio --public --source=. --remote=origin --push
```

In the new repository, open **Settings → Pages → Build and deployment → Source**, and choose **GitHub Actions**. Then trigger the included workflow:

```sh
gh workflow run pages.yml --ref main
gh run list --workflow pages.yml
```

The workflow installs the locked dependencies, prepares the model, type-checks the app, builds the static site and deploys it. Its `github-pages` environment shows the published URL. Later pushes to `main` deploy automatically. [GitHub Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) · [GitHub CLI repository creation](https://cli.github.com/manual/gh_repo_create)

## Photo editing

Choose **Photo editor** to develop a photograph at its original dimensions. Light includes exposure in stops, tonal contrast, highlights, shadows and black point. Color includes warmth, green/magenta tint, vibrance and saturation. Detail includes clarity and edge-preserving noise reduction. A luminance histogram shows the adjusted photograph from shadows to highlights. Each group has its own reset. The left side of the comparison always shows the untouched source. Choose an art style to apply it over the same photo edits.

The exposure and black-point transform in `src/exposure.ts` is adapted from [darktable 4.8.1](https://github.com/darktable-org/darktable/blob/release-4.8.1/src/iop/exposure.c) and runs on linearized sRGB. That helper carries the upstream GPL-3.0-or-later license. Attribution and license texts ship in `public/notices/`. The editor works with browser-decoded photographs and exports 8-bit PNG.

## Video editor

Open **Video editor** and choose **Import clips**, drop browser-playable videos, or select **Try sample clips**. Select a timeline clip to trim its in/out points, change speed and volume, adjust brightness and saturation, or add a caption. Scrub the playhead to split a clip, drag the clip thumbnails or use the move buttons to change playback order, or undo a clip edit. The photo and video workspaces keep their edits when you switch tabs within Inkroom. Reloading the page clears the local editing session.

Use **Layers** on a selected clip to add timed titles and a transparent image overlay. Titles have independent in/out times, color, size and position. Drag an image on the paused preview to place it. **Motion** adjusts framing and picture fades. Turn on **Animate framing** to pan or zoom between a starting frame and an ending frame. The project-wide **Music** track mixes an imported audio file with the clips at its own start time and volume. Use the waveform to see where the track falls in the sequence. Space plays or pauses, S splits at the playhead, and Ctrl/Cmd+Z undoes an edit.

The bottom timeline lines up video thumbnails, timed text and the music waveform under one playhead. Drag the ruler to scrub, use its arrow keys to step through frames, and zoom in to work on a short cut. Click a caption block to jump to it and edit its text or timing in **Layers**.

Click the join between two clips to choose **Dip to black**, **Dip to white**, **Wipe left**, **Shutters**, **Iris** or **Zoom through**. Set the duration from 0.1 to 2 seconds. The effect spans the end of one clip and the start of the next. Short clips automatically shorten the effect to fit.

For automatic English captions, select a clip and choose **Layers → Generate captions**. On first use, the browser loads the bundled 41 MB English model from the site. Speech recognition runs on the device. Each phrase becomes an editable layer that appears in preview and in the exported movie. Regenerating replaces that clip’s automatic captions, including edits to those captions. Undo restores the previous version. Recognition depends on the browser’s ability to decode the clip’s audio.

Choose a landscape, portrait or square frame, or match the first clip. The editor fits each clip inside the chosen frame and keeps its proportions. Export uses the browser's supported video recorder and includes the clips’ sound. Keep the editor visible while recording. Export takes approximately the timeline duration. The browser selects WebM or MP4 according to its encoder support. Video and audio stay on the device.

## Studio controls

- **Search and favorites** let you find a preset by name or medium and star it for later. Stars are stored on this browser. You can also paste a copied image directly into the studio.
- **Effect strength** blends the adjusted photograph with the finished style. Drag it for a live preview. 0% exports the developed base photo, 100% exports the full treatment, and intermediate settings mix the two, including their backgrounds.
- **Expanded preview** offers Fit and 100% views. At 100%, scroll to inspect the original pixel grid. During rendering, the last completed preview of the same photograph stays visible until the new version is ready.

- **Upload or drop** a JPG, PNG, WebP, AVIF or BMP that your browser can decode. The landscape sample starts with its background intact.
- **Background removal** defaults to **Auto** for uploaded photos. The app samples brightness and local color changes across all four borders at three depths. Higher sensitivity triggers isolation more readily. **Keep** preserves the scene. **Remove** forces subject isolation.
- **Local isolation** uses IMG.LY's quantized IS-Net via ONNX Runtime Web on the CPU. The model builds an alpha mask at its inference resolution and resamples it to the original grid. The studio combines it with input transparency and composites onto paper before styling. Manga adds speed lines outside the isolated subject.
- **Surface texture** defaults to zero even at full effect strength. Raise it on supported presets to restore paper grain, screentone, scanlines or hatching. **Noise reduction** in Photo adjustments targets noise already present in the input.
- **Stained Glass** uses small, color-aware panes. Raise **Pane detail** to make them finer, or lower it for larger stained-glass pieces.
- **Line detail and contrast** update the full-size render. The comparison slider also supports keyboard arrow keys. The expand button opens a larger view. Escape closes it.
- **Download full-res PNG** becomes available when the current settings finish rendering. Changing a style cancels stale filter work. The input is held in memory for repeated edits.

## Presets

| Preset | Rendering method |
| --- | --- |
| Pencil Sketch | Luminance, separable Gaussian blur, color dodge, diagonal graphite hatching and edge emphasis. All marks derive from the original pixel grid. |
| Manga Artist | Cel-shaded color with indigo shadows and amber highlights, adaptive ink outlines, staggered halftone dots and radial speed lines. |
| Oil Pastel | Four-quadrant Kuwahara smoothing, increased chroma, directional stroke texture and seeded grain. |
| Kid Crayon | Smooth eight-color wax fills on light paper with gently wobbly contours that run beyond the color shapes. |
| Fine Ink | Tone-dependent directional cross-hatching with Sobel outlines on warm paper. |
| Watercolor | Edge-preserving pigment smoothing, translucent washes, paper tooth and edge darkening. |

The library also includes Cyberpunk Neon, Stained Glass, Risograph Poster, Cut-Paper Collage, Retro Game Portrait, Constellation Map, Woodblock Print, Claymation, Thermal Vision, Embroidered Patch, Scratchboard, VHS Freeze-Frame, Topographic Atlas, Cyanotype, and Long-Exposure Light Painting.

## Resolution and performance

A detached HTML canvas decodes the image at its exact `naturalWidth × naturalHeight`. A dedicated worker processes the full pixel array. A second detached canvas encodes the full-size PNG. CSS scales only the on-screen comparison. The pencil filter uses the original coordinates throughout, preserving facial geometry. Style strength and the learned mask can change visible fine detail, including hair or low-contrast edges.

Use a modern browser with WebAssembly SIMD. The first isolation loads about 54 MiB of same-origin model/runtime chunks. Large images require several full-size pixel buffers and can exceed a browser's canvas or memory limits. The studio reports allocation and encoding failures and lets you choose another file. It never intentionally downsamples an image to finish an export.

## Source layout

```text
.github/workflows/pages.yml   GitHub Pages build and deployment
src/
  App.tsx                    Studio controls, file loading, render lifecycle and PNG export
  main.tsx                   React entry
  VideoStudio.tsx              Clip timeline, preview and inspector
  Timeline.tsx                 Time ruler, filmstrips, layer blocks and music waveform
  timeline.css                 Timeline layout and track styling
  clipTransitions.ts           Cut effects shared by preview and export
  TransitionPicker.tsx         Transition style and duration controls
  speechCaptions.ts            Local English recognition and caption timing
  videoProject.ts              Clip timing and output dimensions
  videoEngine.ts               Local media decoding, drawing and export
  video.css                    Responsive video workspace styles
  PhotoPanel.tsx               Photo controls and luminance histogram
  photo.ts                    Light, color and detail processing
  exposure.ts                 Exposure scale adapted from darktable
  StyleLibrary.tsx             Preset search, favorites and selection
  styles.ts                  Preset catalog and types
  filters.ts                 Full-resolution pixel algorithms
  gallery.ts                 Fifteen additional procedural styles
  isolate.ts                 Border analysis and local segmentation
  render.worker.ts           Worker entry for pixel processing
  studio.css                 Tailwind and responsive studio styles
scripts/prepare-model.mjs     Version-pinned, hash-checked model provisioning
public/
  sample.jpg                 Bundled Alpine photograph
  speech/model.tar.gz        Bundled Vosk English speech model
  video/                     Sample clips derived from the Alpine photo
  presets/                   Preset thumbnails derived from the actual filters
  SAMPLE.txt                 Sample photo credits and license
  notices/                   Third-party license notices
  model/                     Generated and gitignored model/runtime chunks
index.html
vite.config.ts
tailwind.config.cjs
postcss.config.cjs
tsconfig.json
package.json
package-lock.json
.gitignore
LICENSE.md
README.md
```

## Licensing

Studio source is provided under AGPL-3.0-only. The bundled photo and its stylized thumbnails are credited separately in [SAMPLE.txt](public/SAMPLE.txt). The model and background-removal integration are distributed by IMG.LY. Dependency notices are included in `public/notices/`. Keep the corresponding source available alongside a publicly distributed build. [IMG.LY background removal](https://github.com/imgly/background-removal-js)
