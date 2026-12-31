# my-web-v2

Bharath K's portfolio. Vite, React, TypeScript.

- `npm install`, then `npm run dev`
- `npm run build` outputs to `dist/`
- All text and links are in `src/data/profile.ts`

## The portrait

`src/memoji` plays frames that `tools/build_memoji.py` makes from the pictures and
videos in `Desktop/memoji-3d`. To add a missing video, save it there as
`annoyed.mp4`, `angry.mp4` or `calm.mp4` and run:

    pip install opencv-python numpy scipy pillow
    python tools/build_memoji.py

Until then those three moods are morphed from `annoyed.png` and `angry.png`.
