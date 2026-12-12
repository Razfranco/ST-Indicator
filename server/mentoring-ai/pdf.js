import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { HEEBO_REGULAR_B64, HEEBO_BOLD_B64, } from './fonts.js';
import { layoutRtl, drawVisual } from './rtl.js';
import { MENTORING_LOGO_JPEG } from './logo.js';
const W = 595.28, H = 841.89, M = 52, CW = W - 2 * M;
const blue = rgb(0.015, 0.25, 0.48), accent = rgb(0.01, 0.54, 0.88), pale = rgb(0.94, 0.98, 1), text = rgb(0.15, 0.17, 0.19), muted = rgb(0.4, 0.45, 0.5);
export async function generateMentoringPdf(input) {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const regular = await doc.embedFont(Buffer.from(HEEBO_REGULAR_B64, "base64"), { subset: true }), bold = await doc.embedFont(Buffer.from(HEEBO_BOLD_B64, "base64"), {
        subset: true,
    });
    const logo = await doc.embedJpg(Buffer.from(MENTORING_LOGO_JPEG, "base64"));
    doc.setTitle("סיכום מפגש ליווי - " + input.name);
    doc.setAuthor("Shark Trade Indicator");
    doc.setLanguage("he-IL");
    let page, y = 0;
    const rtl = (p, s, x, baseline, font, size, width, color = text) => {
        const lines = layoutRtl(s, font, size, width);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            drawVisual(p, line.text, {
                x: x - line.width,
                y: baseline - i * size * 1.65,
                font,
                size,
                color,
            });
        }
        return lines.length * size * 1.65;
    };
    function newPage() {
        page = doc.addPage([W, H]);
        page.drawRectangle({
            x: 0,
            y: 0,
            width: W,
            height: H,
            color: rgb(1, 1, 1),
        });
        page.drawImage(logo, { x: W - M - 76, y: H - 100, width: 76, height: 76 });
        rtl(page, "סיכום מפגש ליווי", W - M - 90, H - 57, bold, 20, CW - 90, blue);
        rtl(page, input.name, W - M - 90, H - 83, regular, 11, CW - 90, muted);
        rtl(page, `תאריך: ${input.date}   |   משך המפגש: ${input.duration} דקות`, W - M, H - 124, regular, 10, CW, muted);
        page.drawLine({
            start: { x: M, y: H - 139 },
            end: { x: W - M, y: H - 139 },
            color: accent,
            thickness: 2,
        });
        y = H - 157;
    }
    function ensure(h) {
        if (y - h < 58)
            newPage();
    }
    function paragraph(s, options = {}) {
        if (!s.trim())
            return;
        const font = options.heading ? bold : regular, size = options.heading ? 14 : 11, leading = size * 1.6;
        const lines = layoutRtl(s, font, size, CW - (options.list ? 15 : options.heading ? 11 : 0));
        if (options.heading)
            ensure(leading + 35);
        else
            ensure(Math.min(lines.length, 2) * leading);
        if (options.heading) {
            y -= 10;
            page.drawRectangle({
                x: W - M - 3,
                y: y - leading + 2,
                width: 3,
                height: leading,
                color: accent,
            });
        }
        for (let i = 0; i < lines.length; i++) {
            ensure(leading);
            y -= leading;
            const line = lines[i];
            const right = W - M - (options.heading ? 11 : options.list ? 15 : 0);
            drawVisual(page, line.text, {
                x: right - line.width,
                y: y + 3,
                font,
                size,
                color: options.heading ? blue : text,
            });
            if (options.list && i === 0)
                page.drawRectangle({
                    x: W - M - 6,
                    y: y + 5,
                    width: 5,
                    height: 5,
                    borderColor: accent,
                    borderWidth: 0.8,
                });
        }
        y -= 6;
    }
    newPage();
    const headings = new Set([
        "סקירת השבוע",
        "התובנות להמשך",
        "החלטות על התיקים והסיכון",
        "להמשך",
        "שאלות פתוחות",
        ...input.summary.sections.map((s) => s.heading),
    ]);
    const blocks = input.body
        .replace(/\r/g, "")
        .split(/\n\s*\n/)
        .filter(Boolean);
    for (let bi = 0; bi < blocks.length; bi++) {
        const lines = blocks[bi].split("\n");
        if (bi === 0 &&
            lines.length === 1 &&
            (lines[0] === input.summary.title || lines[0] === "סיכום מפגש ליווי"))
            continue;
        if (lines[0] === "נתוני המפגש" &&
            lines.length === 5 &&
            lines.slice(1).every((l) => l.includes(":"))) {
            const cells = lines.slice(1).map((l) => {
                const i = l.indexOf(":");
                return { label: l.slice(0, i), value: l.slice(i + 1).trim() };
            });
            const gap = 8, cw = (CW - gap * 3) / 4;
            const height = Math.max(...cells.map((c) => layoutRtl(c.value, bold, 11, cw - 12).length * 18 +
                layoutRtl(c.label, regular, 9, cw - 12).length * 14 +
                22));
            ensure(height + 14);
            for (let i = 0; i < 4; i++) {
                const x = W - M - (i + 1) * cw - i * gap;
                page.drawRectangle({
                    x,
                    y: y - height,
                    width: cw,
                    height,
                    color: pale,
                });
                page.drawRectangle({
                    x,
                    y: y - 2,
                    width: cw,
                    height: 2,
                    color: accent,
                });
                const c = cells[i];
                let cy = y - 21;
                for (const line of layoutRtl(c.value, bold, 11, cw - 12)) {
                    drawVisual(page, line.text, {
                        x: x + cw / 2 - line.width / 2,
                        y: cy,
                        font: bold,
                        size: 11,
                        color: blue,
                    });
                    cy -= 18;
                }
                cy -= 3;
                for (const line of layoutRtl(c.label, regular, 9, cw - 12)) {
                    drawVisual(page, line.text, {
                        x: x + cw / 2 - line.width / 2,
                        y: cy,
                        font: regular,
                        size: 9,
                        color: muted,
                    });
                    cy -= 14;
                }
            }
            y -= height + 13;
            continue;
        }
        if (headings.has(lines[0])) {
            paragraph(lines.shift(), { heading: true });
        }
        for (const line of lines) {
            if (!line.trim())
                continue;
            if (line.startsWith("□ "))
                paragraph(line.slice(2), { list: true });
            else
                paragraph(line);
        }
    }
    const pages = doc.getPages();
    for (let i = 0; i < pages.length; i++) {
        pages[i].drawText(`${i + 1} / ${pages.length}`, {
            x: W / 2 - 12,
            y: 28,
            font: regular,
            size: 9,
            color: muted,
        });
    }
    return doc.save();
}
