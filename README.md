# EditTrax Sampler

A virtual SP-16 sampler that runs in your web browser. It opens SP-16 project files, plays their patterns and scenes
with the samples inside them, and lets you edit patterns, scenes, mixer and effect settings, then save the result.

**Unofficial.** EditTrax Sampler is an independent project. It is not made, endorsed or supported by the maker of the
SP-16 hardware, and it is not affiliated with them. Product names are used only to say which files it reads.
Playback is close to the real unit, not exact.

## Bring your own files

There is no bundled library, demo project or sample pack. You open your own project and sample files from your
computer. Everything stays in the browser: files are read locally and nothing is uploaded. The build has no server
routes at all.

USB stick mode (open or save a whole stick folder) uses the File System Access API, so it needs a Chromium browser
(Chrome or Edge).

## Run it

Needs Node.js 24 or newer.

```sh
npm install
npm run dev      # then open the printed local address
npm test         # 85 test files, node:test, no browser needed
```

`.env.example` lists the only settings. They are public build flags and are already fixed in `next.config.mjs`.

## What is tested, and what is not

The unit tests cover the project reader, the pattern, scene, effect and arrangement codecs, the editors and the
player logic on synthetic files built inside the tests. No claim of compatibility is made beyond what those tests
check. Saving scenes as `.scn` files is switched off in this build until a blank scene template is published.

## Layout

- `app/`: the Next.js page that hosts the sampler.
- `src/sampler/`: the sampler (React components, hooks and plain modules). Tests sit in `src/sampler/__tests__/`.
- `src/sampler/ember/`: project file codecs from the pair project (see THIRD_PARTY_NOTICES.md).
- `docs/P0-SPEC.md`: notes on the project file format.

## Credits

Knowledge of the project file format comes from EMBER16 (AGPL-3.0); see `THIRD_PARTY_NOTICES.md`.

## Licence

Copyright (C) 2026 Bai-ee.

EditTrax Sampler is free software under the GNU Affero General Public License, version 3 only (AGPL-3.0-only).
See `LICENSE`. If you run a modified version for other people over a network, the AGPL asks you to offer them its
source. Third-party parts and their licences are listed in `THIRD_PARTY_NOTICES.md`.
