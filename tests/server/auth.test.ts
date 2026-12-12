import { it, expect, vi } from "vitest";
vi.mock("../../server/mentoring-ai/env.js", () => ({
  serverEnv: () => ({
    BUSINESS_SUPABASE_URL: "https://business.test",
    BUSINESS_SUPABASE_ANON_KEY: "public",
  }),
}));
import { mentoringClient } from "../../server/mentoring-ai/auth.js";
const req = () =>
  new Request("https://site.test/api/mentoring-ai", {
    headers: { Authorization: "Bearer session" },
  });
it("rejects anonymous and revoked mentoring access before loading meetings", async () => {
  const f = vi.fn();
  await expect(
    mentoringClient(new Request("https://site.test"), f),
  ).rejects.toThrow("unauthorized");
  expect(f).not.toHaveBeenCalled();
  for (const profile of [
    { approved: false, role: "admin", mentor_access: false },
    { approved: true, role: "member", mentor_access: false },
  ]) {
    const fake = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: "mentor" }))
      .mockResolvedValueOnce(Response.json([profile]));
    await expect(mentoringClient(req(), fake)).rejects.toThrow("unauthorized");
  }
});
it("passes user identity to RLS and independently denies another mentors meeting", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ id: "mentor" }))
    .mockResolvedValueOnce(
      Response.json([{ approved: true, role: "member", mentor_access: true }]),
    )
    .mockResolvedValueOnce(
      Response.json([
        { id: "meeting", mentor_user_id: "other", consent_given: true },
      ]),
    );
  const c = await mentoringClient(req(), f);
  await expect(c.meeting("meeting")).rejects.toThrow("not_found");
  expect(f.mock.calls[2][1].headers.Authorization).toBe("Bearer session");
});

it('allows an approved performance-only account into notification settings but not AI processing', async () => {
 const fake=()=>vi.fn().mockResolvedValueOnce(Response.json({id:'user'})).mockResolvedValueOnce(Response.json([{approved:true,role:'member',mentor_access:false,business_access:false}]));
 await expect(mentoringClient(req(),fake(),true)).resolves.toMatchObject({userId:'user',isAdmin:false});
 await expect(mentoringClient(req(),fake())).rejects.toThrow('unauthorized');
});

it('creates a one-day signed capability only for the canonical private recording', async () => {
 const path='meeting/run/recording.m4a';
 const f=vi.fn().mockResolvedValueOnce(Response.json({id:'mentor'})).mockResolvedValueOnce(Response.json([{approved:true,role:'admin',mentor_access:true}])).mockResolvedValueOnce(Response.json({signedURL:'/object/sign/mentoring-recordings/'+path+'?token=private-capability'}));
 const c=await mentoringClient(req(),f);
 await expect(c.signRecording(path)).resolves.toBe('https://business.test/storage/v1/object/sign/mentoring-recordings/'+path+'?token=private-capability');
 expect(f.mock.calls[2][0]).toBe('https://business.test/storage/v1/object/sign/mentoring-recordings/'+path);
 expect(JSON.parse(f.mock.calls[2][1].body)).toEqual({expiresIn:86400});
});

it('allows mentoring-only users without performance approval, restricted to their own meetings', async () => {
 const f=vi.fn().mockResolvedValueOnce(Response.json({id:'mentor'})).mockResolvedValueOnce(Response.json([{approved:false,role:'member',mentor_access:true,business_access:false}])).mockResolvedValueOnce(Response.json([{id:'own',mentor_user_id:'mentor',consent_given:true}])).mockResolvedValueOnce(Response.json([{id:'other',mentor_user_id:'another',consent_given:true}]));
 const c=await mentoringClient(req(),f);
 expect(c.isAdmin).toBe(false);
 await expect(c.meeting('own')).resolves.toMatchObject({id:'own'});
 await expect(c.meeting('other')).rejects.toThrow('not_found');
 expect(f.mock.calls[2][1].headers.Authorization).toBe('Bearer session');
});
it('allows mentoring-only notification settings but denies users with no module access', async () => {
 const fake=(mentor_access:boolean)=>vi.fn().mockResolvedValueOnce(Response.json({id:'mentor'})).mockResolvedValueOnce(Response.json([{approved:false,role:'member',mentor_access,business_access:false}]));
 await expect(mentoringClient(req(),fake(true),true)).resolves.toMatchObject({userId:'mentor',isAdmin:false});
 await expect(mentoringClient(req(),fake(false),true)).rejects.toThrow('unauthorized');
});
