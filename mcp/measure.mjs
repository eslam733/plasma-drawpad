const WIDTHS = {
    ' ': 0.28,
    i: 0.28,
    l: 0.28,
    I: 0.32,
    f: 0.35,
    t: 0.36,
    r: 0.42,
    j: 0.38,
    m: 0.9,
    w: 0.8,
    M: 0.9,
    W: 1.0,
    O: 0.76,
    Q: 0.8,
};

export function measure(text, size = 14, bold = false) {
    const value = String(text || '');
    const total = [...value].reduce((width, character) => width + (WIDTHS[character] || 0.55), 0);
    return total * size * (bold ? 1.04 : 1);
}
