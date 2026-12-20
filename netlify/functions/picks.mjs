// Saves finished brackets and returns community results.
// GET  /api/picks?b=<bracket-key>          -> { n, adv }
// POST /api/picks  {b, uid, picks}         -> { n, adv }
// adv[r][entrant] = how many brackets had that entrant win in round r.
import { getStore } from "@netlify/blobs";

const ID = /^[a-z0-9-]{1,80}$/;
const UID = /^[a-z0-9]{8,40}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

function tally(agg, picks, sign) {
  picks.forEach((round, r) => {
    agg.adv[r] = agg.adv[r] || {};
    round.forEach((x) => {
      if (x == null) return;
      const v = (agg.adv[r][x] || 0) + sign;
      if (v > 0) agg.adv[r][x] = v; else delete agg.adv[r][x];
    });
  });
  agg.n = Math.max(0, (agg.n || 0) + sign);
}

function validPicks(picks) {
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 7) return false;
  const first = picks[0];
  if (!Array.isArray(first) || first.length < 1 || first.length > 64) return false;
  for (let r = 0; r < picks.length; r++) {
    const rd = picks[r];
    if (!Array.isArray(rd) || rd.length !== first.length >> r) return false;
    for (const x of rd) if (x !== null && !(Number.isInteger(x) && x >= 0 && x < 128)) return false;
  }
  const last = picks[picks.length - 1];
  return last.length === 1 && last[0] !== null; // only finished brackets count
}

export default async (req) => {
  const store = getStore({ name: "bracket-picks", consistency: "strong" });

  if (req.method === "GET") {
    const b = new URL(req.url).searchParams.get("b") || "";
    if (!ID.test(b)) return json({ error: "bad bracket" }, 400);
    const agg = (await store.get(`agg/${b}`, { type: "json" })) || { n: 0, adv: [] };
    return json(agg);
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
    const { b, uid, picks } = body || {};
    if (!ID.test(b || "") || !UID.test(uid || "") || !validPicks(picks)) return json({ error: "bad input" }, 400);

    const subKey = `sub/${b}/${uid}`;
    const aggKey = `agg/${b}`;
    const old = await store.get(subKey, { type: "json" });
    const agg = (await store.get(aggKey, { type: "json" })) || { n: 0, adv: [] };
    if (old && validPicks(old)) tally(agg, old, -1);
    tally(agg, picks, 1);
    await store.setJSON(subKey, picks);
    await store.setJSON(aggKey, agg);
    return json(agg);
  }

  return json({ error: "method not allowed" }, 405);
};

export const config = { path: "/api/picks" };
