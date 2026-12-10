---
id: I-KP5R3-3
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-2]
labels: [feature]
title: "FS-KP5R3 slice 3: the client-side thumbnail maker (480x300 WebP, PNG fallback, under the cap)"
---
Implements FS-KP5R3 §Requirements (R49, R50), §Decisions (G6, G21)

## What to Build

A pure-ish function the plan drawing saves call. No UI, no server.

`client/src/drawing/thumbnail.ts`: `makeThumbnail(drawing): Promise<{ base64: string; type:
"image/webp" | "image/png"; bytes: number }>`.

- Renders the shapes with `canvas/paint` onto an offscreen 480×300 canvas, fitted to the shapes'
  bounds with padding, on the **light** paper with light ink (G21), so every viewer gets the
  same preview.
- Encodes `image/webp`, stepping the quality down (e.g. 0.8 → 0.4) until it is ≤ 30 KB if it can,
  and never above 100 KiB. If the browser returns a non-WebP blob (it can't encode WebP), it
  encodes PNG instead (G6). If even the lowest setting exceeds 100 KiB, it renders at half size
  and retries once, then fails with a typed error the caller shows as "Couldn't save".
- An empty drawing gives a blank paper thumbnail.
- Exports the constants `THUMB_WIDTH = 480`, `THUMB_HEIGHT = 300`, `THUMB_TARGET_BYTES = 30_000`,
  `THUMB_MAX_BYTES = 102_400`.

## Acceptance Criteria

- [ ] Tests (canvas stubbed in jsdom) cover: fitting (a far-off shape lands inside the frame),
      the light palette whatever the current theme, the quality step-down, the PNG fallback when
      `toBlob` answers PNG, the 100 KiB ceiling, and an empty drawing.
- [ ] The result's leading bytes match the WebP (`RIFF....WEBP`) or PNG signature (R42).
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-2 (canvas paint and the fire tokens)

## Expected files

- `client/src/drawing/thumbnail.ts` + `thumbnail.test.ts` (new)

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R49–R50; §Decisions G6, G21; §User Stories 27–28; §Edge States "Browser
can't encode WebP".
