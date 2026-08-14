'use strict';

export type RenderMode = 'mixed' | 'fill' | 'stroke' | 'both';

export interface GlyphSvgOptions {
    renderMode: RenderMode;
    strokeWidth: number;   // configured, in glyph units
    themeColor: string;    // '#424242' light / '#C5C5C5' dark
    iconPixels?: number;   // intrinsic size, default 32
    ascent?: number;       // font ascent in glyph units, default unitsPerEm
    descent?: number;      // font descent in glyph units (typically negative), default 0
}

// The configured stroke width is in glyph units; rendered at 1em it becomes a
// sub-pixel hairline, so keep it at least unitsPerEm/8 for a ~1px stroke.
function effectiveStrokeWidth(strokeWidth: number, unitsPerEm: number): number {
    return Math.max(strokeWidth, Math.round(unitsPerEm / 8));
}

export interface PathBounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

const PATH_TOKEN_RE = /([MmZzLlHhVvCcSsQqTtAa])|(-?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?)/g;

// Conservative bounding box of SVG path data: curve control points are
// included verbatim (a Bezier never leaves its control hull), and arcs pad
// both endpoints by rx+ry. Never smaller than the true ink box.
export function pathBounds(d: string): PathBounds | undefined {
    const tokens: Array<string | number> = [];
    PATH_TOKEN_RE.lastIndex = 0;
    let tokenMatch;
    while ((tokenMatch = PATH_TOKEN_RE.exec(d)) !== null) {
        tokens.push(tokenMatch[1] !== undefined ? tokenMatch[1] : Number(tokenMatch[2]));
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let x = 0, y = 0;           // current point
    let startX = 0, startY = 0; // subpath start (for Z)
    let ctrlX = 0, ctrlY = 0;   // last control point (for S/T reflection)
    let seen = false;

    const include = (px: number, py: number) => {
        if (!Number.isFinite(px) || !Number.isFinite(py)) {
            return;
        }
        if (px < minX) { minX = px; }
        if (px > maxX) { maxX = px; }
        if (py < minY) { minY = py; }
        if (py > maxY) { maxY = py; }
        seen = true;
    };

    let index = 0;
    const next = () => {
        const token = tokens[index];
        if (typeof token !== 'number') {
            return NaN; // command ran out of arguments; NaN points are ignored
        }
        index++;
        return token;
    };
    const numbersAhead = () => index < tokens.length && typeof tokens[index] === 'number';

    let command = '';
    while (index < tokens.length) {
        if (typeof tokens[index] === 'string') {
            command = tokens[index++] as string;
        } else if (command === 'M') {
            command = 'L'; // implicit repeats of moveto are linetos
        } else if (command === 'm') {
            command = 'l';
        } else if (!command) {
            return undefined; // numbers before any command: not path data
        }
        const relative = command === command.toLowerCase();
        const baseX = relative ? x : 0;
        const baseY = relative ? y : 0;

        switch (command.toUpperCase()) {
            case 'M': {
                if (!numbersAhead()) { return seen ? { minX, minY, maxX, maxY } : undefined; }
                x = baseX + next(); y = baseY + next();
                startX = x; startY = y;
                include(x, y);
                break;
            }
            case 'L': {
                if (!numbersAhead()) { return seen ? { minX, minY, maxX, maxY } : undefined; }
                x = baseX + next(); y = baseY + next();
                include(x, y);
                break;
            }
            case 'H': x = baseX + next(); include(x, y); break;
            case 'V': y = baseY + next(); include(x, y); break;
            case 'C': {
                const x1 = baseX + next(), y1 = baseY + next();
                ctrlX = baseX + next(); ctrlY = baseY + next();
                x = baseX + next(); y = baseY + next();
                include(x1, y1); include(ctrlX, ctrlY); include(x, y);
                break;
            }
            case 'S': {
                include(2 * x - ctrlX, 2 * y - ctrlY); // reflected first control
                ctrlX = baseX + next(); ctrlY = baseY + next();
                x = baseX + next(); y = baseY + next();
                include(ctrlX, ctrlY); include(x, y);
                break;
            }
            case 'Q': {
                ctrlX = baseX + next(); ctrlY = baseY + next();
                x = baseX + next(); y = baseY + next();
                include(ctrlX, ctrlY); include(x, y);
                break;
            }
            case 'T': {
                ctrlX = 2 * x - ctrlX; ctrlY = 2 * y - ctrlY; // reflected control
                include(ctrlX, ctrlY);
                x = baseX + next(); y = baseY + next();
                include(x, y);
                break;
            }
            case 'A': {
                const rx = Math.abs(next()), ry = Math.abs(next());
                next(); next(); next(); // rotation, large-arc, sweep
                const pad = rx + ry;
                include(x - pad, y - pad); include(x + pad, y + pad);
                x = baseX + next(); y = baseY + next();
                include(x - pad, y - pad); include(x + pad, y + pad);
                break;
            }
            case 'Z': x = startX; y = startY; break;
            default: return seen ? { minX, minY, maxX, maxY } : undefined;
        }
        if (command.toUpperCase() !== 'C' && command.toUpperCase() !== 'S' &&
            command.toUpperCase() !== 'Q' && command.toUpperCase() !== 'T') {
            ctrlX = x; ctrlY = y; // reflection resets after non-curve commands
        }
    }

    return seen ? { minX, minY, maxX, maxY } : undefined;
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

    // The glyph box spans font coordinates descent..ascent (descenders dip
    // below y=0); flipping around the ascent maps it onto 0..(ascent-descent)
    // so nothing clips at the bottom of the icon.
    const ascent = opts.ascent ?? unitsPerEm;
    const descent = opts.descent ?? 0;

    // Artwork may overflow the advance box (wide glyphs, negative bearings);
    // grow the viewBox to the union so the drawing scales down to fit instead
    // of clipping. Never shrink below the font box, which keeps glyphs of the
    // same font at a consistent relative scale.
    const bounds = pathBounds(d);
    const x0 = Math.min(0, bounds ? bounds.minX : 0);
    const x1 = Math.max(horizAdvX, bounds ? bounds.maxX : horizAdvX);
    const y0 = Math.min(descent, bounds ? bounds.minY : descent);
    const y1 = Math.max(ascent, bounds ? bounds.maxY : ascent);

    // Edge-to-edge viewBox: the glyph box exactly, with an inset only when the
    // path is stroked (half the stroke falls outside the path and would clip).
    const inset = stroked ? strokeWidth : 0;
    const viewBox = `${x0 - inset} ${(ascent - y1) - inset} ${(x1 - x0) + 2 * inset} ${(y1 - y0) + 2 * inset}`;

    // Explicit intrinsic size: without width/height the svg image renders at
    // its natural size and overflows the line instead of scaling to 1em.
    const iconPixels = opts.iconPixels ?? 32;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${iconPixels}" height="${iconPixels}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">` +
        `<path transform="translate(0,${ascent}) scale(1,-1)" ${paintAttributes} d="${d.replace(/"/g, '&quot;')}"/>` +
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
