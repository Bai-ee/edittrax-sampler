# P0 spec: browser "prep studio" for SP-16, writing projects EMBER16 opens

Source read: EMBER16 commit db559bf (build 1.1.3), cloned with `--depth 50`; db559bf was reachable and checked out (HEAD was ed9680f, a boot-doc commit). Read only: nothing in the clone was built or run. Manual (https://ember16.com/manual/) used for cross-checks only.

Conventions
- VERIFIED = seen in the EMBER16 source (cite `E:<file>:<line>`, `E` = `juce/app/` in the clone) or in our code (cite `L:<file>:<line>`, `L` = `app/dashboard/studio/loop/` in worktree `-loops-grid`, branch feat/sp16-preview).
- INFERRED = reasoned from code or comments, or from JUCE conventions that this repo does not contain; needs a fixture or hardware check.
- Everything is paraphrased. Key names and identifiers are quoted because they are the wire format. All example names are made up.
- The source contains no test vectors and no sample files. Every byte-level claim below is therefore from reading code, not from a captured file. Section 8 says which fixtures close that gap.

---------------------------------------------------------------------------------------------------

## 1. Summary

1. A stock `.prj` is the 8 ASCII bytes `vltrgzip` followed by one zlib stream of a JUCE binary ValueTree rooted at `ProjectData` (VERIFIED `E:Project.h:1-5,155-175,196-207`). Our TLV grammar in `L:sp16-scn-writer.js` is the same format (compressed ints, var type markers); it is a patch-in-place parser, not a general tree codec.
2. EMBER16 writes its extras INLINE in the `.prj`, as properties and child nodes that stock 1.60 ignores (VERIFIED `E:Banks.h:1-14`, `E:Sequencer.h:2220-2395`). The `.prj.sp16x` is a second, derived copy of those extras plus a fingerprint of the stock part. It is not a separate feature store. Nothing lives only in the sidecar (VERIFIED `E:Resave.h:186-236`, `build` reads the same tree).
3. The sidecar is only read when the `.prj` carries no extras at all. If the `.prj` has even one extra, the sidecar is ignored (VERIFIED `E:Resave.h:252`). Consequence: write ALL extras inline (primary path). Never write a partial set inline and expect the sidecar to fill in the rest.
4. The sidecar container is the same `vltrgzip` + zlib wrapper around a ValueTree of type `Sp16xSidecar`, property `v` = 1 (VERIFIED `E:Resave.h:223-224,251`, `E:ProjectService.h:132-142`). Tie to the project: file name only (`<project file name>.sp16x` in the same folder) plus a per-unit FNV-1a 64 hash of the stock part. No version of the project, no timestamp (VERIFIED).
5. Writing a correct fingerprint needs the exact JUCE var byte stream and EMBER16's schema table; doable but only testable against one real EMBER16-saved pair (open question Q1). Plan: ship inline-only first (P1), add a byte-faithful sidecar in P2 after a golden pair is captured.
6. A `.tpkg` is a plain zip, members at the zip root: `<name>.prj` (stored), samples (deflate 1), `<sample>.dat` (deflate 5), and EMBER16 adds `<name>.prj.sp16x` when the project has extras. On OPEN, EMBER16 unzips every member into `System/.tmp` and opens the first `.prj`; the sidecar lands next to it and is picked up by the normal sidecar logic. So yes it reads the sidecar from the package, and yes it writes one (VERIFIED `E:Package.h:57-70,101-121`).
7. Every in-scope feature is expressible: stock leaves (scene BPM, outputs, mutes, master key effects on scale fields, bus FX modes), stock-schema leaves with new values (FX effect types), and EMBER16 extras (banks, follow, long patterns, polymeter, generators, FX3, bus BOTH, probability words). Per-track probability DEFAULTS are NOT in the project (they live in `sp16app-data/sp16app_trkprob.xml` on the stick); only per-step probability is storable in the project (VERIFIED `E:Sequencer.h:2639-2670`).
8. Biggest blocker in our code: no generic tree codec. The reader and writers patch bytes inside a template and never add nodes or properties, cannot read arrays, int64, UTF-8, counts over 255 or 3-byte lengths. P1 starts with a real parse-mutate-serialize codec with a byte-identity round-trip test.
9. Biggest risk to correctness: JUCE var typing. `sp16xFollow`, `sp16appMutes`, `masterKey` etc. must be written with the exact var type EMBER16 reads (int, string, binary, array of double). Wrong type reads as the default silently (many reads use `getProperty(name, default)` casts).
10. Stock 1.60 behaviour with extras is documented only by EMBER16's own emulator notes: it opens and plays bank A, ignores unknown props and nodes, shows non-stock FX as NONE, and its own SAVE drops every extra. Our P1 must say that in the UI (UNVERIFIED by us on hardware).

---------------------------------------------------------------------------------------------------

## 2. The .sp16x format

### 2.1 Container and encoding (VERIFIED)
- File = `vltrgzip` (8 bytes) + zlib stream of the ValueTree bytes. Same functions as the project (`E:Project.h:196-207` encode; `E:ProjectService.h:132-142` writes sidecar via the same `prj::writeFile` with an empty trailer). Compression level 1 (header `78 01`) is what EMBER16 writes; reader accepts any zlib level (inflate + Adler-32 footer check, `E:Project.h:155-175`).
- Reader tolerates bytes after the zlib stream (found by locating the Adler-32 footer and re-inflating up to it) and keeps them as a "trailer" only for the `.prj` (some modified 1.6x firmware appends 280 bytes starting `SP16MUS1`; `E:Project.h:5-6`). Our files: no trailer.
- Not XML, not JSON. Payload is JUCE `ValueTree::writeToStream`: type name (UTF-8 + NUL), compressed-int property count, then per property: name (UTF-8 + NUL) and a var; compressed-int child count, then the children recursively. INFERRED from JUCE; consistent with our TLV grammar notes (`L:sp16-scn-writer.js:24-45`, list marker `0x00` = 0, `0x01 n` = n < 256, `0x02 lo hi` for 256..65535). Var markers observed in our grammar: 1 int32, 2 true, 3 false, 4 double, 5 string; JUCE also defines 6 int64, 7 array, 8 binary.
- A foreign `.prj.sp16x` (another app, "DriftOS", different format) is recognised by root type: anything whose root type is not `Sp16xSidecar` is left alone on save and ignored on read (VERIFIED `E:Resave.h:39-41`, `E:ProjectService.h:136-139`). So a studio-written sidecar is safe next to another app's file only if we also check the type.

### 2.2 Tree (VERIFIED `E:Resave.h:218-236`)

```
Sp16xSidecar   v=1 (int), sceneIndex (int), patternIndex (int)   // copies of ProjectData's own, disk form
  Fp                                                              // fingerprint of the stock part
    U  n="<unit>"  h="<hex string>"     (one per unit, in sorted unit-name order)
  Ex                                                              // the extras
    P  p="<node path>"  k="<property>"  v=<any var>              // an extra property
    N  p="<parent path>"  at=<child index>  + the extra node as its single child
```
- Only written when the project has at least one extra (`build` returns nothing otherwise). A project with no extras gets NO sidecar and a stale one is deleted (VERIFIED `E:ProjectService.h:140`, `E:Resave.h:25`).
- Path = type names joined with `/` from the root, root = empty string. Example: `SceneData0/TrackData3/InsertFx0` (made-up scene/track).
- "Extra" = any property not in EMBER16's table of the stock 1.60 schema, and any child node not in it. The table is `E:Resave.h:49-81` (30 node types with their property lists and child lists). Digit-suffixed names collapse to one entry. Limits the table imposes on child names: `InsertFx` index 0..1 only (so `InsertFx2` = FX3 is an extra node); `SceneData`, `TrackData`, `PatternData`, `TrackRoutingData` index 0..15 only (so `Sp16xSceneData16..63` and `Sp16xPatternData16..63` are extra nodes) (VERIFIED `E:Resave.h:96-105`).
- Walk order (determines Ex order): depth-first; for each node, all its extra properties in stored order, then children in order, recursing into known children and emitting an `N` for unknown ones at their child index (VERIFIED `E:Resave.h:186-209`). Restore only ADDS: a property is set only if the node lacks it; a node is added only if no child of that type exists (VERIFIED `E:Resave.h:295,300`).

### 2.3 Fingerprint (VERIFIED `E:Resave.h:115-172`; byte detail INFERRED)
- Hash: FNV-1a 64-bit, offset 1469598103934665603, prime 1099511628211, over a byte stream built from: strings as UTF-8 plus the terminating NUL; vars as their ValueTree var stream bytes (size prefix, marker, payload).
- `hashStock(node)`: add node type name; then each property IN STORED ORDER if its name is in the schema for that type (name, then var); then each child IN STORED ORDER that is a known child, recursing. Extras never enter the hash, so adding FX3, banks, etc. does not change it.
- Units: `""` (project level: the root type name, then known root props except `projectFilePath`, `sceneIndex`, `patternIndex`, then known non-scene, non-arrangement children such as `MidiSettingData` and `RibbonData`); `ArrangementData0` (its own); `SceneDataK` (type, known scene props, then known non-track, non-pattern children `MasterFx`, `SendFx`, `RoutingData`); `SceneDataK/TrackDataM`; `SceneDataK/PatternDataM`. Bank A scenes only (disk names).
- `h` is the hash as a hex string via the JUCE hex converter for a 64-bit value. Lowercase, no padding assumed (INFERRED). Since reader and writer share the same function, only byte parity with EMBER16's output matters (Q1).

### 2.4 When missing, stale or mismatched (VERIFIED `E:Resave.h:248-311`, `E:Project.h:509-516`)
| Situation | Result |
|---|---|
| No sidecar | Nothing restored. Project plays as the `.prj` says. |
| `.prj` already carries any extra | Sidecar ignored ("carries its own extras"). |
| Unreadable file, root not `Sp16xSidecar`, or `v` != 1 | "not a sidecar", ignored. |
| Sidecar has no `Fp` units | Ignored. |
| Different project saved under the same name | Of the sidecar's own (non-blank) units, fewer than half match: ignored, logged "another project?". If the saved project was wholly blank, every unit must match. Blank scene/track/pattern units and `ArrangementData` units are excluded from the count because blanks hash alike in any two projects. |
| Stock re-saved the project, bank A unchanged | All extras restored. |
| Stock re-saved and edited bank A | "Stock wins": project-level extras (banks B-D, master key, `sp16BusFx`...) restore; a scene, track or pattern extra restores only if that unit's hash still matches; `sp16xSceneIndex`/`sp16xPatternIndex` restore only if stock's `sceneIndex`/`patternIndex` equal the sidecar's. Dropped extras are logged, no UI error. |
| `.prj` renamed but sidecar not | Looked up by name = `<prj path>.sp16x`; not found, nothing restored. |
| Restore never overwrites | A property or child the `.prj` already has is kept. |

### 2.5 Which features live where
Both. The sidecar holds a copy of every extra from the `.prj` (inline). Stock-schema leaves (for example scene `bpm`, `RoutingData`, `muteSetting`) are never in the sidecar. Things outside the project entirely (not in `.prj` and not in `.sp16x`): per-track probability defaults (`sp16app-data/sp16app_trkprob.xml`), the mute-memory mode, MAX SAMPLE LENGTH, user rhythm library (all stick-side settings; VERIFIED `E:Sequencer.h:2639-2670`, `E:Settings.h:80,161`, `E:UserRhythms.h:14`).

### 2.6 Recommended write policy for the studio
- Option A (P1, recommended): all extras inline in `.prj`; no sidecar. EMBER16 opens it fully. Stock sees a plain project. A stock re-save loses extras (documented EMBER16 behaviour).
- Option B (P2): option A plus a byte-faithful `.prj.sp16x` so a stock round trip is recoverable. Keep inline extras (do not strip them), otherwise the sidecar is the only source and the fingerprint must be exact.
- Never: partial inline extras plus sidecar (sidecar ignored), or a sidecar whose fingerprint we cannot reproduce (silently ignored, fine but pointless).

---------------------------------------------------------------------------------------------------

## 3. .prj non-stock fields and values

Stock 1.60 behaviour (from EMBER16 comments, emulator runs by its author, 2026-11-26; INFERRED for us): opens projects with unknown properties on `ProjectData`/`SceneData`/`PatternData`, unknown child nodes (including `SceneData16`, `PatternData16`), plays bank A, and its SAVE keeps bank A intact but drops every unknown property and node (`E:Banks.h:8-14`, `E:Resave.h:1-5`).

### 3.1 Non-stock NAMES and NODES the studio must write (in scope)
| Where | Name | Var type | Meaning |
|---|---|---|---|
| `ProjectData` | `sp16xSceneIndex`, `sp16xPatternIndex` | int | real start scene/pattern 16..63; written only when >= 16; stock's own `sceneIndex`/`patternIndex` then hold `index & 15` (`E:Banks.h:98-101`) |
| `ProjectData` | `Sp16xSceneData16..63` | node | whole scene of banks B-D, same content as a `SceneData` (`E:Banks.h:4`) |
| `SceneData*` | `Sp16xPatternData16..63` | node | patterns 16..63 of that scene (`E:Banks.h:5`); also inside `Sp16xSceneData*` |
| `ProjectData` | `masterKey` | string | Camelot code `1A`..`12B`; absent = OFF (`E:MasterKey.h:1-3,88`) |
| `ProjectData` | `sp16BusFx` | string | `"BOTH"`; absent = stock one-at-a-time (`E:MixTree.h:53-57`) |
| `SceneData*` | `sp16xFollow` | int | packed scene follow rule (3.4) |
| `PatternData*` | `sp16xFollow` | int | packed pattern follow rule |
| `PatternData*` | `sp16xFollowTracks` | binary, 64 bytes | 16 packed rules, int32 little endian each; written only if any is on (`E:Sequencer.h:2195-2221`) |
| `PatternData*` | `sp16appPatternLength` | int | real length in steps when over 64 (3.2) |
| `PatternData*` | `sp16appSteps` | binary | zlib of steps 64.. of all 16 tracks (3.2) |
| `PatternData*` | `sp16appLength`, `sp16appStart`, `sp16appRate` | string, 16 comma-separated ints | per-track loop length, loop start, speed index |
| `PatternData*` | `sp16appReset` | int 1..6 | phase reset index, omitted when 0 (FREE) |
| `PatternData*` | `sp16appEuclid`, `sp16appGen`, `sp16appSeed`, `sp16appRhythm` | strings | generator settings (3.5) |
| `PatternData*` | `sp16appMutes`, `sp16appSolos` | int | per-pattern mute/solo memory (3.6) |
| `TrackData*` | `InsertFx2` | node | FX3, same shape as `InsertFx1`, placed right after it (`E:FxTree.h:46-56`, `E:FxTreeCore.h:11-23`) |
| `InsertFx*`, `SendFx`, `MasterFx` | `sp16Params` | array of double | params 7..12 for effects with more than 6 positional params (3.3) |
| `SceneData*` > `SendFx`/`MasterFx` | child `Sp16BusFx` | node | bus effect types stock cannot host, effectType of the parent forced to `"Off"` (`E:BusTree.h:1-8`) |
| `TrackData*` > `ScaleSetting` | `keyFollow` | int 1/0 | track follows master key; absent = follows unless scale is Chromatic (`E:MasterKey.h:91-96`) |
| `TrackData*` > `SendData` | `sp16SendMode` | string `PRE`/`POST` | absent = PRE (`E:MixTree.h:309-331`) |

Out of scope but present in real projects (leave untouched on load, never drop): `sp16Plugin*`, `sp16Param*`, `sp16Guide`, `sp16DrumMap/On`, `sp16appChords`, `sp16appPadChords`, `sp16appMod` on `LfoData`, `sp16appMotion`, `sp16appMixLocks`, `sp16appLockModes`, `sp16appMfxOff`, `sp16xImportFollow`, `sp16xBanks` (arrangement).

### 3.2 Long patterns and per-track meter (VERIFIED `E:Sequencer.h:2220-2310,2327-2395`, `E:SeqCore.h:193-195,288-300,343-351`)
- Stock `Length` (int, steps = 16ths) is capped at 64. For a longer pattern EMBER16 writes `Length` = 64 and `sp16appPatternLength` = real length 65..256 (16 bars max). The reader applies `sp16appPatternLength` ONLY when `Length` equals 64 (`E:Sequencer.h:2232`). Stock then plays bars 1-4.
- `Steps` (stock, binary): zlib of 16 tracks x 64 steps x 152 bytes, track-major. Each step = 38 little-endian int32 words (`E:SeqCore.h:2-9`):
  - word 0 = track index, empty = -127; word 1 = step position (empty = -126; for a set step it is the step index, INFERRED from `E:SeqCore.h:269`, `E:Sequencer.h:475,1441`); word 2 = trigger flags (new steps use 0xF);
  - words 3..37 = parameter words: low byte = parameter id, bits 8..29 = value (22-bit signed), bits 30..31 = flags; "no lock" value = -0x8000. Id k lives in word k+3. Empty/no-lock default word = `0x3F800000 | id`. To set a value: keep bits 30..31, replace bits 8..29, keep the id byte (`E:SeqCore.h:235-241,263-267`).
  - ids seen: 1/2/3 start / loop start / length (sample frames; > 32 s split into a high part in ids 0x10..0x12), 4 velocity (no lock = 127), 0xA offset, 0xB retrigger count, 0xC retrigger speed index, 0xD/0xE/0xF volume/pan/send locks, 0x16 probability or condition. FX lock lanes = words 26..37 (ids 0x17 + k, FX1/FX2 only).
- `sp16appSteps` = zlib (default level, zlib header) of, for each track 0..15 in order, `n` steps x 38 int32 LE, where `n` is a multiple of 64 and at most 192; total bytes must equal `n * 16 * 38 * 4`, else ignored. Step k >= 64 of a track is stored at index k-64. Written only when length > 64 or the extension holds any step or lock (`E:Sequencer.h:2234-2246,2350-2360`).
- Per-track lists (16 comma-separated values; shorter lists leave the rest default; written only when any differs from default):
  - `sp16appLength`: loop length in steps, 0..256, 0 = the pattern length;
  - `sp16appStart`: loop start step 0..255;
  - `sp16appRate`: index 0..5 into ticks-per-step at 96 PPQ = 12 (1/32), 16 (1/16T), 24 (1/16, default 2), 32 (1/8T), 48 (1/8), 96 (1/4); triplet entries get no swing;
  - `sp16appReset` (pattern): 0 FREE, 1 PATTERN (restart every pass), 2..6 = every 1, 2, 4, 8, 16 bars.
- Playback meaning (VERIFIED `E:SeqCore.h:366-380` TrackGrid): track step at grid index k is `start + (k mod len)`; time of grid point = k x (ticks/96) beats from the pattern origin; with a reset, the grid restarts at each reset boundary and a point at or past the boundary is not played. All tracks derive from one master tick position, so they cannot drift. Swing applies on the odd steps of straight rates (`E:SeqCore.h:384-390`).

### 3.3 Insert FX storage (VERIFIED `E:FxTreeCore.h`, `E:FxTree.h:1-25`)
- Node `InsertFx0` (FX1), `InsertFx1` (FX2) stock; `InsertFx2` (FX3) extra, created only on first edit, inserted after `InsertFx1`. Missing node = Off.
- Node shape (identical to stock empty slot): `effectType` string (`"Off"` default), `bSync` bool, `bBypass` bool, `bType1` string (`"FilterTypeOff"` default), `bType2` string (same), `params` = array of exactly 6 pairs `["None", double]` (default `["None", 0.0]`).
- A parameter with a `treeKey` is stored as that node attribute (bool, int, or enum string). Every other parameter is POSITIONAL: positional index = its order among params without a treeKey, counting unnamed slots. Index 0..5 go in `params[i][1]`, index 6..11 go in `sp16Params[i-6]` (array of doubles, extended with 0.0 as needed). An unnamed slot at index >= 6 is never stored.
- Stored double = `(float32) ((value - min) / (max - min))`, rounded to float32 then widened. Read back = `min + round(x * (max - min))`.
- Parameter pair names for insert FX are `"None"`. Stock bus Delay/Reverb use real names (`DelayTime`, `DelayFeedback`, `DelayHiCut`, `DelayLoCut`, `DelaySpread`, `DelayMixRatio`; `ReverbPreDelay`, `ReverbRoomSize`, `ReverbRevTime`, `ReverbDamping`, `ReverbSpread`, `ReverbMixRatio`) (`E:BusFx.h:283-290`).
- Changing the type of a slot also clears that slot's step locks (stock rule; `E:FxTree.h:111-112`).
- Stock 1.60 opening a slot whose `effectType` it does not know shows NONE (comments `E:Registry.h:37-38`, `E:Reverb.h:4-5`; INFERRED for us, from a 1.63 test).

Effect table. Columns: tree name | params in positional order `NAME min..max def` | treeKey params | notes. All values are stored integers; defaults = what EMBER16 writes on a fresh pick.

Stock ten (page 1; stock 1.60 plays them):
| effectType | positional params | treeKey params |
|---|---|---|
| `Chorus` | RATE 1..100 def 20 (x0.1 Hz) / WIDTH 0..100 def 100 / PHASE 0..180 def 0 / DELAY 10..100 def 10 (x0.1 ms) / (unnamed 0..99 def 0) / MIX RATIO 0..100 def 0 | `bSync` SYNC 0/1 |
| `Flanger` | RATE 1..100 def 20 (x0.01 Hz) / WIDTH 0..100 def 100 / PHASE 0..180 / DELAY 1..70 def 1 (x0.1 ms) / FEEDBACK 0..99 def 0 / MIX RATIO 0..100 def 0 | `bSync` |
| `FxType_2BandEQ` | B1 FREQUENCY 0..1000 def 566 (20 Hz x 1000^(v/1000)) / B1 GAIN -30..15 dB def 0 / B1 Q 1..100 def 7 (x0.1) / B2 FREQUENCY def 566 / B2 GAIN / B2 Q | `bType1` B1 TYPE, `bType2` B2 TYPE: enum strings `FilterTypeLowShelving`, `FilterTypeHighShelving`, `FilterTypePeaking`, `FilterTypeLowPass`, `FilterTypeHighPass` (defaults index 0 and 1) |
| `FxType_MultiModeFilter` | CUT OFF 0..1000 def 566 / GAIN -30..15 / RESONANCE 2..100 def 7 / GLIDE 0..100 / (unused 0..100) / MIX RATIO 0..100 def 100 | `bType1` TYPE: `FilterTypeLowPass`, `FilterTypeHighPass`, `FilterTypeBandPass`, then `...LowPass24`, `...HighPass24`, `...BandPass24`, `FilterTypeOff` (only first three filter in EMBER16); `bType2` SLOPE: `FilterOrder1`, `FilterOrder2` (def), `FilterOrder4` |
| `FxType_InsertDelay` | TIME 10..1000 ms def 500 / FEEDBACK 0..100 def 70 / HI CUT 0..100 def 100 / (unnamed) / (unnamed) / MIX RATIO 0..100 def 0 | `bSync` (SYNC: 6 note values) |
| `FxType_LoFi` | PREAMP 0..42 def 0 / REDUCTION 0..127 def 127 / BIT DEPTH 0..17 def 17 (17 = off) / CUT OFF 0..1000 def 566 / RESONANCE 2..100 def 7 / MIX RATIO 0..100 def 100 | `bType1` FILTER TYPE: `FilterTypeLowPass`, `FilterTypeHighPass`, `FilterTypeBandPass`, `FilterTypeOff` (def 3; order UNVERIFIED); `bType2` POSITION `FilterPositionPre`, `FilterPositionPost` (def 1) |
| `FxType_Compressor` | THRESHOLD -52..0 dB def 0 / RATIO 10..300 def 10 (x0.1) / ATTACK 1..1019 def 1 (index: <=20 = x0.05 ms, else idx-19 ms) / RELEASE 10..4000 ms def 10 / GAIN 0..50 / MIX RATIO 0..100 def 100 | `bType1` KNEE `CompressorKneeHard`/`CompressorKneeSoft`; `bType2` DETECT `LevelDetectPeak`/`LevelDetectRMS`; `bSync` = LOOK AHEAD |
| `FxType_Distortion` | DRIVE 0..100 def 0 / TONE 0..1000 def 1000 / LO FREQ 0..1000 def 0 / HI FREQ 0..1000 def 1000 / DYNAMICS 0..100 def 0 / MIX RATIO 0..100 def 100 | none (only 6 params). Defaults partly EMBER16's own (UNVERIFIED vs stock) |
| `FxType_Phaser` | RATE 1..1000 def 200 (x0.01 Hz) / WIDTH 0..100 def 100 / PHASE 0..180 / FREQUENCY 0..256 def 256 / FEEDBACK 0..99 / MIX RATIO 0..100 | `bSync` |
| `FxType_Ducker` | ATTACK 0..10000 def 300 (x0.1 ms) / CURVE 0..127 def 64 / RELEASE 1..80000 def 3000 (x0.1 ms) / CURVE 0..127 def 64 / (unused) / DEPTH 0..100 def 100 | `bSync`; `bType1` SOURCE `SourceTrackNone`, `SourceTrack1`..`SourceTrack16` (a fresh pick listens to its own track) |
SYNC note-value tables and the free/sync value conversion are in `E:fx/stock/StockFx.h:100-180` (VERIFIED); needed only if the preview offers a SYNC toggle.

EMBER16's ten new effects (page 2; stock shows them as NONE):
| effectType | positional params | treeKey params | notes |
|---|---|---|---|
| `Reverb` | PRE DELAY 0..100 def 0 / ROOM SIZE 0..100 def 50 / DECAY 0..100 def 50 / DAMPING 0..100 def 30 / TONE 0..100 def 80 / MIX RATIO 0..100 def 0 | none | insert only; on a bus the stock SEND reverb has the same string but different params |
| `TapeEcho` | TIME 0..100 def 50 / FEEDBACK 0..100 def 40 / TONE 0..100 def 60 / DRIVE 0..100 def 30 / FLUTTER 0..100 def 30 / MIX RATIO 0..100 def 0 | `bSync` def 1 (ON) | SYNC time = note values, FREE = 10..2950 ms |
| `RingMod` | FREQUENCY 0..100 def 50 (20 Hz x 250^(v/100)) / DEPTH 0..100 def 0 / RATE 0..100 def 40 / (unnamed 0..1) / (unnamed 0..1) / MIX RATIO 0..100 def 100 | `bSync` | |
| `Tremolo` | RATE 0..100 def 60 / DEPTH 0..100 def 100 / SHAPE 0..100 def 0 / PHASE 0..100 def 0 / (unnamed) / (unnamed) | `bSync` | rate FREE = 0.05 Hz x 400^(v/100); SYNC = 8 note values |
| `AutoPan` | RATE 0..100 def 50 / DEPTH 0..100 def 100 / SHAPE 0..100 def 0 / (3 unnamed) | `bSync` | |
| `AutoWah` | SENS 0..100 def 50 / FREQUENCY 0..100 def 30 / RANGE 0..100 def 70 / RESONANCE 0..100 def 50 / (unnamed) / MIX RATIO 0..100 def 100 | none | |
| `Sp16Limiter` | GAIN 0..24 dB def 0 / CEILING -120..0 def -3 (x0.1 dB) / RELEASE 5..1000 ms def 100 | none | NOT stock's `FxType_Limiter` string on purpose |
| `Sp16ChannelEq` (uid 1) | LO CUT 0..100 / LOW GAIN -150..150 (x0.1 dB) / MID FREQ 0..100 def 50 / MID GAIN / HI GAIN / OUTPUT GAIN, then `sp16Params[0..3]` = HI CUT 0..100 def 100 / LO FREQ def 50 / MID Q def 50 / HI FREQ def 75 | none | 10 params; flat defaults = bit-exact bypass |
| `Sp16ParamEq` (uid 2) | B1 FREQUENCY 0..1000 def 233 / B1 GAIN -150..150 / B1 Q 1..100 def 7 / B2 F def 466 / G / Q def 10, then `sp16Params[0..5]` = B3 F def 667 / G / Q def 10 / B4 F def 867 / G / Q def 7 | none | 12 params; freq = 20 Hz x 1000^(v/1000) |
| `Sp16Transient` (uid 3) | ATTACK -100..100 def 0 / SUSTAIN -100..100 def 0 / SPEED 0..100 def 50 / OUTPUT GAIN -150..150 (x0.1 dB) / MIX RATIO 0..100 def 100 / CLIP 0..1 def 0 (positional, not a treeKey) | none | |
(VERIFIED `E:fx/ours/*.h`, `E:fx/stock/Extras.h:168-190`.) Value-to-sound mappings beyond the ones noted are in the Unit classes and are not needed to WRITE files; preview of the ten new effects is approximate by design.

Slot rules (VERIFIED/INFERRED):
- FX1 = `InsertFx0`, FX2 = `InsertFx1`, FX3 = `InsertFx2`. FX1/FX2 params take step locks; FX3 is not lockable (VERIFIED `E:Sequencer.h`, lock lanes only for FX1/FX2, `E:FxTree.h:96-98`: `clearLanes` only for `s < 2`).
- Sample and THRU tracks have all three slots (manual 1.3 and TRACK MENU text, INFERRED); do not write FX on MIDI or PLUGIN tracks in P1.
- Each slot has a bypass bool (`bBypass`). Switching types and back keeps each type's values for the session only (not stored).

### 3.4 Banks and follow actions (VERIFIED `E:Banks.h`, `E:FollowCore.h`, `E:Sequencer.h:2084-2091,2195-2221`)
- Scene index i (0..63): bank = i div 16, slot = i mod 16. Patterns likewise (64 per scene). Disk names: bank A keeps stock names; scenes 16..63 are `Sp16xSceneData<i>`; patterns 16..63 are `Sp16xPatternData<i>` inside any scene node.
- On load, scenes are counted from 0 upward while `SceneData<n>` exists, so banks B-D need CONTIGUOUS indices (a scene 20 without 16..19 is invisible) (VERIFIED `E:Project.h:522`). Bank A must hold all 16 scenes, each with 16 `TrackData`, `SendFx`, `MasterFx`, `RoutingData` (+16 `TrackRoutingData`).
- Pattern nodes are sparse; a rule on a pattern with no node needs a node with empty `Steps` and a `Length` (VERIFIED `E:Sequencer.h:112-120`).
- Rule int (`sp16xFollow`): `act | bars<<7 | count<<8 | chance<<16 | target<<24`. act: 0 OFF, 1 NEXT, 2 PREV, 3 FIRST, 4 LAST, 5 RANDOM, 6 OTHER, 7 GOTO, 8 STOP (anything else = OFF). count 1..64 (default 1), chance 1..100 (default 100), target 0..63 (GOTO slot). `bars` only meaningful on scene rules. An OFF rule is omitted (property removed). `sp16xFollowTracks` = 16 such rules, 4 bytes each little endian, track 0 first.
- Runtime (VERIFIED `E:FollowCore.h:1-21,65-110`): decided at the START of a pass, handed over at the END of that pass. Fires on every COUNT-th play of the pattern (chain counts as one), then rolls CHANCE; a failed roll plays COUNT more passes and rolls again. NEXT/PREV wrap inside the current 16-slot bank over slots that have steps; FIRST/LAST/RANDOM/OTHER likewise; GOTO is any of 64 (any bank); STOP ends the transport at pass end; nothing to go to = keep playing. Scene rule counts plays (passes of any pattern) or bars; it goes to the same pattern number in the new scene and wins over pattern/track rules in that pass. Track rules swap which pattern's steps one track plays. An active arrangement ignores follow actions.

### 3.5 Generators (EUCLID / RHYTHM) (VERIFIED `E:SeqCore.h:30-130`, `E:Sequencer.h:1560-1700,2260-2285,2365-2392`)
- Settings are per pattern per track, stored as 16 comma-separated decimal numbers each:
  - `sp16appEuclid` word A, 22 bits: bit 0 on, bits 1..7 HITS, 8..14 ROTATE, 15..21 ACCENT (all 0 = off);
  - `sp16appGen` word B, 26 bits: bit 0 LIVE, 1..2 COMBINE (0 REPLACE, 1 ADD, 2 MASK), bit 3 SOURCE (1 = RHYTHM), bits 4..9 rhythm index, 10..14 GHOST, 15..17 ROLL (0..5), 18..24 MUTATE (kept, not played), bit 25 custom rhythm;
  - `sp16appSeed` 0..9999 (read mask 0xFFFF);
  - `sp16appRhythm` (custom rhythms): lines `"<track>:<NAME>;<steps>;<pattern>"`, pattern chars `.` rest, `x` hit, `X` accent, `g` ghost.
- Algorithm: a cycle of N = track loop length steps (the track's `sp16appLength`); Euclid hit at step i when `((i - rotate) mod N) * K mod N < K`; K >= N = all hits. Named rhythm = fixed hit bitmask over its own step count (the track length is set to that count). Accents spread evenly over the hits; ghosts spread evenly over the rests; roll = per-hit chance from SEED (hash of seed, cycle, hit index) making a 3-hit retrigger at speed index 6. Velocities: accent 127, other hit 90 when ACCENT > 0, ghost 40. The 14 named rhythms and their masks are in `E:SeqCore.h:79-94` (VERIFIED; list: SON CLAVE 3-2, SON CLAVE 2-3, RUMBA CLAVE 3-2, BOSSA NOVA, TRESILLO, CINQUILLO, HABANERA, BEMBE BELL, GAHU BELL, SHIKO, SOUKOUS, DEMBOW, BACKBEAT, FOUR ON THE FLOOR).
- Without LIVE, every edit writes the generated hits into the stored steps over the whole pattern (only on/off changes, locks on surviving steps kept). So for the studio: generate into `Steps`/`sp16appSteps` and ALSO write the settings so EMBER16's EUCLID page shows them. LIVE mode (generator applied at play time only) needs the word transform `genApply`; defer (P3).

### 3.6 Mutes (VERIFIED `E:Sequencer.h:1853-1890,2312-2326`, `E:Settings.h:80`)
- Stock: `TrackData*.muteSetting` and `soloSetting` bools. They are the LIVE mutes of that scene.
- EMBER16 mute memory (default PATTERN, a stick-side setting): per pattern `sp16appMutes` and `sp16appSolos` = int with bit 16 = "saved" flag OR the 16-bit track mask (track 0 = bit 0). Without bit 16 set the value is ignored. On pattern hand-over the engine applies the pattern's mask and writes it into the scene's `muteSetting`/`soloSetting`. If the user changes the setting to SCENE, only `muteSetting` matters. So write both: pattern masks for EMBER16, scene bools for stock and for the start state.
- Stock `PatternData` also has `TrackMutes`/`TrackSolos` (16 inline bools each, read by `L:sp16-project-reader.js` as `trackMutes/trackSolos`); EMBER16's own writer omits them for new patterns ("UNVERIFIED whether stock needs them", `E:Sequencer.h:142-143`). Keep what the template has; do not invent.

### 3.7 Master key and scale (VERIFIED `E:MasterKey.h`, `E:PadCore.h:49-72`)
- `masterKey` on `ProjectData` = Camelot string. Mapping: Camelot number n, mode A (minor) or B (major); minor 8A = A, major 8B = C; +1 number = a fifth up. Root pitch class: major r = (7 x (n-8)) mod 12; minor r = (that + 9) mod 12. Standard names for minor: Cm Dbm Dm Ebm Em Fm F#m Gm Abm Am Bbm Bm.
- Applying a key rewrites STOCK fields for every track (every scene present, all banks) whose `ScaleSetting.keyFollow` is 1 (or absent with a non-Chromatic scale): sample/THRU `ScaleSetting.keyShift` (range -24..24) and MIDI/AS-1 `ScaleSettingMidi.rootNote` (range 0..108). New value = the root's pitch class placed in the value's own octave window (window = round to nearest multiple of 12 with offset -6..+5, then clamped to the range). Tracks with `stretchMode` `Resample` keep their `keyShift`. A minor/major change also swaps paired scale ids: `Ionian`<->`Aeorian`, `MajorPentatonic`<->`MinorPentatonic`, `MajotrBlues`<->`MinorBlues` (the spelling `MajotrBlues` is stock's own typo).
- Stock scale ids (`ScaleSetting.scaleType`, 22): Chromatic, Ionian, Dorian, Phrigian, Lydian, Mixolydian, Aeorian, Locrian, MajorPentatonic, MinorPentatonic, WholeTone, Diminish, CombinationDiminish, Altered, MajotrBlues, MinorBlues, RagaBhairav, RagaGamanasrama, RagaTodi, Hawaiian, Ryukyu, JapaneseMiyakobushi (VERIFIED `E:PadCore.h:49-72`; the Dorian..Locrian intervals are standard modes, the Hawaiian table is the 5-note stock one).
- Pad semitone = scale[k + window offset + 24] + key + track pitch (VERIFIED `E:PadCore.h` header comment); pitch range by stretch mode: OFF +-24 st, M.TMP +-12, RESMPL none. Keep key semantics out of the preview except pad auditioning.

### 3.8 Probability and conditions (VERIFIED `E:PadCore.h:12-13,162-210`, `E:SeqCore.h:495-505`)
- Stored in step word 25 (id 0x16), 22-bit value. 0 = none; 1..7 = 10, 25, 33, 50, 66, 75, 90 percent; 8 = 1ST; 9 = NOT 1ST; 10..44 = A:B conditions for B = 2..8 in order (A = 1..B, 35 values); 45 = ALWAYS ("--" on a step while the track default is set); anything else, and the no-lock value, = none.
- Runtime: a step fires if the effective value (own, else the track default) passes: percent `v` fires when a roll 0..255 is below `(pct x 256 + 50) / 100`; 1ST fires on pass 0; NOT 1ST on any later pass; A:B fires when `pass mod B == A-1`. `pass` counts pattern passes since PLAY or pattern change. Retriggers follow their step's roll. LFO probability combines with it in the engine.
- The track default (0..44) is NOT in the project: `sp16app-data/sp16app_trkprob.xml`, root `SP16TRKPROB`, one `PROJECT` element per project FILE NAME (attribute `file`), attribute `s<scene>t<track>` = value (VERIFIED `E:Sequencer.h:2639-2670`). The studio can optionally write that file into the stick's `sp16app-data/` (INFERRED that this folder is what the app sees as `/root/data`; `E:README-STICK`).
- Word 25 is a slot inside stock's 38-word step; whether stock 1.60 plays or ignores a value there is UNVERIFIED (EMBER16 credits it to its 1.61 firmware mod).

### 3.9 Bus FX MASTER / SEND / BOTH (VERIFIED `E:MixTree.h:1-60,309-360`, `E:BusTree.h`, `E:BusPick.h`)
- Per scene: `SceneData*` > `SendFx` and `MasterFx` (stock node shape = insert FX node shape, params named for the bank types) and `RoutingData.effectMode` = `EffectModeSend` or `EffectModeMaster` (stock default `EffectModeSend`).
- Stock mode: exactly one bus effect plays, the one `effectMode` selects; in MASTER mode the send unit is off. EMBER16 BOTH: `ProjectData.sp16BusFx` = `"BOTH"`. Signal path: track sends sum -> SEND effect -> send return -> master sum -> MASTER effect. In BOTH, `effectMode` only chooses which of the two the pages edit.
- Bank types (stock plays them): `Delay` (bus, not the insert string), `Reverb` (bus), `Chorus`, `Flanger`, `FxType_2BandEQ`, `FxType_MultiModeFilter`, `FxType_LoFi`, `FxType_Compressor`, `FxType_Distortion`, `FxType_Phaser`. Bus Delay: TIME 10..4000 ms def 500, FEEDBACK 0..100 def 70, HI CUT 0..100 def 100, LO CUT 0..100 def 0, SPREAD 0..100 def 0, MIX RATIO 0..100 def 50, `bSync` (8 note values). Bus Reverb: PRE DELAY 0..100 def 0, ROOM SIZE 0..99 def 50, REV TIME 0..99 def 50, DAMPING 0..99 def 0, SPREAD 0..100 def 0, MIX RATIO 0..100 def 100. The other eight reuse the insert layouts of 3.3.
- Any other effect type (page 2: insert Delay, Ducker, Reverb plate, TapeEcho, RingMod, Tremolo, AutoPan, AutoWah, Limiter, ChannelEq, ParamEq, Transient): parent `effectType` = `"Off"` and a child node `Sp16BusFx` in insert-FX shape holds the type and values; only honoured while the parent is `"Off"`. Picking a bank type removes the child.
- Per-track send PRE/POST: `SendData.sp16SendMode`; send amount `SendData.sendAmount` 0..127; `ProjectData.sendTrackVolume` is the return level.

### 3.10 Output routing (VERIFIED `E:TrackMix.h:85-160`, `E:OutputPage.h:1-12`)
- All stock leaves, per scene: `RoutingData.assignMode` `"Master"` (M+6ch) or `"4Assign"` (8ch); `RoutingData > TrackRoutingData<t>.assignableOutCh` string from `AssignToNull`, `AssignTo12`, `AssignTo34`, `AssignTo56`, `AssignTo78`, `AssignTo1`..`AssignTo8`; `RoutingData.headphoneOutCh` `CueMaster`, `Cue12`, `Cue34`, `Cue3`.. (stock strings).
- Valid values per mode (what stock's knob steps through): M+6ch: `AssignToNull`, 34, 56, 78, 3..8. 8ch: 12, 34, 56, 78, 1..8 (no Null). Switching to 8ch turns every Null into `AssignTo12` and cue `CueMaster` into `Cue12`; switching back turns `AssignTo12` into Null and `Cue12/Cue1/Cue2` into `CueMaster`.
- Meaning: M+6ch = the master mix keeps EVERY track and an assigned track is also copied to its output; 8ch = only tracks on 1-2 (or 1 / 2) reach MAIN. Physical jack order for OUT 3-8 is UNVERIFIED (Q4). Our current allowlist (`L:sp16-routing.js:12`) is narrower than stock's set on purpose (observed on the test unit).
- MIDI tracks have no OUT ASSIGN.

---------------------------------------------------------------------------------------------------

## 4. .tpkg

- Container: standard zip, members at the zip ROOT, no folders (VERIFIED `E:Package.h:15-17,66-70`).
- Members and compression (VERIFIED `E:Package.h:60-70`):
  1. `<name>.prj` method stored (0), content = `vltrgzip` + zlib of the ValueTree, all `audioSourceUrl` values rewritten to `$Int0/%Tmp/<member name>` (a missing sample's url becomes empty).
  2. `<name>.prj.sp16x` (EMBER16 only, only when the project has extras), stored, same container.
  3. each sample file, deflate level 1, name = the sample's file name; a duplicate name gets a numeric suffix before the extension in the form `name(1).wav` (UNVERIFIED form, flagged in the source; avoid by writing unique names).
  4. each `<sample>.dat` (68-byte adjunct) deflate level 5.
  Entry order: first use order (track order), prj first (INFERRED from "first-use order, as stock's zip", `E:Package.h:27`).
- Temp name while writing: `.<dest>.sp16tmp`, then verify entry count, rename.
- Open: every entry is extracted by its LAST path segment, made a legal file name, into `<internal>/System/.tmp` (emptied first). The first member ending `.prj` is the project. Because all members are extracted, the `.prj.sp16x` sits beside it and the ordinary sidecar rule applies; the sidecar's file name must be exactly `<that prj file name>.sp16x` (VERIFIED `E:Package.h:101-121`, `E:Project.h:509`).
- Do not rely on the sidecar being read: inline extras in the `.prj` inside the package work with or without it.
- A package opened and then saved as a project copies its samples to `Samples/Imported/<project name>` per the manual; our `.scn` capture names the install folder `[Imported]` with brackets (`L:sp16-scn-writer.js:65`, `E:FilesApp` sorts "[Imported]" first). Discrepancy unresolved (Q8).
- Zip constraints that our code already enforces (`L:sp16-project-verify.js:49-110`): ASCII names, no data descriptors, no encryption, methods 0 and 8, matching local/central CRC. EMBER16's own zips are produced by JUCE's builder and so should satisfy this (INFERRED). Our reader must also accept zips from the unit that use data descriptors (`L:sp16-project-reader.js` tolerant reader exists).
- Stock opening a package containing an unknown extra member: UNVERIFIED (flagged in `E:Package.h:7`). Safe fallback: export a second package without the `.sp16x` member (a "stock-clean" variant), or rely on inline extras only.
- Export size guard: EMBER16 refuses to write a package that would fill internal storage (manual); our server-side builder has a 1 GiB cap (`L:app/api/sp16-export/sp16-export-core.js:12`).

---------------------------------------------------------------------------------------------------

## 5. Stick layout and samples

### 5.1 Folders (VERIFIED `E:Project.h:109-139`, `E:FileOps.h`, `E:Package.h:18-19`, `E:SceneOps.h:100`)
```
<stick root>/
  autoexec.bin, bootmenu.conf, apps/sp16app/{sp16app,app.ini}     (EMBER16 itself; not ours to write)
  sp16app-data/                  EMBER16 settings, log, optional sp16app_trkprob.xml
  PIONEER DJ SAMPLER/
    Projects/   <name>.prj   <name>.prj.sp16x   <name>.tpkg
    Samples/    <folder>/<file>.wav   <file>.wav.dat      (any depth)
    Scenes/     *.scn
    MIDI/Guides/...
```
- Internal storage mirrors the same tree; stock mounts it at the unit's eMMC and the stick under `/media/usb1/sda1` (VERIFIED `E:Project.h:111-112`). Project list: `*.prj` (and `*.tpkg` in OPEN), stick entries first, then internal, each sorted by raw byte order of file name (capitals first); names starting with `.` are hidden (VERIFIED `E:Project.h:577-588`).
- File names: FAT rules; EMBER16 strips `\ / : * ? " < > |` and trims from project names (`E:Project.h:591`). Use ASCII, avoid trailing dots and spaces, keep under 32 characters (our existing sanitizer uses uppercase `[A-Z0-9 _-]`, 32 chars: `L:app/api/sp16-export/sp16-export-core.js:21`).
- Hidden temp files EMBER16 uses (never ship them): `.<file>.sp16tmp`, `.<file>.part`, `.sp16trash/`.

### 5.2 Sample references in `audioSourceUrl` (VERIFIED `E:Project.h:117-139`)
- `$Int0/<rest>` = internal root; `$Ext0/<rest>` = stick root; any other string is used as a literal path. Inside either: `%Smp/<path>` = `Samples/<path>`; `%Tmp/<file>` = `System/.tmp/<file>`. Written form on a stick project: `$Ext0/%Smp/<folder>/<file>.wav` (forward slashes). Package form: `$Int0/%Tmp/<file>` (flat). Scene import form: `$Int0/%Smp/[Imported]/...`.
- Only a sample inside a Samples folder can be assigned in EMBER16 (`toUrl` returns empty otherwise). A project whose sample is missing loads with that track silent and counts it missing (VERIFIED `E:Project.h:411`).
- "Flattened names": in a `.tpkg` the sample path is reduced to the bare file name; two samples with the same name need distinct member names (see section 4). On a stick folder export keep the folder structure and unique names per folder.

### 5.3 Sample format limits
- Read (EMBER16): WAV and AIFF (as stock), plus FLAC and MP3 (read only; mp3 length is counted by decoding); 16-bit and 24-bit kept native, 32-bit float kept; mono or stereo (more channels read as the first two); any rate, played at the file's own rate; refuses empty files and anything over 2^27 frames (VERIFIED `E:Project.h:321-340,252-269`, manual 1.5).
- Length: default limit 32 s (BROWSE refuses to assign longer); setting MAX SAMPLE LENGTH = 64 s raises it. A project that already holds a longer sample loads it unchanged (logged). Stock 1.60 loaded a 40 s file and a 64 s file in the emulator (VERIFIED comments `E:Project.h:239-246,331-335`). The setting is stick-side, not in the project.
- WRITE FOR STOCK SAFETY: 44.1 kHz, 16-bit, stereo WAV (our verifier enforces this: `L:sp16-project-verify.js:269`; our memory notes record that 24-bit and 48 kHz failed on hardware), <= 32 s, ASCII names.
- Adjunct `.dat` (VERIFIED `E:Adjunct.h:6-12,46-69`, `E:Chop.h:649-657`): raw (NOT vltrgzip) ValueTree `SampleAdjunctData` with `bar` (double), `bpm` (double), `sampleNum` (int32); 68 bytes (`L:sp16-scn-writer.js:47,254-258`). Rules: `sampleNum` must equal the file's frame count, else the sidecar is discarded and re-analysed; `bpm` > 0 is used as is; else `bar` > 0 gives tempo `60 x 44100 x bar x 4 / frames` (valid 30..440.2, uses 44100 not the file rate); bar 0 and bpm 0 = no tempo (EMBER16 then forces TIME STRETCH to Off on that track and writes it into the project). With no `.dat`, EMBER16 estimates a tempo by doubling/halving until 90..180 BPM. CHOP writes `bar` 0 and `bpm` = the slice-grid tempo. Needed for M.TMP/RESMPL tempo follow.
- Track assignment writes (VERIFIED `E:ProjectService.h:236-265`, `E:Project.h:419-421`): `audioSourceUrl`, `startSample` 0, `loopStartSample` 0, `lengthSample` = frames; EMBER16 clamps `startSample` out of range to 0 and `lengthSample` <= 0 or past the end to the rest of the file; track `trackMode` must be `Sample` to play.
- CHOP (kit) result on disk (VERIFIED `E:Chop.h:626-640,649-660`, `E:ChopApp.h:960-1000`): slices written to `Samples/<source name>_chops/<base>_<NN>.wav` (zero-padded to at least 2 digits) at the source's bit depth, each with a `.dat`; MAKE KIT assigns slice k to track k (up to 16, over-limit slices skipped); alternative "chain" = one joined file with `SliceData.grids` = array of int32 slice boundaries (n+1 values, ascending, last = frame count) and `nGrids` = n (<= 64); `grids` empty means equal parts. Slice 1 may start after 0 (stock draws it so).

---------------------------------------------------------------------------------------------------

## 6. Feature table

Difficulty is for WRITING files exactly plus a plausible browser preview. Preview is approximate by agreement.

| Feature | Stored where | Runtime meaning | Diff | Notes |
|---|---|---|---|---|
| Load existing project | `.prj`, `.tpkg` (+ `.sp16x` if inline extras absent) | open, read banks, extras, restore sidecar if no inline extras | med | needs the new tree codec; reader today is bank A and leaf-only |
| CHOP slices into a kit | WAVs + `.dat` on disk; `TrackData*>PlaybackData` url/start/loopStart/length; or `SliceData.grids`/`nGrids` | slice k plays on pad/track k; or SLICE pad mode plays grid slice | med | all stock structures; slice detection in browser is our own algorithm (BPM-grid or onset); 32 s, 44.1k/16 |
| Per-scene BPM | `SceneData*.bpm` double (stock); 0 = project tempo; `projectBpm` | tempo applied at the pattern hand-over of that scene; engine clamps 20..300 | easy | existing `sp16-bpm-edit.js` patches it (40..300) |
| Pattern length to 16 bars | `PatternData*.Length` (64 cap) + `sp16appPatternLength` + `sp16appSteps` | loop of N 16ths, up to 256 | med | `sp16appPatternLength` honoured only when `Length` = 64; stock plays bars 1-4 |
| Per-track length and speed | `sp16appLength/Start/Rate`, `sp16appReset` (PatternData) | each track loops `len` steps from `start` at its own rate on one master clock | med (write) / hard (preview scheduler) | rate table 12,16,24,32,48,96 ticks at 96 PPQ |
| Step probability and conditions | step word 25 (id 0x16) in `Steps`/`sp16appSteps`; track default off-project | see 3.8 | easy (write) / med (preview: pass counter + RNG) | enumeration 0..45 |
| Banks A-D and follow actions | `Sp16xSceneData16..63`, `Sp16xPatternData16..63`, `sp16xSceneIndex/PatternIndex`; `sp16xFollow`, `sp16xFollowTracks` | see 3.4 | med / hard (preview follow engine) | contiguity rule; sparse patterns |
| Master key and scale | `ProjectData.masterKey`; track `ScaleSetting.keyShift/scaleType`, `ScaleSettingMidi.rootNote/scaleTypeMidi`; `ScaleSetting.keyFollow` | pad pitch map, step pitch | med | re-implement windowing and paired-scale swap |
| EUCLID / RHYTHM | steps (generated) + `sp16appEuclid/Gen/Seed/Rhythm` | evenly spread / named hit patterns, accent/ghost/roll | med | write non-LIVE only in P1; LIVE deferred |
| 3 insert FX per track | `InsertFx0/1/2`, `sp16Params` | serial FX1 -> FX2 -> FX3 | easy (store) / hard (10 new DSPs) | preview: plain bypass flags plus a few approximations; new FX look NONE on stock |
| Bus FX MASTER/SEND/BOTH | `SendFx`, `MasterFx`, `Sp16BusFx`, `RoutingData.effectMode`, `sp16BusFx` | see 3.9 | med | |
| Output routing OUT 3-8 | `RoutingData.assignMode`, `TrackRoutingData*.assignableOutCh`, `headphoneOutCh` | per-track hardware output | easy | stock leaves; mode switch rules |
| Mutes | `TrackData*.muteSetting/soloSetting`; `PatternData*.sp16appMutes/Solos` | live mutes / per-pattern memory | easy | bit 16 saved flag |
| Export stick folder or .tpkg | files per section 4, 5 | | med | stick folder export does not exist in our code |

---------------------------------------------------------------------------------------------------

## 7. Our code gaps

### 7.1 What we already parse and write (VERIFIED by reading the files named)
- `sp16-scn-writer.js`: generic TLV PARSER with byte ranges (`parseTlv`), leaf encoders (int, double, bool, string only), `applyPatches` splice, `wrapVltrgzip`/`unwrapVltrgzip`, zip builder (`buildScnZip`: method 0/8, no descriptors), 68-byte `SampleAdjunctData` builder, `uid.spid` builder for `.scn`. Rule in file header: patch leaves, never add/remove/reorder blocks.
- `sp16-project-reader.js`: reads `.prj`/`.scn`/`.tpkg`. Root leaves: `projectBpm`, `swingRate`, `masterVolume`, `sceneIndex`, `patternIndex`, `bPlayArrangement`; arrangement rows; scenes found by key regex `SceneData<digits>` (so banks A only, sorted); per scene `name`, `bpm`, `colourIndex`, `SendFx`/`MasterFx` effectType only (as notEmulated label), `RoutingData.assignMode` and `TrackRoutingData*.assignableOutCh`; per pad `chokeGroup`, `colourIndex`, `instrument`, `muteSetting`, `soloSetting`, `pan`, `trackMode`, `triggerMode`, `volume`, `PlaybackData` (url, start, length, loopStart, loop, reverse, pitchCent, stretchMode), `AmpEnvelopeData` (attack/hold/release norm, `bVelocityEffective`), `SendData.sendAmount`, `SliceData.nGrids`, FX1/FX2 `effectType`; patterns: `Length`, step COORDINATES only, 16-bool `TrackMutes/TrackSolos`. Legacy 112-byte records flagged.
- `sp16-pattern-codec.js`: 16x64x152 layout, empty pair -127/-126, coordinate encode/decode against template records, slice trigger slots w4..w6 (experimental).
- `sp16-slice-codec.js`: slice start/length encoding in words 4,5,6 as `(payload << 8) | id` (this matches ids 1,2,3 in EMBER16: VERIFIED consistency with `E:SeqCore.h:235-241`).
- `sp16-arrangement-codec.js`: 999 x 8-byte rows (scene, pattern, repeats, f32 bpm) (matches `E:Arrangement.h:15-16,43-60`).
- `sp16-bpm-edit.js`: patches `projectBpm` and scene `bpm` in `.prj` and byte-level inside a `.tpkg` zip (other members untouched).
- `sp16-routing.js`: `assignMode` and `assignableOutCh` presets with an allowlist `AssignTo1/2/7/8/12/34/Null`.
- `sp16-project-writer.js`: CANDIDATE `.tpkg` writer from a template project: one scene, up to 16 patterns, blank scenes get PatternData inserted; samples named by role+hash; urls `$Int0/%Tmp/..`; verified by `sp16-project-verify.js` (44.1k/16-bit stereo, CRCs, ASCII names). `addSongToProject` for add-to-set. `sp16-scene-transplant.js` moves scenes between projects. `sp16-master-builder.js` builds a master `.tpkg` from library scenes. Server: `app/api/sp16-export` writes the package into a configured export directory.
- `sp16-preview-player.js`: approximate scheduler. Pattern length capped at 64; per-pad volume/pan, slice window, mutes/solos, choke, arrangement walk. Not applied: velocity locks, envelope, pitch, stretch, gate, FX, sends, routing.

### 7.2 Gaps against sections 2-5
| Gap | Needed for | Size |
|---|---|---|
| No general ValueTree codec (parse -> mutate -> serialize): only splice patches. Missing: add/remove/reorder properties and nodes, int64 (type 6), arrays (type 7) as values, binary values (type 8) with 3-byte lengths (>= 65536 bytes) and counts >= 256 in `readListCount`, UTF-8 names (we throw on > 0xFF / non-ASCII), array-in-array (params, grids) | everything | L |
| No `.sp16x` reader or writer; no schema table; no unit fingerprint; no check of foreign sidecar type | 2.x | M |
| Reader ignores `Sp16xSceneData*`, `Sp16xPatternData*`, all `sp16*` props, `InsertFx2`, `Sp16BusFx`, `ScaleSetting`, `ScaleSettingMidi`, `masterKey` | load | M |
| Reader decodes no step words (velocity, locks, probability, retrigger, offset, FX lanes) | probability, generators, preview | M |
| Reader/preview cap length at 64; no extended steps | long patterns | M |
| No FX parameter model (types, ranges, defaults, norm storage, sp16Params), FX1/FX2 effectType only | FX, bus FX | M |
| No per-track length/rate/start/reset model; scheduler assumes one grid | polymeter | M-L (preview) |
| No follow-action model | banks/follow | M |
| No master-key engine | key | S-M |
| No generators (Euclid, rhythm table, accent/ghost/roll) | generators | M |
| Writer is template-patch only; cannot create `PatternData`, scenes beyond 16, `InsertFx2`, `Sp16*` nodes, or write words other than coordinates and slice slots | all writing | L |
| No stick-folder export (Projects/, Samples/<folder>/, `$Ext0/%Smp` urls, `.dat` per sample, optional `sp16app-data/sp16app_trkprob.xml`) | export | M |
| `.tpkg` writer never adds a `.prj.sp16x` member and reads none; our zip reader rejects data-descriptor zips in the strict path | tpkg | S |
| Mute model reads pattern `TrackMutes/Solos` and pad `muteSetting`; no `sp16appMutes/Solos` | mutes | S |
| Routing allowlist narrower than the stock set; no `headphoneOutCh`, no mode-switch conversion | outputs | S |
| Sample prep: WAV writer exists; no CHOP slicer for a browser file with `.dat` generation and kit assignment (the `.dat` builder exists) | chop | M |
| Our docs and code say "CANDIDATE: unverified on hardware"; no EMBER16 awareness anywhere | all | n/a |
| `app/api/sp16-export/sp16-export-core.js` is bound to a server export root and a library index; not a browser-only path | browser export | S (reuse pure parts, add download path) |

---------------------------------------------------------------------------------------------------

## 8. Synthetic test fixtures we should create

No owner data. Names are fake (`demo-kit`, `Kick_01.wav`, `TestProj`). Build programmatically in node:test; commit the generator, not large binaries.

Codec level
1. `tree-roundtrip`: parse our existing template `.prj` with the new codec, serialize, assert byte identity of the inflated payload. Include counts > 255, a 3-byte-length binary, a non-ASCII string, an int64, an array of arrays.
2. `var-golden`: byte vectors for each var type (void, int, bool, double, string, int64, array, binary) and for compressed ints 0, 1, 255, 256, 65535, 65536.
3. `container`: `vltrgzip` + zlib, any level reads; trailing bytes kept; truncated file rejected without throwing.
4. `blank-project`: rebuild stock's blank (EMBER16 documents 20,530 bytes for a stock CREATE NEW with 16 scenes x 16 tracks, no patterns) via the codec from the structure in `E:BlankProject.h:19-133`; assert node count and key order; compare to our captured template, not owner data.
Sidecar level
5. `sidecar-minimal`: project with one extra (`masterKey`) -> sidecar tree has exactly one `P`, `Fp` with the expected unit names; fingerprint recomputed twice equal; changing a stock prop changes only that unit's hash.
6. `sidecar-negative`: missing; root type wrong (foreign); `v` = 2; truncated; hash from another project (must report "another project" logic in our own simulator of `restore`); inline extras present plus sidecar (sidecar ignored).
7. `sidecar-restore-sim`: port of `restore` (add-only, unit matching, posSame) tested on a stock-resaved copy (all extras dropped) of fixture projects.
Feature level (each: write -> read back with our reader -> assert -> also assert unknown props on other nodes survive)
8. `bank-b`: scenes 16..17 as `Sp16xSceneData`, patterns 16..20 as `Sp16xPatternData`, `sp16xSceneIndex` = 17. Negative: scene 20 alone (non-contiguous) must be flagged by our validator.
9. `long-pattern`: Length 64 + `sp16appPatternLength` = 256 + `sp16appSteps` n = 192 (size exact); a step at 200 on track 5.
10. `polymeter`: `sp16appLength` = `0,5,7,...`, `sp16appRate` mixed, `sp16appReset` = 3; golden step-time table for the first 8 bars at 120 BPM.
11. `prob-table`: word 25 for all values 0..45 and 46, -0x8000; check A:B decode (v=10 -> 1:2, 11 -> 2:2, 12 -> 1:3, 44 -> 8:8) and fire sequence for 3 passes.
12. `step-words`: set/clear lock on ids 4, 0xA, 0xB, 0xC, 0x16 and the FX lane words; check preserved bits 30..31 and id byte; ext steps layout (track-major).
13. `euclid`: E(3,8) = steps 0,3,6; E(5,16) with rotate; every named rhythm mask; accent/ghost counts; roll determinism by seed; written steps equal generator output; `sp16appEuclid/Gen/Seed` pack/unpack round trip, including 22/26-bit masks.
14. `follow`: rule pack/unpack for every act, count 64, chance 1..100, target 63; `sp16xFollowTracks` 64 bytes LE; simulator tests of NEXT/PREV/FIRST/LAST/RANDOM/OTHER/GOTO/STOP over a used-slot mask incl. wrap and chain.
15. `master-key`: all 24 Camelot codes <-> pitch class table; window placement for keyShift -24..24 and rootNote 0..108; paired scale swap; keyFollow default rule.
16. `fx-store`: each of the 20 effects: write defaults then read back through the model, assert `params` = 6 pairs, norm float32 rounding, `sp16Params` length for ChannelEq (4) and ParamEq (6), treeKey strings, FX3 node position after `InsertFx1`; enum strings for EQ/MMF/LoFi/Compressor/Ducker.
17. `bus-fx`: bank type in stock node; non-bank type -> parent `Off` + `Sp16BusFx`; BOTH flag; mode switching.
18. `outputs`: mode switch conversions; invalid values per mode rejected.
19. `mutes`: `sp16appMutes` with and without bit 16; scene bools.
20. `chop-kit`: synthetic 8 s noise burst track -> 16 slices -> 16 WAV + `.dat` (sampleNum exact, bar 0, bpm) -> tracks 0..15 assigned; second variant `grids` chain with n+1 boundaries.
Container level
21. `tpkg-write`: prj stored, samples deflate 1, dat deflate 5, optional `.prj.sp16x` stored; ASCII names; our strict reader accepts; byte-level member list.
22. `tpkg-open-sim`: extract all members to a temp dir; first `.prj` found; sidecar name = prj name + `.sp16x`.
23. `stick-folder`: `Projects/TestProj.prj`, `Samples/demo-kit/Kick_01.wav(+.dat)`, urls `$Ext0/%Smp/demo-kit/Kick_01.wav`; every url resolves inside the produced tree; no `.`-prefixed temp files.
Cross-checks
24. `consistency`: stock-clean export (all extras stripped) equals a stock-schema-only project that our current reader and verifier accept unchanged.

---------------------------------------------------------------------------------------------------

## 9. Open questions only a hardware test can answer

Q1. Fingerprint parity: save a small project in EMBER16 on the unit with one extra, copy `.prj` + `.prj.sp16x` off, and compare against our generator byte for byte (hex string case, hash input order, var bytes). Also verify "restore" by hand-dropping the extras (open and save in stock) and reopening in EMBER16.
Q2. Does the unit's stock 1.60 open a `.prj` written by our codec with inline extras and a 4-bar-only view of a 16-bar pattern, `Sp16xSceneData16` nodes, `InsertFx2` and `sp16Params`, and play bank A? (EMBER16's notes say yes from the emulator; not ours.)
Q3. What exactly does stock 1.60 do with step word 25 holding a probability value, and with trigger flags other than 0xF? Does it keep them on its own re-save?
Q4. Physical jack order for `AssignTo3`..`AssignTo8` and `AssignTo12/34/56/78`, and the M+6ch vs 8ch master behaviour (EMBER16 marks it UNVERIFIED, `E:OutputPage.h:12`).
Q5. Does stock accept a `.tpkg` with an extra `.prj.sp16x` member (EMBER16 marks UNVERIFIED)? Does a stock-saved package ever hold such a member?
Q6. EMBER16 opening our `.tpkg`: do members from our zip writer (no extra field, fixed DOS time) unpack under JUCE's reader with every `.dat`, and does the project open with all sample urls resolved from `System/.tmp`?
Q7. Duplicate sample names in a package: EMBER16 writes `name(1).wav`; what does stock do and what name does it expect inside the project? Avoid by unique names until known.
Q8. Folder name for imported package samples: `Samples/Imported/<project>` (manual) or `[Imported]/<...>` (our `.scn` capture, EMBER16 FILES ordering). Which does the unit create on SAVE of an opened package?
Q9. `projectFilePath`: stock rewrites it on save; EMBER16 never touches it. Does anything on the unit require it to match the real location? Keep the template value until tested.
Q10. Real memory and CPU limits with FX3 plus the heavy new effects across 16 tracks; ON-DEMAND scene loading and the 256 MB default sample budget (`E:SceneLoader.h:61`) with many samples; maximum samples per project the unit can hold.
Q11. 24-bit and non-44.1k WAV on stock (our own earlier tests said they fail); EMBER16 itself plays them. Decide to restrict P1 to 44.1k/16-bit stereo.
Q12. Scene BPM range accepted by stock's UI/engine (EMBER16 engine clamps 20..300; our edit allows 40..300; the arranger section range is 60..220).
Q13. Mute memory default and where EMBER16 reads it on first start from a fresh stick (settings file absent): confirm default PATTERN so `sp16appMutes` is honoured.
Q14. Does EMBER16 accept a project whose `Steps` blob was written by us with different zlib level or header than stock (stock: level 6 header `78 9c` for steps; `78 01` for the container)? Reader inflates any zlib; confirm no size check beyond the decoded length.

---------------------------------------------------------------------------------------------------

## 10. Risks

1. JUCE var typing and encoding mistakes read as defaults without an error. Mitigate with the golden var vectors (fixture 2) and one real EMBER16-saved project as a read-only oracle.
2. Partial inline extras + sidecar = sidecar ignored (`E:Resave.h:252`). Enforce all-or-nothing in the writer.
3. Fingerprint is an undocumented private hash tied to EMBER16's schema table; any EMBER16 update that changes the table (new known props) silently turns our sidecars into "not this project". Treat the sidecar as best-effort recovery, never as the primary store.
4. Stock 1.60 behaviour with extras is known only from EMBER16's emulator notes. A unit running stock may reject or mis-load a file we write; ship a "stock-clean" export option and label EMBER16 export as such.
5. A stock re-save deletes all inline extras; users must keep the `.sp16x` (P2) or re-export.
6. AGPL: EMBER16 is AGPL-3.0. We implement from a written description of a data format and behaviour (this document). Do not copy code, tables of constants in bulk, or comments into our repo. Constants that are data format facts (word layout, enum strings, scale ids, rhythm masks) are re-derived from this spec and fixtures. Get a licence decision before shipping if any code is ported rather than re-implemented.
7. Bank contiguity, `Length` = 64 coupling and `InsertFx` index limits are silent failures (extras present but invisible). Validators in the writer must assert them before export.
8. Stock FX and positional storage subtleties: unnamed positional slots count toward index, stored values are float32-rounded norms, enum strings must match exactly (including EMBER16's own "FilterTypeOff" fallback and `MajotrBlues` spelling). One typo falls back to a default.
9. Preview drift: preview is approximate; users may trust it. Show an "APPROXIMATE" label and keep the exact-file claim limited to what fixtures and hardware tests confirm.
10. Sample limits: stock 1.60 may behave differently from EMBER16 at > 32 s, 24-bit, odd rates; restrict writers to 44.1k/16-bit stereo, <= 32 s until Q10/Q11 close.
11. Memory in the browser: eager inflate of whole `.tpkg` (known cost in our reader); 16 bars x 16 tracks with extension steps plus long samples will exceed phone budgets. Lazy member access needed in P1 for load.
12. Output assumptions: our current routing allowlist reflects test-unit findings; widening to the stock set (3-8) before Q4 is answered could produce silent routing.
13. Time/clock: the project and package timestamps are not used by EMBER16 logic; but file-name case sorting and FAT name rules affect how the project list orders and shows results.
