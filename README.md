# Our Story — a 3D love letter

A cinematic, single-scroll-free WebGL experience: a dark sky that fills with
stars, a heart found across a galaxy, butterflies, a night garden, a blooming
rose, a gift that opens, a glass message card, and a final heart made of the
same stardust the whole story began with.

Built with plain HTML/CSS/JS and [Three.js](https://threejs.org) (loaded from
a CDN via an import map — no build step, no npm install).

## Files

```
index.html        the page + overlay UI (captions, buttons, glass card)
css/style.css      all visual styling, fonts, glass/glow effects
js/main.js         the entire 3D experience: scenes, particles, camera, timeline
assets/music/      put an mp3 here named theme.mp3 for the ambient score (optional)
assets/photo/      optional — a spot to keep a personal photo if you extend the card scene
```

## Personalize it

- **Text** — every line she'll read lives in `js/main.js`, inside the
  `runStory()` function (search for `beat(` and `cardBeat(`). Change the words,
  keep the pacing.
- **Music** — drop any royalty-free ambient/piano track as
  `assets/music/theme.mp3`. If you skip this, the experience still runs fine —
  it just plays silently.
- **Colors** — the whole palette is at the top of `css/style.css` under
  `:root`. Change `--ember`, `--gold`, `--rosegold` to retheme everything at once.

## Run it locally

Because the page uses ES module imports, opening `index.html` directly by
double-clicking it won't work in most browsers (they block module `fetch`
over `file://`). Serve it instead:

```bash
# any of these work
npx serve .
python3 -m http.server 8080
```

Then open the printed `http://localhost:...` address.

## Deploy it for free

**GitHub Pages**
1. Create a new repo and push these files to the root (or to `/docs`).
2. Repo → Settings → Pages → Source: deploy from the `main` branch.
3. Your link will be `https://<username>.github.io/<repo>/`.

**Netlify**
1. Drag this whole folder onto [app.netlify.com/drop](https://app.netlify.com/drop).
2. That's it — you get a live link immediately.

Both serve static files over HTTPS, so the module imports and CDN-loaded
Three.js work exactly as they do locally.

## Notes on the build

- Performance auto-scales down (fewer particles, lower pixel ratio) on
  smaller/mobile screens.
- The gift box waits for a real tap before opening — it's the one moment in
  the story that's hers to trigger.
- The opening "Begin Our Story" button exists mainly because browsers block
  autoplaying audio until a person interacts with the page — it doubles as
  the ritual that starts everything.
