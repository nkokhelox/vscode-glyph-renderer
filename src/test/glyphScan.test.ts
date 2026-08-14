'use strict';
import * as assert from 'assert';
import { scanGlyphs, isValidPathData, DEFAULT_UNITS_PER_EM, MAX_SCAN_LENGTH } from '../glyphScan';

const FONT = `<svg><defs><font id="f" horiz-adv-x="1024">
<font-face units-per-em="1024" ascent="960" descent="-64" />
<glyph unicode="a" glyph-name="a" d="M0 0h10v10z" />
<glyph unicode="b" glyph-name="b" d="M1 1h20v20z" horiz-adv-x="512" />
</font></defs></svg>`;

suite('isValidPathData', () => {
    test('rejects empty, whitespace, null, undefined', () => {
        assert.strictEqual(isValidPathData(''), false);
        assert.strictEqual(isValidPathData('   '), false);
        assert.strictEqual(isValidPathData(null), false);
        assert.strictEqual(isValidPathData(undefined), false);
    });

    test('rejects garbage text', () => {
        assert.strictEqual(isValidPathData('hello world'), false);
        assert.strictEqual(isValidPathData('me'), false);
        assert.strictEqual(isValidPathData('M'), false);
        assert.strictEqual(isValidPathData('L10 10'), false); // must start with moveto
        assert.strictEqual(isValidPathData('M0 0 P5 5'), false); // illegal command letter
    });

    test('accepts valid path data', () => {
        assert.strictEqual(isValidPathData('M0 0h10v10z'), true);
        assert.strictEqual(isValidPathData('m 1,2 l 3,4 Z'), true);
        assert.strictEqual(isValidPathData('  M896 704v128h-896z  '), true);
        assert.strictEqual(isValidPathData('M 50 760 C 232.4 654.34 257.4 58.96 51.43 -69.29'), true);
    });

    test('accepts scientific notation numbers', () => {
        assert.strictEqual(isValidPathData('M1e-5 2E+3 L3.5e2,4'), true);
    });
});

