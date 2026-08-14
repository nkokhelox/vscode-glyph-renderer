# Glyph Renderer

[![Node.js CI](https://github.com/nkokhelox/vscode-glyph-renderer/actions/workflows/node.js.yml/badge.svg?branch=main)](https://github.com/nkokhelox/vscode-glyph-renderer/actions/workflows/node.js.yml)

Glyph Renderer draws every valid SVG font glyph as an inline icon in the text editor, placed immediately
before its `<glyph>` element — in **any file type** that contains one. No command needed: open a file with
glyph markup and the icons appear.

## Requirements
- Detection is content-based, not file-type-based: any document containing `<glyph … d="…"/>` markup gets
  icons — `.svg` fonts, `.xml`, `.html`, plain text, source files.
- Only **valid** glyphs render: the `d` attribute must be well-formed SVG path data. Empty (`d=""`) or
  garbage paths are silently skipped.
- The icon always equals the line's font size (1em) and sits one text space ahead of `<glyph` — it tracks
  `editor.fontSize` automatically, with no size setting to tune.
- Icons are theme-aware (`#424242` light / `#C5C5C5` dark), and a glyph's own paintable `fill` wins where
  fill applies.

## Extension Settings
This extension contributes the following settings:
- `glyph-renderer.enabled`: `boolean`
  - `true:` **(default)** render glyph icons inline.
  - `false:` render nothing (also flipped by the **Toggle Inline Glyph Rendering** command).
- `glyph-renderer.iconRenderMode`: `enum[mixed, fill, stroke, both]`
  - `mixed:` **(default)** render the glyph fill and switch to glyph stroke only if the glyph has `fill=none`.
  - `fill:` render the glyph fill only.
  - `stroke:` render the glyph stroke only (outline).
  - `both:` render both the glyph fill and stroke.
- `glyph-renderer.strokeWidth`: `integer`
  - The stroke width (in glyph units) used by the stroke render modes.
- `glyph-renderer.maxGlyphsPerFile`: `integer`
  - **(default 1000)** stop rendering after this many glyphs in one file — each distinct glyph costs one
    editor decoration type, so very large icon fonts truncate at this cap.

## Features
- Icons render live while you type (debounced ~300 ms); breaking a tag removes its icon, undo restores it.
- Multiple glyphs on one line each get their own icon at the exact tag position, including mid-line glyphs.
- Glyphs inside `<!-- XML comments -->` are skipped.
- `units-per-em` is read from the nearest preceding `<font-face>` (default 1024, the icomoon convention);
  `horiz-adv-x` resolves glyph attribute → font attribute → units-per-em.
- Try it: open [`sample/glyph-font.svg`](sample/glyph-font.svg) or
  [`sample/glyphs-in-host.txt`](sample/glyphs-in-host.txt).

## Known Issues
- Glyph markup inside string literals, CDATA, or Markdown code fences renders icons too — by design
  ("any file type"); only XML comments are excluded.
- Files larger than 2 MB are not scanned; files with more glyphs than `maxGlyphsPerFile` truncate at the cap.
- At very tight `editor.lineHeight` settings a 1em icon may clip vertically by a pixel.

## Release Notes
- For detailed changes see the [CHANGELOG.md](CHANGELOG.md)

--------------------------------------

## Credits
- Grown out of [SVG Font Previewer](https://github.com/nkokhelox/svg-font-viewer) issue #26.
- [icomoon.io](https://icomoon.io/) for the sample glyph artwork.
