// WorldLink Communications Ltd. | Region 7 | NBU-6
// Daily FA report card email. Runs on Supabase Edge Functions, reads the dashboard data
// (aop_dashboard_docs) with the service role key and emails each FA listed in Admin > FA report cards.
// Same rules as the dashboard: a field visit is over 20 minutes and not "auto close by sub-tt"
// or "Proactive 5G Upgrade"; ASD is the average solve time of field visits.
// Secrets (Supabase > Edge Functions > Secrets): RESEND_API_KEY, MAIL_FROM, CRON_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2";

const MN = ["Shrawan","Bhadra","Ashoj","Kartik","Mangsir","Poush","Magh","Falgun","Chaitra","Baishakh","Jestha","Ashad"];
const DY = [31,31,31,30,29,30,29,30,30,31,31,32];
const ANCHOR = Date.UTC(2026, 6, 17); // Shrawan 1, 2083

type Bs = { m: number; d: number };
function adToBs(iso: string): Bs | null {
  const t = Date.parse(String(iso).slice(0, 10) + "T00:00:00Z");
  if (isNaN(t)) return null;
  let off = Math.round((t - ANCHOR) / 864e5);
  if (off < 0) return null;
  for (let m = 0; m < 12; m++) { if (off < DY[m]) return { m, d: off + 1 }; off -= DY[m]; }
  return null;
}
const TKF = ["id","mi","sd","iss","h","by","grp","pt","dg","olt","spl","u","ig","q","sol","sec","via"];
const sec = (t: any) => +t.sec || Math.round((+t.h || 0) * 3600);
const isVisit = (t: any) => sec(t) > 1200 && !/auto close by sub-tt/i.test(t.sol || "") && !/proactive 5g upgrade/i.test(`${t.pt} ${t.dg}`);
const isBeacon = (t: any) => /upgrade to beacon|wants to upgrade to 6g|upgrade to wi-?fi ?6/i.test(t.dg || "") && !/denied|not interested|refus/i.test(t.sol || "");
const isSplice = (t: any) => /splic/i.test(t.sol || "");
const isDrop = (t: any) => /fiber cable changed|drop ?wire (changed|replaced)|cable replaced/i.test(t.sol || "");
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const fh = (v: number | null) => (v == null ? "–" : v.toFixed(1) + " h");
const pc = (a: number, b: number) => (b ? Math.round((a / b) * 100) + "%" : "–");

function card(fa: string, T: any[], I: any[], A: any[], inPeriod: (b: Bs) => boolean) {
  const t = T.filter((x) => x.by === fa && x.b && inPeriod(x.b));
  const v = t.filter(isVisit);
  const i = I.filter((r) => r.by === fa && inPeriod(r));
  return {
    inst: i.length, g6i: i.filter((r) => /\b6G\b/i.test(r.plan || "")).length, bea: t.filter(isBeacon).length,
    tk: t.length, vis: v.length, asd: avg(v.map((x) => +x.h)), in4: t.filter((x) => +x.h <= 4).length,
    o24: t.filter((x) => +x.h > 24).length, dcs: t.filter(isSplice).length, dcr: t.filter(isDrop).length,
    art: A.filter((r) => r.by === fa && inPeriod(r)).length,
  };
}
const block = (l: string, c: any) => `<h3 style="margin:18px 0 6px;color:#0B67B2">${l}</h3>
<table cellpadding="6" style="border-collapse:collapse;font:14px Arial">
<tr><td>Installations</td><td><b>${c.inst}</b> (6G plans ${c.g6i})</td></tr>
<tr><td>6G / beacon upgrades</td><td><b>${c.bea}</b></td></tr>
<tr><td>Tickets solved</td><td><b>${c.tk}</b> · field visits ${c.vis}</td></tr>
<tr><td>Average solve time (field visits)</td><td><b>${fh(c.asd)}</b></td></tr>
<tr><td>Solved within 4 hours</td><td><b>${pc(c.in4, c.tk)}</b> · over 24 hours ${c.o24}</td></tr>
<tr><td>Splicing · drop wire / fiber changed</td><td><b>${c.dcs} · ${c.dcr}</b></td></tr>
<tr><td>ART visits</td><td><b>${c.art}</b></td></tr></table>`;

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (secret && req.headers.get("x-cron-secret") !== secret) return new Response("forbidden", { status: 403 });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await sb.from("aop_dashboard_docs").select("id,data").eq("col", "sites");
  if (error) return new Response(error.message, { status: 500 });
  const S: Record<string, any> = Object.fromEntries((data || []).map((r: any) => [r.id, r.data]));

  const T: any[] = [];
  const meta = S["tk-meta"];
  for (let i = 0; i < (meta?.parts || 0); i++) for (const r of S["tk-" + i]?.rows || []) {
    const o: any = {}; TKF.forEach((k, j) => (o[k] = r[j])); o.b = adToBs(o.sd); T.push(o);
  }
  const I: any[] = [], A: any[] = [];
  for (const [id, doc] of Object.entries(S)) {
    if (/^ins-m\d\d$/.test(id)) for (const r of (doc as any).rows || []) if (!r.test && !r.comp) I.push({ ...r, m: +id.slice(5) - 1 });
    if (/^art-m\d\d$/.test(id)) for (const r of (doc as any).rows || []) A.push({ ...r, m: +id.slice(5) - 1 });
  }
  // Yesterday in Nepal time
  const npt = new Date(Date.now() + 5.75 * 3600e3 - 864e5).toISOString().slice(0, 10);
  const y = adToBs(npt);
  if (!y) return new Response("date outside FY", { status: 200 });
  const mail: Record<string, string> = S["fa-mail"]?.map || {};
  const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("MAIL_FROM") || "NBU-6 Dashboard <onboarding@resend.dev>";
  const sent: string[] = [];
  for (const [fa, to] of Object.entries(mail)) {
    if (!to) continue;
    const yd = card(fa, T, I, A, (b) => b.m === y.m && b.d === y.d);
    const mt = card(fa, T, I, A, (b) => b.m === y.m);
    const fy = card(fa, T, I, A, () => true);
    const html = `<div style="font:14px Arial;color:#0A2A4F"><p>Hi ${fa},</p><p>Your report card from the REGION7-NBU6 dashboard.</p>
${block(`Yesterday · ${MN[y.m]} ${y.d}`, yd)}${block(`${MN[y.m]} so far`, mt)}${block("FY 2083/84 so far", fy)}
<p style="color:#5F6F84;font-size:12px">Field visit = solved in over 20 minutes, not auto-closed by sub-TT, not Proactive 5G Upgrade.</p></div>`;
    if (!key) continue;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: `Your report card · ${MN[y.m]} ${y.d}`, html }),
    });
    if (r.ok) sent.push(fa);
  }
  await sb.from("aop_dashboard_docs").upsert({ col: "sites", id: "fa-mail", data: { ...(S["fa-mail"] || {}), lastRun: new Date().toISOString(), lastSent: sent } });
  return new Response(JSON.stringify({ day: `${MN[y.m]} ${y.d}`, sent }), { headers: { "Content-Type": "application/json" } });
});
