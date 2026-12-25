// Daily FA report card email. Same letters and rules as supabase/functions/fa-daily-report, run by this server.
// Needs RESEND_API_KEY and MAIL_FROM in .env. Names and addresses come from Admin > Report cards.

const MN = ["Shrawan","Bhadra","Ashoj","Kartik","Mangsir","Poush","Magh","Falgun","Chaitra","Baishakh","Jestha","Ashad"];
const DY = [31,31,31,30,29,30,29,30,30,31,31,32];
const ANCHOR = Date.UTC(2026, 6, 17); // Shrawan 1, 2083


function adToBs(iso        )            {
  const t = Date.parse(String(iso).slice(0, 10) + "T00:00:00Z");
  if (isNaN(t)) return null;
  let off = Math.round((t - ANCHOR) / 864e5);
  if (off < 0) return null;
  for (let m = 0; m < 12; m++) { if (off < DY[m]) return { m, d: off + 1 }; off -= DY[m]; }
  return null;
}
const TKF = ["id","mi","sd","iss","h","by","grp","pt","dg","olt","spl","u","ig","q","sol","sec","via"];
const sec = (t     ) => +t.sec || Math.round((+t.h || 0) * 3600);
const isVisit = (t     ) => sec(t) > 1200 && !/auto close by sub-tt/i.test(t.sol || "") && !/proactive 5g upgrade/i.test(`${t.pt} ${t.dg}`);
const isBeacon = (t     ) => /upgrade to beacon|wants to upgrade to 6g|upgrade to wi-?fi ?6/i.test(t.dg || "") && !/denied|not interested|refus/i.test(t.sol || "");
const isSplice = (t     ) => /splic/i.test(t.sol || "");
const isDrop = (t     ) => /fiber cable changed|drop ?wire (changed|replaced)|cable replaced/i.test(t.sol || "");
const avg = (a          ) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const fh = (v               ) => (v == null ? "–" : v.toFixed(1) + " h");
const pc = (a        , b        ) => (b ? Math.round((a / b) * 100) + "%" : "–");

function card(fa        , T       , I       , A       , inPeriod                    ) {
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
const LOGO = process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/+$/, "") + "/assets/worldlink-logo.png" : "https://kabijwe.github.io/WorldLink/assets/worldlink-logo.png";
const row = (k        , v        , d = "") => `<tr><td style="padding:8px 0;border-bottom:1px solid #EAF0F7;font:13px Arial;color:#0A2A4F">${k}${d ? ` <span style="color:#5F6F84;font-size:11.5px">· ${d}</span>` : ""}</td><td style="padding:8px 0;border-bottom:1px solid #EAF0F7;text-align:right;font:bold 13px Arial;color:#0A2A4F">${v}</td></tr>`;
const kbox = (v        , l        , e        ) => `<td width="25%" style="border:1px solid #DCE6F2;padding:12px 4px;text-align:center"><div style="font:bold 22px Arial;color:#0A2A4F">${v}</div><div style="font:10.5px Arial;letter-spacing:.4px;text-transform:uppercase;color:#5F6F84;margin-top:2px">${l}</div><div style="font:11px Arial;color:#0B67B2;margin-top:3px">${e}</div></td>`;
const secH = (l        ) => `<div style="font:bold 11.5px Arial;letter-spacing:2px;text-transform:uppercase;color:#0B67B2;margin:20px 0 4px">${l}</div>`;
const tasks = (c     ) => `<table width="100%" cellspacing="0" style="border-collapse:collapse">${[
  c.inst ? row("New installations", String(c.inst), c.g6i === c.inst ? "all 6G" : `${c.g6i} on 6G`) : "", c.bea ? row("6G / beacon upgrades", String(c.bea)) : "",
  c.tk ? row("Tickets solved", String(c.tk), `${c.vis} field visits`) : "", c.tk ? row("Quick support (within 2 h)", pc(c.in4, c.tk)) : "", c.tk ? row("Solved the same day", pc(c.sday, c.tk)) : "",
  c.vis ? row("ASD (field visits)", fh(c.asd)) : "", c.dcs ? row("Drop cable spliced", String(c.dcs)) : "", c.dcr ? row("Drop cable changed", String(c.dcr)) : "",
  c.tk ? row("Tickets over 24 hours", String(c.o24)) : "", c.art ? row("ART visits", String(c.art)) : ""].join("") || row("No jobs recorded", "–")}</table>`;
