# 破雲戰機 Cloudbreak

Fighter-jet dogfights over northern Taiwan, in the browser. Fly the F-16V, F-CK-1 Ching-kuo or Mirage 2000-5 against
a fictional enemy force: guns, IR and radar missiles, flares, wingmen, six missions and a free fight.

Play: https://ywchen0711.github.io/cloudbreak/

- Built from the Taoyuan Landing engine (three.js); the world around Taoyuan Airport is shared.
- All models are built in code; the sounds are synthesised in the browser.
- `npm test` flies every mission headless with computer pilots on both sides (`tools/sim.mjs`).
- `tools/look.mjs`, `tools/models.mjs`, `tools/flow.mjs`, `tools/thumb.mjs`: screenshots in headless Chrome.

three.js is MIT licensed (lib/three.module.min.js).
