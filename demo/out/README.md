# Demo video: what's here

| File | What it is |
|---|---|
| `demo_captioned.mp4` | The walkthrough with captions burned in. Upload this one if there's no voice-over. |
| `demo_clean.mp4` | The same video without captions, for adding a voice-over. |
| `captions.srt` | Captions as a separate file (Google Drive and YouTube can show them as subtitles). |
| `voiceover_script.md` | The narration, line by line, with start times and a time limit for each line. |
| `vo_lines.json` | The same lines in a form `add_voice.py` reads. |

## Adding the voice-over with ElevenLabs

1. In ElevenLabs, pick a calm, friendly voice (an Indian English voice suits the script). Speed around 1.0.
2. Generate one clip per line in `voiceover_script.md`, and name them by line number: `01.mp3`, `02.mp3`, ...
   Put them all in one folder, for example `demo/vo/`.
3. Run:

```bash
python3 demo/add_voice.py demo/vo
```

This places each clip at its start time and writes `demo_with_voice.mp4` (captions included).
It warns about any clip longer than its slot; shorten that line's wording or speed it up slightly, then run it again.

To lay the voice over the clean version instead:

```bash
python3 demo/add_voice.py demo/vo demo/out/demo_clean.mp4
```

## Re-making the video

- `node demo/record.cjs` records every scene from the app running on localhost:3000 (real AI calls for the draft and the analyst).
- `python3 demo/assemble.py` edits the recording, slides and narration (`demo/narration.json`) into the files above.
- After recording, run `npx tsx demo/db.mts clean` to remove the award decision the recording creates.
