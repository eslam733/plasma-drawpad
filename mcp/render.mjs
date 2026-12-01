import {Resvg} from '@resvg/resvg-js';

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
    const image = new Resvg(svg, {font: {loadSystemFonts: true}}).render();
    return image.asPng();
}

export function renderMermaid(editor) {
    return editor.command('exportMermaid');
}
