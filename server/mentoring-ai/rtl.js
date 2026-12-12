import bidiFactory from 'bidi-js';
const CONTROL_CHARS = /[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g;
const stripControlChars = (s) => s.replace(CONTROL_CHARS, '');
const bidi = bidiFactory();
/** Replaces characters the font can't draw (they would render as boxes or throw). */
function sanitize(text, font) {
    const supported = new Set(font.getCharacterSet());
    return Array.from(stripControlChars(text).replace(/\t/g, ' '))
        .map((ch) => (supported.has(ch.codePointAt(0)) ? ch : '?'))
        .join('');
}
/**
 * Wraps a paragraph to maxWidth and returns its lines in visual (display) order.
 * Wrapping is done on logical text; bidi levels are resolved once for the whole
 * paragraph (base direction RTL) and each line is reordered separately, as UAX #9 requires.
 */
export function layoutRtl(raw, font, size, maxWidth) {
    const text = sanitize(raw, font);
    if (!text.trim())
        return [];
    const width = (s) => font.widthOfTextAtSize(s, size);
    // 1. Line breaking on logical text (break at spaces; hard-split words longer than a line).
    const ranges = [];
    let lineStart = -1;
    let lineEnd = 0;
    let lineWidth = 0;
    for (const m of text.matchAll(/\S+\s*/g)) {
        let start = m.index;
        let word = m[0];
        while (word) {
            const wordW = width(word.trimEnd());
            if (lineStart >= 0 && lineWidth + wordW > maxWidth) {
                ranges.push([lineStart, lineEnd]);
                lineStart = -1;
                lineWidth = 0;
            }
            if (lineStart < 0 && wordW > maxWidth) {
                // A single word wider than the line: take as many characters as fit.
                let n = word.length;
                while (n > 1 && width(word.slice(0, n)) > maxWidth)
                    n--;
                ranges.push([start, start + n]);
                start += n;
                word = word.slice(n);
                continue;
            }
            if (lineStart < 0)
                lineStart = start;
            lineWidth += width(word);
            lineEnd = start + word.length;
            word = '';
        }
    }
    if (lineStart >= 0)
        ranges.push([lineStart, lineEnd]);
    // 2. Bidi: resolve levels on the paragraph, mirror brackets, reorder each line.
    const levels = bidi.getEmbeddingLevels(text, 'rtl');
    // Note: unlike getReorderSegments, this takes the raw levels array.
    const mirrored = bidi.getMirroredCharactersMap(text, levels.levels);
    const chars = text.split('').map((ch, i) => mirrored.get(i) ?? ch);
    return ranges.map(([s, e]) => {
        const end = s + text.slice(s, e).trimEnd().length;
        const line = chars.slice(s, end);
        for (const [a, b] of bidi.getReorderSegments(text, levels, s, end - 1)) {
            const seg = line.slice(a - s, b - s + 1).reverse();
            line.splice(a - s, seg.length, ...seg);
        }
        const visual = line.join('');
        return { text: visual, width: line.reduce((sum, ch) => sum + width(ch), 0) };
    });
}
/**
 * Draws an already-visual line glyph by glyph, left to right.
 * pdf-lib passes whole strings to fontkit's layout(), which reverses runs it
 * detects as RTL script; that would undo the bidi reordering above. Drawing one
 * character at a time keeps the exact visual order computed by bidi-js.
 */
export function drawVisual(page, text, o) {
    let x = o.x;
    for (const ch of text) {
        if (ch !== ' ')
            page.drawText(ch, { x, y: o.y, font: o.font, size: o.size, color: o.color });
        x += o.font.widthOfTextAtSize(ch, o.size);
    }
}
