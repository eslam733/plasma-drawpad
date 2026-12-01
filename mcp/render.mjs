import {execFileSync} from 'node:child_process';
import {Resvg} from '@resvg/resvg-js';

const FALLBACK_FONTS = ['Noto Sans', 'DejaVu Sans', 'Liberation Sans', 'Arial', 'Helvetica'];
let sansFamily = null;

// resvg does not resolve the generic 'sans-serif' family like a desktop does, and on some
// systems it picks a symbol font. Ask fontconfig for the real sans-serif family once.
function systemSansFamily() {
    if (sansFamily)
        return sansFamily;
    try {
        sansFamily = execFileSync('fc-match', ['-f', '%{family[0]}', 'sans-serif'], {encoding: 'utf8', timeout: 2000}).trim();
    } catch {
        sansFamily = '';
    }
    if (!sansFamily)
        sansFamily = FALLBACK_FONTS[0];
    return sansFamily;
}

const LIGHT_THEME = {ink: [0.14, 0.15, 0.16], paper: [1, 1, 1], accent: [0.21, 0.52, 0.89]};
const DARK_THEME = {ink: [0.98, 0.98, 0.98], paper: [0.14, 0.14, 0.14], accent: [0.21, 0.52, 0.89]};

export function themeFor(dark) {
    return dark ? DARK_THEME : LIGHT_THEME;
}

export function renderSvg(editor, dark = false, options = {}) {
    return editor.command('exportSVG', {
        selectionOnly: !!options.selectionOnly,
        transparent: !!options.transparent,
        theme: themeFor(dark),
    });
}

export function renderPng(editor, dark = false, options = {}) {
    const svg = renderSvg(editor, dark, options);
    const family = systemSansFamily();
    const font = {loadSystemFonts: true, defaultFontFamily: family, sansSerifFamily: family};
    const image = new Resvg(svg, {font}).render();
    return image.asPng();
}

export function renderMermaid(editor) {
    return editor.command('exportMermaid');
}
