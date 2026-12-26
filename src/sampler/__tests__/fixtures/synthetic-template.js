// Synthetic stand-ins for the SP-16 template files the writers need, so tests run without any third-party project or scene.
// Everything is generated with the vendored PAIR codec (see ember-project-builder.js); no real project, sample or name is used.
//
//   syntheticProjectTemplate(opts)  -> Promise<Uint8Array>  full 16-scene .prj (vltrgzip); `templateBytes` for buildSp16SongPackage.
//                                      opts go to fullTemplateProject: { populated = 4, arrangement, bpm, wrap }
//   syntheticSceneTemplate()        -> Promise<Uint8Array>  one blank scene in a ProjectData root (vltrgzip); `templateBytes` for buildScnBytes.
//   syntheticSetPackage(opts)       -> Promise<Uint8Array>  flat .tpkg (project + one sample + .dat); `baseBytes` for addSongToProject.
//                                      opts: { name = 'Fixture Set', populated = 4 }
//   syntheticEventTemplate()        -> { activeRecord, emptyRecord, source }  the explicit event record both song writers require.
//
// Every call builds fresh bytes (callers may mutate them); the same call always returns the same bytes.
import { buildProject, fullTemplateProject, templateScene } from './ember-project-builder.js';
import { buildScnZip, buildSampleAdjunct } from '../../sp16-scn-writer.js';
import { encodeWavPcm16 } from '../../wav-encode.js';
import { STEP_BYTES, emptyStepWords, setStep, stepToBytes } from '../../ember/pattern/step-word.mjs';

export const syntheticProjectTemplate = (opts = {}) => fullTemplateProject(opts);

export const syntheticSceneTemplate = () => buildProject({ scenes: [templateScene(0, { blank: true })] });

export function syntheticEventTemplate() {
  const record = (words) => stepToBytes(words, new Uint8Array(STEP_BYTES));
  return { activeRecord: record(setStep(0, 0)), emptyRecord: record(emptyStepWords()), source: 'synthetic fixture record' };
}

export async function syntheticSetPackage({ name = 'Fixture Set', populated = 4 } = {}) {
  const frames = 4410;
  const wav = new Uint8Array(encodeWavPcm16({ channelData: [new Float32Array(frames).fill(0.1)], sampleRate: 44100 }));
  const prj = await fullTemplateProject({ populated });
  return buildScnZip([
    { name: `${name}.prj`, data: prj },
    { name: 'fixture-pad1.wav', data: wav },
    { name: 'fixture-pad1.wav.dat', data: buildSampleAdjunct({ bar: 1, bpm: 120, sampleNum: frames }) },
  ]);
}
