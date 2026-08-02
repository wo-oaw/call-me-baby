# Animal filter sounds

Place the production sound files in this directory using these names:

`pig.wav`, `rabbit.wav`, `cat.wav`, `lion.wav`, `duck.wav`, `chicken.wav`,
`chick.wav`, `dog.wav`, `frog.wav`, and `cow.wav`.

The video-call filter falls back to a short Web Audio cue and Korean
onomatopoeia when a file is missing, so a missing asset does not break the call.
After adding a reviewed file, set `soundAssetReady: true` for that animal in
`components/video-call/animalFilterConfig.ts`.
