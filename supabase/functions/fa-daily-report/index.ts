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
    tk: t.length, vis: v.length, asd: avg(v.map((x) => +x.h)), in4: t.filter((x) => +x.h <= 2).length, sday: t.filter((x) => String(x.iss || "").slice(0, 10) === String(x.sd).slice(0, 10)).length,
    o24: t.filter((x) => +x.h > 24).length, dcs: t.filter(isSplice).length, dcr: t.filter(isDrop).length,
    art: A.filter((r) => r.by === fa && inPeriod(r)).length,
  };
}
const LOGO = "https://kabijwe.github.io/WorldLink/assets/worldlink-logo.png";
const row = (k: string, v: string) => `<tr><td style="padding:7px 10px;border-bottom:1px solid #E3EAF3">${k}</td><td style="padding:7px 10px;border-bottom:1px solid #E3EAF3;text-align:right;font-weight:bold">${v}</td></tr>`;
const block = (l: string, c: any) => `<div style="font:bold 11px Arial;letter-spacing:1.2px;text-transform:uppercase;color:#0B67B2;margin:18px 0 6px">${l}</div>
<table width="100%" cellspacing="0" style="border-collapse:collapse;font:13px Arial;color:#0A2A4F">
<tr><td style="background:#0A2A4F;color:#fff;padding:7px 10px">Tasks completed</td><td style="background:#0A2A4F;color:#fff;padding:7px 10px;text-align:right">Count</td></tr>
${row("New installations (6G plans)", `${c.inst} (${c.g6i})`)}${row("6G upgrades", String(c.bea))}${row("Tickets solved · field visits", `${c.tk} · ${c.vis}`)}
${row("Average solve time (field visits)", fh(c.asd))}${row("Solved within 2 hours", pc(c.in4, c.tk))}${row("Solved the same day", pc(c.sday, c.tk))}${row("Over 24 hours", String(c.o24))}
${row("Splicing · drop wire / fiber changed", `${c.dcs} · ${c.dcr}`)}${row("ART visits", String(c.art))}</table>`;
const letter = (name: string, day: string, inner: string) => `<div style="background:#f3f6fa;padding:20px 0"><table align="center" width="640" cellspacing="0" style="background:#fff;border:1px solid #D5E2F0;font-family:Georgia,serif;color:#0A2A4F">
<tr><td style="padding:22px 30px 12px"><table width="100%"><tr><td><img src="${LOGO}" alt="WorldLink" width="180"></td>
<td style="text-align:right;font:13px Arial;line-height:1.4"><b style="font-size:15px">WorldLink Communications Ltd.</b><br><span style="color:#5F6F84">Region 7 · NBU-6 · Dadeldhura</span></td></tr></table></td></tr>
<tr><td style="padding:0 30px"><div style="height:3px;background:#0B67B2"></div><div style="height:1px;background:#9CC3E6;margin-top:3px"></div></td></tr>
<tr><td style="padding:8px 30px 0;font:12px Arial;color:#5F6F84;text-align:right">${day}</td></tr>
<tr><td style="padding:6px 30px 18px"><div style="text-align:center;font:bold 20px Georgia,serif;letter-spacing:2px;text-transform:uppercase;margin:10px 0 4px">Daily Report Card</div>
<div style="text-align:center;font:13px Arial;color:#0B67B2;margin-bottom:14px">${day}</div>
<p style="font-size:14.5px;line-height:1.7;text-align:justify;margin:0 0 6px">Dear <b>${name}</b>, thank you for the care you bring to every home. Behind every number below is a family that stayed connected because you showed up. Here is your progress:</p>
${inner}<p style="font:12px Arial;color:#5F6F84;margin:14px 0 0">Field visit = solved in over 20 minutes, not auto-closed by sub-TT, not Proactive 5G Upgrade.</p></td></tr>
<tr><td style="border-top:3px solid #0B67B2;padding:10px 30px 12px;text-align:center;font:italic 13.5px Georgia,serif;color:#0B67B2">Keep inspiring the team.<br><span style="font:11px Arial;color:#5F6F84;font-style:normal">WorldLink Communications Ltd. · Region 7 · NBU-6 · Dadeldhura</span></td></tr></table></div>`;
const niceName = (fa: string, names: any) => { const c = names?.[fa]; const n = c?.n || fa.split(/[._\s]+/).filter(Boolean).map((w: string) => w[0].toUpperCase() + w.slice(1)).join(" "); return `${c?.t || "Mr."} ${n}`; };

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
    const html = letter(niceName(fa, S["fa-mail"]?.names), `${MN[y.m]} ${y.d}, ${y.m >= 9 ? 2084 : 2083}`,
      block(`Yesterday · ${MN[y.m]} ${y.d}`, yd) + block(`${MN[y.m]} so far`, mt) + block("FY 2083/84 so far", fy));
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
