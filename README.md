# my-web-v2

Bharath K's portfolio. Vite, React, TypeScript.

- `npm install`, then `npm run dev`
- `npm run build` outputs to `dist/`
- All text and links are in `src/data/profile.ts`

## The portrait

`src/memoji` plays frames that `tools/build_memoji.py` makes from the pictures and
videos in `Desktop/memoji-3d`. To change a reaction, replace its video there and run:

    pip install opencv-python numpy scipy pillow
    python tools/build_memoji.py

`CUTS` at the top of the script says which part of each video is used.
