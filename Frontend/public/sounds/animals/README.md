# Animal filter sounds

Place the production sound files in this directory using these names:

`pig.wav`, `rabbit.wav`, `cat.wav`, `lion.wav`, `duck.wav`, `chicken.wav`,
`chick.wav`, `dog.wav`, `frog.wav`, `cow.wav`, `elephant.wav`, `sheep.wav`,
`horse.wav`, and `monkey.wav`.

The video-call filter falls back to a short Web Audio animal-call synthesis
when a file is missing, so no spoken human voice is used and a missing asset
does not break the call.
After adding a reviewed file, set `soundAssetReady: true` for that animal in
`components/video-call/animalFilterConfig.ts`.
