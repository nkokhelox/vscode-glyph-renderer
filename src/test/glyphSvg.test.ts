'use strict';
import * as assert from 'assert';
import { glyphSvg, glyphSvgDataUri, GlyphSvgOptions } from '../glyphSvg';

const BASE: GlyphSvgOptions = { renderMode: 'mixed', strokeWidth: 10, themeColor: '#424242' };

suite('glyphSvg', () => {
    test('flips the y-axis with the font transform', () => {
        const svg = glyphSvg('M0 0h10v10z', null, 1024, 1024, BASE);
        assert.ok(svg.includes('transform="translate(0,1024) scale(1,-1)"'));
    });

    test('covers the descent so nothing clips at the bottom', () => {
        const svg = glyphSvg('M0 0h10v10z', null, 1024, 1024, { ...BASE, ascent: 960, descent: -64 });
        assert.ok(svg.includes('transform="translate(0,960) scale(1,-1)"'));
        assert.ok(svg.includes('viewBox="0 0 1024 1024"')); // ascent - descent
    });

    test('fill-mode viewBox is edge-to-edge (no breathing room)', () => {
        const svg = glyphSvg('M0 0h10v10z', null, 512, 1024, BASE);
        assert.ok(svg.includes('viewBox="0 0 512 1024"'));
    });

    test('stroked output insets the viewBox by the stroke width only', () => {
        const svg = glyphSvg('M0 0h10v10z', 'none', 1024, 1024, BASE);
        const strokeWidth = Math.max(10, Math.round(1024 / 8)); // 128
        assert.ok(svg.includes(`viewBox="-${strokeWidth} -${strokeWidth} ${1024 + 2 * strokeWidth} ${1024 + 2 * strokeWidth}"`));
    });

    test('has an explicit intrinsic size', () => {
        const svg = glyphSvg('M0 0h10v10z', null, 1024, 1024, BASE);
        assert.ok(svg.includes('width="32" height="32"'));
        const custom = glyphSvg('M0 0h10v10z', null, 1024, 1024, { ...BASE, iconPixels: 16 });
        assert.ok(custom.includes('width="16" height="16"'));
    });

    test('mixed mode fills with theme color by default', () => {
        const svg = glyphSvg('M0 0h10v10z', null, 1024, 1024, BASE);
        assert.ok(svg.includes('fill="#424242"'));
        assert.ok(!svg.includes('stroke='));
    });

    test('mixed mode honours the glyph fill', () => {
        const svg = glyphSvg('M0 0h10v10z', '#ff0000', 1024, 1024, BASE);
        assert.ok(svg.includes('fill="#ff0000"'));
    });

    test('mixed mode switches to stroke for fill="none"', () => {
        const svg = glyphSvg('M0 0h10v10z', 'none', 1024, 1024, BASE);
        assert.ok(svg.includes('stroke="#424242"'));
        assert.ok(svg.includes('fill="none"'));
    });

    test('stroke mode always strokes with the theme color', () => {
        const svg = glyphSvg('M0 0h10v10z', '#ff0000', 1024, 1024, { ...BASE, renderMode: 'stroke' });
        assert.ok(svg.includes('stroke="#424242"'));
        assert.ok(svg.includes('fill="none"'));
    });

    test('fill mode falls back to theme color for fill="none"', () => {
        const svg = glyphSvg('M0 0h10v10z', 'none', 1024, 1024, { ...BASE, renderMode: 'fill' });
        assert.ok(svg.includes('fill="#424242"'));
    });

    test('both mode uses the debug palette', () => {
        const svg = glyphSvg('M0 0h10v10z', null, 1024, 1024, { ...BASE, renderMode: 'both' });
        assert.ok(svg.includes('fill="#fc8d8d"'));
        assert.ok(svg.includes('stroke="black"'));
    });

    test('applies the stroke-width floor of unitsPerEm/8', () => {
        const svg = glyphSvg('M0 0h10v10z', null, 1024, 1024, { ...BASE, renderMode: 'stroke', strokeWidth: 1 });
        assert.ok(svg.includes('stroke-width="128"'));
        const wide = glyphSvg('M0 0h10v10z', null, 8, 8, { ...BASE, renderMode: 'stroke', strokeWidth: 50 });
        assert.ok(wide.includes('stroke-width="50"'));
    });

    test('escapes double quotes in path data', () => {
        const svg = glyphSvg('M0 0"h10', null, 1024, 1024, BASE);
        assert.ok(svg.includes('d="M0 0&quot;h10"'));
    });
});

suite('glyphSvgDataUri', () => {
    test('round-trips through base64', () => {
        const uri = glyphSvgDataUri('M0 0h10v10z', null, 1024, 1024, BASE);
        assert.ok(uri.startsWith('data:image/svg+xml;base64,'));
        const decoded = Buffer.from(uri.slice('data:image/svg+xml;base64,'.length), 'base64').toString();
        assert.strictEqual(decoded, glyphSvg('M0 0h10v10z', null, 1024, 1024, BASE));
    });
});
