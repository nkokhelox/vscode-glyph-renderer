'use strict';

export type RenderMode = 'mixed' | 'fill' | 'stroke' | 'both';

export interface GlyphSvgOptions {
    renderMode: RenderMode;
    strokeWidth: number;   // configured, in glyph units
    themeColor: string;    // '#424242' light / '#C5C5C5' dark
    iconPixels?: number;   // intrinsic size, default 32
}

// The configured stroke width is in glyph units; rendered at 1em it becomes a
// sub-pixel hairline, so keep it at least unitsPerEm/8 for a ~1px stroke.
function effectiveStrokeWidth(strokeWidth: number, unitsPerEm: number): number {
    return Math.max(strokeWidth, Math.round(unitsPerEm / 8));
}

export function glyphSvg(
    d: string,
    fill: string | null,
    horizAdvX: number,
    unitsPerEm: number,
    opts: GlyphSvgOptions,
): string {
    const strokeWidth = effectiveStrokeWidth(opts.strokeWidth, unitsPerEm);

    let paintAttributes: string;
    let stroked: boolean;
    switch (opts.renderMode) {
        case 'stroke':
            paintAttributes = `stroke="${opts.themeColor}" stroke-width="${strokeWidth}" fill="none"`;
            stroked = true;
            break;
        case 'fill':
            paintAttributes = `fill="${fill && fill !== 'none' ? fill : opts.themeColor}"`;
            stroked = false;
            break;
        case 'mixed':
            if (fill === 'none') {
                paintAttributes = `stroke="${opts.themeColor}" stroke-width="${strokeWidth}" fill="none"`;
                stroked = true;
            } else {
                paintAttributes = `fill="${fill || opts.themeColor}"`;
                stroked = false;
            }
            break;
        default: // both
            paintAttributes = `fill="#fc8d8d" stroke="black" stroke-width="${strokeWidth}"`;
            stroked = true;
            break;
    }

    // Edge-to-edge viewBox: the glyph box exactly, with an inset only when the
    // path is stroked (half the stroke falls outside the path and would clip).
    const inset = stroked ? strokeWidth : 0;
    const viewBox = `${-inset} ${-inset} ${horizAdvX + 2 * inset} ${unitsPerEm + 2 * inset}`;

    // Explicit intrinsic size: without width/height the svg image renders at
    // its natural size and overflows the line instead of scaling to 1em.
    const iconPixels = opts.iconPixels ?? 32;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${iconPixels}" height="${iconPixels}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">` +
        `<path transform="translate(0,${unitsPerEm}) scale(1,-1)" ${paintAttributes} d="${d.replace(/"/g, '&quot;')}"/>` +
        `</svg>`;
}

export function glyphSvgDataUri(
    d: string,
    fill: string | null,
    horizAdvX: number,
    unitsPerEm: number,
    opts: GlyphSvgOptions,
): string {
    return `data:image/svg+xml;base64,${Buffer.from(glyphSvg(d, fill, horizAdvX, unitsPerEm, opts)).toString('base64')}`;
}
