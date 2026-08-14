'use strict';
import * as vscode from 'vscode';
import { scanGlyphs, isValidPathData } from './glyphScan';
import { glyphSvgDataUri, RenderMode } from './glyphSvg';

const LIGHT_THEME_COLOR = '#424242';
const DARK_THEME_COLOR = '#C5C5C5';
const DEBOUNCE_MS = 300;
// The editor hover caps its height at max(editorHeight/4, 250px); a 200px
// square image plus the one-line caption fits that floor with no scrollbars.
const HOVER_PREVIEW_PIXELS = 200;

let enabled = true;
let renderMode: RenderMode = 'mixed';
let strokeWidth = 10;
let maxGlyphsPerFile = 500;

const glyphDecorations = new Map<string, vscode.TextEditorDecorationType[]>();
const debounceTimers = new Map<string, NodeJS.Timeout>();

export function activate(context: vscode.ExtensionContext) {
    loadConfig();

    context.subscriptions.push(
        vscode.commands.registerCommand('extension.toggleGlyphRendering', () => {
            const config = vscode.workspace.getConfiguration('glyph-renderer');
            config.update('enabled', !config.get('enabled', true), vscode.ConfigurationTarget.Global);
        }),
        vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration('glyph-renderer') || event.affectsConfiguration('editor.fontSize')) {
                loadConfig();
                vscode.window.visibleTextEditors.forEach(editor => updateGlyphDecorations(editor.document));
            }
        }),
        vscode.workspace.onDidChangeTextDocument(event => scheduleUpdate(event.document)),
        vscode.workspace.onDidOpenTextDocument(document => updateGlyphDecorations(document)),
        vscode.workspace.onDidSaveTextDocument(document => updateGlyphDecorations(document)),
        vscode.window.onDidChangeVisibleTextEditors(editors =>
            editors.forEach(editor => updateGlyphDecorations(editor.document))),
        vscode.workspace.onDidCloseTextDocument(document => {
            const documentKey = document.uri.toString();
            const timer = debounceTimers.get(documentKey);
            if (timer) {
                clearTimeout(timer);
                debounceTimers.delete(documentKey);
            }
            disposeDecorations(documentKey);
        }),
        vscode.languages.registerHoverProvider('*', { provideHover: provideGlyphHover }),
    );

    vscode.window.visibleTextEditors.forEach(editor => updateGlyphDecorations(editor.document));
}

export function deactivate() {
    debounceTimers.forEach(timer => clearTimeout(timer));
    debounceTimers.clear();
    glyphDecorations.forEach(decorations => decorations.forEach(decoration => decoration.dispose()));
    glyphDecorations.clear();
}

function loadConfig() {
    const config = vscode.workspace.getConfiguration('glyph-renderer');
    enabled = config.get('enabled', true);
    renderMode = config.get('iconRenderMode', 'mixed') as RenderMode;
    strokeWidth = config.get('strokeWidth', 10);
    maxGlyphsPerFile = config.get('maxGlyphsPerFile', 500);
}

function scheduleUpdate(document: vscode.TextDocument, delayMs: number = DEBOUNCE_MS) {
    const documentKey = document.uri.toString();
    const existingTimer = debounceTimers.get(documentKey);
    if (existingTimer) {
        clearTimeout(existingTimer);
    }
    debounceTimers.set(documentKey, setTimeout(() => {
        debounceTimers.delete(documentKey);
        updateGlyphDecorations(document);
    }, delayMs));
}

function provideGlyphHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    if (!enabled) {
        return undefined;
    }
    const text = document.getText();
    let matches;
    try {
        matches = scanGlyphs(text, maxGlyphsPerFile);
    } catch {
        return undefined;
    }

    const offset = document.offsetAt(position);
    for (const glyph of matches) {
        if (offset < glyph.offset || !isValidPathData(glyph.d)) {
            continue;
        }
        const tagEnd = text.indexOf('>', glyph.offset);
        if (tagEnd < 0 || offset > tagEnd) {
            continue;
        }

        const dark = vscode.window.activeColorTheme.kind === vscode.ColorThemeKind.Dark
            || vscode.window.activeColorTheme.kind === vscode.ColorThemeKind.HighContrast;
        const preview = glyphSvgDataUri(glyph.d, glyph.fill, glyph.horizAdvX, glyph.unitsPerEm, {
            renderMode,
            strokeWidth,
            themeColor: dark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR,
            iconPixels: HOVER_PREVIEW_PIXELS,
            ascent: glyph.ascent,
            descent: glyph.descent,
        });

        const label = glyph.glyphName ?? glyph.unicode ?? 'glyph';
        // Table cells must not break the row: escape pipes and strip newlines.
        const cellSafe = (value: string) => value.replace(/\|/g, '\\|').replace(/\s+/g, ' ');
        const details = [
            glyph.glyphName ? `**${cellSafe(glyph.glyphName)}**` : undefined,
            glyph.unicode ? `unicode \`${cellSafe(glyph.unicode)}\`` : undefined,
            `advance \`${glyph.horizAdvX}\``,
            `em \`${glyph.unitsPerEm}\``,
        ].filter(Boolean).join('<br>');
        // Icon on the left, details listed to its right (table = two columns).
        const markdown = new vscode.MarkdownString();
        markdown.supportHtml = true;
        markdown.appendMarkdown(
            `|  |  |\n| --- | --- |\n| ![${cellSafe(label.replace(/[[\]]/g, ''))}](${preview}) | ${details} |\n`);

        const range = new vscode.Range(document.positionAt(glyph.offset), document.positionAt(tagEnd + 1));
        return new vscode.Hover(markdown, range);
    }
    return undefined;
}

function disposeDecorations(documentKey: string) {
    const decorations = glyphDecorations.get(documentKey);
    if (decorations) {
        decorations.forEach(decoration => decoration.dispose());
        glyphDecorations.delete(documentKey);
    }
}

function updateGlyphDecorations(document: vscode.TextDocument) {
    const documentKey = document.uri.toString();
    disposeDecorations(documentKey);

    if (!enabled) {
        return;
    }

    const editors = vscode.window.visibleTextEditors.filter(editor => editor.document.uri.toString() === documentKey);
    if (editors.length === 0) {
        return;
    }

    let matches;
    try {
        matches = scanGlyphs(document.getText(), maxGlyphsPerFile);
    } catch {
        return; // decorations already cleared above; never crash on scanner failure
    }

    // VS Code injects the icon as CSS `content: url(...)`, which renders at the
    // image's intrinsic size — the attachment width/height only size the box.
    // Bake the editor font size into the SVG so the icon equals the line height.
    const fontSize = Math.round(vscode.workspace
        .getConfiguration('editor', { uri: document.uri, languageId: document.languageId })
        .get<number>('fontSize', 14));
    const iconPixels = fontSize > 0 ? fontSize : 14;

    const decorations: vscode.TextEditorDecorationType[] = [];
    // Identical glyph artwork shares one decoration type across many ranges.
    const byIcon = new Map<string, { decoration: vscode.TextEditorDecorationType, ranges: vscode.Range[] }>();
    for (const glyph of matches) {
        if (!isValidPathData(glyph.d)) {
            continue;
        }
        const position = document.positionAt(glyph.offset);
        // Zero-length range: the `before` icon renders immediately ahead of '<glyph',
        // correct mid-line and with multiple glyphs on one line.
        const range = new vscode.Range(position, position);
        const iconKey = `${glyph.d}|${glyph.fill}|${glyph.horizAdvX}|${glyph.unitsPerEm}|${glyph.ascent}|${glyph.descent}`;
        let entry = byIcon.get(iconKey);
        if (!entry) {
            // 1em tracks the editor font size; margin 0 plus a 1ch gap after the
            // icon = exactly one typed space between the icon and '<glyph'.
            const attachment = (themeColor: string) => ({
                before: {
                    contentIconPath: vscode.Uri.parse(glyphSvgDataUri(glyph.d, glyph.fill, glyph.horizAdvX, glyph.unitsPerEm, { renderMode, strokeWidth, themeColor, iconPixels, ascent: glyph.ascent, descent: glyph.descent })),
                    width: '1em',
                    height: '1em',
                    margin: '0 1ch 0 0',
                },
            });
            const decoration = vscode.window.createTextEditorDecorationType({
                rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
                light: attachment(LIGHT_THEME_COLOR),
                dark: attachment(DARK_THEME_COLOR),
            });
            entry = { decoration, ranges: [] };
            byIcon.set(iconKey, entry);
            decorations.push(decoration);
        }
        entry.ranges.push(range);
    }

    byIcon.forEach(({ decoration, ranges }) =>
        editors.forEach(editor => editor.setDecorations(decoration, ranges)));

    if (decorations.length > 0) {
        glyphDecorations.set(documentKey, decorations);
    }
}
