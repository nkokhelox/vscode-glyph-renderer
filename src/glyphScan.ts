'use strict';

export interface GlyphMatch {
    offset: number;            // index of '<' of the <glyph tag in the scanned text
    d: string;
    fill: string | null;
    glyphName: string | null;
    unicode: string | null;
    horizAdvX: number;         // resolved: glyph attr -> font horiz-adv-x -> unitsPerEm
    unitsPerEm: number;        // resolved: nearest preceding <font-face units-per-em> -> 1024
    ascent: number;            // from <font-face>, default unitsPerEm
    descent: number;           // from <font-face> (typically negative), default 0
}

export const DEFAULT_UNITS_PER_EM = 1024;
export const MAX_SCAN_LENGTH = 2 * 1024 * 1024;

// Path data must start with a moveto; later letters must be legal path commands;
// digits, separators, and e/E exponents are the only other legal characters.
const PATH_DATA_RE = /^[Mm][0-9eE.,+\-\s]*(?:[MmLlHhVvCcSsQqTtAaZz][0-9eE.,+\-\s]*)*$/;

export function isValidPathData(d: string | null | undefined): d is string {
    if (!d) {
        return false;
    }
    const trimmed = d.trim();
    return trimmed.length > 0 && /[0-9]/.test(trimmed) && PATH_DATA_RE.test(trimmed);
}

const TAG_START_RE = /<(font-face|font|glyph)(?=[\s/>])/g;
const ATTRIBUTE_RE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const COMMENT_RE = /<!--[\s\S]*?-->/g;

function parseAttributes(tagBody: string): Record<string, string> {
    const attributes: Record<string, string> = {};
    ATTRIBUTE_RE.lastIndex = 0;
    let match;
    while ((match = ATTRIBUTE_RE.exec(tagBody)) !== null) {
        attributes[match[1]] = match[2] !== undefined ? match[2] : match[3];
    }
    return attributes;
}

// Walk forward from `start` to the closing '>' of a tag, honouring quoted
// attribute values (a '>' inside quotes does not end the tag). Returns the
// index of the '>' or -1 when the tag is truncated (e.g. mid-edit).
function findTagEnd(text: string, start: number): number {
    let quote: string | null = null;
    for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (quote) {
            if (ch === quote) {
                quote = null;
            }
        } else if (ch === '"' || ch === "'") {
            quote = ch;
        } else if (ch === '>') {
            return i;
        }
    }
    return -1;
}

function positiveNumber(value: string | undefined): number | undefined {
    if (value === undefined) {
        return undefined;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function finiteNumber(value: string | undefined): number | undefined {
    if (value === undefined) {
        return undefined;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}

export function scanGlyphs(text: string, maxGlyphs: number): GlyphMatch[] {
    if (text.length > MAX_SCAN_LENGTH || !text.includes('<glyph')) {
        return [];
    }

    const commentRanges: Array<[number, number]> = [];
    COMMENT_RE.lastIndex = 0;
    let commentMatch;
    while ((commentMatch = COMMENT_RE.exec(text)) !== null) {
        commentRanges.push([commentMatch.index, commentMatch.index + commentMatch[0].length]);
    }
    const inComment = (index: number) =>
        commentRanges.some(([from, to]) => index >= from && index < to);

    const matches: GlyphMatch[] = [];
    let unitsPerEm = DEFAULT_UNITS_PER_EM;
    let ascent: number | undefined;
    let descent: number | undefined;
    let fontHorizAdvX: number | undefined;

    TAG_START_RE.lastIndex = 0;
    let tagMatch;
    while (matches.length < maxGlyphs && (tagMatch = TAG_START_RE.exec(text)) !== null) {
        if (inComment(tagMatch.index)) {
            continue;
        }
        const bodyStart = tagMatch.index + tagMatch[0].length;
        const tagEnd = findTagEnd(text, bodyStart);
        if (tagEnd < 0) {
            break;
        }
        const attributes = parseAttributes(text.slice(bodyStart, tagEnd));

        switch (tagMatch[1]) {
            case 'font':
                fontHorizAdvX = positiveNumber(attributes['horiz-adv-x']);
                unitsPerEm = DEFAULT_UNITS_PER_EM;
                ascent = undefined;
                descent = undefined;
                break;
            case 'font-face':
                unitsPerEm = positiveNumber(attributes['units-per-em']) ?? DEFAULT_UNITS_PER_EM;
                ascent = finiteNumber(attributes['ascent']);
                descent = finiteNumber(attributes['descent']);
                break;
            case 'glyph':
                matches.push({
                    offset: tagMatch.index,
                    d: attributes['d'] ?? '',
                    fill: attributes['fill'] ?? null,
                    glyphName: attributes['glyph-name'] ?? null,
                    unicode: attributes['unicode'] ?? null,
                    horizAdvX: positiveNumber(attributes['horiz-adv-x']) ?? fontHorizAdvX ?? unitsPerEm,
                    unitsPerEm: unitsPerEm,
                    ascent: ascent ?? unitsPerEm,
                    descent: descent ?? 0,
                });
                break;
        }
        TAG_START_RE.lastIndex = tagEnd + 1;
    }

    return matches;
}
