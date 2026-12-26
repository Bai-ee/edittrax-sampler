// Pins the injected SP-16 stylesheets byte for byte: the SHA-256 and length were taken from the strings built by the unsplit
// sp16-preview-css.js, Sp16VoxScreen.jsx, Sp16UsbStrip.jsx, Sp16SliceStrip.jsx and ember-ui/ember-icons.jsx. A change to any rule, or to the
// order the parts are concatenated in (cascade order is load-bearing), fails here. Update a hash only on purpose, in the same PR.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { register } from 'node:module';

// Some modules in the chain import without a file extension (a bundler resolves those); give node the same resolution.
register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); } catch (e) {
    if (e.code === 'ERR_MODULE_NOT_FOUND' && spec.startsWith('.')) return next(spec + '.js', ctx);
    throw e;
  }
}`)}`);

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const PINNED = {
  CSS: { length: 82307, sha: '7be6c5dc77a3a524bb347f9a91301ec6136a511bd1b7a75629733da0ffe4008c' }, // public copy: CSS comments scrubbed (extract.mjs)
  VOX_CSS: { length: 4091, sha: '49cde1d6056d5b8fb4ef80947d78c51f5757dd79cfe2b865bca6f8123ef76b8b' },
  USB_STRIP_CSS: { length: 1450, sha: '4bf15915c665b7c69b4ea2edc039c6bc049be260ba7e2f7ff0edbc7c97a0689c' },
  SLICE_STRIP_CSS: { length: 1419, sha: 'c84049532a3622005eb0674d309d8f9e54e2b3cb5cda325a980b90ac6359dd46' },
  EMBER_ICONS_CSS: { length: 743, sha: '3c1c1885d6364391d59220b4aa30b9d2a1132a5b635fc346ead2ca4f0c92673b' },
};

const SOURCES = {
  CSS: '../sp16-preview-css.js',
  VOX_CSS: '../sp16-vox-css.js',
  USB_STRIP_CSS: '../sp16-usb-strip-css.js',
  SLICE_STRIP_CSS: '../sp16-slice-strip-css.js',
  EMBER_ICONS_CSS: '../ember-ui/ember-icons-css.js',
};

for (const [name, spec] of Object.entries(SOURCES)) {
  test(`${name} is byte-identical to the unsplit stylesheet`, async () => {
    const css = (await import(spec))[name];
    assert.equal(typeof css, 'string');
    assert.equal(css.length, PINNED[name].length);
    assert.equal(sha(css), PINNED[name].sha);
  });
}