const praise = (first        , c     , rank        , n        , seed        ) => {
  const pick = (a          , o = 0) => a[(seed + o) % a.length];
  const st           = [];
  if (c.tk >= 5 && c.in4 / c.tk >= 0.5) st.push(`${Math.round((c.in4 / c.tk) * 100)}% of your tickets were fixed within two hours.`);
  else if (c.tk >= 5 && c.sday / c.tk >= 0.7) st.push(`${Math.round((c.sday / c.tk) * 100)}% of your customers were back online the same day.`);
  if (c.tk >= 5 && !c.o24) st.push("Not one ticket went past 24 hours.");
  if (c.inst >= 2 && c.g6i === c.inst) st.push(`All ${c.inst} of your installations went live on 6G.`);
  if (c.dcs + c.dcr >= 3) st.push(`You restored ${c.dcs + c.dcr} drop cables this month.`);
  return `${pick([`Thank you, ${first}.`, `Well done, ${first}.`, `Dear ${first},`, `Great work, ${first}.`, `${first}, thank you.`])} ${pick(["Every number below is a family that stayed connected because you showed up.", "Here is how your month is going.", "Your work keeps Dadeldhura online.", "This is your progress so far."], 1)} ${st.slice(0, 2).join(" ")}${rank === 1 && n > 1 ? " You are leading the branch this month." : rank && n > 1 ? ` You are rank ${rank} of ${n} in the branch this month.` : ""}`;
};
const letter = (name        , day        , mt     , mlabel        , inner        , msg        ) => `<div style="background:#eef2f7;padding:20px 0"><table align="center" width="640" cellspacing="0" style="background:#fff;border:1px solid #D5E2F0;color:#0A2A4F">
<tr><td style="padding:28px 36px 12px"><table width="100%" cellspacing="0"><tr><td><img src="${LOGO}" alt="WorldLink" height="40" style="height:40px"></td>
<td style="text-align:right;font:13px Arial;line-height:1.5"><b style="font-size:15px;color:#0A2A4F">WorldLink Communications Ltd.</b><br><span style="color:#5F6F84;font-size:12px">Region 7 · NBU-6 · Dadeldhura</span></td></tr></table></td></tr>
<tr><td style="padding:0 36px"><div style="height:2px;background:#0B67B2"></div><div style="height:1px;background:#9CC3E6;margin-top:3px"></div></td></tr>
<tr><td style="padding:8px 36px 0;font:11.5px Arial;color:#5F6F84;text-align:right">Date: ${day}</td></tr>
<tr><td style="padding:20px 36px 0;text-align:center"><div style="font:bold 12px Arial;letter-spacing:4px;color:#0B67B2">DAILY REPORT CARD</div><div style="font:30px Georgia,serif;margin:10px 0 2px;color:#0A2A4F">${name}</div><div style="font:12px Arial;color:#5F6F84">Field team · REGION7-NBU6, Dadeldhura</div></td></tr>
<tr><td style="padding:14px 50px 0;text-align:center;font:15px/1.7 Georgia,serif;color:#0A2A4F">${msg}</td></tr>
<tr><td style="padding:18px 36px 0"><table width="100%" cellspacing="0" style="border-collapse:collapse"><tr>${kbox(String(mt.tk), "Tickets solved", mlabel)}${kbox(pc(mt.in4, mt.tk), "Quick support", `${mt.in4} within 2 h`)}${kbox(pc(mt.sday, mt.tk), "Same day", `${mt.sday} of ${mt.tk}`)}${kbox(String(mt.inst), "Installations", `${mt.g6i} on 6G`)}</tr></table></td></tr>
<tr><td style="padding:0 36px 10px">${inner}<p style="font:11.5px Arial;color:#8A99AD;margin:14px 0 0">Field visit = solved in over 20 minutes, not auto-closed by sub-TT, not Proactive 5G Upgrade. Quick support = solved within 2 hours.</p></td></tr>
<tr><td style="padding:16px 36px 24px"><div style="border-top:2px solid #0B67B2;padding-top:10px;text-align:center;font:italic 13px Georgia,serif;color:#0B67B2">Thank you for choosing WorldLink<br><span style="font:11px Arial;color:#8A99AD;font-style:normal">WorldLink Communications Ltd. · Region 7 · NBU-6 · Dadeldhura</span></div></td></tr></table></div>`;
const niceName = (fa        , names     ) => { const c = names?.[fa]; const n = c?.n || fa.split(/[._\s]+/).filter(Boolean).map((w        ) => w[0].toUpperCase() + w.slice(1)).join(" "); return `${c?.t || "Mr."} ${n}`; };


