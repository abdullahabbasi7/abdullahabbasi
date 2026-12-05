# Abdullah Iftikhar Abbasi – 3D portfolio

A GTA V-inspired portfolio. Walk down a sunny Islamabad street of Spanish / Mughal villas. Each project marker plays a short cinematic cutscene and then opens its briefing. The street ends inside the safehouse villa, where career and contact live. Hold <kbd>Tab</kbd> for the skill wheel.

Plain HTML, CSS and JavaScript with [three.js](https://threejs.org) and [GSAP](https://gsap.com). There's no build step: every library lives in `vendor/`, so the site deploys to Vercel (or any static host) as is.

## Run it locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

ES modules need a server, so opening `index.html` straight from disk won't work.

## Controls

| Action | Keys / input |
|---|---|
| Walk the avenue (guided mode) | Scroll |
| Free roam on/off | <kbd>F</kbd> or the *Free roam* button |
| Walk / jog in free roam | <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows, hold <kbd>Shift</kbd> to jog, drag to look around |
| Skill wheel | Hold <kbd>Tab</kbd> (point and release), or click *Skill wheel*. <kbd>1</kbd>–<kbd>6</kbd> play a skill directly |
| Walk to a zone | Click its blip on the mini-map |
| Captions on/off | <kbd>C</kbd> |
| Skip a cutscene | Click, <kbd>Esc</kbd>, <kbd>Space</kbd> or scroll |
| Close briefing / wheel | <kbd>Esc</kbd> |
| Phones | Scroll in guided mode; free roam shows a joystick |

*Read as a page* opens the whole portfolio as a plain page. It's also what visitors see if their browser has no WebGL.

## Editing content

Everything you'd want to change is in **`js/data.js`**: profile and contact details, stat bars, the six skill wedges, and each zone (projects, career, contact) with its text, metrics, tags and GitHub links.

## Project structure

```
index.html            page shell, HUD markup, import map
css/style.css         HUD, loader, briefing drawer, skill wheel, page view
js/data.js            all content
js/main.js            renderer, intro, guided scroll + free roam, camera, cutscenes, zones, input
js/world.js           villa street, safehouse interior, palms, Margalla Hills, coronas, colliders
js/character.js       built-in stylized figure with its own animation blending
js/glbCharacter.js    realistic rigged avatar: AnimationMixer + motion retargeting
js/effects.js         skill showcase effects and mission holograms
js/hud.js             stat bars, mini-map, captions, briefing, skill wheel, page view
models/anims.glb      Mixamo motion capture (idle, walk, run, nod) used by the avatar
vendor/               three.js r188 (+ addons, Draco decoder), GSAP 3
fonts/                Barlow and Barlow Condensed (SIL Open Font License)
assets/               CV PDF, favicon
```

## Using a realistic avatar of yourself

The site can run a realistic rigged avatar instead of the built-in figure. It retargets the motion clips in `models/anims.glb` onto your avatar at load time, so you don't need to animate anything yourself.

1. Make an avatar from a selfie with **[Avaturn](https://avaturn.me)** or **[MetaPerson Creator](https://avatarsdk.com/avatar-creator/)** and export it as `.glb`. (Ready Player Me shut down in January 2026.) Any humanoid `.glb` with Mixamo-style bone names also works, for example a Mixamo character exported through Blender.
2. Save it as `models/abdullah.glb`. Draco-compressed files are fine.
3. In `js/data.js`, set `GLB_CONFIG.enabled` to `true`.

How it works:

- **Bone names.** Names are matched across the common schemes: Mixamo (`mixamorig:LeftArm`), Avaturn and Ready Player Me (`LeftArm`), and VRM / Unity humanoid (`LeftUpperArm`).
- **Rest pose.** Avatars that rest in an A-pose are bent into the T-pose the motion file uses before retargeting, so arms don't end up twisted.
- **Walking speed.** The walk and run speed follows how fast the avatar moves, so feet don't slide. If they do slide with your model, adjust `walkSpeed` and `jogSpeed`.
- **Skill gestures.** These aim the arm bones procedurally. Nothing extra is needed.
- **Your own clips.** If your `.glb` brings its own animation clips, remove `animUrl`, then put the clip names in `GLB_CONFIG.clips`.

## Deploying

Vercel serves the folder as a static site; `vercel.json` only adds cache headers. Every push to `main` deploys a new version.

## Credits

- three.js (MIT), GSAP (GreenSock standard license, free to use)
- Barlow / Barlow Condensed by Jeremy Tribby (SIL OFL 1.1)
- Motion clips from the three.js examples (Mixamo)
