import { serverEnv } from './env.js';
export class MentoringError extends Error {
    code;
    status;
    constructor(code, status = 400) {
        super(code);
        this.code = code;
        this.status = status;
    }
}
export async function mentoringClient(req, fetcher = fetch, allowNotifications = false, businessOnly = false) {
    const token = req.headers.get("authorization");
    if (!token?.startsWith("Bearer ") || token.length > 8000)
        throw new MentoringError("unauthorized", 401);
    const env = serverEnv();
    if (!env.BUSINESS_SUPABASE_URL || !env.BUSINESS_SUPABASE_ANON_KEY)
        throw new MentoringError("not_configured", 503);
    const base = env.BUSINESS_SUPABASE_URL.replace(/\/$/, "");
    const headers = {
        apikey: env.BUSINESS_SUPABASE_ANON_KEY,
        Authorization: token,
    };
    const userResponse = await fetcher(base + "/auth/v1/user", {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
    });
    if (!userResponse.ok)
        throw new MentoringError("unauthorized", 401);
    const user = (await userResponse.json());
    if (!user.id)
        throw new MentoringError("unauthorized", 401);
    async function db(path, init = {}) {
        const r = await fetcher(base + "/rest/v1/" + path, {
            ...init,
            headers: {
                ...headers,
                "Content-Type": "application/json",
                Prefer: "return=representation",
                ...init.headers,
            },
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
        });
        if (!r.ok) {
            const error = (await r.json().catch(() => ({})));
            const known = {
                consent_required: 422,
                transcript_invalid: 422,
                audio_invalid: 422,
                not_found: 404,
                daily_limit: 429,
            };
            if (error.message && known[error.message])
                throw new MentoringError(error.message, known[error.message]);
            throw new MentoringError(r.status === 404 || error.code === "42P01" || error.code === "PGRST202"
                ? "schema_missing"
                : "database_unavailable", 503);
        }
        return r.status === 204 ? null : r.json();
    }
    const profiles = await db("profiles?id=eq." +
        encodeURIComponent(user.id) +
        "&select=approved,role,mentor_access,business_access");
    const profile = profiles?.[0];
    // approved controls the separate performance dashboard, not mentoring access.
    const isAdmin = !!profile?.approved && profile.role === "admin";
    const hasMentoring = isAdmin || !!profile?.mentor_access;
    const hasNotifications = !!profile && (profile.approved || profile.mentor_access || profile.business_access);
    if (businessOnly ? !profile?.business_access : allowNotifications ? !hasNotifications : !hasMentoring)
        throw new MentoringError("unauthorized", 401);
    async function meeting(id) {
        const rows = await db("mentorship_meetings?id=eq." +
            id +
            "&select=id,mentor_user_id,consent_given,archived_at");
        const m = rows?.[0];
        if (!m || (!isAdmin && m.mentor_user_id !== user.id))
            throw new MentoringError("not_found", 404);
        return m;
    }
    return {
        db,
        meeting,
        userId: user.id,
        isAdmin,
        signRecording: async (path, bucket = 'mentoring-recordings') => {
            const response = await fetcher(base + '/storage/v1/object/sign/' + bucket + '/' + path.split('/').map(encodeURIComponent).join('/'), {
                method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({ expiresIn: 86400 }), signal: AbortSignal.timeout(15000), cache: 'no-store',
            });
            if (!response.ok)
                throw new MentoringError('audio_invalid', 422);
            const data = await response.json();
            const url = new URL(data.signedURL, base + '/storage/v1');
            // Storage returns /object/sign/... relative to /storage/v1.
            const signed = data.signedURL.startsWith('/object/') ? base + '/storage/v1' + data.signedURL : url.toString();
            if (!signed.startsWith(base + '/storage/v1/object/sign/' + bucket + '/' + path + '?token='))
                throw new MentoringError('audio_invalid', 422);
            return signed;
        },
        download: (path, bucket = "mentoring-recordings") => fetcher(base +
            "/storage/v1/object/authenticated/" +
            bucket +
            "/" +
            path.split("/").map(encodeURIComponent).join("/"), { headers, cache: "no-store", signal: AbortSignal.timeout(30000) }),
        uploadPdf: (path, body) => fetcher(base +
            "/storage/v1/object/mentoring-documents/" +
            path.split("/").map(encodeURIComponent).join("/"), {
            method: "POST",
            headers: {
                ...headers,
                "Content-Type": "application/pdf",
                "x-upsert": "false",
            },
            body: new Uint8Array(body),
            signal: AbortSignal.timeout(30000),
        }),
    };
}
