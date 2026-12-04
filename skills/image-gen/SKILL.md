---
name: image-gen
description: Generate or edit raster images with Azure OpenAI gpt-image (text-to-image, or reference-image edits for a consistent style). Use for concept art, pitch images, key art, UI mockups, game background plates, icon sheets or textures, single or as a batch from a JSON job file.
---

# Image generation (Azure gpt-image)

One dependency-free Node script: `scripts/gen-image.mjs` (path relative to this skill). It calls the Azure OpenAI v1 image API:

- No `--ref`: `POST {base}/images/generations` with a JSON body.
- With `--ref`: `POST {base}/images/edits` as multipart, reference images as `image[]`. Use this whenever the result must match an existing look.

## Credentials

The script looks, in order, at: `--env FILE`, `$AZURE_IMAGE_ENV`, the three `AZURE_IMAGE_*` variables in the environment, `~/.config/azure-images/azure.env`, `~/.config/soapbox-images/azure.env` (exists today, deployment `gpt-image-2`). Format:

```
AZURE_IMAGE_BASE=https://<resource>.openai.azure.com/openai/v1
AZURE_IMAGE_DEPLOYMENT=gpt-image-2
AZURE_IMAGE_API_KEY=...
```

Never print, cat or echo the key or the file. To check it, print names only: `sed 's/=.*/=<redacted>/' <file>`. If no file exists, ask the user to create one with mode 600 in their own terminal; don't take the key in chat.

## Single image

```bash
G=~/.pi/agent/skills/image-gen/scripts/gen-image.mjs
node $G --prompt "..." --size wide --out art/key.png
node $G --prompt-file prompt.txt --ref style.png --ref layout.jpg --size tall --out out/ui.png
node $G --prompt "..." --background transparent --out icon.png   # cut-out sprite
```

Options: `--size wide|tall|square|auto|WxH` (1536x1024, 1024x1536, 1024x1024), `--quality low|medium|high` (default high), `--background transparent|opaque|auto`, `--format png|jpeg|webp`, `--n N` (adds -1, -2 suffixes), `--force` to overwrite (outputs that exist are skipped otherwise), `--dry-run` to see the final prompt and target without calling the API.

## Batch

```json
{
  "defaults": {
    "outDir": "docs/pitch-assets",
    "size": "wide",
    "quality": "high",
    "refs": ["docs/vision/style.jpg"],
    "style": ["Art style: ...", "Setting: ..."]
  },
  "jobs": [
    { "id": "1-key-art", "prompt": "..." },
    { "id": "2-garage", "prompt": "...", "refs": ["docs/vision/garage.jpg"], "size": "tall", "style": "Setting: indoors ..." }
  ]
}
```

`node $G --jobs jobs.json [--only 1- --only 2-] [--force] [--concurrency 3]`. Paths are relative to the JSON file (or `defaults.baseDir`). Each job's prompt gets the style blocks appended; a job's own `style` replaces the default. Output is `<outDir>/<id>.<format>` unless the job sets `out`. CLI `--size`, `--quality` etc. override every job (handy for a cheap `--quality low` draft pass).

## Workflow

1. Collect references first: the user's screenshots, vision images, earlier generated images whose look was approved. Ask for real photos when the subject must look like a real thing (an event, a venue).
2. Write prompts as a fixed subject part plus shared style blocks (art style, setting, colour), so a batch stays consistent and one block can change for all. Keep job files in the repo (for example `scripts/images.json`) so images can be regenerated.
3. Draft with `--quality low` (about 12 s each), check composition, then render the keepers at `high` (about 60 to 120 s each, three in parallel).
4. Review every image yourself before showing it: shrink with `sips -Z 800 in.png --out /tmp/x.png` (no ImageMagick here) and read it. Reading a file in the same tool batch that creates it fails with ENOENT; read it in the next call. On macOS `/tmp` resolves to `/private/tmp` when a read fails.
5. Keep the previous version before `--force` if the user may want to compare (copy it to `/tmp/<project>/v1/`).
6. For web use, convert big PNGs to JPEG: `sips -s format jpeg -s formatOptions 82 in.png --out out.jpg` (1536x1024 drops from about 3 MB to about 250 KB).

## Prompt lessons

- Name what must not appear: "NO text, NO people, NO vehicle, NO user interface". Background plates for a game need this or the model fills the scene.
- Describe camera and framing plainly (eye level, standing height, where the horizon sits, empty floor area in the lower third for a 3D object).
- With style references, say which reference sets what: "art style from the low-poly reference, track layout from the photos, NOT their photo style".
- No recognisable film, cartoon or game characters, and no real people. Write "original costume" instead.
- UI mockups: give the screen title, button labels and the numbers to show; the model renders short text well, long text poorly.
- Brand logos come out approximate. Treat them as placeholders and say so.
- Content filter refusals return HTTP 400 with the reason; rephrase (for example "stunt" instead of "crash into").

## Licence note

Generated images are placeholders for pitches and prototypes. Say this when they go into anything shared outside the team, and don't present them as final art.