export async function sendFaReports(pool, env = process.env, fetchImpl = fetch) {
  const { rows } = await pool.query("SELECT id, data FROM aop_dashboard_docs WHERE col = 'sites'");
  const S = Object.fromEntries(rows.map((r) => [r.id, r.data]));
  const T        = [];
  const meta = S["tk-meta"];
  for (let i = 0; i < (meta?.parts || 0); i++) for (const r of S["tk-" + i]?.rows || []) {
    const o      = {}; TKF.forEach((k, j) => (o[k] = r[j])); o.b = adToBs(o.sd); T.push(o);
  }
  const I        = [], A        = [];
  for (const [id, doc] of Object.entries(S)) {
    if (/^ins-m\d\d$/.test(id)) for (const r of (doc       ).rows || []) if (!r.test && !r.comp) I.push({ ...r, m: +id.slice(5) - 1 });
    if (/^art-m\d\d$/.test(id)) for (const r of (doc       ).rows || []) A.push({ ...r, m: +id.slice(5) - 1 });
  }
  // Yesterday in Nepal time
  const npt = new Date(Date.now() + 5.75 * 3600e3 - 864e5).toISOString().slice(0, 10);
  const y = adToBs(npt);
  if (!y) return { day: null, sent: [], failed: [] };
  const mail                         = S["fa-mail"]?.map || {};
  const key = env.RESEND_API_KEY, from = env.MAIL_FROM || "NBU-6 Dashboard <onboarding@resend.dev>";
  const sent = [], failed = [];
  const fas = [...new Set([...T.map((t) => t.by), ...I.map((r) => r.by)])].filter(Boolean);
  const pts = fas.map((f) => { const c = card(f, T, I, A, (b) => b.m === y.m); return { f, p: c.tk + 2 * c.inst + c.in4 }; }).filter((x) => x.p).sort((a, b) => b.p - a.p);
  for (const [fa, to] of Object.entries(mail)) {
    if (!to) continue;
    const yd = card(fa, T, I, A, (b) => b.m === y.m && b.d === y.d);
    const mt = card(fa, T, I, A, (b) => b.m === y.m);
    const nm = niceName(fa, S["fa-mail"]?.names), first = nm.split(" ")[1] || nm;
    let seed = 7; for (const ch of fa + y.m + y.d) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rank = pts.findIndex((x) => x.f === fa) + 1;
    const html = letter(nm, `${MN[y.m]} ${y.d}, ${y.m >= 9 ? 2084 : 2083}`, mt, `${MN[y.m]} so far`,
      secH(`Yesterday · ${MN[y.m]} ${y.d}`) + tasks(yd) + secH(`${MN[y.m]} so far`) + tasks(mt), praise(first, mt, rank, pts.length, seed));
    if (!key) { failed.push(fa); continue; }
    const r = await fetchImpl("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: `Your report card · ${MN[y.m]} ${y.d}`, html }),
    });
    if (r.ok) sent.push(fa); else failed.push(fa);
  }
  // written on its own key path, so addresses edited while mails go out are not lost
  await pool.query(`INSERT INTO aop_dashboard_docs(col, id, data, updated_at) VALUES ('sites', 'fa-mail', $1::jsonb, clock_timestamp())
    ON CONFLICT (col, id) DO UPDATE SET data = aop_dashboard_docs.data || EXCLUDED.data, updated_at = clock_timestamp()`,
    [JSON.stringify({ lastRun: new Date().toISOString(), lastSent: sent })]);
  return { day: `${MN[y.m]} ${y.d}`, sent, failed };
}
