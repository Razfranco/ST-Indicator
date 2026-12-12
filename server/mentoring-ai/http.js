/** קריאת JSON עם מגבלת גודל — הקריאה נעצרת ברגע שעוברים את המגבלה */
export async function readJson(req, maxBytes) {
    if (Number(req.headers.get('content-length') ?? 0) > maxBytes)
        return { ok: false, status: 413 };
    if (!req.body)
        return { ok: false, status: 400 };
    const reader = req.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        size += value.byteLength;
        if (size > maxBytes) {
            await reader.cancel();
            return { ok: false, status: 413 };
        }
        chunks.push(value);
    }
    try {
        return { ok: true, body: JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))) };
    }
    catch {
        return { ok: false, status: 400 };
    }
}
const noStore = { 'Cache-Control': 'no-store' };
/** שגיאה עם קוד יציב, בלי פרטים פנימיים */
export const jsonError = (status, code, extra = {}) => Response.json({ error: code, ...extra }, { status, headers: noStore });
export const jsonOk = (body) => Response.json(body, { headers: noStore });
