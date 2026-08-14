'use strict';
import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';

const FIXTURES = path.resolve(__dirname, '../../src/test/fixtures');

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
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
        await sleep(200);
        assert.strictEqual(vscode.workspace.getConfiguration('glyph-renderer').get('enabled'), false);
        await vscode.commands.executeCommand('extension.toggleGlyphRendering');
        await sleep(200);
        assert.strictEqual(vscode.workspace.getConfiguration('glyph-renderer').get('enabled'), true);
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