suite('scanGlyphs', () => {
    test('finds glyphs with correct offsets and attributes', () => {
        const matches = scanGlyphs(FONT, 100);
        assert.strictEqual(matches.length, 2);
        assert.strictEqual(FONT.startsWith('<glyph', matches[0].offset), true);
        assert.strictEqual(FONT.startsWith('<glyph', matches[1].offset), true);
        assert.strictEqual(matches[0].d, 'M0 0h10v10z');
        assert.strictEqual(matches[0].glyphName, 'a');
        assert.strictEqual(matches[0].unicode, 'a');
        assert.strictEqual(matches[0].unitsPerEm, 1024);
        assert.strictEqual(matches[0].horizAdvX, 1024); // falls back to font horiz-adv-x
        assert.strictEqual(matches[1].horizAdvX, 512);  // glyph attribute wins
        assert.strictEqual(matches[0].ascent, 960);
        assert.strictEqual(matches[0].descent, -64);
    });

    test('ascent defaults to unitsPerEm and descent to 0', () => {
        const matches = scanGlyphs(`<glyph d="M0 0h1z"/>`, 100);
        assert.strictEqual(matches[0].ascent, DEFAULT_UNITS_PER_EM);
        assert.strictEqual(matches[0].descent, 0);
        const scoped = scanGlyphs(`<font-face units-per-em="900"/><glyph d="M0 0h1z"/>`, 100);
        assert.strictEqual(scoped[0].ascent, 900);
        assert.strictEqual(scoped[0].descent, 0);
    });

    test('two glyphs on one line get distinct offsets', () => {
        const text = `<glyph d="M0 0h1z"/> <glyph d="M1 1h2z"/>`;
        const matches = scanGlyphs(text, 100);
        assert.strictEqual(matches.length, 2);
        assert.strictEqual(matches[0].offset, 0);
        assert.strictEqual(matches[1].offset, text.indexOf('<glyph', 1));
    });

    test('parses single quotes and any attribute order', () => {
        const matches = scanGlyphs(`<glyph horiz-adv-x='512' d='M0 0h1z' glyph-name='x'/>`, 100);
        assert.strictEqual(matches.length, 1);
        assert.strictEqual(matches[0].d, 'M0 0h1z');
        assert.strictEqual(matches[0].glyphName, 'x');
        assert.strictEqual(matches[0].horizAdvX, 512);
    });

    test('defaults units-per-em to 1024 when absent', () => {
        const matches = scanGlyphs(`<glyph d="M0 0h1z"/>`, 100);
        assert.strictEqual(matches[0].unitsPerEm, DEFAULT_UNITS_PER_EM);
        assert.strictEqual(matches[0].horizAdvX, DEFAULT_UNITS_PER_EM);
    });

    test('second font resets context', () => {
        const text = `<font horiz-adv-x="900"><font-face units-per-em="900"/><glyph d="M0 0h1z"/></font>
<font><glyph d="M1 1h1z"/></font>`;
        const matches = scanGlyphs(text, 100);
        assert.strictEqual(matches[0].unitsPerEm, 900);
        assert.strictEqual(matches[0].horizAdvX, 900);
        assert.strictEqual(matches[1].unitsPerEm, DEFAULT_UNITS_PER_EM);
        assert.strictEqual(matches[1].horizAdvX, DEFAULT_UNITS_PER_EM);
    });

    test('returns empty-d glyphs (callers filter with isValidPathData)', () => {
        const matches = scanGlyphs(`<glyph unicode="&#x20;" d=""/>`, 100);
        assert.strictEqual(matches.length, 1);
        assert.strictEqual(matches[0].d, '');
        assert.strictEqual(isValidPathData(matches[0].d), false);
    });

    test('finds glyphs embedded in a plain-text host', () => {
        const text = `Some prose here <glyph glyph-name='inline' d='M0 0h1z'/> more prose.`;
        const matches = scanGlyphs(text, 100);
        assert.strictEqual(matches.length, 1);
        assert.strictEqual(matches[0].offset, text.indexOf('<glyph'));
    });

    test('handles truncated tag at EOF without throwing', () => {
        const matches = scanGlyphs(`<glyph d="M0 0h1z"/><glyph d="M1 1`, 100);
        assert.strictEqual(matches.length, 1);
    });

    test('handles > inside quoted attribute values', () => {
        const matches = scanGlyphs(`<glyph glyph-name="a>b" d="M0 0h1z"/>`, 100);
        assert.strictEqual(matches.length, 1);
        assert.strictEqual(matches[0].glyphName, 'a>b');
        assert.strictEqual(matches[0].d, 'M0 0h1z');
    });

    test('skips commented-out glyphs', () => {
        const text = `<glyph d="M0 0h1z"/><!-- <glyph d="M1 1h1z"/> --><glyph d="M2 2h1z"/>`;
        const matches = scanGlyphs(text, 100);
        assert.strictEqual(matches.length, 2);
        assert.strictEqual(matches[0].d, 'M0 0h1z');
        assert.strictEqual(matches[1].d, 'M2 2h1z');
    });

    test('honors the max glyph cap', () => {
        const text = Array.from({ length: 10 }, (_, i) => `<glyph d="M${i} 0h1z"/>`).join('\n');
        assert.strictEqual(scanGlyphs(text, 3).length, 3);
    });

    test('fast path when no <glyph substring', () => {
        assert.deepStrictEqual(scanGlyphs('<svg><font><font-face/></font></svg>', 100), []);
    });

    test('skips oversized inputs', () => {
        const text = `<glyph d="M0 0h1z"/>` + ' '.repeat(MAX_SCAN_LENGTH);
        assert.deepStrictEqual(scanGlyphs(text, 100), []);
    });

    test('does not match lookalike tags', () => {
        assert.deepStrictEqual(scanGlyphs(`<glyphs d="M0 0h1z"></glyphs> <glyph-set/>`, 100), []);
        const matches = scanGlyphs(`<fontina/><glyph d="M0 0h1z"/>`, 100);
        assert.strictEqual(matches.length, 1);
        assert.strictEqual(matches[0].unitsPerEm, DEFAULT_UNITS_PER_EM);
    });
});
