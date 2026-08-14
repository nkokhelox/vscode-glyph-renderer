'use strict';
import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';

const FIXTURES = path.resolve(__dirname, '../../src/test/fixtures');

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Settings writes land asynchronously (slow on CI runners): poll instead of
// sleeping a fixed interval.
async function waitFor(condition: () => boolean, timeoutMs = 5000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (condition()) {
            return true;
        }
        await sleep(50);
    }
    return condition();
}

async function openFixture(name: string): Promise<vscode.TextEditor> {
    const document = await vscode.workspace.openTextDocument(path.join(FIXTURES, name));
    const editor = await vscode.window.showTextDocument(document);
    await sleep(600); // past the 300ms debounce
    return editor;
}

suite('extension', () => {
    test('activates', async () => {
        const extension = vscode.extensions.getExtension('nkokhelox.vscode-glyph-renderer');
        assert.ok(extension, 'extension not found');
        await extension.activate();
        assert.strictEqual(extension.isActive, true);
    });

    test('registers the toggle command and it executes', async () => {
        const commands = await vscode.commands.getCommands(true);
        assert.ok(commands.includes('extension.toggleGlyphRendering'));
        await vscode.commands.executeCommand('extension.toggleGlyphRendering');
        assert.strictEqual(await waitFor(() =>
            vscode.workspace.getConfiguration('glyph-renderer').get('enabled') === false), true,
            'toggle did not disable rendering');
        await vscode.commands.executeCommand('extension.toggleGlyphRendering');
        assert.strictEqual(await waitFor(() =>
            vscode.workspace.getConfiguration('glyph-renderer').get('enabled') === true), true,
            'toggle did not re-enable rendering');
    });

    test('decorates an SVG font file without throwing', async () => {
        await openFixture('glyph-font.svg');
    });

    test('decorates glyphs embedded in a plain-text file without throwing', async () => {
        await openFixture('glyphs-in-host.txt');
    });

    test('survives malformed markup without throwing', async () => {
        await openFixture('malformed.svg');
    });

    test('hovering the rendered icon anchor returns a preview', async () => {
        const editor = await openFixture('glyph-font.svg');
        const homeLine = editor.document.getText().split('\n').findIndex(line => line.includes('glyph-name="home"'));
        assert.ok(homeLine >= 0);
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
            'vscode.executeHoverProvider', editor.document.uri, new vscode.Position(homeLine, 0));
        assert.ok(hovers && hovers.length > 0, 'no hover returned');
        const content = hovers.flatMap(h => h.contents)
            .map(c => (c as vscode.MarkdownString).value ?? String(c)).join('\n');
        assert.ok(content.includes('data:image/svg+xml;base64,'), 'hover has no glyph image');
        assert.ok(content.includes('**home**'), 'hover missing glyph name');
    });

    test('hovering elsewhere on the glyph tag shows no preview', async () => {
        const editor = await openFixture('glyph-font.svg');
        const homeLine = editor.document.getText().split('\n').findIndex(line => line.includes('glyph-name="home"'));
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
            'vscode.executeHoverProvider', editor.document.uri, new vscode.Position(homeLine, 12));
        const content = (hovers ?? []).flatMap(h => h.contents)
            .map(c => (c as vscode.MarkdownString).value ?? String(c)).join('\n');
        assert.ok(!content.includes('data:image/svg+xml'), 'preview leaked beyond the icon anchor');
    });

    test('hovering outside any glyph tag returns nothing from this provider', async () => {
        const editor = await openFixture('glyphs-in-host.txt');
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
            'vscode.executeHoverProvider', editor.document.uri, new vscode.Position(0, 2));
        const content = (hovers ?? []).flatMap(h => h.contents)
            .map(c => (c as vscode.MarkdownString).value ?? String(c)).join('\n');
        assert.ok(!content.includes('data:image/svg+xml'), 'unexpected glyph hover on prose');
    });

    test('survives live edits without throwing', async () => {
        const editor = await openFixture('glyph-font.svg');
        await editor.edit(editBuilder =>
            editBuilder.insert(new vscode.Position(0, 0), '<glyph d="M0 0h5v5z"/> '));
        await sleep(600);
        await editor.edit(editBuilder =>
            editBuilder.delete(new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 23))));
        await sleep(600);
    });
});
