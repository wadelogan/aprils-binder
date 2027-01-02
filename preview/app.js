/* April's Binder. Plain JavaScript, no build step.
   Nothing personal lives in this file: names, bills, amounts and word lists all come from the database. */
(function () {
  'use strict';

  // ---------- small helpers ----------
  const P = (n) => (Number(n) < 0 ? '-' : '') + '₱' + Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const whole = (n) => (Number(n) < 0 ? '-' : '') + '₱' + Math.abs(Number(n || 0)).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const r2 = (n) => Math.round(n * 100) / 100;
  const num = (v) => { const n = parseFloat(v); return isNaN(n) ? null : n; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BINDER = ['art/binder-blush.webp', 'art/binder-blue.webp', 'art/binder-blush.webp', 'art/binder-matcha.webp'];
  const CHARMS = [[10000, 'art/charm-10k-flower.webp', 'flower'], [25000, 'art/charm-25k-bow.webp', 'bow'], [50000, 'art/charm-50k-star.webp', 'star'], [75000, 'art/charm-75k-butterfly.webp', 'butterfly'], [100000, 'art/charm-100k-heart.webp', 'heart']];
  // Open pockets. Everyday, Extras and Events have their own drawn clasps in the second set.
  const POCKET_V2 = { everyday: 1, extras: 1, events: 1 };
  const pocketArt = (kind, id) => 'art/pocket-' + kind + '-' + id + (POCKET_V2[id] ? '-v2' : '') + '.webp';
  const ART = { bills: 'art/env-bills.webp', everyday: 'art/env-everyday.webp', family: 'art/env-family.webp', extras: 'art/env-extras.webp', events: 'art/env-events.webp' };
  const TINT = { bills: '#FBD0DF', everyday: '#BCDDFB', family: '#F9D5C2', extras: '#D9CCF7', events: '#CFE3B8' };
  const DOT = { bills: '#E66F9C', everyday: '#4C96DD', family: '#E08A5C', extras: '#8E6FD8', events: '#6FA04A' };

  function tzParts(date, tz) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const o = {}; parts.forEach((p) => { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day };
  }
  function periodKey(date, period, tz) {
    const p = tzParts(new Date(date), tz);
    if (period === 'week') {
      const u = new Date(Date.UTC(p.y, p.m - 1, p.d));
      u.setUTCDate(u.getUTCDate() - ((u.getUTCDay() + 6) % 7));
      return 'w' + u.toISOString().slice(0, 10);
    }
    return 'm' + p.y + '-' + String(p.m).padStart(2, '0');
  }
  function when(date, tz) {
    const d = new Date(date);
    return d.toLocaleDateString('en-US', { timeZone: tz, month: 'short', day: 'numeric' }) + ' at ' + d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  }
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthLabel = (k, year) => MONTH_NAMES[+k.slice(6, 8) - 1] + (year ? ' ' + k.slice(1, 5) : '');
  const prevMonthKey = (k) => { const y = +k.slice(1, 5), m = +k.slice(6, 8); return 'm' + (m === 1 ? y - 1 : y) + '-' + String(m === 1 ? 12 : m - 1).padStart(2, '0'); };
  function monthName(tz) { return new Date().toLocaleDateString('en-US', { timeZone: tz, month: 'long' }); }

  // ---------- the numbers ----------
  function compute(data, now) {
    const tz = (data.settings.timezone) || 'Asia/Manila';
    const live = data.entries.filter((e) => !e.voided);
    const mCache = new Map(); const mOf = (e) => { let k = mCache.get(e); if (!k) { k = periodKey(e.occurred_at, 'month', tz); mCache.set(e, k); } return k; };
    const isCover = (e) => String(e.note || '').indexOf('Covered by') === 0;
    const envs = data.envelopes.filter((v) => v.active !== false).sort((a, b) => a.sort - b.sort).map((v) => {
      const key = periodKey(now, v.period, tz);
      const inPeriod = (e) => v.period === 'event' || periodKey(e.occurred_at, v.period, tz) === key;
      let spent = 0, moved = 0, bal = 0, stuffed = 0, stuffedMonth = 0, stuffedWeek = 0, ever = false, spentMonth = 0, carry = 0;
      const mKey = periodKey(now, 'month', tz); const wKey = periodKey(now, 'week', tz);
      live.forEach((e) => {
        const amt = Number(e.amount);
        const old = mOf(e) < mKey;          // from an earlier month, so it is part of what the envelope carried in
        // Money given to cover an overspend is extra. It does not count as this month's fill.
        if (e.kind === 'stuff' && e.envelope === v.id) { bal += amt; ever = true; if (old) carry += amt; if (inPeriod(e)) stuffed += amt; if (!isCover(e)) { if (mOf(e) === mKey) stuffedMonth += amt; if (periodKey(e.occurred_at, 'week', tz) === wKey) stuffedWeek += amt; } }
        if (e.kind === 'expense' && e.envelope === v.id) { bal -= amt; if (old) carry -= amt; if (inPeriod(e)) spent += amt; if (mOf(e) === mKey) spentMonth += amt; }
        if (e.kind === 'env_move' && e.to_envelope === v.id) { bal += amt; ever = true; if (old) carry += amt; if (inPeriod(e)) moved += amt; }
        if (e.kind === 'env_move' && e.from_envelope === v.id) { bal -= amt; if (old) carry -= amt; if (inPeriod(e)) moved -= amt; }
      });
      const plan = Number(v.plan);
      return Object.assign({}, v, { plan: plan, spent: r2(spent), moved: r2(moved), stuffed: r2(stuffed), stuffedMonth: r2(stuffedMonth), stuffedWeek: r2(stuffedWeek), spentMonth: r2(spentMonth), monthPlan: r2(v.period === 'week' ? plan * 52 / 12 : (v.period === 'month' ? plan : 0)), everStuffed: ever, left: r2(bal), carry: r2(carry), inPeriod: inPeriod });
    });
    const accounts = data.accounts.slice().sort((a, b) => a.sort - b.sort).map((a) => {
      let bal = Number(a.opening);
      live.forEach((e) => {
        if (new Date(e.occurred_at) < new Date(a.opening_at)) return;
        const amt = Number(e.amount);
        if (e.kind === 'expense' && e.account === a.id) bal -= amt;
        if ((e.kind === 'money_in' || e.kind === 'send') && e.to_account === a.id) bal += amt;
        if (e.kind === 'transfer' && e.to_account === a.id) bal += amt;
        if (e.kind === 'transfer' && e.from_account === a.id) bal -= amt;
        if (e.kind === 'writeoff' && e.account === a.id) bal -= amt;
      });
      return Object.assign({}, a, { balance: r2(bal) });
    });
    const monthKey = periodKey(now, 'month', tz);
    const bills = data.bills.filter((b) => b.active !== false).sort((a, b) => a.sort - b.sort).map((b) => {
      const nm = String(b.name || '').trim().toLowerCase();
      const paid = live.find((e) => e.kind === 'expense' && e.bill_id === b.id && periodKey(e.occurred_at, 'month', tz) === monthKey) ||
        live.find((e) => e.kind === 'expense' && !e.bill_id && e.envelope === 'bills' && String(e.note || '').trim().toLowerCase() === nm && periodKey(e.occurred_at, 'month', tz) === monthKey);
      return Object.assign({}, b, { paidEntry: paid || null });
    });
    const spendable = accounts.filter((a) => a.id === 'bank' || a.id === 'cash').reduce((s, a) => s + a.balance, 0);
    const inEnvelopes = envs.reduce((s, v) => s + Math.max(0, v.left), 0);
    const events = (data.events || []).slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const activeEvent = events.find((e) => e.status !== 'closed' && e.status !== 'cancelled') || null;
    const reserved = r2(events.filter((e) => e.status === 'funded').reduce((s, e) => s + Number(e.approved || 0), 0));
    const pool = Math.max(0, r2(spendable - inEnvelopes)); const unbacked = Math.max(0, r2(inEnvelopes - spendable));
    const today = tzParts(now, tz).d;
    const dueDay = (b) => { const m = /(\d+)(st|nd|rd|th)/.exec(b.due_note || ''); if (m) return +m[1]; return /end of/i.test(b.due_note || '') ? 28 : 0; };
    const unpaid = bills.filter((b) => !b.paidEntry);
    const dueSoon = unpaid.filter((b) => dueDay(b) - today <= 7).reduce((s, b) => s + Number(b.amount), 0);
    const unpaidAll = unpaid.reduce((s, b) => s + Number(b.amount), 0);
    const by = {}; envs.forEach((v) => { by[v.id] = v; });
    // What each envelope needs right now, in the order money should go.
    const needs = [];
    // Monthly envelopes fill for the whole month unless the dashboard switch is set to one week at a time.
    const byWeek = data.settings.fill_mode === 'week';
    // Each envelope fills back up to its plan. What was left over from last month counts toward that.
    // An envelope that ended last month over still gets its normal plan, so the overspend carries unless it is covered.
    const room = (v) => Math.max(0, r2(v.plan - Math.max(0, v.carry) - v.stuffedMonth));
    const monthNeed = (v) => (byWeek ? Math.max(0, r2(Math.min(v.plan * 12 / 52 - v.stuffedWeek, room(v)))) : room(v));
    if (by.everyday) needs.push({ id: 'everyday', need: by.everyday.period === 'week' ? Math.max(0, r2(by.everyday.plan - by.everyday.stuffedWeek)) : monthNeed(by.everyday) });
    if (by.bills) needs.push({ id: 'bills', need: Math.max(0, r2(unpaidAll - Math.max(0, by.bills.left))) });
    ['family', 'extras'].forEach((id) => { const v = by[id]; if (v) needs.push({ id: id, need: monthNeed(v) }); });
    const weekNeed = r2(needs.reduce((s, n) => s + n.need, 0));
    // Split what is ready to stuff across those needs.
    // Savings money that came with a send and has not been moved to Savings yet. It is not spending money.
    const movedBy = {}; live.forEach((e) => { if (e.kind === 'transfer' && e.meta && e.meta.send_id) { const k = e.meta.send_id + '|' + (e.to_account === 'overflow' ? 'overflow' : 'savings'); movedBy[k] = r2((movedBy[k] || 0) + Number(e.amount)); } });
    // For each send the Overflow part is listed before the savings part. Her card takes the last one, so savings is asked for first.
    const pendingSaves = []; live.filter((e) => e.kind === 'send' && e.meta).forEach((e) => { ['overflow', 'savings'].forEach((dest) => { const amt = r2(Number(e.meta[dest] || 0) - (movedBy[e.id + '|' + dest] || 0)); if (amt > 0) pendingSaves.push({ id: e.id, dest: dest, amount: amt, sent: Number(e.amount), plan: r2(Number(e.meta.plan || 0)), target: e.meta.target || '', at: e.occurred_at }); }); });
    const tp = tzParts(now, tz); const dim = new Date(Date.UTC(tp.y, tp.m, 0)).getUTCDate(); const weeksAfter = Math.floor((dim - tp.d) / 7);
    const monthLeft = r2(envs.filter((v) => v.period !== 'event').reduce((s, v) => s + (v.id === 'bills' ? Math.max(0, unpaidAll - Math.max(0, v.left)) : (v.period === 'week' ? Math.max(0, v.plan - v.stuffedWeek) + v.plan * weeksAfter : room(v))), 0));
    // Money left in Everyday, Family and Extras at the end of last month. It already counts toward this month's fill.
    // Once this month is fully covered, the same amount is offered to the savings jar, one time, and only she can confirm the move.
    const leftovers = envs.filter((v) => v.period === 'month' && v.id !== 'bills' && v.carry > 0).map((v) => ({ id: v.id, name: v.name, amount: v.carry }));
    const leftoverTotal = r2(leftovers.reduce((s, x) => s + x.amount, 0));
    const sendPending = r2(pendingSaves.reduce((s, x) => s + x.amount, 0)); const sendPendingSav = r2(pendingSaves.filter((x) => x.dest === 'savings').reduce((s, x) => s + x.amount, 0));
    const savAcct = accounts.find((a) => a.id === 'savings'); const jarRoom = savAcct ? Math.max(0, r2((Number(data.settings.savings_goal) || 100000) - savAcct.balance - sendPendingSav)) : 0;
    const rewardDone = live.some((e) => e.kind === 'transfer' && e.meta && e.meta.reward === monthKey);
    let reward = rewardDone ? 0 : r2(Math.min(leftoverTotal, Math.max(0, pool - reserved - sendPending - monthLeft), jarRoom)); if (reward < 50) reward = 0;
    if (reward > 0) pendingSaves.unshift({ id: 'reward', dest: 'savings', amount: reward, sent: 0, plan: 0, target: '', at: new Date(now).toISOString(), reward: monthKey, from: monthLabel(prevMonthKey(monthKey)) });
    const pendingSav = r2(pendingSaves.filter((x) => x.dest === 'savings').reduce((s, x) => s + x.amount, 0));
    const pendingTotal = r2(pendingSaves.reduce((s, x) => s + x.amount, 0));
    const free = Math.max(0, r2(pool - reserved - pendingTotal));
    // One record a month, built from every entry: what was spent, sent and saved, and how each envelope and account moved.
    const openAt = {}; accounts.forEach((a) => { openAt[a.id] = new Date(a.opening_at).getTime(); });
    const months = {}; const M = (k) => months[k] || (months[k] = { spent: {}, total: 0, sent: 0, savIn: 0, savOut: 0, savSpent: 0, writeoff: 0, env: {}, acct: {}, fill: {}, count: 0 });
    M(monthKey);
    live.forEach((e) => { const m = M(mOf(e)); const a = Number(e.amount); const at = new Date(e.occurred_at).getTime(); m.count++;
      const E = (id, x) => { if (id) m.env[id] = r2((m.env[id] || 0) + x); }; const A = (id, x) => { if (id && !(at < openAt[id])) m.acct[id] = r2((m.acct[id] || 0) + x); };
      if (e.kind === 'expense') { m.spent[e.envelope] = r2((m.spent[e.envelope] || 0) + a); m.total = r2(m.total + a); E(e.envelope, -a); A(e.account, -a); if (e.account === 'savings') m.savSpent = r2(m.savSpent + a); }
      if (e.kind === 'stuff') { E(e.envelope, a); m.fill[e.envelope] = r2((m.fill[e.envelope] || 0) + a); }
      if (e.kind === 'env_move') { E(e.to_envelope, a); E(e.from_envelope, -a); }
      if (e.kind === 'money_in' || e.kind === 'send') { A(e.to_account, a); if (e.kind === 'send') m.sent = r2(m.sent + a); if (e.to_account === 'savings') m.savIn = r2(m.savIn + a); }
      if (e.kind === 'transfer') { A(e.to_account, a); A(e.from_account, -a); if (e.to_account === 'savings') m.savIn = r2(m.savIn + a); if (e.from_account === 'savings') m.savOut = r2(m.savOut + a); }
      if (e.kind === 'writeoff') { A(e.account, -a); m.writeoff = r2(m.writeoff + a); }
    });
    const monthKeys = Object.keys(months).sort().reverse();
    let rest = free; const alloc = {};
    needs.forEach((n) => { const give = Math.min(rest, n.need); if (give > 0) { alloc[n.id] = r2((alloc[n.id] || 0) + give); rest = r2(rest - give); } });
    const queue = envs.filter((v) => alloc[v.id] >= 50).map((v) => { const notes = Math.floor(alloc[v.id] / 50) * 50; return { id: v.id, notes: notes, coins: r2(alloc[v.id] - notes), total: alloc[v.id] }; });
    // Use the true difference, not the figure clamped at zero: if envelopes hold more than Checking and Cash, that gap is part of what is short.
    const spare = r2((spendable - inEnvelopes) - reserved - pendingTotal - monthLeft);
    const billsTotal = r2(bills.reduce((s, b) => s + Number(b.amount), 0));
    const nextNeed = r2(billsTotal + envs.filter((v) => v.id !== 'bills' && v.period !== 'event').reduce((s, v) => s + v.monthPlan, 0));
    const nextHave = r2(Math.max(0, Math.min(nextNeed, spare)));
    const MONTHS = MONTH_NAMES;
    const sentToday = live.some((e) => { if (e.kind !== 'send' || e.event_id || /^For /.test(e.note || '')) return false; const x = tzParts(new Date(e.occurred_at), tz); return x.y === tp.y && x.m === tp.m && x.d === tp.d; });
    const sendsLeft = Math.max(1, weeksAfter + (sentToday ? 0 : 1));      // one send a week on today's weekday; today's counts only if it has not been logged yet
    // Anything this month still lacks comes first and in full. Next month is spread over the sends that are left.
    const perSend = Math.ceil((Math.max(0, -spare) + Math.max(0, nextNeed - Math.max(0, spare)) / sendsLeft) / 50) * 50;
    const next = { name: MONTHS[tp.m % 12], thisName: MONTHS[tp.m - 1], need: nextNeed, have: nextHave, left: r2(nextNeed - nextHave), pct: nextNeed ? Math.round(nextHave / nextNeed * 100) : 0, ready: nextNeed > 0 && nextHave >= nextNeed, dim: dim, day: tp.d };
    return { tz: tz, envs: envs, accounts: accounts, bills: bills, live: live, pool: free, needs: needs, weekNeed: weekNeed, suggestSend: Math.max(0, Math.ceil((weekNeed - free) / 50) * 50), queue: queue, events: events, activeEvent: activeEvent, pendingSaves: pendingSaves, pendingTotal: pendingTotal, pendingSav: pendingSav, unbacked: unbacked, monthKey: monthKey, months: months, monthKeys: monthKeys, leftovers: leftovers, leftoverTotal: leftoverTotal, reward: reward, spare: spare, next: next, perSend: perSend, sendsLeft: sendsLeft, sentToday: sentToday, queueTotal: r2(queue.reduce((s, q) => s + q.total, 0)) };
  }

  function seqOf(amount) {
    const out = []; let rest = amount; const big = Math.max(0, Math.floor(amount / 1000) - 1);
    for (let i = 0; i < big; i++) out.push(1000); rest -= big * 1000;
    [500, 200, 100, 50].forEach((d) => { while (rest >= d) { out.push(d); rest -= d; } });
    return out;
  }

  function guessEnvelope(text, rules) {
    const n = ' ' + String(text || '').toLowerCase() + ' ';
    if (n.trim().length < 3) return '';
    for (const r of (rules || [])) { if ((r.words || []).some((w) => n.indexOf(String(w).toLowerCase()) !== -1)) return r.envelope; }
    return '';
  }

  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
      else cell += ch;
    }
    row.push(cell); if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows;
  }
  // Reads a Remitly transfer history file. Every column is kept in "raw".
  function parseRemitly(text) {
    const rows = parseCsv(String(text || '').replace(/^\uFEFF/, ''));
    const head = (rows[0] || []).map((h, i) => (i === 0 ? 'Sender' : h.trim()));
    if (head.indexOf('Reference Number') < 0 || head.indexOf('Amount received') < 0) throw new Error('That does not look like a Remitly transfer history file. Nothing was imported.');
    const money = (s, cur) => { const m = /(-?[\d,]*\.?\d+)\s*([A-Z]{3})?/.exec(s || ''); return m && (!cur || m[2] === cur) ? Number(m[1].replace(/,/g, '')) : null; };
    return rows.slice(1).map((r) => {
      const raw = {}; head.forEach((h, i) => { raw[h] = r[i] === undefined ? '' : r[i]; });
      const day = (raw['Submitted on'] || '').slice(0, 10); const php = money(raw['Amount received']);
      if (!raw['Reference Number'] || !/^\d{4}-\d{2}-\d{2}$/.test(day) || php === null) return null;
      return { source_id: raw['Reference Number'], sent_at: day + 'T12:00:00Z', usd: money(raw['Amount sent'], 'USD'), php: php, status: String(raw.Status || '').toLowerCase(), raw: raw };
    }).filter((x) => x);
  }

  // ---------- talking to the database ----------
  function realApi(cfg) {
    const timed = (url, opts) => { const c = new AbortController(); const timer = setTimeout(() => c.abort(), 15000); return fetch(url, Object.assign({}, opts, { signal: c.signal })).finally(() => clearTimeout(timer)); };
    const sb = window.supabase.createClient(cfg.url, cfg.key, { global: { fetch: timed } });
    const must = (res) => { if (res.error) throw new Error(res.error.message); return res.data; };
    return {
      demo: false,
      async session() { const s = must(await sb.auth.getSession()); return s.session ? s.session.user : null; },
      async signIn(email, password) { const res = await sb.auth.signInWithPassword({ email: email, password: password }); if (res.error) throw new Error(res.error.message); return res.data.user; },
      async signOut() { await sb.auth.signOut(); },
      async loadAll() {
        // Balances are worked out from every entry ever made, so entries are read in pages until there are no more.
        const allEntries = async () => { const out = []; for (let from = 0; ; from += 1000) { const rows = must(await sb.from('entries').select('*').order('occurred_at', { ascending: false }).order('id', { ascending: false }).range(from, from + 999)); out.push.apply(out, rows); if (rows.length < 1000) break; } return out; };
        const [profiles, accounts, envelopes, bills, settings, entries, requests, log, events, sends, history, checks] = await Promise.all([
          sb.from('profiles').select('*'), sb.from('accounts').select('*'), sb.from('envelopes').select('*'), sb.from('bills').select('*'),
          sb.from('settings').select('*'), allEntries(),
          sb.from('requests').select('*').order('created_at', { ascending: false }).limit(200),
          sb.from('change_log').select('*').order('at', { ascending: false }).limit(50),
          sb.from('events').select('*').order('created_at', { ascending: false }).limit(100),
          sb.from('sends').select('*').order('sent_at', { ascending: false }).limit(1000),
          sb.from('history').select('month,account,note,amount,category').limit(1000),
          sb.from('balance_checks').select('id,created_at,counted,expected').order('created_at', { ascending: false }).limit(30)
        ]);
        const soft = (res) => (res.error ? [] : res.data);
        const st = {}; must(settings).forEach((r) => { st[r.key] = r.value; });
        return { profiles: must(profiles), accounts: must(accounts), envelopes: must(envelopes), bills: must(bills), settings: st, entries: entries, requests: must(requests), log: must(log), events: must(events), sends: soft(sends), history: soft(history), checks: soft(checks) };
      },
      async addEntry(row) { return must(await sb.from('entries').insert(row).select().single()); },
      async updateEntry(id, patch) { return must(await sb.from('entries').update(patch).eq('id', id).select().single()); },
      async addRequest(row) { return must(await sb.from('requests').insert(row).select().single()); },
      async updateRequest(id, patch) { return must(await sb.from('requests').update(patch).eq('id', id).select().single()); },
      async addLog(row) { return must(await sb.from('change_log').insert(row).select().single()); },
      async addEvent(row) { return must(await sb.from('events').insert(row).select().single()); },
      async updateEvent(id, patch) { return must(await sb.from('events').update(patch).eq('id', id).select().single()); },
      async addCheck(row) { return must(await sb.from('balance_checks').insert(row).select().single()); },
      async updateEnvelope(id, patch) { return must(await sb.from('envelopes').update(patch).eq('id', id).select().single()); },
      async upsertSends(rows) { return must(await sb.from('sends').upsert(rows, { onConflict: 'source_id' }).select('id')); },
      async updateSend(id, patch) { return must(await sb.from('sends').update(patch).eq('id', id).select().single()); },
      async setSetting(key, value) { return must(await sb.from('settings').upsert({ key: key, value: value }, { onConflict: 'key' }).select()); }
    };
  }

  // A pretend database with made up numbers, used by ?demo=april and ?demo=daddy. Nothing is saved.
  // A database that lives in memory only. The demo and practice mode both use it, so nothing in them is ever saved.
  function memoryStore(db, me, id) {
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const mk = (o) => Object.assign({ id: id(), created_at: new Date().toISOString(), created_by: me, occurred_at: new Date().toISOString(), note: '', unsure: false, voided: false, edit_note: '', envelope: null, from_envelope: null, to_envelope: null, account: null, to_account: null, from_account: null, bill_id: null, event_id: null }, o);
    const ops = {
      async addEntry(row) { if (row.id && db.entries.some((x) => x.id === row.id)) throw new Error('duplicate key value violates unique constraint'); const e = mk(row); db.entries.unshift(e); return clone(e); },
      async updateEntry(i, patch) { const e = db.entries.find((x) => x.id === i); Object.assign(e, patch); return clone(e); },
      async addRequest(row) { const r = Object.assign({ id: id(), created_at: new Date().toISOString(), created_by: me, status: 'open', payload: {}, answer_note: '' }, row); db.requests.unshift(r); return clone(r); },
      async updateRequest(i, patch) { const r = db.requests.find((x) => x.id === i); Object.assign(r, patch); return clone(r); },
      async addLog(row) { const l = Object.assign({ id: id(), at: new Date().toISOString(), by: me }, row); db.log.unshift(l); return clone(l); },
      async addEvent(row) { const e = Object.assign({ id: id(), created_at: new Date().toISOString(), created_by: me, status: 'asked', approved: null, answer_note: '' }, row); db.events.unshift(e); return clone(e); },
      async updateEvent(i, patch) { const e = db.events.find((x) => x.id === i); Object.assign(e, patch); return clone(e); },
      async addCheck(row) { db.checks.unshift(Object.assign({ id: id(), created_at: new Date().toISOString() }, row || {})); return {}; },
      async updateSend(i, patch) { const s = db.sends.find((x) => x.id === i); Object.assign(s, patch); return clone(s); },
      async updateEnvelope(i, patch) { const v = db.envelopes.find((x) => x.id === i); Object.assign(v, patch); return clone(v); },
      async setSetting(key, value) { db.settings[key] = value; return {}; },
      async upsertSends(rows) { rows.forEach((r) => { const old = db.sends.find((x) => x.source_id === r.source_id); if (old) Object.assign(old, r); else db.sends.push(Object.assign({ id: id() }, r)); }); return rows; }
    };
    return { mk: mk, ops: ops, loadAll: async () => clone(db) };
  }

  // Practice mode: signs in for real, copies your numbers once, then keeps every change in memory.
  function practiceApi(real) {
    let mem = null, user = null, seq = 0; const id = () => '00000000-0000-4000-8000-' + String(++seq).padStart(12, '0');
    const api = {
      demo: true, practice: true,
      async session() { user = await real.session(); return user; },
      async signIn(e, p) { user = await real.signIn(e, p); return user; },
      async signOut() { mem = null; return real.signOut(); },
      async loadAll() { if (!mem) mem = memoryStore(JSON.parse(JSON.stringify(await real.loadAll())), user.id, id); return mem.loadAll(); }
    };
    ['addEntry', 'updateEntry', 'addRequest', 'updateRequest', 'addLog', 'addEvent', 'updateEvent', 'addCheck', 'updateEnvelope', 'setSetting', 'upsertSends', 'updateSend'].forEach((k) => { api[k] = function () { return mem.ops[k].apply(null, arguments); }; });
    return api;
  }

  function demoApi(role) {
    let seq = 0; const id = () => 'demo-' + (++seq);
    const me = role === 'daddy' ? 'u-admin' : 'u-april';
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const db = {
      profiles: [{ id: 'u-admin', role: 'daddy', display_name: 'Sam' }, { id: 'u-april', role: 'april', display_name: 'Alex' }],
      accounts: [{ id: 'bank', name: 'GoTyme Checking', opening: 12000, opening_at: ago(1000), sort: 1 }, { id: 'savings', name: 'GoTyme Savings', opening: 50000, opening_at: ago(1000), sort: 2 }, { id: 'overflow', name: 'GoTyme Overflow', opening: 300, opening_at: ago(1000), sort: 3 }, { id: 'cash', name: 'Cash on hand', opening: 1500, opening_at: ago(1000), sort: 4 }, { id: 'mari', name: 'MariBank', opening: 50, opening_at: ago(1000), sort: 5 }],
      envelopes: [{ id: 'bills', name: 'Bills', plan: 20000, period: 'month', hint: 'The same every month', protected_out: true, protected_in: false, active: true, sort: 1 }, { id: 'everyday', name: 'Everyday', plan: 3000, period: 'week', hint: 'Food and getting around', protected_out: false, protected_in: false, active: true, sort: 2 }, { id: 'family', name: 'Family', plan: 5000, period: 'month', hint: 'For someone in the family', protected_out: false, protected_in: false, active: true, sort: 3 }, { id: 'extras', name: 'Extras', plan: 9000, period: 'month', hint: 'A treat for me', protected_out: false, protected_in: true, active: true, sort: 4 }, { id: 'events', name: 'Events', plan: 0, period: 'event', hint: 'A trip or celebration', protected_out: true, protected_in: false, active: true, sort: 5 }],
      bills: [{ id: 'b1', name: 'Rent', amount: 2500, due_note: 'Due the 18th', active: true, sort: 1 }, { id: 'b2', name: 'Internet', amount: 1400, due_note: 'Due the 1st', active: true, sort: 2 }, { id: 'b3', name: 'Phone', amount: 4900, due_note: 'Due the 2nd', active: true, sort: 3 }],
      settings: { savings_goal: 100000, timezone: 'Asia/Manila', guess_rules: [{ envelope: 'bills', words: ['rent', 'internet', 'phone'] }, { envelope: 'everyday', words: ['grocer', 'lunch', 'dinner', 'snack', 'grab'] }, { envelope: 'family', words: ['mama', 'papa', 'gift', 'birthday'] }, { envelope: 'extras', words: ['skincare', 'shopee', 'nails'] }] },
      entries: [], requests: [], log: [], events: [], checks: [],
      sends: [{ id: 's1', source_id: 'R1', sent_at: ago(24 * 40), usd: 300, php: 17000, status: 'delivered', raw: { Recipient: 'Alex' } }, { id: 's2', source_id: 'R2', sent_at: ago(24 * 75), usd: 900, php: 52000, status: 'delivered', raw: { Recipient: 'Alex' } }, { id: 's3', source_id: 'R3', sent_at: ago(24 * 76), usd: 50, php: 2900, status: 'canceled', raw: { Recipient: 'Alex' } }],
      history: [['2026-09-01', 'Needs', 21000], ['2026-09-01', 'Wants', 9000], ['2026-10-01', 'Needs', 20000], ['2026-10-01', 'Extra', 31000], ['2026-11-01', 'Needs', 22000], ['2026-11-01', 'Wants', 12000], ['2026-11-01', 'Cash-In', 5000]].map((h) => ({ month: h[0], category: h[1], amount: h[2], account: 'CHK', note: 'Sample' }))
    };
    const mem = memoryStore(db, me, id); const mk = mem.mk;
    db.entries.push(mk({ kind: 'expense', amount: 450, note: 'Groceries', envelope: 'everyday', account: 'bank', created_by: 'u-april', occurred_at: ago(5) }));
    db.entries.push(mk({ kind: 'expense', amount: 1200, note: 'Cabinet', envelope: 'everyday', account: 'bank', unsure: true, created_by: 'u-april', occurred_at: ago(20) }));
    db.requests.push({ id: id(), created_at: ago(3), created_by: 'u-april', kind: 'extra', title: 'Dance class', amount: 1200, payload: {}, status: 'open', answer_note: '' });
    const gone = () => typeof window !== 'undefined' && window.BINDER_TEST_OFFLINE;
    const guard = (api) => { Object.keys(api).forEach((k) => { const fn = api[k]; if (typeof fn === 'function' && k !== 'signOut') api[k] = async function () { if (gone()) throw new Error('TypeError: Failed to fetch'); return fn.apply(api, arguments); }; }); return api; };
    return guard(Object.assign({
      demo: true,
      async session() { return { id: me, email: role + '@demo' }; },
      async signIn() { return { id: me }; },
      async signOut() {},
      loadAll: mem.loadAll
    }, mem.ops));
  }

  // The preview copy of the app lives in its own folder and always runs in practice mode.
  const PREVIEW = typeof window !== 'undefined' && /\/preview\//.test(window.location.pathname);

  // ---------- state ----------
  const S = {
    api: null, user: null, me: null, admin: null, data: null, c: null,
    screen: 'loading', tab: 'home', view: null, openEnv: null, busy: false, error: '', flash: '',
    theme: 0, showThemes: false,
    add: { amount: '', note: '', envelope: 'everyday', touched: false, unsure: false, account: 'bank', more: false, err: '' },
    move: { to: '', amount: '', err: '' },
    ask: { title: '', amount: '', err: '' },
    login: { email: '', password: '', err: '' },
    stuff: null, send: { amount: '', plan: '', touched: false, purpose: '', err: '' }, sound: true, saveLater: false, lastSave: null,
    ev: { form: false, name: '', amount: '', err: '' },
    chk: { vals: {}, done: false, open: '', fix: null, recorded: [] },
    done: [], planEdit: null, evAmt: {}, imp: '', confirmReset: false,
    offline: false, flushing: false, greet: null
  };
  const THEMES = [
    { name: 'Cotton Candy', ground: '#F6F9FF', main: '#BCDDFB', soft: '#FDE7EF', accent: '#FBD0DF', strong: '#EE7FA8', deep: '#9C2B5B', line: '#DCE6F5' },
    { name: 'Cinnamoroll', ground: '#F3F8FF', main: '#BCDDFB', soft: '#E3F0FF', accent: '#CFE3FA', strong: '#5AA9F0', deep: '#1F4E9C', line: '#D5E3F5' },
    { name: 'Kirby', ground: '#FFF7FA', main: '#FBD0DF', soft: '#FDE7EF', accent: '#FBD0DF', strong: '#EE7FA8', deep: '#9C2B5B', line: '#F3DCE6' },
    { name: 'Matcha Latte', ground: '#FAF9EF', main: '#CFE3B8', soft: '#EEF4E1', accent: '#D5E6BE', strong: '#9CC27A', deep: '#3F6B2A', line: '#E1E8CF' }
  ];
  const store = { get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } } };

  const adminName = () => (S.admin && S.admin.display_name) || 'your partner';
  const isAdmin = () => !!S.me && S.me.role === 'daddy';
  const showAprilView = () => !isAdmin() || S.view === 'april';
  const envById = (id) => S.c.envs.find((v) => v.id === id);
  const envName = (id) => { const v = S.data.envelopes.find((x) => x.id === id); return v ? v.name : 'No envelope'; };
  const acctName = (id) => { const a = S.data.accounts.find((x) => x.id === id); return a ? a.name : ''; };
  const leftText = (n) => n < 0 ? P(-n) + ' over' : P(n);
  // Before an envelope has ever been filled, money spent from it is not "over". It is just spent before filling.
  const envText = (v) => (!v.everStuffed && v.left < 0 ? P(-v.left) + ' spent before filling' : leftText(v.left));

  function recompute() { S.c = compute(S.data, new Date()); }

  // ---------- working without a connection ----------
  // Expenses added with no signal wait in an outbox on this device and send by themselves later.
  const isNet = (e) => (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed|network request failed|fetch failed|abort|timed out|network connection/i.test(String((e && e.message) || e || ''));
  const uuid = () => (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  const readJson = (k, d) => { try { const v = JSON.parse(store.get(k) || 'null'); return v === null ? d : v; } catch (e) { return d; } };
  const outboxAll = () => readJson('binder-outbox', []);
  const outbox = () => (S.api && S.api.practice ? [] : outboxAll().filter((x) => S.user && x.user === S.user.id));
  const outboxDrop = (id) => store.set('binder-outbox', JSON.stringify(outboxAll().filter((x) => x.row.id !== id)));
  const outboxPatch = (id, patch) => store.set('binder-outbox', JSON.stringify(outboxAll().map((x) => (x.row.id === id ? Object.assign({}, x, patch) : x))));
  function outboxAdd(row) { const q = outboxAll(); q.push({ user: S.user.id, row: row, failed: '' }); store.set('binder-outbox', JSON.stringify(q)); }
  function withOutbox(data) {
    const have = {}; data.entries.forEach((e) => { have[e.id] = true; });
    const waiting = outbox().filter((x) => !have[x.row.id]).map((x) => Object.assign({ created_at: x.row.occurred_at, created_by: S.user.id, note: '', unsure: false, voided: false, edit_note: '', envelope: null, from_envelope: null, to_envelope: null, account: null, to_account: null, from_account: null, bill_id: null, event_id: null, pending: true, failed: x.failed || '' }, x.row));
    return Object.assign({}, data, { entries: waiting.concat(data.entries.filter((e) => !e.pending)) });
  }
  function settle() {
    S.me = S.data.profiles.find((p) => p.id === S.user.id) || null;
    S.admin = S.data.profiles.find((p) => p.role === 'daddy') || null;
    recompute();
  }
  // Puts the outbox on top of what is on screen without asking the network.
  function applyLocal() { S.data = withOutbox(S.data); settle(); }

  async function refresh() {
    let data;
    try {
      if (!S.api) throw new Error('Failed to fetch');
      data = await S.api.loadAll(); S.offline = false;
      // If the saved copy no longer fits on the device, drop it so an old one is never shown as current.
      if (!S.api.practice && !store.set('binder-data-' + S.user.id, JSON.stringify(Object.assign({}, data, { history: [], sends: (data.sends || []).slice(0, 40) })))) { try { window.localStorage.removeItem('binder-data-' + S.user.id); } catch (e) {} }
      store.set('binder-last-user', JSON.stringify({ id: S.user.id, email: S.user.email || '' }));
    } catch (e) {
      if (!isNet(e)) throw e;
      data = S.api && S.api.practice ? null : readJson('binder-data-' + S.user.id, null); if (!data) throw e;
      S.offline = true;
    }
    S.data = withOutbox(data); settle();
  }

  // Sends whatever is waiting. Each expense carries its own id, so one that already arrived is never added twice.
  async function flush() {
    if (!S.api || S.api.practice || !S.user || S.flushing) return 0;
    const q = outbox().filter((x) => !x.failed); if (!q.length) return 0;
    S.flushing = true; let sent = 0;
    try {
      await S.api.session();
      for (const item of q) {
        try { await S.api.addEntry(item.row); outboxDrop(item.row.id); sent++; }
        catch (e) {
          const m = String((e && e.message) || '');
          if (/duplicate key|already exists|23505/i.test(m)) { outboxDrop(item.row.id); sent++; }
          else if (isNet(e) || /jwt|expired|401/i.test(m)) break;
          else outboxPatch(item.row.id, { failed: m || 'It could not be saved.' });
        }
      }
    } catch (e) { /* still no connection */ }
    S.flushing = false; return sent;
  }

  let syncing = false;
  async function sync() {
    if (syncing || S.busy || S.screen !== 'app' || !S.user) return;
    if (!S.api) { if (navigator.onLine !== false) window.location.reload(); return; }
    if (!S.offline && !outbox().some((x) => !x.failed)) return;
    const el = document.activeElement; if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
    syncing = true;
    try { const n = await flush(); await refresh(); if (n) S.flash = n === 1 ? 'Your waiting expense was sent.' : 'Your ' + n + ' waiting expenses were sent.'; render(); } catch (e) { /* try again later */ }
    syncing = false;
  }

  async function run(fn) {
    if (S.busy) return;
    S.busy = true; S.error = ''; S.flash = ''; if (S.tab !== 'activity') S.removed = null;
    try { await fn(); } catch (e) {
      if (isNet(e)) { S.offline = true; S.error = 'No connection right now. That one needs the internet, so nothing was saved. Try again when you have signal.'; }
      else S.error = (e && e.message) || 'Something went wrong. Nothing was saved.';
    }
    S.busy = false; render();
  }

  // ---------- screens ----------
  function offlineBar() {
    if (S.screen !== 'app' || !S.user) return '';
    const q = outbox(); const wait = q.filter((x) => !x.failed).length; const bad = q.length - wait;
    if (!S.offline && !q.length) return '';
    const text = (S.offline ? 'No connection. You can still add expenses, and they send by themselves when you are back online.' : '') + (wait ? ' ' + wait + (wait === 1 ? ' expense is' : ' expenses are') + ' waiting to send.' : '') + (bad ? ' ' + bad + (bad === 1 ? ' expense' : ' expenses') + ' could not be sent. Open Activity to see.' : '');
    return '<div class="offbar" role="status"><span>' + esc(text.trim()) + '</span>' + (S.offline || wait ? '<button data-act="sync-now">Try now</button>' : '') + '</div>';
  }

  function shell(inner, nav) {
    const t = THEMES[S.theme] || THEMES[0];
    const vars = isAdmin() && !showAprilView() ? '' : ['ground', 'main', 'soft', 'accent', 'strong', 'deep', 'line'].map((k) => '--' + k + ':' + t[k]).join(';');
    return '<div class="' + (isAdmin() && !showAprilView() ? 'dash' : 'binder') + '" style="' + vars + '">' +
      (S.api && S.api.practice ? '<div class="demo practice"><span>' + (PREVIEW ? 'Preview of the next version, in practice mode.' : 'Practice mode.') + ' This is a copy of your numbers. Nothing you do here is saved, and ' + esc(S.data ? aprilName() : 'April') + ' never sees it. Reload to start over.</span><a href="./">' + (PREVIEW ? 'Go to the live app' : 'Leave practice mode') + '</a></div>' : (S.api && S.api.demo ? '<div class="demo">Demo with made up numbers. Nothing is saved.</div>' : '')) +
      (isAdmin() && showAprilView() ? '<div class="viewbar"><span>You are looking at the binder view.</span><button data-act="view" data-id="dash">Back to my dashboard</button></div>' : '') +
      offlineBar() +
      (S.error ? '<div class="err" role="alert">' + esc(S.error) + '</div>' : '') +
      inner + (nav || '') + '</div>';
  }

  function loginScreen() {
    return '<div class="login"><img src="icons/april-v2/binder-192.png" alt=""><h1>April\'s Binder</h1>' +
      '<form data-form="login"><label for="li-email">Email</label><input id="li-email" type="email" autocomplete="username" autocapitalize="none" value="' + esc(S.login.email) + '" data-bind="login.email">' +
      '<label for="li-pass">Password</label><input id="li-pass" type="password" autocomplete="current-password" data-bind="login.password">' +
      (S.login.err ? '<div class="err" role="alert">' + esc(S.login.err) + '</div>' : '') +
      '<button class="btn primary" type="submit"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Signing in' : 'Sign in') + '</button></form></div>';
  }

  function notMember() {
    return '<div class="login"><img src="icons/april-v2/binder-192.png" alt=""><h1>April\'s Binder</h1><p>This login is not set up for the binder.</p><button class="btn" data-act="signout">Sign out</button></div>';
  }

  function aprilNav() {
    const item = (id, label, icon, big) => '<button class="tab' + (S.tab === id || (id === 'home' && S.tab === 'savings') ? ' on' : '') + (big ? ' big' : '') + '" data-act="tab" data-id="' + id + '"' + (S.tab === id ? ' aria-current="page"' : '') + '>' + icon + '<span>' + label + '</span></button>';
    const ic = (d) => '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
    return '<nav class="tabs" aria-label="Main">' +
      item('home', 'Binder', ic('<rect x="6" y="3" width="13" height="18" rx="2"/><path d="M4 7h3M4 12h3M4 17h3"/>')) +
      item('activity', 'Activity', ic('<path d="M7 3h10v18l-5-3-5 3z"/><path d="M10 8h4M10 12h4"/>')) +
      item('add', 'Add', ic('<path d="M12 5v14M5 12h14"/>'), true) +
      item('ask', 'Ask', ic('<path d="M5 5h14v10H10l-4 4v-4H5z"/>')) +
      item('check', 'Balance', ic('<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 15h2"/>')) + '</nav>';
  }

  function envRow(v) {
    if (v.period === 'event') return eventRow(v);
    const per = v.period === 'week' ? 'this week' : 'this month';
    return '<button class="envrow" data-act="open-env" data-id="' + v.id + '" aria-label="Open ' + esc(v.name) + ' envelope"><img src="' + (ART[v.id] || ART.bills) + '" alt=""><span><span class="cap">' + esc(v.name) + '</span><span class="big' + (v.left < 0 && v.everStuffed ? ' red' : (v.everStuffed ? '' : ' faint')) + '">' + (v.everStuffed ? envText(v) : 'Not stuffed yet') + '</span>' + (!v.everStuffed && v.left < 0 ? '<span class="small strong">' + P(-v.left) + ' spent before filling</span>' : '') + '<span class="small">' + P(v.spent) + ' spent ' + per + '. Plan ' + whole(v.plan) + '.</span></span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#50608A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>';
  }

  function eventRow(v) {
    const e = S.c.activeEvent; const f = S.ev; const st = e ? e.status : 'none';
    const label = e ? esc(e.name) + ', ' + P(e.approved || e.asked) : '';
    const states = {
      none: ['No event planned yet', 'Planning a trip, birthday or celebration? Let ' + esc(adminName()) + ' know how much you will need. Once the money arrives, you can tuck it into this envelope.'],
      asked: ['Waiting for ' + esc(adminName()) + '\'s reply', label + '. You will see the answer here.'],
      approved: ['Approved! Waiting for the money to arrive.', label + '.'],
      funded: ['Your money is here! Ready to stuff your envelope?', label + '.'],
      stuffed: [leftText(v.left) + (v.left < 0 ? '' : ' left for ' + (e ? esc(e.name) : 'your event')), 'All tucked in. ' + (v.left < 0 ? esc(adminName()) + ' will sort the extra.' : 'Pick Events when you add an expense for it.')],
      talk: [esc(adminName()) + ' wants to talk about this one', label + '.'],
      declined: ['Not this time', label + '.']
    };
    const s = states[st] || states.none; const canPlan = st === 'none' || st === 'talk' || st === 'declined';
    const form = canPlan && f.form ? '<label for="ev-name">What is the event?</label><input id="ev-name" class="field" type="text" placeholder="A birthday dinner" value="' + esc(f.name) + '" data-bind="ev.name"><label for="ev-amt">How much will you need?</label><input id="ev-amt" class="field" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(f.amount) + '" data-bind="ev.amount">' + (f.err ? '<div class="err" role="alert">' + esc(f.err) + '</div>' : '') + '<div class="two"><button class="btn" data-act="ev-form">Cancel</button><button class="btn primary" data-act="ev-send"' + (S.busy ? ' disabled' : '') + '>Let ' + esc(adminName()) + ' know</button></div>' : '';
    const action = canPlan && !f.form ? '<button class="btn primary" data-act="ev-form">Plan an event</button>' : (st === 'asked' ? '<button class="btn" data-act="ev-cancel" data-id="' + e.id + '"' + (S.busy ? ' disabled' : '') + '>Cancel my request</button>' : (st === 'funded' ? '<button class="btn primary" data-act="ev-tuck" data-id="' + e.id + '"' + (S.busy ? ' disabled' : '') + '>Tuck it in</button>' : (st === 'stuffed' ? '<button class="btn" data-act="open-env" data-id="events">Open envelope</button>' : '')));
    return '<div class="evbox' + (st === 'none' ? ' ghost' : '') + '"><div class="evtop"><img src="' + ART.events + '" alt=""><div><div class="cap">' + esc(v.name) + '</div><div class="mid' + (st === 'stuffed' && v.left < 0 ? ' red' : '') + '" role="status">' + s[0] + '</div><div class="small">' + s[1] + '</div></div></div>' + form + action + '</div>';
  }

  // The most recent week of stuffing, one line an envelope, for the replay. Reading only.
  function lastStuffing() {
    const c = S.c; const rows = c.live.filter((e) => e.kind === 'stuff' && e.envelope !== 'events' && String(e.note || '').indexOf('Covered by') !== 0);
    if (!rows.length) return [];
    const wk = periodKey(rows.reduce((a, e) => (new Date(e.occurred_at) > new Date(a.occurred_at) ? e : a), rows[0]).occurred_at, 'week', c.tz);
    const sum = {}; rows.filter((e) => periodKey(e.occurred_at, 'week', c.tz) === wk).forEach((e) => { sum[e.envelope] = r2((sum[e.envelope] || 0) + Number(e.amount)); });
    return c.envs.filter((v) => sum[v.id] >= 50).map((v) => { const notes = Math.floor(sum[v.id] / 50) * 50; return { id: v.id, notes: notes, coins: r2(sum[v.id] - notes), total: sum[v.id] }; });
  }

  function stuffCard() {
    const c = S.c;
    if (!c.queue.length) return lastStuffing().length ? '<button class="replaycard" data-act="stuff-replay"><span class="ricon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg></span><span class="rtext"><span class="small strong">Stuff it again, just for fun</span><span class="small">Enjoy filling your envelopes again, with all the notes and sounds. Your balances stay the same.</span></span></button>' : '';
    const total = c.queue.reduce((s, q) => s + q.total, 0);
    // Say what this stuffing is: a fresh month, or topping up envelopes that already hold some of this month's money.
    const qe = c.queue.map((q) => c.envs.find((v) => v.id === q.id)); const started = qe.some((v) => v && v.stuffedMonth > 0) || c.envs.some((v) => v.period !== 'event' && v.stuffedMonth > 0);
    const one = c.queue.length === 1 ? qe[0] : null;
    const head = !started ? 'Time to fill your ' + c.next.thisName + ' envelopes' : (one ? 'Finish filling ' + one.name : 'Finish filling your envelopes');
    const sub = one && started ? 'This brings your ' + one.name + ' envelope up to ' + whole(Math.max(0, one.left) + c.queue[0].total) + '.' : 'Tap to count it into ' + (c.queue.length === 1 ? 'one envelope' : c.queue.length + ' envelopes') + '.';
    return '<button class="stuffcard" data-act="stuff-start"><img src="' + (one && started ? (ART[one.id] || ART.bills) : (BINDER[S.theme] || BINDER[0])) + '" alt=""><span class="stufftext"><span class="small strong">' + esc(head) + '</span><span class="big">' + P(total) + ' ready to stuff</span><span class="small">' + esc(sub) + '</span></span></button>';
  }

  function stuffScreen() {
    const st = S.stuff; const q = st.queue[st.i]; const v = envById(q.id);
    const seq = seqOf(q.notes); const need = {}; seq.forEach((d) => { need[d] = (need[d] || 0) + 1; });
    const have = {}; st.counted.forEach((d) => { have[d] = (have[d] || 0) + 1; });
    const inAmt = st.counted.reduce((a, b) => a + b, 0); const full = st.counted.length === seq.length;
    const denoms = Object.keys(need).map(Number).sort((a, b) => b - a);
    const tray = denoms.map((d) => { const left = need[d] - (have[d] || 0); return '<button class="stack' + (left ? '' : ' done') + '" data-act="stuff-note" data-id="' + d + '"' + (left ? '' : ' disabled') + ' aria-label="Put a ' + d + ' peso note in. ' + left + ' left."><img src="art/note-' + d + '.webp" alt=""><span>' + (left ? whole(d) + ' × ' + left : 'Done') + '</span></button>'; }).join('');
    const fill = q.notes ? inAmt / q.notes : 0; const n = st.counted.length; const layers = 1 + Math.floor(fill * 5);
    const notes = st.counted.map((d, i) => { const layer = Math.min(n - 1 - i, layers); const side = layer % 2 ? 1 : -1;
      return '<img class="pnote' + (i === n - 1 && !full ? ' drop' : '') + '" alt="" src="art/note-' + d + '.webp" style="left:' + (13.33 + (full ? 0 : side * layer * 0.9)) + '%;top:' + Math.max(1, 13 - 7 * fill - layer * (full ? 1 : 1.3)) + '%;transform:rotate(' + (full ? 0 : side * layer * 1.7) + 'deg)">'; }).join('');
    const last = st.i === st.queue.length - 1;
    return '<div class="scroll"><div class="head"><div><h1>My binder</h1><div class="small">' + (st.replay ? 'Replay. ' : '') + 'Envelope ' + (st.i + 1) + ' of ' + st.queue.length + '</div></div><button class="pill" data-act="sound" aria-pressed="' + S.sound + '">Sound ' + (S.sound ? 'on' : 'off') + '</button></div>' +
      (st.replay ? '<div class="note">This is a replay. Your envelopes stay exactly as they are.</div>' : '') +
      '<div class="small strong">' + (full ? 'Every note is in.' : 'Tap a stack to tuck one note in.') + '</div><div class="tray">' + tray + '</div>' +
      '<div class="pocket"><img src="' + pocketArt('empty', q.id) + '" alt="">' + notes + (n ? '' : '<div class="pempty">Nothing in here yet.</div>') + '<img class="pfront" src="' + pocketArt('front', q.id) + '" alt=""></div>' +
      '<div class="envhead"><div class="script">' + esc(v.name) + '</div><div class="huge" role="status">' + P(inAmt) + '</div><div class="small">of ' + P(q.notes) + ' to count in' + (q.coins > 0 ? ', plus ' + P(q.coins) + ' in coins added for you' : '') + '</div></div>' +
      (full ? '<div class="script tucked" role="status">All tucked in</div><button class="btn primary" data-act="stuff-next"' + (S.busy ? ' disabled' : '') + '>' + (last ? 'Close my binder' : 'Next envelope') + '</button>'
        : '<div class="two"><button class="btn" data-act="stuff-all">Count all</button><button class="btn" data-act="stuff-undo"' + (n ? '' : ' disabled') + '>Take one back</button></div><button class="textlink center" data-act="stuff-later"' + (S.busy ? ' disabled' : '') + '>' + (st.replay ? 'Stop the replay' : 'Finish later') + '</button>') +
      '</div>';
  }

  function jarArt(pct) {
    const order = [1000, 500, 1000, 200, 100, 1000, 500, 50, 1000, 200];
    const notes = order.map((d, i) => { const lift = (9 - i) / 9; return '<img alt="" src="art/note-' + d + '.webp" style="left:' + (15 + ((i * 29) % 3) * 10 + ((i * 7) % 3)) + '%;top:' + (76 - lift * Math.max(0, pct * 61 - 15)) + '%;transform:rotate(' + ((((i * 47) % 9) - 4) * 5) + 'deg)">'; }).join('');
    return '<div class="jar' + (S.lastSave && !S.lastOver ? ' fill' : '') + (S.jarAnim && !S.jarAnim.done ? ' late' : '') + '" aria-hidden="true"><img src="art/jar-back.webp" alt=""><div class="jarcash" style="-webkit-mask-image:url(art/jar-cash-mask.webp);mask-image:url(art/jar-cash-mask.webp)">' + (pct > 0.02 ? notes : '') + '</div><img src="art/jar-front-v2.webp" alt=""></div>';
  }

  function jar() {
    const sav = S.c.accounts.find((a) => a.id === 'savings'); if (!sav) return '';
    const goal = Number(S.data.settings.savings_goal) || 100000; const pct = Math.max(0, Math.min(1, sav.balance / goal));
    const an = S.jarAnim && !S.jarAnim.done ? S.jarAnim : null; const shown = an ? an.from : sav.balance; const shownPct = Math.round(Math.max(0, Math.min(1, shown / goal)) * 100);
    const order = [1000, 500, 1000, 200, 100, 1000, 500, 50, 1000, 200];
    const notes = order.map((d, i) => { const lift = (9 - i) / 9; return '<img alt="" src="art/note-' + d + '.webp" style="left:' + (15 + ((i * 29) % 3) * 10 + ((i * 7) % 3)) + '%;top:' + (76 - lift * Math.max(0, pct * 61 - 15)) + '%;transform:rotate(' + ((((i * 47) % 9) - 4) * 5) + 'deg)">'; }).join('');
    const next = CHARMS.find((c) => sav.balance < c[0]);
    void notes;
    const charms = '<div class="charms">' + CHARMS.map((c) => '<img src="' + c[1] + '" alt="' + (sav.balance >= c[0] ? 'Earned: ' : 'Not yet: ') + whole(c[0]) + ' charm" class="' + (sav.balance >= c[0] ? '' : 'locked') + '">').join('') + '</div>';
    return '<button class="card jarbtn" data-act="tab" data-id="savings" aria-label="Open our savings jar, ' + Math.round(pct * 100) + ' percent full"><span class="jarcard">' + jarArt(pct) + '<span class="jartext"><span class="script">Our savings jar</span><span class="big" data-jar="bal">' + P(shown) + '</span>' + (an ? '<span class="jarplus">+' + P(r2(an.to - an.from)) + '</span>' : '') + '<span class="small" data-jar="pct">' + shownPct + '% of the ' + whole(goal) + ' goal</span>' + (shown < goal ? '<span class="small strong" data-jar="togo">' + P(goal - shown) + ' to go</span>' : '') + '</span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#50608A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>' + charms + '<span class="small">' + (next ? 'Your next charm: just ' + P(next[0] - sav.balance) + ' until you unlock the ' + next[2] + '.' : 'Every charm is earned. The jar is full.') + '</span></button>';
  }

  // Her savings jar on its own screen: the big jar, every charm, how it is filling, and what has gone in and out.
  function savingsScreen() {
    const c = S.c; const sav = c.accounts.find((a) => a.id === 'savings'); if (!sav) return homeScreen();
    const goal = Number(S.data.settings.savings_goal) || 100000; const pct = Math.max(0, Math.min(1, sav.balance / goal)); const left = r2(Math.max(0, goal - sav.balance));
    const next = CHARMS.find((x) => sav.balance < x[0]);
    const moves = c.live.filter((e) => e.to_account === 'savings' || e.from_account === 'savings' || ((e.kind === 'expense' || e.kind === 'writeoff') && e.account === 'savings'));
    const into = (e) => e.to_account === 'savings';
    // the pace over the last four weeks, from money she moved in after a send
    const since = Date.now() - 28 * 86400000; const recent = moves.filter((e) => e.kind === 'transfer' && into(e) && e.meta && e.meta.send_id && new Date(e.occurred_at).getTime() >= since);
    const first = recent.length ? Math.min.apply(null, recent.map((e) => new Date(e.occurred_at).getTime())) : 0; const weeks = recent.length ? Math.max(1, Math.round((Date.now() - first) / 604800000) + 1) : 0;
    const pace = weeks && recent.length >= 2 ? recent.reduce((s, e) => s + Number(e.amount), 0) / weeks : 0; const weeksToGo = pace > 0 ? Math.ceil(left / pace) : 0;
    const fullBy = weeksToGo ? new Date(Date.now() + weeksToGo * 604800000).toLocaleDateString('en-US', { timeZone: c.tz, month: 'long', year: 'numeric' }) : '';
    const paceLine = left <= 0 ? (next ? 'The jar is full. ' : '') + 'You did it. Anything extra now goes to Overflow.' : (pace > 0 ? 'At about ' + whole(Math.round(pace / 50) * 50) + ' a week, the jar is full in about ' + weeksToGo + (weeksToGo === 1 ? ' week' : ' weeks') + ', around ' + fullBy + '.' : 'Each time ' + adminName() + ' sends money, part of it is for this jar.');
    const charmName = (x) => x[2].charAt(0).toUpperCase() + x[2].slice(1) + ' charm';
    return '<div class="scroll"><button class="pill back" data-act="tab" data-id="home">‹ My binder</button>' +
      '<h1>Our savings jar</h1>' +
      '<div class="bigjar">' + jarArt(pct) + '</div>' +
      '<div class="envhead"><div class="huge" data-jar="bal">' + P(S.jarAnim && !S.jarAnim.done ? S.jarAnim.from : sav.balance) + '</div><div class="small">' + Math.round(pct * 100) + '% of the ' + whole(goal) + ' goal.' + (left > 0 ? ' ' + P(left) + ' to go.' : '') + '</div></div>' +
      saveCard() +
      '<div class="card soft"><div class="small strong">' + (next ? 'Your next charm' : 'Every charm is earned') + '</div><div class="mid">' + (next ? 'Just ' + P(next[0] - sav.balance) + ' until you unlock the ' + next[2] + '.' : 'The jar is full.') + '</div><div class="small">' + esc(paceLine) + '</div></div>' +
      '<div class="card"><h2>Your charms</h2>' + CHARMS.map((x) => { const got = sav.balance >= x[0]; return '<div class="row"><img class="charmpic' + (got ? '' : ' locked') + '" src="' + x[1] + '" alt=""><div class="grow"><div class="rt">' + charmName(x) + '</div><div class="small">At ' + whole(x[0]) + '</div></div><b class="nowrap' + (got ? ' deep' : '') + '">' + (got ? 'Earned' : P(x[0] - sav.balance) + ' to go') + '</b></div>'; }).join('') + '</div>' +
      '<div class="card"><h2>In and out of the jar</h2>' + (moves.length ? moves.slice(0, 15).map((e) => '<div class="row"><div class="grow"><div class="rt">' + esc(e.kind === 'transfer' ? (into(e) ? 'Moved in from ' + acctName(e.from_account) : 'Moved out to ' + acctName(e.to_account)) : (into(e) ? (e.note || 'Money in') : (e.note || 'Money out'))) + '</div><div class="small">' + esc(when(e.occurred_at, c.tz)) + '</div></div><b class="nowrap' + (into(e) ? ' deep' : '') + '">' + (into(e) ? '+' : '-') + P(e.amount) + '</b></div>').join('') : '<div class="small">Nothing yet. Your savings moves will show up here.</div>') + '</div>' +
      '</div>';
  }

  // The hello at the top of her binder. The first time she opens the app in each part of the day it is in Bisaya,
  // and after that it is English, so it stays a small surprise. Times are her time, not the phone's.
  function greetParts(now, tz) {
    const p = tzParts(now, tz); const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now));
    const day = p.y + '-' + String(p.m).padStart(2, '0') + '-' + String(p.d).padStart(2, '0'); const md = p.m + '-' + p.d;
    const lastMonday = (y, m) => { const end = new Date(Date.UTC(y, m, 0)); return end.getUTCDate() - ((end.getUTCDay() + 6) % 7); };
    const special = { '1-1': 'Malipayong Bag-ong Tuig, {n}!', '2-14': 'Happy Valentine\'s Day, {n}!', '5-1': 'Happy Labor Day, {n}!', '6-12': 'Malipayong Adlaw sa Kagawasan, {n}!' }[md] || (p.m === 8 && p.d === lastMonday(p.y, 8) ? 'Happy National Heroes Day, {n}!' : '');
    const part = hour >= 5 && hour < 12 ? ['buntag', 'Maayong buntag, {n}!', 'Good morning, {n}'] : (hour === 12 ? ['udto', 'Maayong udto, {n}!', 'Hi {n}'] : (hour >= 13 && hour < 18 ? ['hapon', 'Maayong hapon, {n}!', 'Good afternoon, {n}'] : (hour >= 18 && hour < 22 ? ['gabii', 'Maayong gabii, {n}!', 'Good evening, {n}'] : ['late', 'Hi {n}', 'Hi {n}'])));
    return { key: day + '-' + part[0], dayKey: day + '-special', special: special, first: part[1], again: part[2] };
  }
  function greeting(name) {
    const g = greetParts(new Date(), S.c.tz);
    if (!S.greet || S.greet.key !== g.key) {
      const seen = readJson('binder-greet', {});
      let text;
      if (g.special && seen.special !== g.dayKey) { text = g.special; seen.special = g.dayKey; }
      else { text = seen.part === g.key ? g.again : g.first; }
      seen.part = g.key; store.set('binder-greet', JSON.stringify(seen));
      S.greet = { key: g.key, text: text };
    }
    return S.greet.text.replace('{n}', name);
  }

  // How a send splits between the plan and the savings jar. The dashboard prefills this and it can be changed there.
  // After she moves money to savings: bring the jar into view first, then let her watch the number climb.
  function jarCount() {
    const a = S.jarAnim; if (!a) return;
    const j = document.querySelector('.jar'); if (j && j.scrollIntoView) j.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const put = (v) => { document.querySelectorAll('[data-jar="bal"]').forEach((el) => { el.textContent = P(v); }); document.querySelectorAll('[data-jar="pct"]').forEach((el) => { el.textContent = Math.round(Math.max(0, Math.min(1, v / a.goal)) * 100) + '% of the ' + whole(a.goal) + ' goal'; }); document.querySelectorAll('[data-jar="togo"]').forEach((el) => { el.textContent = P(Math.max(0, a.goal - v)) + ' to go'; }); };
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finish = () => { put(a.to); a.done = true; };
    if (still) { finish(); return; }
    const tick = window.requestAnimationFrame ? (f) => window.requestAnimationFrame(f) : (f) => setTimeout(f, 16); let t0 = 0;
    const step = () => { if (S.jarAnim !== a) return; if (!t0) t0 = Date.now(); const p = Math.min(1, (Date.now() - t0) / 1500); const e = 1 - Math.pow(1 - p, 3); if (p >= 1) { finish(); return; } put(r2(a.from + (a.to - a.from) * e)); tick(step); };
    setTimeout(step, 750);
  }

  function splitFor(amount, planPart) {
    const c = S.c; const sav = c.accounts.find((x) => x.id === 'savings'); const goal = Number(S.data.settings.savings_goal) || 100000;
    let plan = planPart === undefined ? Math.min(amount, c.perSend) : planPart; const rest = r2(amount - plan);
    // The jar takes what it has room for. Past the goal, the rest is for Overflow.
    const room = sav ? Math.max(0, r2(goal - sav.balance - c.pendingSav)) : 0;
    const savings = Math.min(rest, room); let overflow = r2(rest - savings);
    if (overflow > 0 && !c.accounts.some((x) => x.id === 'overflow')) { plan = r2(plan + overflow); overflow = 0; }
    return { plan: r2(plan), savings: r2(savings), overflow: overflow };
  }

  function saveCard() {
    const c = S.c; const p = c.pendingSaves[c.pendingSaves.length - 1]; if (!p) return '';
    const savR = c.accounts.find((a) => a.id === 'savings'); const rewardPct = savR ? Math.max(0, Math.min(1, savR.balance / (Number(S.data.settings.savings_goal) || 100000))) : 0;
    if (p.reward && cheerShowing()) return '';          // one thing at a time: the good news first, then the jar
    if (p.reward && !S.saveLater) return '<div class="savecard reward"><span class="rewardjar">' + jarArt(rewardPct).replace(' fill', '') + '</span><div class="small strong">A little more for our jar</div><div class="big">' + P(p.amount) + ' ready to save</div>' +
      '<div class="small">Your ' + esc(p.from) + ' leftovers gave ' + esc(c.next.thisName) + ' a head start. All your ' + esc(c.next.thisName) + ' envelopes are covered, so this extra money can go into our savings jar.</div>' +
      '<div class="small strong">Your envelope balances stay the same.</div>' +
      '<div class="small">Open GoTyme and move ' + P(p.amount) + ' from Checking to Savings. Come back here when you are done.</div>' +
      '<button class="btn primary" data-act="save-moved" data-id="reward" data-dest="savings"' + (S.busy ? ' disabled' : '') + '>I moved it</button><button class="textlink center" data-act="save-later">Remind me later</button></div>';
    const over = p.dest === 'overflow'; const same = c.pendingSaves.filter((x) => x.id === p.id);
    const amt = (dest) => same.filter((x) => x.dest === dest).reduce((s, x) => s + x.amount, 0);
    if (S.saveLater) return '<button class="replaycard" data-act="save-later"><span class="rtext"><span class="small strong">' + P(c.pendingTotal) + (c.pendingSaves.some((x) => x.dest === 'overflow') ? ' is waiting to be moved' : ' is waiting for your savings jar') + '</span><span class="small">Tap here when you are ready to move it.</span></span></button>';
    return '<div class="savecard"><div class="small strong">Money from ' + esc(adminName()) + '</div><div class="big">' + P(p.sent) + ' arrived</div>' +
      (p.plan > 0 ? '<div class="line"><span>Set aside for ' + esc(p.target || c.next.name) + '</span><b>' + P(p.plan) + '</b></div>' : '') +
      (amt('savings') > 0 ? '<div class="line"><span>For your savings jar</span><b>' + P(amt('savings')) + '</b></div>' : '') +
      (amt('overflow') > 0 ? '<div class="line"><span>For Overflow</span><b>' + P(amt('overflow')) + '</b></div>' : '') +
      '<div class="small">' + (over ? 'Your savings jar is full, so this part goes to Overflow. ' : '') + 'Open GoTyme and move ' + P(p.amount) + ' from Checking to ' + (over ? 'Overflow' : 'Savings') + '. Come back here when you are done.</div>' +
      '<button class="btn primary" data-act="save-moved" data-id="' + p.id + '" data-dest="' + p.dest + '"' + (S.busy ? ' disabled' : '') + '>I moved it</button><button class="textlink center" data-act="save-later">Remind me later</button></div>';
  }

  // The first days of a month: what she had left over last month, said once and only when there is something to cheer.
  const cheerShowing = () => !!S.c.leftoverTotal && store.get('binder-cheer') !== S.c.monthKey;
  function cheerCard() {
    const c = S.c; if (!cheerShowing()) return '';
    const from = monthLabel(prevMonthKey(c.monthKey)); const who = isAdmin() ? aprilName() : S.me.display_name;
    S.cheerAt = S.cheerAt || Date.now(); const fresh = Date.now() - S.cheerAt < 3600;
    const burst = fresh ? '<div class="burst" aria-hidden="true">' + [1, 5, 2, 6, 3, 5, 4, 6, 1, 2, 5, 3].map((b, i) => '<img src="art/cheer-bit-' + b + '.webp" alt="" style="left:' + (6 + (i * 37) % 88) + '%;width:' + (12 + (i * 7) % 12) + 'px;animation-delay:' + ((i * 90) % 500) + 'ms">').join('') + '</div>' : '';
    return '<div class="card cheer" role="status">' + burst + '<img class="cheerribbon" src="art/cheer-ribbon.webp" alt=""><div class="script">Look what you did, ' + esc(who) + '!</div><div class="small">You finished ' + esc(from) + ' with</div><div class="big">' + P(c.leftoverTotal) + ' left over</div>' +
      c.leftovers.map((x) => '<div class="line"><span class="cheerenv"><img src="' + (ART[x.id] || ART.bills) + '" alt="">' + esc(x.name) + '</span><b>' + P(x.amount) + '</b></div>').join('') +
      '<div class="small strong">You gave ' + esc(c.next.thisName) + ' a little head start.</div><button class="btn primary" data-act="cheer-ok">Continue</button></div>';
  }

  // Months that are over, said simply: what was spent, and what was left.
  function pastMonthsCard() {
    const c = S.c; const keys = c.monthKeys.filter((k) => k < c.monthKey && c.months[k].count).slice(0, 6); if (!keys.length) return '';
    return '<div class="card"><h2>Past months</h2>' + keys.map((k) => { const v = monthView(k); return '<details class="pm"><summary><span class="grow"><span class="rt">' + esc(monthLabel(k, true)) + '</span><span class="small">' + P(v.spent) + ' spent. Plan ' + whole(v.plan) + '.</span></span>' + (v.leftover > 0 ? '<b class="nowrap deep">' + P(v.leftover) + ' left over</b>' : '') + '</summary>' +
      v.envs.map((e) => '<div class="line"><span class="cheerenv"><img src="' + (ART[e.id] || ART.bills) + '" alt="">' + esc(e.name) + '</span><span class="small">' + P(e.spent) + ' spent' + (e.end > 0 && e.id !== 'bills' ? ', ' + P(e.end) + ' left' : '') + '</span></div>').join('') + '</details>'; }).join('') + '<div class="small">Tap a month to open it.</div></div>';
  }

  function nextCard() {
    const n = S.c.next; if (!n.need) return '';
    if (n.ready) return '<div class="card nextcard" role="status"><div class="script">' + esc(n.name) + ' is ready!</div><div class="small">Your money is set aside. Come back ' + esc(n.name) + ' 1 to fill your envelopes.</div></div>';
    return '<div class="card nextcard"><div class="small strong">Preparing for ' + esc(n.name) + '</div><div class="mid">' + P(n.have) + ' of ' + P(n.need) + '</div><div class="nbar" role="img" aria-label="' + n.pct + ' percent ready"><div style="width:' + Math.max(n.have > 0 ? 3 : 0, n.pct) + '%"></div></div><div class="small">' + n.pct + '% ready. ' + P(n.left) + ' left to prepare.</div></div>';
  }

  function homeScreen() {
    const c = S.c; const ev = c.envs.find((v) => v.id === 'everyday');
    const daysLeft = c.next.dim - c.next.day + 1;
    const guide = ev && ev.period === 'month' && ev.left > 0 && daysLeft >= 7 && !c.queue.some((q) => q.id === 'everyday') ? ' That is about ' + whole(Math.floor(ev.left / (daysLeft / 7) / 50) * 50) + ' a week for the rest of ' + c.next.thisName + '.' : '';
    const undoSave = S.lastSave && c.live.some((e) => e.id === S.lastSave) ? '<button class="textlink center" data-act="void-entry" data-id="' + S.lastSave + '"' + (S.busy ? ' disabled' : '') + '>I have not moved it yet</button>' : '';
    const fromAdmin = S.data.log.filter((l) => S.admin && l.by === S.admin.id).slice(0, 4);
    const latest = c.live.slice(0, 3);
    const latestCard = latest.length ? '<div class="card list latest"><div class="line"><h2>Latest</h2><button class="textlink" data-act="tab" data-id="activity">See all</button></div>' + latest.map((e) => entryRow(e, c.tz)).join('') + '</div>' : '';
    return '<div class="scroll wide">' +
      '<div class="head"><div><div class="small">' + esc(new Date().toLocaleDateString('en-US', { timeZone: c.tz, weekday: 'long', month: 'long', day: 'numeric' })) + '</div><h1 class="greet">' + esc(greeting(isAdmin() ? ((S.data.profiles.find((p) => p.role === 'april') || {}).display_name || 'there') : S.me.display_name)) + '</h1></div><button class="pill iconpill" data-act="themes" aria-expanded="' + S.showThemes + '" aria-label="Themes" title="Themes"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11.5" r="1.1" fill="currentColor"/><circle cx="10" cy="7.5" r="1.1" fill="currentColor"/><circle cx="14.5" cy="7.5" r="1.1" fill="currentColor"/><circle cx="17" cy="11" r="1.1" fill="currentColor"/></svg></button></div>' +
      (S.showThemes ? '<div class="card themes">' + THEMES.map((t, i) => '<button class="themebtn' + (S.theme === i ? ' on' : '') + '" data-act="theme" data-id="' + i + '" aria-pressed="' + (S.theme === i) + '"><span class="sw" style="background:linear-gradient(135deg,' + t.main + ' 50%,' + t.accent + ' 50%)"></span>' + t.name + '</button>').join('') + '</div>' : '') +
      (S.flash ? '<div class="flash" role="status">' + esc(S.flash) + '</div>' : '') + undoSave + cheerCard() + saveCard() +
      '<div class="homecols"><div class="hcol">' + (ev ? '<div class="hero"><div class="small strong">Left in Everyday ' + (ev.period === 'week' ? 'this week' : 'this month') + '</div><div class="huge' + (ev.left < 0 && ev.everStuffed ? ' red' : (ev.left < 0 ? ' smaller' : '')) + '">' + envText(ev) + '</div><div class="small">' + P(ev.spent) + ' spent ' + (ev.period === 'week' ? 'this week' : 'this month') + '.' + esc(guide) + '</div></div>' : '') + stuffCard() +
      '<h2>My binder</h2>' + c.envs.map(envRow).join('') + '</div><div class="hcol">' + nextCard() + jar() + latestCard +
      '<div class="card"><h2>Where the money sits</h2>' + c.accounts.map((a) => '<div class="line"><span>' + esc(a.name) + '</span><b>' + P(a.balance) + '</b></div>').join('') + '<div class="small">Envelopes are labels on this money. Spending from an envelope also takes it out of the account you paid from.</div></div>' +
      (fromAdmin.length ? '<div class="card soft"><h2>From ' + esc(adminName()) + '</h2>' + fromAdmin.map((l) => '<div class="line"><span>' + esc(l.text) + '</span><span class="small nowrap">' + esc(when(l.at, c.tz)) + '</span></div>').join('') + '</div>' : '') +
      '</div></div></div>';
  }

  function addScreen() {
    const c = S.c; const a = S.add; const rules = S.data.settings.guess_rules;
    const g = guessEnvelope(a.note, rules); const amt = num(a.amount);
    const lane = envById(a.unsure ? 'everyday' : a.envelope) || c.envs[0];
    const tiles = c.envs.filter((v) => v.period !== 'event' || (c.activeEvent && c.activeEvent.status === 'stuffed')).map((v) => { const on = !a.unsure && a.envelope === v.id; return '<button class="tile' + (on ? ' on' : '') + '" style="' + (on ? 'background:' + (TINT[v.id] || '#EEE') : '') + '" data-act="pick-env" data-id="' + v.id + '" aria-pressed="' + on + '"><img src="' + (ART[v.id] || ART.bills) + '" alt=""><span class="cap">' + esc(v.name) + '</span><b>' + (v.everStuffed || v.left < 0 ? envText(v) : 'Not stuffed yet') + '</b><span class="tiny">' + esc(v.hint) + '</span></button>'; }).join('');
    const payIds = a.more ? c.accounts.filter((x) => x.id !== 'savings').map((x) => x.id) : ['bank', 'cash'];
    const short = { bank: 'GoTyme', cash: 'Cash', overflow: 'Overflow', mari: 'MariBank' };
    const pay = payIds.filter((i) => c.accounts.find((x) => x.id === i)).map((i) => '<button class="chip' + (a.account === i ? ' on' : '') + '" data-act="pick-acct" data-id="' + i + '" aria-pressed="' + (a.account === i) + '">' + esc(short[i] || acctName(i)) + '</button>').join('') + (a.more ? '' : '<button class="chip linkish" data-act="more-accts">Other</button>');
    return '<div class="scroll"><h1>Add an expense</h1>' +
      '<label for="amt">How much?</label><div class="amt"><span aria-hidden="true">₱</span><input id="amt" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(a.amount) + '" data-bind="add.amount" data-live="add"></div>' +
      '<label for="note">What was it for?</label><input id="note" class="field" type="text" placeholder="Lunch, groceries, a gift" value="' + esc(a.note) + '" data-bind="add.note" data-live="add">' +
      '<div id="guess" class="guess" role="status">' + guessLine(g) + '</div>' +
      '<div class="lab">Which envelope?</div><div class="grid2">' + tiles + '<button class="tile dashed' + (a.unsure ? ' on' : '') + '" data-act="unsure" aria-pressed="' + a.unsure + '"><span class="q" aria-hidden="true">?</span><span class="cap">Not sure</span><span class="tiny">Save it anyway. ' + esc(adminName()) + ' will sort it.</span></button></div>' +
      '<button class="textlink" data-act="open-env" data-id="bills">Paying a regular bill? Tick it off here</button>' +
      '<div class="lab">Paid from</div><div class="chips">' + pay + '</div>' +
      (a.warn ? '<div class="note" role="alert">' + esc(a.warn) + '</div>' : '') +
      '<div id="impact">' + impact(lane, amt) + '</div>' +
      (a.err ? '<div class="err" role="alert">' + esc(a.err) + '</div>' : '') +
      '<button class="btn primary" data-act="save-expense"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Saving' : 'Save') + '</button><div class="small">The date and time are added for you.</div></div>';
  }
  function guessLine(g) { const a = S.add; return g && !a.touched && !a.unsure ? 'Looks like ' + esc(envName(g)) + '. Tap another envelope if that is wrong.' : ''; }
  function impact(lane, amt) {
    if (!lane || amt === null || amt <= 0) return '';
    const after = r2(lane.left - amt);
    return '<div class="card tight"><div class="line"><span>In ' + esc(lane.name) + ' now</span><b>' + leftText(lane.left) + '</b></div><div class="line"><span>This expense</span><b>minus ' + P(amt) + '</b></div><div class="line top"><b>Left after</b><b class="' + (after < 0 ? 'red' : '') + '">' + leftText(after) + '</b></div></div>';
  }

  function entryRow(e, tz) {
    const label = e.kind === 'expense' ? envName(e.envelope) + ', ' + acctName(e.account) : (e.kind === 'env_move' ? 'Envelope move' : (e.kind === 'stuff' ? 'Counted in' : (e.kind === 'send' ? 'Money sent' : (e.kind === 'transfer' ? 'Transfer' : (e.kind === 'money_in' ? 'Money in, ' + acctName(e.to_account) : (e.kind === 'writeoff' ? 'Written off, ' + acctName(e.account) : e.kind))))));
    const title = e.kind === 'env_move' ? envName(e.from_envelope) + ' to ' + envName(e.to_envelope) : (e.kind === 'stuff' ? 'Stuffed ' + envName(e.envelope) : (e.kind === 'send' ? 'Money arrived' : (e.kind === 'transfer' ? acctName(e.from_account) + ' to ' + acctName(e.to_account) : (e.note || 'No note'))));
    return '<div class="row"><span class="dot" style="background:' + (DOT[e.envelope || e.from_envelope] || '#9AA8C7') + '"></span><div class="grow"><div class="rt">' + esc(title) + (e.unsure ? ' <span class="tag">' + esc(adminName()) + ' to sort</span>' : '') + (e.pending ? ' <span class="tag wait">' + (e.failed ? 'Could not send' : 'Waiting to send') + '</span>' : '') + '</div><div class="small">' + esc(label) + ', ' + esc(when(e.occurred_at, tz)) + (e.edit_note ? '. ' + esc(e.edit_note) : '') + '</div></div><b class="nowrap">' + P(e.amount) + '</b></div>';
  }

  function activityScreen() {
    const c = S.c; const rows = c.live.slice(0, 80);
    const one = (e) => { const mine = e.kind === 'expense' && e.created_by === S.user.id && (!e.bill_id || e.pending);
      return mine ? entryRow(e, c.tz).replace(/<\/div>$/, '<button class="mini slim" data-act="void-entry" data-id="' + e.id + '"' + (S.busy ? ' disabled' : '') + ' aria-label="Remove ' + esc(e.note || 'this expense') + ', ' + P(e.amount) + ', ' + esc(acctName(e.account)) + '">Remove</button></div>') : entryRow(e, c.tz); };
    return '<div class="scroll"><h1>Activity</h1>' + (S.removed ? '<div class="flash undo" role="status"><span>' + esc(S.removed.text) + '</span><button class="mini" data-act="unremove"' + (S.busy ? ' disabled' : '') + '>Undo</button></div>' : '') + pastMonthsCard() + (rows.length ? '<div class="card list">' + rows.map(one).join('') + '</div><div class="small">Typed something wrong? Remove it and add it again.</div>' : '<div class="card"><div class="small">Nothing yet. Your first expense will show up here.</div></div>') + '</div>';
  }

  function envScreen() {
    const c = S.c; const v = envById(S.openEnv) || c.envs[0]; const m = S.move;
    const per = v.period === 'week' ? 'this week' : 'this month';
    const log = c.live.filter((e) => v.inPeriod(e) && (((e.kind === 'expense' || e.kind === 'stuff') && e.envelope === v.id) || (e.kind === 'env_move' && (e.from_envelope === v.id || e.to_envelope === v.id))));
    const paidCount = c.bills.filter((b) => b.paidEntry).length;
    const billList = v.id !== 'bills' ? '' : '<div class="card"><div class="line"><h2>' + esc(monthName(c.tz)) + ' bills</h2><b class="deep">' + paidCount + ' of ' + c.bills.length + ' paid</b></div>' +
      c.bills.map((b) => { const ed = S.billEdit && S.billEdit.id === b.id ? S.billEdit : null; const diff = b.paidEntry && Number(b.paidEntry.amount) !== Number(b.amount);
        return '<div class="row' + (ed ? ' wrap' : '') + '"><div class="grow"><div class="rt' + (b.paidEntry ? ' done' : '') + '">' + esc(b.name) + '</div><div class="small">' + (b.paidEntry ? 'Paid ' + P(b.paidEntry.amount) + ' from ' + esc(acctName(b.paidEntry.account)) + (diff ? '. The usual is ' + P(b.amount) : '') : P(b.amount) + ', ' + esc(b.due_note)) + '</div>' + (!b.paidEntry && !ed ? '<button class="textlink" data-act="bill-other" data-id="' + b.id + '">Paid a different amount?</button>' : '') + '</div>' +
          (ed ? '' : '<button class="mini' + (b.paidEntry ? ' on' : '') + '" data-act="bill" data-id="' + b.id + '" aria-pressed="' + !!b.paidEntry + '" aria-label="' + (b.paidEntry ? 'Paid. Tap to undo ' : 'Mark paid: ') + esc(b.name) + '"' + (S.busy ? ' disabled' : '') + '>' + (b.paidEntry ? 'Paid' : 'Mark paid') + '</button>') +
          (ed ? '<div class="billedit"><label for="bill-amt">What you paid for ' + esc(b.name) + '</label><input id="bill-amt" class="field" type="number" inputmode="decimal" value="' + esc(ed.amount) + '" data-bind="billEdit.amount"><div class="lab">Paid from</div><div class="chips">' + ['bank', 'cash'].filter((i) => c.accounts.some((x) => x.id === i)).map((i) => '<button class="chip' + (ed.account === i ? ' on' : '') + '" data-act="bill-acct" data-id="' + i + '" aria-pressed="' + (ed.account === i) + '">' + esc(acctName(i)) + '</button>').join('') + '</div>' + (ed.err ? '<div class="err" role="alert">' + esc(ed.err) + '</div>' : '') + '<div class="two"><button class="btn" data-act="bill-cancel">Cancel</button><button class="btn primary" data-act="bill-save"' + (S.busy ? ' disabled' : '') + '>Save as paid</button></div></div>' : '') + '</div>'; }).join('') +
      '<div class="small">Tapping Mark paid logs the usual amount for you. If you paid something different this month, tap Paid a different amount. You do not need to add it as an expense too.</div></div>';
    const target = envById(m.to); const mv = num(m.amount);
    const needsOk = !!target && (target.protected_in || v.protected_out);
    const why = !target ? '' : (target.protected_in ? esc(target.name) + ' has a limit you both agreed on, so adding to it needs ' + esc(adminName()) + '\'s OK.' : (v.protected_out ? esc(v.name) + ' money is set aside, so taking from it needs ' + esc(adminName()) + '\'s OK.' : ''));
    const ok = !!target && mv !== null && mv > 0 && mv <= v.left;
    const waiting = S.data.requests.filter((r) => r.kind === 'move' && r.status === 'open' && r.payload && (r.payload.from === v.id || r.payload.to === v.id));
    const moveCard = v.left <= 0 ? '' : '<div class="card"><h2>Move money to another envelope</h2><div class="grid2">' +
      c.envs.filter((x) => x.id !== v.id && x.period !== 'event').map((x) => '<button class="tile small' + (m.to === x.id ? ' on' : '') + '" data-act="move-to" data-id="' + x.id + '" aria-pressed="' + (m.to === x.id) + '"><img src="' + (ART[x.id] || ART.bills) + '" alt=""><span class="cap">' + esc(x.name) + '</span><span class="tiny">' + leftText(x.left) + '</span></button>').join('') + '</div>' +
      '<label for="mv">How much?</label><input id="mv" class="field" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(m.amount) + '" data-bind="move.amount">' +
      (needsOk ? '<div class="note">' + why + '</div>' : '') +
      (m.err ? '<div class="err" role="alert">' + esc(m.err) + '</div>' : '') +
      '<button class="btn primary" data-act="save-move"' + (S.busy ? ' disabled' : '') + '>' + (needsOk ? 'Ask ' + esc(adminName()) : 'Move it') + '</button><div class="small">Moving money never changes your bank balance and never counts as spending. ' + esc(adminName()) + ' sees every move.</div></div>';
    return '<div class="scroll"><button class="pill back" data-act="tab" data-id="home">‹ My binder</button>' +
      pocketView(v) + '<div class="envhead"><div class="script">' + esc(v.name) + '</div><div class="huge' + (v.left < 0 ? ' red' : '') + '" role="status">' + leftText(v.left) + '</div><div class="small">' + P(v.spent) + ' spent ' + per + '. Plan ' + whole(v.plan) + '.</div></div>' +
      billList + moveCard +
      (waiting.length ? '<div class="card soft"><h2>Waiting for ' + esc(adminName()) + '</h2>' + waiting.map((r) => '<div class="row"><div class="grow"><div class="rt">' + esc(r.title) + '</div><div class="small">' + P(r.amount) + '</div></div><button class="mini" data-act="cancel-req" data-id="' + r.id + '">Cancel</button></div>').join('') + '<div class="small">Nothing moves until ' + esc(adminName()) + ' says yes.</div></div>' : '') +
      '<h2 class="script">In and out</h2><div class="card list">' + (log.length ? log.map((e) => entryRow(e, c.tz)).join('') : '<div class="small pad">Nothing yet ' + per + '.</div>') + '</div></div>';
  }

  function pocketView(v) {
    const out = []; let rest = Math.max(0, v.left); [1000, 500, 200, 100, 50, 20].forEach((d) => { while (rest >= d && out.length < 40) { out.push(d); rest -= d; } });
    const shown = out.slice(0, 7).reverse(); const fill = Math.min(1, v.plan ? Math.max(0, v.left) / v.plan : (v.left > 0 ? 1 : 0));
    const notes = shown.map((d, i) => { const layer = shown.length - 1 - i; const side = layer % 2 ? 1 : -1; return '<img class="pnote" alt="" src="art/note-' + d + '.webp" style="left:' + (13.33 + side * layer * 0.9) + '%;top:' + Math.max(1, 13 - 7 * fill - layer * 1.3) + '%;transform:rotate(' + (side * layer * 1.7) + 'deg)">'; }).join('');
    return '<div class="pocket"><img src="' + pocketArt('empty', v.id) + '" alt="">' + notes + (shown.length ? '' : '<div class="pempty">' + (v.left < 0 ? 'Overspent.' : (v.everStuffed ? 'Nothing left in here.' : 'Not stuffed yet.')) + '</div>') + '<img class="pfront" src="' + pocketArt('front', v.id) + '" alt=""></div>';
  }

  function askScreen() {
    const a = S.ask; const c = S.c; const ex = c.envs.find((v) => v.id === 'extras');
    const mine = S.data.requests.filter((r) => r.kind === 'extra').slice(0, 12);
    const label = { open: 'Waiting for ' + adminName(), approved: 'Approved', declined: 'Not this time', talk: 'Let us talk', done: 'Done', cancelled: 'Cancelled' };
    const evs = c.events.slice().sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).slice(0, 6); const evLabel = { asked: 'Waiting for ' + adminName(), funded: 'Approved. The money is on its way', stuffed: 'In your Events envelope', closed: 'Finished', declined: 'Not this time', cancelled: 'Cancelled', talk: 'Let us talk' };
    return '<div class="scroll"><h1>Something extra</h1>' +
      (ex ? '<div class="hero softbg"><div class="small strong">In your Extras envelope</div><div class="huge">' + leftText(ex.left) + '</div><div class="small">The plan is ' + whole(ex.plan) + ' a month.</div></div>' : '') +
      '<div class="card"><label for="ask-t">What do you have in mind?</label><input id="ask-t" class="field" type="text" placeholder="Dance class" value="' + esc(a.title) + '" data-bind="ask.title"><label for="ask-a">How much will it cost?</label><input id="ask-a" class="field" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(a.amount) + '" data-bind="ask.amount">' +
      (a.err ? '<div class="err" role="alert">' + esc(a.err) + '</div>' : '') +
      '<button class="btn primary" data-act="save-ask"' + (S.busy ? ' disabled' : '') + '>Share with ' + esc(adminName()) + '</button></div>' +
      (mine.length || evs.length ? '<div class="card"><h2>Your requests</h2>' +
        evs.map((e) => '<div class="row"><div class="grow"><div class="rt">' + esc(e.name) + ' <span class="tag">Event</span></div><div class="small deep">' + esc(evLabel[e.status] || e.status) + (e.answer_note ? '. ' + esc(e.answer_note) : '') + '</div></div><b class="nowrap">' + P(e.approved !== null && e.approved !== undefined ? e.approved : e.asked) + '</b>' + (e.status === 'asked' ? '<button class="mini slim" data-act="ev-cancel" data-id="' + e.id + '"' + (S.busy ? ' disabled' : '') + ' aria-label="Cancel my request for ' + esc(e.name) + '">Cancel</button>' : '') + '</div>').join('') +
        mine.map((r) => '<div class="row"><div class="grow"><div class="rt">' + esc(r.title) + '</div><div class="small deep">' + esc(label[r.status] || r.status) + (r.answer_note ? '. ' + esc(r.answer_note) : '') + '</div></div><b class="nowrap">' + P(r.amount) + '</b>' + (r.status === 'open' && r.created_by === S.user.id ? '<button class="mini slim" data-act="ask-cancel" data-id="' + r.id + '"' + (S.busy ? ' disabled' : '') + ' aria-label="Cancel my request for ' + esc(r.title) + '">Cancel</button>' : '') + '</div>').join('') + '</div>' : '') + '</div>';
  }

  // ---------- weekly balance check ----------
  function gapsNow() {
    const k = S.chk; const c = S.c;
    return c.accounts.map((a) => { const n = num(k.vals[a.id]); if (n === null) return null; const d = r2(n - a.balance);
      const waiting = S.data.requests.find((r) => r.kind === 'gap' && r.status === 'open' && r.payload && r.payload.account === a.id);
      return { a: a, typed: n, d: d, waiting: d !== 0 && !!waiting, open: d !== 0 && !waiting }; }).filter((x) => x);
  }
  const gapText = (d) => P(Math.abs(d)) + (d < 0 ? ' short' : ' extra');

  function checkScreen() {
    const k = S.chk; const c = S.c; let rows = k.done ? gapsNow() : [];
    const sig = c.live.length + ':' + (c.live[0] ? c.live[0].id : '');
    if (rows.length && rows.every((r) => r.d === 0)) { if (!k.okSig) { k.okSig = sig; k.okAt = new Date().toISOString(); } }
    else if (rows.length && k.okSig && k.okSig !== sig && k.away) {
      // It all matched, then something was added. Both numbers were right at their own time, so this is not a difference.
      k.last = 'Your last check, ' + when(k.okAt, c.tz) + ', matched on everything you counted.'; k.vals = {}; k.done = false; k.open = ''; k.fix = null; k.okSig = ''; k.recorded = []; rows = [];
    } else if (rows.length) k.okSig = '';
    k.away = false;          // only activity from outside this screen makes a finished check old; fixes and undos made here do not
    const fields = c.accounts.map((a) => '<label for="chk-' + a.id + '">' + esc(a.id === 'cash' ? 'Cash you counted' : a.name + ' shows') + '</label><input id="chk-' + a.id + '" class="field" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(k.vals[a.id] || '') + '" data-chk="' + a.id + '">').join('');
    const openN = rows.filter((r) => r.open).length, waitN = rows.filter((r) => r.waiting).length, okN = rows.filter((r) => r.d === 0).length;
    const title = !rows.length ? '' : (openN ? 'Something is off' : (waitN ? 'Saved for review' : (okN === c.accounts.length ? 'Everything matches' : okN + ' of ' + c.accounts.length + ' balances match')));
    const summary = [openN ? openN + (openN === 1 ? ' needs a look' : ' need a look') : '', waitN ? waitN + ' waiting for review' : '', okN ? okN + (okN === 1 ? ' matches' : ' match') : ''].filter((x) => x).join(', ');
    const openRows = rows.filter((r) => r.open); const mateOf = {};
    [(x, y) => r2(x.d + y.d) === 0, (x, y) => x.d * y.d < 0 && Math.abs(x.d + y.d) <= Math.max(20, Math.abs(x.d) * 0.02)].forEach((fits) => { openRows.forEach((x) => { if (mateOf[x.a.id]) return; const y = openRows.find((o) => o !== x && !mateOf[o.a.id] && fits(x, o)); if (y) { mateOf[x.a.id] = y; mateOf[y.a.id] = x; } }); });
    const card = (r) => { const a = r.a; const open = k.open === a.id; const short = r.d < 0; const mag = Math.abs(r.d);
      const color = r.d === 0 ? '#2F8F5B' : (r.waiting ? '#6B7BA6' : (short ? '#C0392B' : '#D9822B'));
      const status = r.d === 0 ? 'Matches' : (r.waiting ? 'Waiting for review' : gapText(r.d));
      const fx = r.open && k.fix && k.fix.acct === a.id ? k.fix : null;
      const mate = r.open ? (mateOf[a.id] || null) : null;
      const hAmt = mate ? Math.min(mag, Math.abs(mate.d)) : 0; const hFrom = mate ? (short ? a : mate.a) : null; const hTo = mate ? (short ? mate.a : a) : null;
      let body = '';
      if (open) {
        body = '<div class="chkbody"><div class="line"><span>You counted</span><b>' + P(r.typed) + '</b></div><div class="line"><span>The app has</span><b>' + P(a.balance) + '</b></div><div class="line"><span>Difference</span><b class="' + (r.d === 0 ? '' : (short ? 'red' : 'amberx')) + '">' + (r.d === 0 ? P(0) : gapText(r.d)) + '</b></div>';
        if (r.open && mag >= 1000 && mag >= Math.abs(a.balance) * 0.2) body += '<div class="note">That is a big difference. Let us double check the amount together before making any changes.</div>';
        if (mate && !fx) body += '<div class="card soft tight"><div class="small strong">This looks like a transfer. Did ' + P(hAmt) + ' move from ' + esc(hFrom.name) + ' to ' + esc(hTo.name) + '?</div><button class="btn primary" data-act="chk-transfer" data-from="' + hFrom.id + '" data-to="' + hTo.id + '" data-amt="' + hAmt + '"' + (S.busy ? ' disabled' : '') + '>Yes, record that transfer</button></div>';
        if (r.open && !fx) body += '<button class="btn primary" data-act="chk-recount" data-id="' + a.id + '">Count again</button>' + (short && a.id !== 'savings' ? '<button class="btn" data-act="chk-expense" data-id="' + a.id + '">Add a missing expense</button>' : '') + (!short ? '<button class="btn" data-act="chk-fix" data-id="' + a.id + '" data-kind="in">Add missing money in</button>' : '') + '<button class="btn" data-act="chk-fix" data-id="' + a.id + '" data-kind="transfer">Record a transfer</button><button class="btn" data-act="chk-review" data-id="' + a.id + '"' + (S.busy ? ' disabled' : '') + '>Save for ' + esc(adminName()) + ' to review</button>';
        if (fx && fx.kind === 'transfer') body += '<div class="card soft tight"><div class="small strong">' + (short ? 'Where did the money go?' : 'Where did the money come from?') + '</div><div class="chips">' + c.accounts.filter((o) => o.id !== a.id).map((o) => '<button class="chip' + (fx.other === o.id ? ' on' : '') + '" data-act="chk-other" data-id="' + o.id + '" aria-pressed="' + (fx.other === o.id) + '">' + esc(o.name) + '</button>').join('') + '</div><label for="fix-amt">How much moved</label><input id="fix-amt" class="field" type="number" inputmode="decimal" value="' + esc(fx.amount) + '" data-fix="amount">' + (fx.err ? '<div class="err" role="alert">Pick the other account and type an amount.</div>' : '') + '<div class="two"><button class="btn" data-act="chk-fix-cancel">Cancel</button><button class="btn primary" data-act="chk-fix-save"' + (S.busy ? ' disabled' : '') + '>Save transfer</button></div></div>';
        if (fx && fx.kind === 'in') body += '<div class="card soft tight"><div class="small strong">Money that came in and was never logged</div><label for="fix-amt">How much</label><input id="fix-amt" class="field" type="number" inputmode="decimal" value="' + esc(fx.amount) + '" data-fix="amount"><label for="fix-note">Where it came from</label><input id="fix-note" class="field" type="text" placeholder="Refund, gift" value="' + esc(fx.note) + '" data-fix="note">' + (fx.err ? '<div class="err" role="alert">Type an amount first.</div>' : '') + '<div class="two"><button class="btn" data-act="chk-fix-cancel">Cancel</button><button class="btn primary" data-act="chk-fix-save"' + (S.busy ? ' disabled' : '') + '>Save money in</button></div></div>';
        if (r.waiting) body += '<div class="small deep strong">Saved for ' + esc(adminName()) + ' to review. Nothing has been changed.</div><button class="btn" data-act="chk-recount" data-id="' + a.id + '">Count again</button>';
        body += '</div>';
      }
      return '<div class="chkrow"><button class="chkhead" data-act="chk-open" data-id="' + a.id + '" aria-expanded="' + open + '"><span class="dot" style="background:' + color + '"></span><span class="grow rt">' + esc(a.name) + '</span><span class="small strong" style="color:' + color + '">' + status + '</span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#50608A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="transform:rotate(' + (open ? 180 : 0) + 'deg)"><path d="M6 9l6 6 6-6"/></svg></button>' + body + '</div>'; };
    const rec = k.recorded.map((id) => c.live.find((e) => e.id === id)).filter((e) => e);
    return '<div class="scroll"><h1>Balance check</h1><div class="small">Once a week, open GoTyme, count your cash, and type what you see. Leave a box empty to skip it.</div>' +
      (k.last && !rows.length ? '<div class="card soft tight" role="status"><div class="small strong">' + esc(k.last) + '</div><div class="small">You have added things since then, so nothing is wrong. Count again whenever you want a fresh check.</div></div>' : '') +
      '<div class="card">' + fields + '<div class="small">The app keeps its own numbers hidden until you check, so your count is your own.</div><button class="btn primary" data-act="chk-run"' + (S.busy ? ' disabled' : '') + '>Check</button></div>' +
      (rows.length ? '<div class="card" role="status"><div class="script">' + title + '</div><div class="small strong">' + summary + '</div>' + rows.map(card).join('') + '<div class="small">Nothing changes until you choose. Tap an account to see what you can do.</div></div>' : '') +
      (rec.length ? '<div class="card"><h2>Recorded just now</h2>' + rec.map((e) => '<div class="row"><div class="grow"><div class="rt">' + esc(e.kind === 'transfer' ? acctName(e.from_account) + ' to ' + acctName(e.to_account) : 'Money in to ' + acctName(e.to_account)) + '</div><div class="small">' + P(e.amount) + '</div></div><button class="mini" data-act="void-entry" data-id="' + e.id + '"' + (S.busy ? ' disabled' : '') + '>Undo</button></div>').join('') + '</div>' : '') +
      '<div class="card"><div class="small">Signed in as ' + esc(S.me.display_name) + '.</div>' + (isAdmin() ? '<button class="btn" data-act="view" data-id="dash">Back to my dashboard</button>' : '') + '<div class="two"><button class="btn" data-act="reload">Refresh</button><button class="btn" data-act="signout">Sign out</button></div></div></div>';
  }

  // ---------- the dashboard ----------
  function fillNames() { const n = S.c.envs.filter((v) => v.period === 'month' && v.id !== 'bills').map((v) => v.name); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : (n[0] || 'The monthly envelopes'); }
  function sendParts() {
    const v = num(S.send.amount) || 0;
    const sp = splitFor(v, S.send.touched && num(S.send.plan) !== null ? Math.max(0, Math.min(v, num(S.send.plan))) : undefined);
    return { amount: v, plan: sp.plan, savings: sp.savings, overflow: sp.overflow };
  }
  function sendSavText() {
    const evP = S.c.events.find((e) => e.id === S.send.purpose && e.status === 'approved'); if (evP) return (num(S.send.amount) > 0 ? P(num(S.send.amount)) : 'All of it') + ' is for ' + evP.name + '. None of it goes to the plan or the jar.';
    const x = sendParts(); if (!(x.amount > 0)) return 'The rest goes to her savings jar.';
    const bits = []; if (x.savings > 0) bits.push('To her savings jar: ' + P(x.savings)); if (x.overflow > 0) bits.push('To Overflow: ' + P(x.overflow) + (x.savings > 0 ? ', because that fills the jar' : ', because the jar is full'));
    return bits.length ? bits.join('. ') : 'All of it goes to the plan.';
  }
  function decided(title, sees, undo) { S.done.unshift({ title: title, sees: sees, undo: undo }); S.done = S.done.slice(0, 6); }
  const aprilName = () => (S.data.profiles.find((p) => p.role === 'april') || {}).display_name || 'April';
  const short = (n) => { const a = Math.abs(n); return (n < 0 ? '-' : '') + '₱' + (a >= 1000 ? (a / 1000).toFixed(a >= 100000 ? 0 : 1).replace(/\.0$/, '') + 'k' : Math.round(a)); };
  const monLabel = (key) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+key.slice(5, 7) - 1] + ' ' + key.slice(2, 4);

  // One bar a month, one color, with an optional plan line. Values show on hover or focus, and in the table under it.
  function barChart(items, plan, name) {
    const max = Math.max.apply(null, items.map((x) => x.value).concat([plan || 0, 1])) * 1.12;
    const peak = items.reduce((a, x) => (x.value > a.value ? x : a), items[0]); const anyEv = items.some((x) => x.mark);
    const cols = items.map((x, i) => { const h = x.value / max * 100; const reg = r2(x.value - (x.event || 0)); const diff = plan ? r2(reg - plan) : 0;
      const tip = x.label + ': ' + P(x.value) + (x.event > 0 ? ', ' + P(x.event) + ' of it for events' : (x.mark ? ', a month with an event' : '')) + (plan && x.value ? (diff > 0 ? ', ' + (x.event > 0 ? 'regular money ' : '') + P(diff) + ' over the plan' : ', ' + (x.event > 0 ? 'regular money ' : '') + P(-diff) + ' under the plan') : '');
      return '<button type="button" class="col' + (i > items.length / 2 ? ' right' : '') + '" aria-label="' + esc(tip) + '"><span class="tip" style="bottom:calc(' + h.toFixed(1) + '% + 8px)">' + esc(tip) + '</span>' + (x === peak || i === items.length - 1 ? '<span class="val" style="bottom:calc(' + h.toFixed(1) + '% + 4px)">' + short(x.value) + '</span>' : '') + '<i style="height:' + h.toFixed(1) + '%"></i></button>'; }).join('');
    const line = plan ? '<div class="planline" style="bottom:' + (plan / max * 100).toFixed(1) + '%"><span>Plan ' + whole(plan) + '</span></div>' : '';
    return '<div class="chart" role="group" aria-label="' + esc(name) + '">' + line + cols + '</div><div class="xlab" aria-hidden="true">' + items.map((x) => '<span>' + esc(x.label.slice(0, 3)) + (x.mark ? '<i class="evdot"></i>' : '') + '</span>').join('') + '</div>' +
      (anyEv ? '<div class="rsub evkey"><i class="evdot"></i>A gold dot marks a month with event money.</div>' : '') +
      '<details><summary>Show as a table</summary><div class="tablewrap"><table class="narrow"><thead><tr><th>Month</th><th class="r">Amount</th>' + (anyEv ? '<th class="r">For events</th><th class="r">Regular money</th>' : '') + (plan ? '<th class="r">' + (anyEv ? 'Regular money against the plan' : 'Against the plan') + '</th>' : '') + '</tr></thead><tbody>' + items.map((x) => '<tr><td>' + esc(x.label) + '</td><td class="r">' + P(x.value) + '</td>' + (anyEv ? '<td class="r">' + (x.event > 0 ? P(x.event) : (x.mark ? 'Yes' : '')) + '</td><td class="r">' + P(r2(x.value - (x.event || 0))) + '</td>' : '') + (plan ? '<td class="r">' + (x.value ? (r2(x.value - (x.event || 0)) > plan ? P(r2(x.value - (x.event || 0) - plan)) + ' over' : P(r2(plan - x.value + (x.event || 0))) + ' under') : '') + '</td>' : '') + '</tr>').join('') + '</tbody></table></div></details>';
  }

  // The plan an envelope had at the end of a given month. Plan changes are logged, so an old month keeps its own plan.
  function planAt(id, k) {
    const v = S.data.envelopes.find((x) => x.id === id); let plan = v ? Number(v.plan) : 0; if (v && v.period === 'week') plan = plan * 52 / 12;
    (S.data.settings.plan_log || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).forEach((l) => { if (l.id === id && periodKey(l.at, 'month', S.c.tz) > k) plan = Number(l.from) * (v && v.period === 'week' ? 52 / 12 : 1); });
    return r2(plan);
  }
  function monthView(k) {
    const c = S.c; const m = c.months[k] || { spent: {}, total: 0, sent: 0, savIn: 0, savOut: 0, savSpent: 0, writeoff: 0, env: {}, acct: {}, fill: {} };
    const upTo = c.monthKeys.filter((x) => x <= k); const before = c.monthKeys.filter((x) => x < k);
    const envs = c.envs.filter((v) => v.period !== 'event').map((v) => { const plan = planAt(v.id, k); const spent = m.spent[v.id] || 0; const end = r2(upTo.reduce((s, x) => s + (c.months[x].env[v.id] || 0), 0)); return { id: v.id, name: v.name, plan: plan, filled: r2((m.fill || {})[v.id] || 0), spent: spent, diff: r2(plan - spent), end: end }; });
    const evSpent = r2(Object.keys(m.spent).filter((id) => !envs.some((v) => v.id === id)).reduce((s, id) => s + m.spent[id], 0));
    const accounts = c.accounts.map((a) => { const started = periodKey(a.opening_at, 'month', c.tz) <= k; const open = r2(Number(a.opening) + before.reduce((s, x) => s + (c.months[x].acct[a.id] || 0), 0)); return { id: a.id, name: a.name, started: started, open: open, close: r2(open + (m.acct[a.id] || 0)) }; });
    const plan = r2(envs.reduce((s, v) => s + v.plan, 0)); const spent = r2(envs.reduce((s, v) => s + v.spent, 0));
    return { m: m, envs: envs, evSpent: evSpent, accounts: accounts, plan: plan, spent: spent, leftover: r2(envs.filter((v) => v.id !== 'bills' && v.end > 0).reduce((s, v) => s + v.end, 0)), over: r2(envs.filter((v) => v.end < 0).reduce((s, v) => s - v.end, 0)) };
  }
  function monthsCard() {
    const c = S.c; const keys = c.monthKeys; const k = keys.indexOf(S.monthPick) >= 0 ? S.monthPick : (keys.find((x) => x < c.monthKey && c.months[x].count) || c.monthKey);
    const v = monthView(k); const m = v.m; const now = k === c.monthKey; const diff = r2(v.plan - v.spent);
    const usd = r2((S.data.sends || []).filter((s) => s.status === 'delivered' && String(s.sent_at).slice(0, 7) === k.slice(1) && Number(s.usd) > 0).reduce((a, s) => a + Number(s.usd), 0));
    const line = (a, b) => '<div class="line"><span>' + a + '</span><b>' + b + '</b></div>';
    const past = keys.filter((x) => c.months[x].count).slice(0, 12).reverse();
    return '<section class="dcard" id="sec-months"><div class="line"><h2>Month by month</h2><span><label class="sr" for="month-pick">Month</label><select id="month-pick" class="dsel" data-change="month-pick">' + keys.map((x) => '<option value="' + x + '"' + (x === k ? ' selected' : '') + '>' + esc(monthLabel(x, true)) + (x === c.monthKey ? ', so far' : '') + '</option>').join('') + '</select></span></div>' +
      '<div class="rsub">' + esc(monthLabel(k, true)) + (now ? ' so far. ' : '. ') + P(v.spent) + ' spent against a plan of ' + whole(v.plan) + ', ' + (diff >= 0 ? P(diff) + ' under.' : P(-diff) + ' over.') + ' Each month keeps the plan it had, even if you change the plan later. Filled is what was stuffed that month.' + (now ? '' : ' Carried forward is what the envelope held when the month ended.') + '</div>' +
      '<div class="tablewrap"><table class="narrow"><thead><tr><th>Envelope</th><th class="r">Plan</th><th class="r">Filled</th><th class="r">Spent</th><th class="r">Plan less spent</th><th class="r">' + (now ? 'In envelope now' : 'Carried forward') + '</th></tr></thead><tbody>' +
      v.envs.map((e) => '<tr><td>' + esc(e.name) + '</td><td class="r">' + whole(e.plan) + '</td><td class="r">' + P(e.filled) + '</td><td class="r">' + P(e.spent) + '</td><td class="r">' + (e.diff >= 0 ? P(e.diff) + ' under' : P(-e.diff) + ' over') + '</td><td class="r">' + (e.end < 0 ? P(-e.end) + ' over' : P(e.end)) + '</td></tr>').join('') +
      '<tr><td><b>Total</b></td><td class="r"><b>' + whole(v.plan) + '</b></td><td class="r"><b>' + P(r2(v.envs.reduce((s, e) => s + e.filled, 0))) + '</b></td><td class="r"><b>' + P(v.spent) + '</b></td><td class="r"><b>' + (diff >= 0 ? P(diff) + ' under' : P(-diff) + ' over') + '</b></td><td class="r"></td></tr></tbody></table></div>' +
      '<div class="dgrid flat"><div><h3>Money in and out</h3>' + line('You sent', P(m.sent) + (usd ? ', $' + usd.toLocaleString('en-US', { minimumFractionDigits: 2 }) + ' through Remitly' : '')) + line('Into savings', P(m.savIn)) + line('Moved out of savings to her other accounts', P(m.savOut)) + (m.savSpent ? line('Spent straight from savings', P(m.savSpent)) : '') + (v.evSpent ? line('Event spending, outside the plan', P(v.evSpent)) : '') + (m.writeoff ? line('Written off after a balance check', P(m.writeoff)) : '') +
      '<div class="rsub">Moving money between her own accounts is not spending, so it is listed apart.</div></div>' +
      '<div><h3>Accounts, start to end of the month</h3>' + v.accounts.filter((a) => a.started).map((a) => line(esc(a.name), P(a.open) + ' to ' + P(a.close))).join('') + (v.accounts.some((a) => !a.started) ? '<div class="rsub">Accounts added after this month are left out.</div>' : '') + '</div></div>' +
      (past.length > 1 ? '<h3>Spending each month</h3>' + barChart(past.map((x) => ({ label: monLabel(x.slice(1)), value: monthView(x).spent })), 0, 'Spending from the plan envelopes each month') : '') + '</section>';
  }

  // Practice and demo only: set up a moment that is rare in real life, so its screens can be looked at. Nothing here is ever saved.
  const SCENARIOS = [['leftover', 'New month, money left over', 'Her celebration card, then the offer for the savings jar.'], ['over', 'New month, Everyday overspent', 'Everyday starts the month short, and it shows under Your attention.'], ['send', 'A send arrives', 'Her card that splits a send between the plan and the jar.'], ['full', 'The jar is full', 'A send once savings has reached the goal, so the extra goes to Overflow.']];
  function scenarioCard() {
    if (!S.api || !S.api.demo) return '';
    return '<section class="dcard scen"><details' + (S.scenNote ? ' open' : '') + '><summary>Try a moment: set up a rare situation to look at its screens</summary><div class="rsub">Only in practice mode. Each button sets up a moment that is rare in real life so you can see its screens. Nothing is saved, and reloading the page clears it. They stack, so reload between two if you want a clean start.</div><div class="rgrid">' +
      SCENARIOS.map((s) => '<div class="ritem"><div class="rtitle sm">' + s[1] + '</div><div class="rsub">' + s[2] + '</div><div class="ropts"><button class="dbtn primary" data-act="scenario" data-id="' + s[0] + '"' + (S.busy ? ' disabled' : '') + '>Set it up</button></div></div>').join('') + '</div>' +
      (S.scenNote ? '<div class="okline" role="status">' + esc(S.scenNote) + '</div>' : '') + '</details></section>';
  }

  // What undoing the last send would touch: moves April recorded for it, an event it paid for, and envelopes filled from it.
  function undoSendView() {
    const c = S.c; const e = S.undoSend && c.live.find((x) => x.id === S.undoSend.id && x.kind === 'send'); if (!e) return null;
    const links = c.live.filter((x) => x.kind === 'transfer' && x.meta && x.meta.send_id === e.id); const moved = r2(links.reduce((s, x) => s + Number(x.amount), 0));
    const evName = /^For /.test(e.note || '') ? String(e.note).slice(4) : ''; const ev = c.events.find((x) => (e.event_id && x.id === e.event_id) || (!e.event_id && evName && x.name === evName && (x.status === 'funded' || x.status === 'stuffed'))) || null;
    const bank = c.accounts.find((a) => a.id === 'bank'); const cash = c.accounts.find((a) => a.id === 'cash'); const inEnv = r2(c.envs.reduce((s, v) => s + Math.max(0, v.left), 0));
    const bankOnly = r2((bank ? bank.balance : 0) - Number(e.amount)); const bankBoth = r2(bankOnly + links.filter((x) => x.from_account === 'bank').reduce((s, x) => s + Number(x.amount), 0));
    const gap = (b) => Math.max(0, r2(inEnv - b - (cash ? cash.balance : 0)));
    return { e: e, links: links, moved: moved, ev: ev, blocked: !!(ev && ev.status === 'stuffed'), bankOnly: bankOnly, bankBoth: bankBoth, onlyNegative: bankOnly < 0, bothNegative: bankBoth < 0, gapOnly: gap(bankOnly), gapBoth: gap(bankBoth) };
  }
  function undoSendPanel() {
    const u = undoSendView(); if (!u) return ''; const c = S.c; const who = esc(aprilName());
    let body = '<div class="rtitle sm">Undo the ' + P(u.e.amount) + ' send logged ' + esc(when(u.e.occurred_at, c.tz)) + '?</div><div class="rsub">Use this only if the send was logged by mistake. It changes the app\'s record, not the bank.</div>';
    if (u.blocked) return '<div class="undobox" role="alertdialog" aria-label="Undo last send">' + body + '<div class="rsub warn">The money for ' + esc(u.ev.name) + ' is already in her Events envelope, so this send cannot be undone in one step. Sort out the event first.</div><div class="dacts"><button class="dbtn" data-act="undo-send-cancel">Close</button></div></div>';
    if (u.ev) body += '<div class="rsub">' + esc(u.ev.name) + ' goes back to approved and waiting for its money. ' + who + ' will not be able to fill it until you log the send again.</div>';
    const gapLine = (g) => (g >= 1 ? ' Her envelopes would then hold ' + P(g) + ' more than Checking and Cash, because money from this send is already in them.' : '');
    if (u.moved > 0) {
      body += '<div class="rsub">' + who + ' has already recorded moving ' + P(u.moved) + ' of it out of Checking.</div>' +
        '<div class="line"><span>Undo the send and that move. Checking would be ' + P(u.bankBoth) + '.' + gapLine(u.gapBoth) + '</span><button class="dbtn primary" data-act="undo-send-go" data-how="both"' + (S.busy || u.bothNegative ? ' disabled' : '') + '>Undo both</button></div>' +
        '<div class="line"><span>Undo only the send, because she did move that money at the bank. Checking would be ' + P(u.bankOnly) + '.' + (u.onlyNegative ? ' That is below zero, which cannot match the bank, so this choice is off.' : gapLine(u.gapOnly)) + '</span><button class="dbtn" data-act="undo-send-go" data-how="only"' + (S.busy || u.onlyNegative ? ' disabled' : '') + '>Undo only the send</button></div>';
    } else {
      body += '<div class="line"><span>Checking would be ' + P(u.bankOnly) + '.' + (u.onlyNegative ? ' That is below zero, which cannot match the bank. Check what has been spent or moved since.' : gapLine(u.gapOnly)) + '</span><button class="dbtn primary" data-act="undo-send-go" data-how="only"' + (S.busy || u.onlyNegative ? ' disabled' : '') + '>Undo the send</button></div>';
    }
    return '<div class="undobox" role="alertdialog" aria-label="Undo last send">' + body + '<div class="dacts"><button class="dbtn" data-act="undo-send-cancel">Keep the send</button></div></div>';
  }

  function dashScreen() {
    const c = S.c; const tz = c.tz; const now = new Date(); const t = tzParts(now, tz);
    const unsure = c.live.filter((e) => e.unsure && e.kind === 'expense');
    const open = S.data.requests.filter((r) => r.status === 'open');
    const envOpts = c.envs.filter((v) => v.period !== 'event');
    const mKey = periodKey(now, 'month', tz); const thisMonth = (d) => periodKey(d, 'month', tz) === mKey;
    const evAsk = c.events.filter((e) => e.status === 'asked').map((e) => '<div class="ritem"><div class="rkind"><span class="dot" style="background:#D9A441"></span>EVENT REQUEST</div><div class="rtitle">' + esc(e.name) + ', ' + P(e.asked) + '</div><div class="rsub">Asked ' + esc(when(e.created_at, tz)) + '. Nothing moves until you answer.</div><div class="sendform"><label for="eva-' + e.id + '">Amount to approve</label><input id="eva-' + e.id + '" type="number" inputmode="decimal" value="' + esc(S.evAmt[e.id] === undefined ? String(Number(e.asked)) : S.evAmt[e.id]) + '" data-evamt="' + e.id + '"></div><div class="ropts"><button class="dbtn primary" data-act="ev-answer" data-id="' + e.id + '" data-status="approved">Approve</button><button class="dbtn" data-act="ev-answer" data-id="' + e.id + '" data-status="talk">Let us talk</button><button class="dbtn" data-act="ev-answer" data-id="' + e.id + '" data-status="declined">Decline</button></div></div>');
    const evEnv = c.envs.find((v) => v.id === 'events'); const act = c.activeEvent; const extras = c.envs.find((v) => v.id === 'extras');
    const evOver = act && act.status === 'stuffed' && evEnv && evEnv.left < 0 ? ['<div class="ritem"><div class="rkind"><span class="dot" style="background:#B5471B"></span>ENVELOPE OVER</div><div class="rtitle">' + esc(act.name) + ' is ' + P(-evEnv.left) + ' over</div><div class="rsub">Approved ' + P(act.approved) + '. The extra came out of money that was not in an envelope.</div><div class="ropts"><button class="dbtn primary" data-act="ev-cover" data-amt="' + (-evEnv.left) + '">Take it from Extras</button><button class="dbtn" data-act="ev-close" data-id="' + act.id + '">Leave it and close the event</button></div></div>'] : [];
    const overs = envOpts.filter((v) => v.everStuffed && v.left < 0);
    const envOver = overs.map((v) => '<div class="ritem"><div class="rkind"><span class="dot" style="background:#B5471B"></span>ENVELOPE OVER</div><div class="rtitle">' + esc(v.name) + ' is ' + P(-v.left) + ' over</div><div class="rsub">The extra came out of money that was not in an envelope yet. To give this envelope more every ' + (v.period === 'week' ? 'week' : 'month') + ', change its plan under Plan against actual.</div><div class="ropts">' + (v.id !== 'extras' && extras && extras.left >= -v.left ? '<button class="dbtn primary" data-act="env-extras" data-id="' + v.id + '" data-amt="' + (-v.left) + '">Take it from Extras</button>' : '') + '<button class="dbtn" data-act="env-cover" data-id="' + v.id + '" data-amt="' + (-v.left) + '">Cover it this once</button></div></div>');
    const gaps = S.data.requests.filter((r) => r.kind === 'gap' && r.status === 'open').map((r) => { const shortBy = r.payload && r.payload.d < 0;
      return '<div class="ritem"><div class="rkind"><span class="dot" style="background:#B5471B"></span>BALANCE GAP</div><div class="rtitle">' + esc(r.title) + '</div><div class="rsub">Counted ' + P(r.payload.counted) + ' on ' + esc(when(r.created_at, tz)) + '. The app had ' + P(r.payload.expected) + '. No balance has changed.' + (r.answer_note ? ' ' + esc(r.answer_note) + '.' : '') + '</div><div class="ropts"><button class="dbtn primary" data-act="answer" data-id="' + r.id + '" data-status="talk">Ask about it</button>' + (shortBy ? '<button class="dbtn" data-act="gap-form" data-id="' + r.id + '">Add the missing expense</button>' : '') + '<button class="dbtn" data-act="gap-fix" data-id="' + r.id + '" data-how="writeoff">' + (shortBy ? 'Write it off' : 'Adjust the balance up') + '</button></div>' +
        (S.gapForm && S.gapForm.id === r.id ? '<div class="sendform gapform"><label for="gap-name">What was the ' + P(Math.abs(r.payload.d)) + ' for?</label><input id="gap-name" type="text" maxlength="60" placeholder="Taxi, lunch" value="' + esc(S.gapForm.name) + '" data-bind="gapForm.name"><label for="gap-env">Which envelope paid</label><select id="gap-env" data-bind="gapForm.env">' + envOpts.map((v) => '<option value="' + v.id + '"' + (S.gapForm.env === v.id ? ' selected' : '') + '>' + esc(v.name) + '</option>').join('') + '</select>' + (S.gapForm.err ? '<div class="err" role="alert">' + esc(S.gapForm.err) + '</div>' : '') + '<button class="dbtn primary" data-act="gap-fix" data-id="' + r.id + '" data-how="expense"' + (S.busy ? ' disabled' : '') + '>Save the expense</button><button class="dbtn" data-act="gap-form-cancel">Cancel</button></div>' : '') + '</div>'; });
    const items = evAsk.concat(evOver, envOver, gaps, unsure.map((e) => '<div class="ritem"><div class="rkind"><span class="dot" style="background:#D9A441"></span>NOT SURE EXPENSE</div><div class="rtitle">' + esc(e.note || 'No note') + ', ' + P(e.amount) + '</div><div class="rsub">Added ' + esc(when(e.occurred_at, tz)) + '. It sits in ' + esc(envName(e.envelope)) + ' for now.</div><div class="ropts">' + envOpts.map((v) => '<button class="dbtn" data-act="sort-entry" data-id="' + e.id + '" data-env="' + v.id + '">Put in ' + esc(v.name) + '</button>').join('') + '</div></div>')
      , open.filter((r) => r.kind !== 'gap').map((r) => {
        const kind = r.kind === 'move' ? 'MOVE NEEDS YOUR OK' : (r.kind === 'extra' ? 'EXTRA REQUEST' : 'REQUEST');
        return '<div class="ritem"><div class="rkind"><span class="dot" style="background:#D9A441"></span>' + kind + '</div><div class="rtitle">' + esc(r.title) + (r.amount ? ', ' + P(r.amount) : '') + '</div><div class="rsub">Asked ' + esc(when(r.created_at, tz)) + '. Nothing happens until you answer.</div><div class="ropts"><button class="dbtn primary" data-act="answer" data-id="' + r.id + '" data-status="approved">Approve</button><button class="dbtn" data-act="answer" data-id="' + r.id + '" data-status="talk">Let us talk</button><button class="dbtn" data-act="answer" data-id="' + r.id + '" data-status="declined">Decline</button></div></div>';
      }));
    const doneBlock = S.done.length ? '<div class="donebox"><div class="line"><b>Done just now</b><button class="linkbtn" data-act="clear-done">Clear this list</button></div>' + S.done.map((d, i) => '<div class="doneitem"><div class="grow"><div class="rtitle sm"><span class="ok" aria-hidden="true">&#10003;</span> ' + esc(d.title) + '</div><div class="rsub">' + esc(aprilName()) + ' sees: ' + esc(d.sees) + '</div></div>' + (d.undo ? '<button class="dbtn" data-act="undo-done" data-i="' + i + '"' + (S.busy ? ' disabled' : '') + '>Undo</button>' : '') + '</div>').join('') + '<div class="rsub">Undo is here until you refresh or leave this page.</div></div>' : '';

    // the month against the plan
    const spentM = r2(envOpts.reduce((s, v) => s + v.spentMonth, 0)); const planM = r2(envOpts.reduce((s, v) => s + v.monthPlan, 0));
    const days = new Date(Date.UTC(t.y, t.m, 0)).getUTCDate(); const pace = r2(planM * t.d / days);
    const weekly = Math.ceil(planM * 12 / 52 / 50) * 50; const onHand = r2(c.accounts.filter((a) => a.id === 'bank' || a.id === 'cash').reduce((s, a) => s + a.balance, 0)); const weeksHeld = planM ? onHand / (planM * 12 / 52) : 0;
    const sentEntries = r2(c.live.filter((e) => e.kind === 'send' && thisMonth(e.occurred_at)).reduce((s, e) => s + Number(e.amount), 0));
    const delivered = (S.data.sends || []).filter((s) => s.status === 'delivered');
    // What each Remitly send was for. A label you set wins. Otherwise a send you logged here for the same amount within three days fills it in.
    const sendEntries = c.live.filter((e) => e.kind === 'send'); const taken = {}; const purposeOf = {};
    delivered.slice().sort((a, b) => String(a.sent_at).localeCompare(String(b.sent_at))).forEach((s) => {
      if (s.purpose) { purposeOf[s.id] = { text: s.purpose, auto: false }; return; }
      const m = sendEntries.find((e) => !taken[e.id] && Math.abs(Number(e.amount) - Number(s.php)) < 0.01 && Math.abs(new Date(e.occurred_at) - new Date(s.sent_at)) <= 3 * 86400000);
      if (m) { taken[m.id] = true; purposeOf[s.id] = { text: m.event_id || /^For /.test(m.note || '') ? 'Event' : 'Weekly money', auto: true }; }
    });
    const bankAcct = c.accounts.find((a) => a.id === 'bank'); const binderStart = bankAcct ? new Date(bankAcct.opening_at).getTime() - 86400000 : 0;
    const needPurpose = delivered.filter((s) => !purposeOf[s.id] && new Date(s.sent_at).getTime() >= binderStart);
    const ym = (k) => k.slice(1); const sentTable = r2(delivered.filter((s) => String(s.sent_at).slice(0, 7) === ym(mKey)).reduce((a, s) => a + Number(s.php), 0));
    const sentM = sentTable > 0 ? sentTable : sentEntries;
    const spentAll = r2(c.live.filter((e) => e.kind === 'expense' && thisMonth(e.occurred_at)).reduce((s, e) => s + Number(e.amount), 0)); const beyond = r2(spentAll - sentM);
    const savH = c.accounts.find((a) => a.id === 'savings'); const goalH = Number(S.data.settings.savings_goal) || 100000;
    // Bills land in lumps, so they are counted as paid or not. Only the other envelopes are held against an even pace.
    const billsEnv = envOpts.find((v) => v.id === 'bills'); const billsSpent = billsEnv ? billsEnv.spentMonth : 0; const paidN = c.bills.filter((b) => b.paidEntry).length;
    const others = envOpts.filter((v) => v.id !== 'bills'); const otherSpent = r2(others.reduce((s, v) => s + v.spentMonth, 0)); const otherPlan = r2(others.reduce((s, v) => s + v.monthPlan, 0)); const otherPace = r2(otherPlan * t.d / days);
    const otherNames = others.map((v) => v.name); const otherList = otherNames.length > 1 ? otherNames.slice(0, -1).join(', ') + ' and ' + otherNames[otherNames.length - 1] : (otherNames[0] || 'The other envelopes');
    const heroLine = (billsEnv ? 'Bills: ' + P(billsSpent) + ', ' + paidN + ' of ' + c.bills.length + ' marked paid. ' : '') + esc(otherList) + ': ' + P(otherSpent) + ' of ' + whole(otherPlan) + ', ' + (otherSpent <= otherPace ? P(otherPace - otherSpent) + ' under' : P(otherSpent - otherPace) + ' over') + ' an even pace for today.';
    const hero = '<section class="dhero"><div class="brand">' + esc(monthName(tz)) + ' against the plan</div><div class="heronum">' + P(spentM) + '<span> spent of ' + whole(planM) + ' planned</span></div>' +
      '<div class="herobar" role="img" aria-label="' + Math.round(planM ? spentM / planM * 100 : 0) + ' percent of the monthly plan spent"><div style="width:' + Math.min(100, planM ? spentM / planM * 100 : 0).toFixed(1) + '%"></div></div>' +
      '<div class="rsub">Day ' + t.d + ' of ' + days + '. ' + heroLine + '</div>' +
      '<div class="herostats">' + (c.spare < 0 ? '<div><span>Still needed for ' + esc(c.next.thisName) + '</span><b>' + P(-c.spare) + '</b></div>' : (c.next.ready ? '<div><span>Next send for the plan</span><b>None needed</b></div>' : '<div><span>Each week for ' + esc(c.next.name) + '</span><b>' + P(c.perSend) + '</b></div>')) +
      '<div><span>' + esc(c.next.name) + ' readiness</span><b>' + (c.next.ready ? 'Ready' : c.next.pct + '%') + '</b><span>' + P(c.next.have) + ' of ' + P(c.next.need) + '</span></div>' +
      (savH ? '<div><span>Savings</span><b>' + P(savH.balance) + '</b><span>' + Math.round(Math.min(1, savH.balance / goalH) * 100) + '% of the goal</span></div>' : '') +
      '<div><span>Sent this month</span><b>' + P(sentM) + '</b></div><div><span>Ready to stuff today</span><b>' + P(c.queueTotal) + '</b><span>' + (c.queueTotal > 0 ? 'Waiting in her binder' : 'Her envelopes are filled') + (r2(c.pool - c.queueTotal - c.next.have) >= 1 ? '. ' + P(r2(c.pool - c.queueTotal - c.next.have)) + ' held for later in ' + esc(c.next.thisName) : '') + '</span></div><div><span>' + (beyond > 0 ? 'Spent beyond what you sent' : 'Sent beyond what was spent') + '</span><b>' + P(Math.abs(beyond)) + '</b></div></div></section>';

    // needs attention
    const sav = c.accounts.find((a) => a.id === 'savings'); const goal = Number(S.data.settings.savings_goal) || 100000;
    const savDelta = sav ? r2(c.live.filter((e) => thisMonth(e.occurred_at)).reduce((s, e) => { const a = Number(e.amount); return s + (((e.kind === 'money_in' || e.kind === 'send' || e.kind === 'transfer') && e.to_account === 'savings') ? a : 0) - ((e.kind === 'transfer' && e.from_account === 'savings') || ((e.kind === 'expense' || e.kind === 'writeoff') && e.account === 'savings') ? a : 0); }, 0)) : 0;
    const dueDay = (b) => { const m = /(\d+)(st|nd|rd|th)/.exec(b.due_note || ''); return m ? +m[1] : 0; };
    const late = c.bills.filter((b) => !b.paidEntry && dueDay(b) && dueDay(b) < t.d);
    const lastCheck = (S.data.checks || [])[0]; const checkDays = lastCheck ? Math.floor((now - new Date(lastCheck.created_at)) / 86400000) : null;
    const att = [];
    overs.forEach((v) => att.push(['#B5471B', v.name + ' is ' + P(-v.left) + ' over.']));
    late.forEach((b) => att.push(['#B5471B', b.name + ', ' + P(b.amount) + ', is not marked paid. ' + b.due_note + '.']));
    const savMoved = r2(c.live.filter((e) => e.kind === 'transfer' && e.from_account === 'savings' && thisMonth(e.occurred_at)).reduce((s, e) => s + Number(e.amount), 0));
    if (savDelta < 0) att.push(savMoved >= -savDelta ? ['#6B7B83', 'Savings is down ' + P(-savDelta) + ' this month. All of it was moved to her other accounts, not spent.'] : ['#B5471B', 'Savings is down ' + P(-savDelta) + ' this month.' + (savMoved > 0 ? ' ' + P(savMoved) + ' of that was moved to her other accounts.' : '')]);
    if (checkDays === null) att.push(['#6B7B83', 'No balance check has been done yet.']); else if (checkDays >= 8) att.push(['#6B7B83', 'The last balance check was ' + checkDays + ' days ago.']);
    if (c.spare < 0) att.push(['#6B7B83', P(-c.spare) + ' more is needed to finish ' + c.next.thisName + '\'s envelopes.']);
    const pendOver = r2(c.pendingTotal - c.pendingSav);
    if (c.pendingTotal > 0) att.push(['#6B7B83', P(c.pendingTotal) + ' is waiting for ' + aprilName() + ' to move into ' + (pendOver > 0 ? (c.pendingSav > 0 ? 'savings and Overflow' : 'Overflow') : 'savings') + '.']);
    if (c.unbacked >= 1) att.push(['#B5471B', 'Her envelopes hold ' + P(c.unbacked) + ' more than Checking and Cash together. Envelopes are only backed by those two accounts. This usually means an expense was paid from another account and later removed, or money was moved out of Checking.']);
    if (needPurpose.length) att.push(['#D9A441', needPurpose.length + (needPurpose.length === 1 ? ' send needs' : ' sends need') + ' a purpose, ' + P(needPurpose.reduce((s, x) => s + Number(x.php), 0)) + ' to label.']);
    const attention = att.length ? '<h3>Worth knowing</h3>' + att.map((a) => '<div class="attn"><span class="dot" style="background:' + a[0] + '"></span><span>' + esc(a[1]) + '</span></div>').join('') : '';

    const total = r2(c.accounts.reduce((a, x) => a + x.balance, 0));
    const dayOf = (d) => new Date(d).toLocaleDateString('en-US', { timeZone: tz, month: 'short', day: 'numeric' });
    const countedLine = (a) => { const k = (S.data.checks || []).find((x) => x.counted && x.counted[a.id] !== undefined && x.counted[a.id] !== null);
      if (!k) return 'Not counted yet. Starting balance from ' + dayOf(a.opening_at) + '.';
      const d = r2(Number(k.counted[a.id]) - Number((k.expected || {})[a.id])); return 'Counted ' + dayOf(k.created_at) + (isNaN(d) || Math.abs(d) < 0.01 ? ', it matched.' : ', ' + gapText(d) + ' then.'); };
    // next month's plan, one card an envelope
    const billsSum = r2(c.bills.reduce((s, b) => s + Number(b.amount), 0)); const lastRate = delivered.slice().sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at))).find((s) => Number(s.usd) > 0 && Number(s.php) > 0);
    const usdNeed = lastRate ? Math.round(c.next.need / (Number(lastRate.php) / Number(lastRate.usd))) : 0;
    const planCards = envOpts.map((v) => '<div class="plancard"><img src="' + (ART[v.id] || ART.bills) + '" alt=""><div class="rkind">' + esc(v.name.toUpperCase()) + '</div><div class="rtitle">' + (v.id === 'bills' ? P(billsSum) : whole(v.monthPlan)) + '</div><div class="rsub">' + (v.id === 'bills' ? c.bills.length + (c.bills.length === 1 ? ' bill' : ' bills') + ' on the list.' : esc(v.hint || 'Each month') + '.' + (v.period === 'week' ? ' ' + whole(v.plan) + ' a week.' : '')) + '</div></div>').join('') +
      (evEnv ? '<div class="plancard"><img src="' + ART.events + '" alt=""><div class="rkind">EVENTS</div><div class="rtitle">When you approve one</div><div class="rsub">Outside the monthly plan. Sent only for an event you approve.</div></div>' : '');
    const nextPlan = c.next.need ? '<section class="dcard" id="sec-next"><h2>' + esc(c.next.name) + ' plan</h2><div class="rsub">' + P(c.next.need) + ' for the month' + (usdNeed ? ', about $' + usdNeed.toLocaleString('en-US') + ' at the rate on your last Remitly send' : '') + ', plus event money when you approve one.</div><div class="plancards">' + planCards + '</div><div class="rsub">' + (c.next.ready ? esc(c.next.name) + ' is ready. The money is set aside.' : P(c.next.have) + ' is set aside so far, ' + c.next.pct + '% ready. ' + P(c.perSend) + ' a week has it ready by ' + esc(c.next.name) + ' 1.') + ' To change an amount, use Change plan under Plan against actual.</div></section>' : '';
    const navItems = [['sec-top', 'Overview'], ['sec-review', 'Your attention'], ['sec-send', 'Send money'], ['sec-next', c.next.name + ' plan'], ['sec-plan', 'Plan against actual'], ['sec-savings', 'Savings and balances'], ['sec-months', 'Month by month'], ['sec-sends', 'Sends'], ['sec-history', 'Last year'], ['sec-activity', 'Activity'], ['sec-tools', 'Your tools']].filter((x) => (x[0] !== 'sec-next' || nextPlan) && (x[0] !== 'sec-history' || (S.data.history || []).some((h) => ['Needs', 'Wants', 'Extra', 'Planned'].indexOf(h.category) >= 0)));
    const nav = '<nav class="dnav" aria-label="Dashboard sections"><div class="dnavbrand"><b>April\'s Binder</b><span>FAMILY MONEY</span></div>' + navItems.map((x) => '<button data-act="jump" data-id="' + x[0] + '">' + esc(x[1]) + (x[0] === 'sec-review' && items.length ? '<span class="badge">' + items.length + '</span>' : '') + '</button>').join('') + '</nav>';
    const sp = splitFor(num(S.send.amount) || 0); const planShown = S.send.touched ? S.send.plan : (num(S.send.amount) ? String(sp.plan) : '');
    const sendCard = '<section class="dcard" id="sec-send"><h2>Send money</h2><div class="rsub">Log a send once Remitly shows it as delivered, so the app never counts money that has not arrived. It lands in GoTyme Checking.</div>' +
      '<div class="sendbox"><div>' + (c.next.ready ? '<div class="rkind">' + esc(c.next.name.toUpperCase()) + ' IS READY</div><div class="rtitle">Nothing more is needed for the plan</div>' : (c.spare < 0 ? '<div class="rkind">SUGGESTED NEXT SEND</div><div class="rtitle">' + P(c.perSend) + '</div><div class="rsub">' + P(-c.spare) + ' to finish ' + esc(c.next.thisName) + (c.perSend + c.spare >= 1 ? ' and ' + P(r2(c.perSend + c.spare)) + ' toward ' + esc(c.next.name) : '') + '. After that the weekly figure drops.</div>' : '<div class="rkind">EACH WEEK TO HAVE ' + esc(c.next.name.toUpperCase()) + ' READY</div><div class="rtitle">' + P(c.perSend) + '</div>')) +
      '<div class="rsub">' + esc(c.next.name) + ' needs ' + P(c.next.need) + '. ' + P(c.next.have) + ' is set aside so far, ' + c.next.pct + '% ready. ' + (c.next.ready ? '' : c.sendsLeft + (c.sendsLeft === 1 ? ' weekly send is' : ' weekly sends are') + ' left in ' + esc(c.next.thisName) + ' if you send on this day each week' + (c.sentToday ? ', not counting the one logged today.' : '.')) + '</div>' +
      (c.unbacked >= 1 ? '<div class="rsub warn">' + P(c.unbacked) + ' of that is to put money back behind envelopes that are already filled. Your next send covers that first.</div>' : '') +
      (sav && sav.balance < goal ? '<div class="rsub">Savings is ' + P(goal - sav.balance) + ' short of the ' + whole(goal) + ' goal. Whatever you send above the weekly figure is marked for the savings jar. Once the jar is full, the rest is marked for Overflow.' + (c.pendingTotal > 0 ? ' ' + P(c.pendingTotal) + ' is waiting for ' + esc(aprilName()) + ' to move it.' : '') + '</div>' : (sav ? '<div class="rsub">The savings goal of ' + whole(goal) + ' is met. Whatever you send above the weekly figure is marked for Overflow.' + (c.pendingTotal > 0 ? ' ' + P(c.pendingTotal) + ' is waiting for ' + esc(aprilName()) + ' to move it.' : '') + '</div>' : '')) + '</div>' +
      '<div class="sendform"><label for="send-amt">Pesos delivered</label><input id="send-amt" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(S.send.amount) + '" data-bind="send.amount"><label for="send-plan">Of that, for the plan</label><input id="send-plan" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(planShown) + '" data-bind="send.plan"><div class="rsub" id="send-sav">' + sendSavText() + '</div><label class="sr" for="send-for">What it is for</label><select id="send-for" data-bind="send.purpose"><option value="">Weekly money</option>' + c.events.filter((e) => e.status === 'approved').map((e) => '<option value="' + e.id + '"' + (S.send.purpose === e.id ? ' selected' : '') + '>Event: ' + esc(e.name) + ', ' + P(e.approved) + '</option>').join('') + '</select><button class="dbtn primary" data-act="log-send"' + (S.busy ? ' disabled' : '') + '>Log this send</button></div></div>' +
      (S.send.err ? '<div class="err" role="alert">' + esc(S.send.err) + '</div>' : '') +
      '<div class="line top"><span class="rsub">' + (S.confirmReset ? 'This clears every stuffing record so the money can be stuffed again. Spending stays. Are you sure?' : 'Your tools. Reset stuffing lets the money be stuffed again.') + '</span><span class="dacts">' + (S.confirmReset ? '<button class="dbtn primary" data-act="reset-stuff"' + (S.busy ? ' disabled' : '') + '>Yes, reset stuffing</button><button class="dbtn" data-act="reset-cancel">Cancel</button>' : '<button class="dbtn" data-act="reset-ask">Reset stuffing</button>') + '<button class="dbtn" data-act="undo-send"' + (S.busy ? ' disabled' : '') + '>Undo last send</button></span></div>' + undoSendPanel() + '</section>';
    const fillWeek = S.data.settings.fill_mode === 'week';
    const fillSwitch = '<div class="fillbox"><div class="rsub"><b>How ' + esc(fillNames()) + ' fill.</b> ' + (fillWeek ? 'One week\'s share each Monday, until the month\'s plan is reached.' : 'The whole month at once, as soon as the money is there.') + (S.c.envs.some((v) => v.period === 'week') ? ' ' + esc(S.c.envs.filter((v) => v.period === 'week').map((v) => v.name).join(' and ')) + ' always fills weekly.' : '') + '</div><div class="seg" role="group" aria-label="How the monthly envelopes fill"><button class="' + (fillWeek ? '' : 'on') + '" data-act="fill-mode" data-id="month" aria-pressed="' + !fillWeek + '"' + (S.busy ? ' disabled' : '') + '>Monthly</button><button class="' + (fillWeek ? 'on' : '') + '" data-act="fill-mode" data-id="week" aria-pressed="' + fillWeek + '"' + (S.busy ? ' disabled' : '') + '>Weekly</button></div></div>';
    const pe = S.planEdit;
    const lanes = envOpts.map((v) => { const cap = v.plan + v.moved; const scale = Math.max(cap, v.spent, 1); const within = Math.min(v.spent, cap) / scale * 100; const over = Math.max(0, v.spent - cap) / scale * 100; const per = v.period === 'week' ? 'week' : 'month';
      const edit = pe && pe.id === v.id ? '<div class="sendform"><label for="plan-in">New plan for ' + esc(v.name) + ', each ' + per + '</label><input id="plan-in" type="number" inputmode="decimal" value="' + esc(pe.value) + '" data-bind="planEdit.value"><button class="dbtn primary" data-act="plan-save"' + (S.busy ? ' disabled' : '') + '>Save</button><button class="dbtn" data-act="plan-cancel">Cancel</button></div>' + (pe.err ? '<div class="err" role="alert">' + esc(pe.err) + '</div>' : '') + '<div class="rsub">' + esc(aprilName()) + ' is told. It changes what she can stuff from now on.</div>' : '';
      return '<div class="lane"><div class="line"><b>' + esc(v.name) + '</b><span><b>' + P(v.spent) + '</b> of ' + whole(cap) + ' this ' + per + '</span></div><div class="bar"><div style="width:' + within.toFixed(1) + '%;background:#0B5D4B"></div><div style="width:' + over.toFixed(1) + '%;background:#D9A441"></div></div><div class="line"><span class="rsub">' + (v.left < 0 ? P(-v.left) + ' over' : P(v.left) + ' in the envelope') + (v.moved ? '. ' + (v.moved > 0 ? P(v.moved) + ' moved in' : P(-v.moved) + ' moved out') : '') + (v.id === 'bills' && Math.abs(billsSum - v.plan) >= 1 ? '. The ' + c.bills.length + ' bills on the list add up to ' + P(billsSum) + ', ' + P(Math.abs(billsSum - v.plan)) + (billsSum > v.plan ? ' above' : ' below') + ' this budget. Bills is filled from the list, so ' + P(billsSum) + ' is what gets set aside' : '') + '</span>' + (edit ? '' : '<button class="linkbtn" data-act="plan-edit" data-id="' + v.id + '" aria-label="Change the ' + esc(v.name) + ' plan">Change plan</button>') + '</div>' + edit + '</div>'; }).join('');

    // savings
    const pct = sav ? Math.max(0, Math.min(1, sav.balance / goal)) : 0; const earned = sav ? CHARMS.filter((x) => sav.balance >= x[0]).length : 0;
    const savings = sav ? '<section class="dcard"><h2>Savings</h2><div class="savrow">' + jarArt(pct) + '<div class="grow"><div class="heronum dark">' + P(sav.balance) + '</div><div class="bar"><div style="width:' + (pct * 100).toFixed(1) + '%;background:#0B5D4B"></div></div><div class="rsub">' + Math.round(pct * 100) + '% of the ' + whole(goal) + ' goal. ' + (sav.balance < goal ? P(goal - sav.balance) + ' to go.' : 'The goal is met.') + '</div></div></div><div class="line"><span>Change this month</span><b>' + (savDelta === 0 ? 'None' : (savDelta > 0 ? 'Up ' : 'Down ') + P(Math.abs(savDelta))) + '</b></div><div class="line"><span>Charms ' + esc(aprilName()) + ' has earned</span><b>' + earned + ' of ' + CHARMS.length + '</b></div></section>' : '';

    // sends by month
    const keys = []; for (let k = 11; k >= 0; k--) { const d = new Date(Date.UTC(t.y, t.m - 1 - k, 1)); keys.push(d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0')); }
    const byT = {}, byE = {};
    delivered.forEach((s) => { const k = String(s.sent_at).slice(0, 7); byT[k] = (byT[k] || 0) + Number(s.php); });
    c.live.filter((e) => e.kind === 'send').forEach((e) => { const k = ym(periodKey(e.occurred_at, 'month', tz)); byE[k] = (byE[k] || 0) + Number(e.amount); });
    const evT = {}, evE = {}, evMark = {};
    delivered.forEach((s) => { if (purposeOf[s.id] && purposeOf[s.id].text === 'Event') { const k = String(s.sent_at).slice(0, 7); evT[k] = (evT[k] || 0) + Number(s.php); } });
    sendEntries.forEach((e) => { if (e.event_id || /^For /.test(e.note || '')) { const k = ym(periodKey(e.occurred_at, 'month', tz)); evE[k] = (evE[k] || 0) + Number(e.amount); } });
    c.events.filter((e) => ['funded', 'stuffed', 'closed'].indexOf(e.status) >= 0).forEach((e) => { evMark[ym(periodKey(e.created_at, 'month', tz))] = true; });
    const sendItems = keys.map((k) => { const fromT = byT[k] > 0; const ev = r2(fromT ? (evT[k] || 0) : (evE[k] || 0)); return { label: monLabel(k), value: r2(fromT ? byT[k] : (byE[k] || 0)), event: ev, mark: ev > 0 || !!evMark[k] }; });
    const past = sendItems.slice(0, 11); const overN = past.filter((x) => x.value - x.event > planM).length; const withData = past.filter((x) => x.value > 0).length; const anyEvent = past.some((x) => x.event > 0);
    const allRows = delivered.slice().concat((S.data.sends || []).filter((s) => s.status !== 'delivered')).sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at)));
    const rows = allRows.slice(0, S.sendRows || 8);
    const PURPOSES = ['Weekly money', 'Savings', 'Event', 'Other'];
    const purposeCell = (s) => { if (s.status !== 'delivered') return ''; const cur = purposeOf[s.id]; const val = cur ? cur.text : ''; const old = new Date(s.sent_at).getTime() < binderStart;
      return '<label class="sr" for="sp-' + s.id + '">What the ' + esc(String(s.sent_at).slice(0, 10)) + ' send of ' + P(s.php) + ' was for</label><select id="sp-' + s.id + '" class="' + (val ? '' : (old ? 'unset' : 'unset need')) + '" data-change="send-purpose" data-id="' + s.id + '"><option value="">' + (old ? 'No label' : 'Needs a purpose') + '</option>' + PURPOSES.concat(val && PURPOSES.indexOf(val) < 0 ? [val] : []).map((o) => '<option' + (o === val ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>' + (cur && cur.auto ? '<div class="rsub">Matched to a send you logged here</div>' : ''); };
    const sendsCard = '<section class="dcard" id="sec-sends"><div class="line"><h2>Sends by month</h2><label class="dbtn filebtn">Import a Remitly file<input type="file" accept=".csv,text/csv" data-file="remitly" class="sr"></label></div>' +
      (S.imp ? '<div class="okline" role="status">' + esc(S.imp) + '</div>' : '') +
      '<div class="rsub">Pesos delivered each month. ' + (withData ? overN + ' of the last ' + withData + ' full months with sends were above the plan line' + (anyEvent ? ' once event money is taken out.' : '.') : 'No sends are on file yet.') + ' Months come from the Remitly file where there is one, and from sends logged here where there is not.</div>' +
      (sendItems.some((x) => x.value > 0) ? barChart(sendItems, planM, 'Pesos sent each month for the last twelve months') : '') +
      (rows.length ? '<div class="line"><h3>Latest from Remitly</h3>' + (needPurpose.length ? '<b class="amber">' + needPurpose.length + (needPurpose.length === 1 ? ' send needs a purpose' : ' sends need a purpose') + '</b>' : '') + '</div><div class="tablewrap"><table class="narrow sends"><thead><tr><th>Date</th><th class="hidesm">To</th><th class="r">Sent</th><th class="r">Received</th><th class="hidesm">Status</th><th>Purpose</th></tr></thead><tbody>' + rows.map((s) => '<tr><td class="nowrap"><span class="hidesm">' + esc(String(s.sent_at).slice(0, 5)) + '</span>' + esc(String(s.sent_at).slice(5, 10)) + '</td><td class="hidesm">' + esc((s.raw && s.raw.Recipient) || '') + '</td><td class="r">' + (s.usd === null || s.usd === undefined ? '' : '$' + Number(s.usd).toFixed(2)) + '</td><td class="r">' + P(s.php) + '</td><td class="hidesm">' + esc(s.status) + '</td><td>' + (purposeCell(s) || '<span class="rsub showsm">' + esc(s.status) + '</span>') + '</td></tr>').join('') + '</tbody></table></div>' +
        '<div class="line"><span class="rsub">A purpose is your own label. Sends marked Event are taken out when a month is compared with the plan. Sends from before the binder started are not counted as needing one.</span>' + (allRows.length > rows.length ? '<button class="dbtn" data-act="more-sends">Show more</button>' : '') + '</div>' : '') + '</section>';

    // the sheet history
    const SPEND = ['Needs', 'Wants', 'Extra', 'Planned']; const hist = (S.data.history || []).filter((h) => SPEND.indexOf(h.category) >= 0);
    let histCard = '';
    if (hist.length) {
      const hm = {}, hc = {}; hist.forEach((h) => { const k = String(h.month).slice(0, 7); hm[k] = (hm[k] || 0) + Number(h.amount); hc[h.category] = (hc[h.category] || 0) + Number(h.amount); });
      const hk = Object.keys(hm).sort(); const n = hk.length; const all = r2(hk.reduce((s, k) => s + hm[k], 0));
      const both = hk.filter((k) => byT[k] > 0); const sentB = r2(both.reduce((s, k) => s + byT[k], 0)); const spentB = r2(both.reduce((s, k) => s + hm[k], 0));
      const fam = c.envs.find((v) => v.id === 'family'); const capNow = (fam ? fam.plan : 0) + (extras ? extras.plan : 0); const loose = r2(((hc.Wants || 0) + (hc.Extra || 0)) / n);
      histCard = '<section class="dcard" id="sec-history"><h2>Last year, from the sheet</h2><div class="rsub">Every expense line in the sheet, ' + esc(monLabel(hk[0])) + ' to ' + esc(monLabel(hk[n - 1])) + '. ' + P(all) + ' in all, about ' + whole(all / n) + ' a month against a plan of ' + whole(planM) + ' now.' + (both.length ? ' Over the ' + (both.length === n ? 'same months' : both.length + ' of those months that have sends on file') + ', Remitly shows ' + P(sentB) + ' sent against ' + P(spentB) + ' spent, so spending was ' + P(Math.abs(spentB - sentB)) + (spentB > sentB ? ' beyond what you sent.' : ' less than what you sent.') : '') + '</div>' +
        barChart(hk.map((k) => ({ label: monLabel(k), value: r2(hm[k]) })), planM, 'Spending each month from the sheet') +
        '<div class="dgrid flat"><div><h3>By the sheet\'s own labels, a month</h3>' + SPEND.filter((k) => hc[k]).map((k) => '<div class="line"><span>' + k + '</span><b>' + whole(hc[k] / n) + '</b></div>').join('') + '</div>' +
        '<div><h3>How the cap was set</h3><div class="rsub">Lines marked Wants and Extra came to about ' + whole(loose) + ' a month. The plan now gives Family and Extras ' + whole(capNow) + ' a month together' + (loose > capNow ? ', which is ' + whole(loose - capNow) + ' a month less.' : '.') + ' Event money sits outside that and only moves when you approve an event.</div></div></div></section>';
    }

    const recent = c.live.slice(0, 25).map((e) => '<tr><td>' + esc(when(e.occurred_at, tz)) + '</td><td>' + esc(e.kind === 'env_move' ? envName(e.from_envelope) + ' to ' + envName(e.to_envelope) : (e.kind === 'stuff' ? 'Stuffed ' + envName(e.envelope) : (e.kind === 'send' ? 'Send logged' : (e.kind === 'transfer' ? 'Transfer, ' + acctName(e.from_account) + ' to ' + acctName(e.to_account) : (e.note || 'No note'))))) + (e.edit_note ? '<div class="rsub">' + esc(e.edit_note) + '</div>' : '') + '</td><td class="r">' + P(e.amount) + '</td><td>' + (e.kind === 'expense' ? '<label class="sr" for="mv-' + e.id + '">Envelope</label><select id="mv-' + e.id + '" data-change="move-entry" data-id="' + e.id + '">' + c.envs.filter((v) => v.period !== 'event' || e.envelope === v.id).map((v) => '<option value="' + v.id + '"' + (e.envelope === v.id ? ' selected' : '') + '>' + esc(v.name) + '</option>').join('') + '</select>' : (e.kind === 'env_move' ? 'Move' : '')) + '</td><td>' + esc(acctName(e.account || e.to_account)) + '</td></tr>').join('');
    return '<div class="dshell">' + nav + '<div class="dwrap"><header class="dhead" id="sec-top"><div><div class="brand">April\'s Binder</div><h1>' + esc(S.data.settings.dash_name || S.me.display_name) + '\'s dashboard</h1>' + (S.nameEdit ? '<div class="sendform"><label for="dash-name">Your name on this dashboard. ' + esc(aprilName()) + ' still sees ' + esc(S.me.display_name) + '.</label><input id="dash-name" type="text" maxlength="30" value="' + esc(S.nameEdit.value) + '" data-bind="nameEdit.value"><button class="dbtn" data-act="name-save"' + (S.busy ? ' disabled' : '') + '>Save</button><button class="dbtn" data-act="name-cancel">Cancel</button></div>' : '') + '<div class="rsub">' + esc(now.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })) + ', ' + esc(aprilName()) + '\'s date</div></div><div class="dacts">' + (S.api.demo ? '' : '<a class="dbtn alink" href="?practice">Practice mode</a>') + '<button class="dbtn" data-act="view" data-id="april">See the binder view</button>' + (S.nameEdit ? '' : '<button class="dbtn" data-act="name-edit">' + (S.data.settings.dash_name ? 'Change name' : 'Set my name') + '</button>') + '<button class="dbtn" data-act="reload">Refresh</button><button class="dbtn" data-act="signout">Sign out</button></div></header>' +
      hero + scenarioCard() +
      '<section class="dcard" id="sec-review"><div class="line"><h2>Your attention</h2><b class="amber">' + (items.length ? items.length + (items.length === 1 ? ' decision waiting' : ' decisions waiting') : (att.length ? 'No decisions waiting' : 'All clear')) + '</b></div>' + (items.length ? '<div class="rgrid">' + items.join('') + '</div>' : (att.length ? '' : '<div class="rsub">Nothing needs you right now.</div>')) + attention + doneBlock + '</section>' +
      sendCard + nextPlan + '<div class="dgrid"><section class="dcard" id="sec-plan"><h2>Plan against actual</h2>' + fillSwitch + lanes + (act && evEnv ? '<div class="lane"><div class="line"><b>Event: ' + esc(act.name) + '</b><span>' + esc(act.status) + '</span></div><div class="rsub">' + (act.status === 'stuffed' ? leftText(evEnv.left) + ' of ' + P(act.approved) : 'Asked ' + P(act.asked)) + '</div>' + (act.status === 'stuffed' ? '<div class="ropts"><button class="dbtn" data-act="ev-close" data-id="' + act.id + '">Close this event</button></div>' : '') + '</div>' : '') + '</section>' +
      '<div class="dstack" id="sec-savings">' + savings + '<section class="dcard"><h2>Account balances</h2>' + c.accounts.map((a) => '<div class="line"><span class="balname">' + esc(a.name) + '<span class="rsub blk">' + esc(countedLine(a)) + '</span></span><b>' + P(a.balance) + '</b></div>').join('') + '<div class="line top"><b>Total</b><b>' + P(total) + '</b></div><div class="rsub">Starting balances plus every entry since. Nothing here is typed over. A date appears when ' + esc(aprilName()) + ' counts that account in her balance check.</div></section></div></div>' +
      monthsCard() + sendsCard + histCard +
      '<section class="dcard" id="sec-activity"><h2>Recent activity</h2>' + (recent ? '<div class="tablewrap"><table><thead><tr><th>When</th><th>What</th><th class="r">Amount</th><th>Envelope</th><th>Account</th></tr></thead><tbody>' + recent + '</tbody></table></div><div class="rsub">Changing an envelope here moves the expense and tells ' + esc(aprilName()) + ' you moved it.</div>' : '<div class="rsub">No entries yet.</div>') + '</section>' +
      '<section class="dcard"><h2>Change log, visible to ' + esc(aprilName()) + '</h2>' + (S.data.log.length ? S.data.log.slice(0, 15).map((l) => '<div class="line"><span>' + esc(l.text) + '</span><span class="rsub nowrap">' + esc(when(l.at, tz)) + '</span></div>').join('') : '<div class="rsub">Nothing yet.</div>') + '</section>' +
      '<section class="dcard" id="sec-tools"><h2>Your tools</h2><div class="rsub">Places to look around without touching anything. None of these save, and ' + esc(aprilName()) + ' never sees them.</div><div class="dacts"><a class="dbtn alink" href="?practice">Practice mode, your numbers</a><a class="dbtn alink" href="preview/">Preview of the next version</a><a class="dbtn alink" href="?demo=april" target="_blank" rel="noopener">Demo, her side</a><a class="dbtn alink" href="?demo=daddy" target="_blank" rel="noopener">Demo, your side</a><a class="dbtn alink" href="preview/?demo=april" target="_blank" rel="noopener">Preview demo, her side</a><a class="dbtn alink" href="preview/?demo=daddy" target="_blank" rel="noopener">Preview demo, your side</a></div></section></div></div>';
  }

  // ---------- drawing ----------
  function render() {
    const root = document.getElementById('app'); if (!root) return;
    let html;
    if (S.screen === 'loading') html = '<div class="boot"><img src="icons/april-v2/binder-192.png" alt=""><p>Opening your binder</p></div>';
    else if (S.screen === 'login') html = shell(loginScreen());
    else if (!S.me) html = shell(notMember());
    else if (isAdmin() && !showAprilView()) html = shell(dashScreen());
    else {
      const body = S.tab === 'stuff' && S.stuff ? stuffScreen() : S.tab === 'add' ? addScreen() : S.tab === 'activity' ? activityScreen() : S.tab === 'env' ? envScreen() : S.tab === 'ask' ? askScreen() : S.tab === 'check' ? checkScreen() : S.tab === 'savings' ? savingsScreen() : homeScreen();
      html = shell(body, aprilNav());
    }
    const sc = root.querySelector('.scroll'); const keep = sc ? sc.scrollTop : 0; const sameTab = root.getAttribute('data-tab') === S.tab;
    root.innerHTML = html; root.setAttribute('data-tab', S.tab);
    const sc2 = root.querySelector('.scroll'); if (sc2 && sameTab) sc2.scrollTop = keep;
  }

  function setPath(path, value) { const p = path.split('.'); S[p[0]][p[1]] = value; }

  // ---------- money sounds, played in order and carried on between envelopes and visits ----------
  const FLIPS = 23;
  function flip(times) {
    if (!S.sound || typeof Audio === 'undefined') return;
    const n = Math.min(times || 1, 8); let i = parseInt(store.get('binder-flip') || '0', 10) || 0;
    for (let k = 0; k < n; k++) {
      const file = 'snd/flip-' + String((i % FLIPS) + 1).padStart(2, '0') + '.mp4'; i++;
      setTimeout(() => { try { const a = new Audio(file); a.volume = 0.9; const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }, k * 120);
    }
    store.set('binder-flip', String(i % FLIPS));
  }
  async function saveCounted() {
    const st = S.stuff; if (!st || st.replay) return; const q = st.queue[st.i]; const seq = seqOf(q.notes);
    const inAmt = st.counted.reduce((a, b) => a + b, 0); if (inAmt <= 0) return;
    const full = st.counted.length === seq.length;
    await S.api.addEntry({ kind: 'stuff', amount: r2(inAmt + (full ? q.coins : 0)), envelope: q.id, note: '', meta: { notes: st.counted } });
  }

  // ---------- actions ----------
  const acts = {
    'ev-form'() { S.ev.form = !S.ev.form; S.ev.err = ''; render(); },
    'ev-send'() {
      const f = S.ev; const v = num(f.amount);
      if (!f.name.trim() || v === null || v <= 0) { f.err = 'Add a name and an amount.'; render(); return; }
      run(async () => { await S.api.addEvent({ name: f.name.trim(), asked: r2(v) }); await refresh(); S.ev = { form: false, name: '', amount: '', err: '' }; });
    },
    'ev-cancel'(el) { run(async () => { await S.api.updateEvent(el.dataset.id, { status: 'cancelled' }); await refresh(); }); },
    'ev-tuck'(el) {
      const e = S.c.events.find((x) => x.id === el.dataset.id); if (!e) return;
      run(async () => { await S.api.addEntry({ kind: 'stuff', amount: Number(e.approved), envelope: 'events', note: e.name, event_id: S.api.demo ? undefined : e.id }); await S.api.updateEvent(e.id, { status: 'stuffed' }); flip(3); await refresh(); });
    },
    'ev-answer'(el) {
      const e = S.c.events.find((x) => x.id === el.dataset.id); const status = el.dataset.status; if (!e) return;
      const amt = status === 'approved' ? num(S.evAmt[e.id] === undefined ? String(e.asked) : S.evAmt[e.id]) : null;
      if (status === 'approved' && (amt === null || amt <= 0)) { S.error = 'Type the amount to approve.'; render(); return; }
      run(async () => {
        await S.api.updateEvent(e.id, { status: status, approved: status === 'approved' ? r2(amt) : null, answered_by: S.user.id, answered_at: new Date().toISOString() });
        const sees = status === 'approved' ? 'Approved: ' + e.name + ', ' + P(amt) + '.' + (r2(amt) !== r2(Number(e.asked)) ? ' You asked for ' + P(e.asked) + '.' : '') : (status === 'talk' ? 'Let us talk about: ' : 'Not this time: ') + e.name + ', ' + P(e.asked) + '.';
        await S.api.addLog({ text: sees }); delete S.evAmt[e.id];
        await refresh();
        decided(sees.replace(/\.$/, ''), sees, async () => { const cur = S.c.events.find((x) => x.id === e.id); if (!cur || cur.status !== status) throw new Error('That event has moved on since. Nothing was changed.'); await S.api.updateEvent(e.id, { status: 'asked', approved: null, answered_by: null, answered_at: null }); });
      });
    },
    'ev-close'(el) {
      const e = S.c.events.find((x) => x.id === el.dataset.id); if (!e) return; const was = e.status;
      run(async () => { const sees = e.name + ' is closed.'; await S.api.updateEvent(e.id, { status: 'closed' }); await S.api.addLog({ text: sees }); await refresh(); decided(e.name + ' closed', sees, async () => { await S.api.updateEvent(e.id, { status: was }); }); });
    },
    'ev-cover'(el) { acts['env-extras']({ dataset: { id: 'events', amt: el.dataset.amt } }); },
    'env-extras'(el) {
      const amt = r2(Number(el.dataset.amt)); const id = el.dataset.id; const name = id === 'events' && S.c.activeEvent ? S.c.activeEvent.name : envName(id);
      run(async () => { const sees = P(amt) + ' moved from Extras to cover ' + name + '.'; const en = await S.api.addEntry({ kind: 'env_move', amount: amt, from_envelope: 'extras', to_envelope: id, note: 'Covered by ' + S.me.display_name }); await S.api.addLog({ text: sees }); await refresh(); decided(name + ' covered from Extras', sees, async () => { await S.api.updateEntry(en.id, { voided: true }); }); });
    },
    'env-cover'(el) {
      const amt = r2(Number(el.dataset.amt)); const id = el.dataset.id; const name = envName(id);
      run(async () => { const sees = S.me.display_name + ' covered the ' + P(amt) + ' extra in ' + name + '. It is back to zero.'; const en = await S.api.addEntry({ kind: 'stuff', amount: amt, envelope: id, note: 'Covered by ' + S.me.display_name }); await S.api.addLog({ text: sees }); await refresh(); decided(name + ' covered this once', sees, async () => { await S.api.updateEntry(en.id, { voided: true }); }); });
    },
    'plan-edit'(el) { const v = S.c.envs.find((x) => x.id === el.dataset.id); S.planEdit = { id: v.id, value: String(v.plan), err: '' }; render(); const f = document.getElementById('plan-in'); if (f) f.focus(); },
    'plan-cancel'() { S.planEdit = null; render(); },
    'plan-save'() {
      const pe = S.planEdit; const v = S.c.envs.find((x) => x.id === pe.id); const n = num(pe.value);
      if (n === null || n < 0) { pe.err = 'Type the new amount.'; render(); return; }
      if (r2(n) === v.plan) { S.planEdit = null; render(); return; }
      run(async () => {
        const sees = 'The ' + v.name + ' plan is now ' + P(n) + (v.period === 'week' ? ' a week' : ' a month') + '. It was ' + P(v.plan) + '.';
        const logWas = (S.data.settings.plan_log || []).slice();
        await S.api.updateEnvelope(v.id, { plan: r2(n) }); await S.api.setSetting('plan_log', logWas.concat([{ at: new Date().toISOString(), id: v.id, from: v.plan, to: r2(n) }])); await S.api.addLog({ text: sees }); S.planEdit = null; await refresh();
        decided(v.name + ' plan changed to ' + P(n), sees, async () => { await S.api.updateEnvelope(v.id, { plan: v.plan }); await S.api.setSetting('plan_log', logWas); });
      });
    },
    'fill-mode'(el) {
      const to = el.dataset.id === 'week' ? 'week' : 'month'; const was = S.data.settings.fill_mode === 'week' ? 'week' : 'month'; if (to === was) return;
      run(async () => {
        const sees = fillNames() + (to === 'week' ? ' now fill one week at a time.' : ' now fill for the whole month at once.');
        await S.api.setSetting('fill_mode', to); await S.api.addLog({ text: sees }); await refresh();
        decided(sees.replace(/\.$/, ''), sees, async () => { await S.api.setSetting('fill_mode', was); });
      });
    },
    'undo-done'(el) {
      const d = S.done[+el.dataset.i]; if (!d || !d.undo) return;
      run(async () => { await d.undo(); await S.api.addLog({ text: 'Changed back: ' + d.title + '.' }); S.done.splice(S.done.indexOf(d), 1); await refresh(); });
    },
    'clear-done'() { S.done = []; render(); },
    'void-entry'(el) { if (outboxAll().some((x) => x.row.id === el.dataset.id)) { outboxDrop(el.dataset.id); applyLocal(); render(); return; }
      const gone = S.c.live.find((e) => e.id === el.dataset.id);
      run(async () => { await S.api.updateEntry(el.dataset.id, { voided: true }); if (gone && gone.kind === 'expense' && S.tab === 'activity') S.removed = { id: gone.id, text: (gone.note || 'Expense') + ', ' + P(gone.amount) + ' removed.' }; S.chk.recorded = S.chk.recorded.filter((x) => x !== el.dataset.id); if (S.lastSave === el.dataset.id) { S.lastSave = null; S.flash = ''; } await refresh(); }); },
    'chk-run'() {
      const k = S.chk; const rows = S.c.accounts.filter((a) => num(k.vals[a.id]) !== null);
      if (!rows.length) { S.error = 'Type at least one balance first.'; render(); return; }
      if (rows.some((a) => num(k.vals[a.id]) < 0)) { S.error = 'A balance cannot be less than zero. Check the numbers you typed.'; render(); return; }
      run(async () => {
        const counted = {}, expected = {}; rows.forEach((a) => { counted[a.id] = num(k.vals[a.id]); expected[a.id] = a.balance; });
        await S.api.addCheck({ counted: counted, expected: expected });
        k.done = true; k.okSig = ''; k.last = ''; const first = gapsNow().find((r) => r.open); k.open = first ? first.a.id : ''; k.fix = null;
      });
    },
    'chk-open'(el) { const k = S.chk; k.open = k.open === el.dataset.id ? '' : el.dataset.id; k.fix = null; render(); },
    'chk-recount'(el) { const k = S.chk; k.vals[el.dataset.id] = ''; k.done = false; k.fix = null; render(); const f = document.getElementById('chk-' + el.dataset.id); if (f) f.focus(); },
    'chk-expense'(el) { const id = el.dataset.id; S.add.account = id; S.add.more = id !== 'bank' && id !== 'cash'; S.tab = 'add'; render(); },
    'chk-fix'(el) { const r = gapsNow().find((x) => x.a.id === el.dataset.id); S.chk.fix = { acct: el.dataset.id, kind: el.dataset.kind, other: '', amount: String(Math.abs(r.d)), note: '', err: false }; render(); },
    'chk-other'(el) { S.chk.fix.other = el.dataset.id; S.chk.fix.err = false; render(); },
    'chk-fix-cancel'() { S.chk.fix = null; render(); },
    'chk-fix-save'() {
      const k = S.chk; const fx = k.fix; const v = num(fx.amount); const r = gapsNow().find((x) => x.a.id === fx.acct); const short = r && r.d < 0;
      if (v === null || v <= 0 || (fx.kind === 'transfer' && !fx.other)) { fx.err = true; render(); return; }
      run(async () => {
        const e = fx.kind === 'transfer' ? await S.api.addEntry({ kind: 'transfer', amount: r2(v), from_account: short ? fx.acct : fx.other, to_account: short ? fx.other : fx.acct, note: '' })
          : await S.api.addEntry({ kind: 'money_in', amount: r2(v), to_account: fx.acct, note: fx.note.trim() || 'Money in' });
        k.recorded.unshift(e.id); k.fix = null; await refresh();
      });
    },
    'chk-transfer'(el) { const d = el.dataset; run(async () => { const e = await S.api.addEntry({ kind: 'transfer', amount: r2(Number(d.amt)), from_account: d.from, to_account: d.to, note: '' }); S.chk.recorded.unshift(e.id); await refresh(); }); },
    'chk-review'(el) {
      const r = gapsNow().find((x) => x.a.id === el.dataset.id); if (!r) return;
      run(async () => { await S.api.addRequest({ kind: 'gap', title: r.a.name + ' is ' + gapText(r.d), amount: Math.abs(r.d), payload: { account: r.a.id, counted: r.typed, expected: r.a.balance, d: r.d } }); await refresh(); });
    },
    'gap-form'(el) { S.gapForm = { id: el.dataset.id, name: '', env: 'everyday', err: '' }; render(); const f = document.getElementById('gap-name'); if (f) f.focus(); },
    'gap-form-cancel'() { S.gapForm = null; render(); },
    'gap-fix'(el) {
      const r = S.data.requests.find((x) => x.id === el.dataset.id); if (!r) return; const p = r.payload; const amt = r2(Math.abs(p.d)); const name = acctName(p.account);
      const gf = el.dataset.how === 'expense' ? S.gapForm : null;
      if (el.dataset.how === 'expense' && (!gf || gf.id !== r.id)) return;
      if (gf && !String(gf.name || '').trim()) { gf.err = 'Type what it was for.'; render(); return; }
      run(async () => {
        let en, sees;
        if (el.dataset.how === 'expense') { en = await S.api.addEntry({ kind: 'expense', amount: amt, note: String(gf.name).trim(), envelope: gf.env || 'everyday', account: p.account }); sees = 'Added ' + String(gf.name).trim() + ', ' + P(amt) + ', in ' + envName(gf.env || 'everyday') + ' for the ' + name + ' gap.'; S.gapForm = null; }
        else { en = p.d < 0 ? await S.api.addEntry({ kind: 'writeoff', amount: amt, account: p.account, note: 'Unexplained, written off' }) : await S.api.addEntry({ kind: 'money_in', amount: amt, to_account: p.account, note: 'Unexplained, adjusted to the count' }); sees = (p.d < 0 ? 'Wrote off ' + P(amt) + ' on ' + name : 'Adjusted ' + name + ' up by ' + P(amt)) + '. It matches the count now.'; }
        await S.api.addLog({ text: sees });
        await S.api.updateRequest(r.id, { status: 'done', answered_by: S.user.id, answered_at: new Date().toISOString() });
        await refresh();
        decided(sees.replace(/\.$/, '').split('. ')[0], sees, async () => { await S.api.updateEntry(en.id, { voided: true }); await S.api.updateRequest(r.id, { status: 'open', answered_by: null, answered_at: null }); });
      });
    },
    'stuff-start'() { if (!S.c.queue.length) return; S.stuff = { queue: S.c.queue.slice(), i: 0, counted: [] }; S.tab = 'stuff'; render(); },
    'stuff-replay'() { const q = lastStuffing(); if (!q.length) return; S.stuff = { queue: q, i: 0, counted: [], replay: true }; S.tab = 'stuff'; render(); },
    sound() { S.sound = !S.sound; store.set('binder-sound', S.sound ? '1' : '0'); render(); },
    'stuff-note'(el) { const st = S.stuff; st.counted.push(+el.dataset.id); flip(1); render(); },
    'stuff-all'() { const st = S.stuff; const seq = seqOf(st.queue[st.i].notes); const have = {}; st.counted.forEach((d) => { have[d] = (have[d] || 0) + 1; }); let added = 0; seq.forEach((d) => { if (have[d]) have[d]--; else { st.counted.push(d); added++; } }); flip(added); render(); },
    'stuff-undo'() { S.stuff.counted.pop(); render(); },
    'stuff-next'() { run(async () => { await saveCounted(); const st = S.stuff; if (st.i < st.queue.length - 1) { st.i++; st.counted = []; await refresh(); } else { await refresh(); const was = st.replay; S.stuff = null; S.tab = 'home'; S.flash = was ? 'That was a replay. Nothing changed.' : (S.c.queue.length ? 'Nice. There is a little more to count in, just below.' : 'Your envelopes are stuffed.'); } }); },
    'stuff-later'() { run(async () => { await saveCounted(); await refresh(); S.stuff = null; S.tab = 'home'; }); },
    'log-send'() {
      const v = num(S.send.amount);
      if (v === null || v <= 0) { S.send.err = 'Type the pesos delivered.'; render(); return; }
      const evPick = S.c.events.find((e) => e.id === S.send.purpose && e.status === 'approved'); const typed = S.send.touched ? num(S.send.plan) : null;
      if (!evPick && S.send.touched && String(S.send.plan).trim() !== '' && (typed === null || typed < 0 || typed > v)) { S.send.err = 'The part for the plan has to be between ' + P(0) + ' and ' + P(v) + '. Nothing was logged.'; render(); return; }
      const tn = tzParts(new Date(), S.c.tz); const dupKey = r2(v) + '|' + tn.y + '-' + tn.m + '-' + tn.d + '|' + (S.send.purpose || '');
      const dup = S.c.live.some((e) => { if (e.kind !== 'send' || r2(Number(e.amount)) !== r2(v)) return false; const x = tzParts(new Date(e.occurred_at), S.c.tz); return x.y === tn.y && x.m === tn.m && x.d === tn.d; });
      if (dup && S.send.dupOk !== dupKey) { S.send.dupOk = dupKey; S.send.err = 'You already logged a send of ' + P(v) + ' today. If this is a second one, click Log send again. Nothing was logged yet.'; render(); return; }
      S.send.err = '';
      run(async () => {
        const ev = S.c.events.find((e) => e.id === S.send.purpose && e.status === 'approved');
        const parts = sendParts(); const target = S.c.spare < 0 ? 'your envelopes' : S.c.next.name;
        await S.api.addEntry({ kind: 'send', amount: r2(v), to_account: 'bank', note: ev ? 'For ' + ev.name : 'Sent by ' + S.me.display_name, event_id: ev && !S.api.demo ? ev.id : undefined, meta: ev ? {} : { plan: parts.plan, savings: parts.savings, overflow: parts.overflow, target: target } });
        if (ev) { await S.api.updateEvent(ev.id, { status: 'funded' }); await S.api.addLog({ text: 'The money for ' + ev.name + ' has arrived.' }); }
        else { const bits = []; if (parts.plan > 0) bits.push(P(parts.plan) + ' is set aside for ' + target); if (parts.savings > 0) bits.push(P(parts.savings) + ' is for your savings jar'); if (parts.overflow > 0) bits.push(P(parts.overflow) + ' is for Overflow');
          await S.api.addLog({ text: P(v) + ' arrived. ' + (parts.savings > 0 || parts.overflow > 0 ? (bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] : bits[0]) + '.' : 'All of it is set aside for ' + target + '.') }); }
        await refresh(); S.send = { amount: '', plan: '', touched: false, purpose: '', err: '' };
      });
    },
    'save-later'() { S.saveLater = !S.saveLater; render(); },
    'save-moved'(el) {
      const dest = el.dataset.dest === 'overflow' ? 'overflow' : 'savings'; const same = (x) => x.id === el.dataset.id && x.dest === dest;
      const p = S.c.pendingSaves.find(same); if (!p) { render(); return; }
      run(async () => {
        await refresh(); const still = S.c.pendingSaves.find(same); if (!still) return;      // already recorded on another device
        const savWas = (S.c.accounts.find((a) => a.id === 'savings') || {}).balance || 0;
        const en = await S.api.addEntry({ id: uuid(), kind: 'transfer', amount: still.amount, from_account: 'bank', to_account: dest, note: dest === 'overflow' ? 'To Overflow' : 'To the savings jar', meta: p.reward ? { reward: p.reward } : { send_id: p.id } });
        flip(4); await refresh(); S.lastSave = en.id; S.lastOver = dest === 'overflow'; S.saveLater = false; S.flash = P(still.amount) + (dest === 'overflow' ? ' is in Overflow.' : ' is in our jar.'); if (dest === 'savings') S.flash = 'You added ' + P(still.amount) + ' to our jar! We are a little closer to our goal.';
        if (dest === 'savings') { const savNow = (S.c.accounts.find((a) => a.id === 'savings') || {}).balance || 0; S.jarAnim = { from: savWas, to: savNow, goal: Number(S.data.settings.savings_goal) || 100000, done: false }; setTimeout(jarCount, 80); }
      });
    },
    'reset-ask'() { S.confirmReset = true; render(); },
    'reset-cancel'() { S.confirmReset = false; render(); },
    'reset-stuff'() { run(async () => { const rows = S.c.live.filter((e) => e.kind === 'stuff'); for (const e of rows) await S.api.updateEntry(e.id, { voided: true }); S.confirmReset = false; if (rows.length) await S.api.addLog({ text: 'Stuffing was reset. The money is ready to stuff again.' }); await refresh(); }); },
    'undo-send'() { const e = S.c.live.find((x) => x.kind === 'send'); if (!e) { S.send.err = 'There is no send to undo.'; render(); return; } S.undoSend = { id: e.id }; render(); },
    'undo-send-cancel'() { S.undoSend = null; render(); },
    'undo-send-go'(el) {
      const u = undoSendView(); if (!u) { S.undoSend = null; render(); return; } const both = el.dataset.how === 'both';
      if (u.blocked || (!both && u.moved > 0 && u.onlyNegative)) return;
      run(async () => {
        await S.api.updateEntry(u.e.id, { voided: true });
        if (both) for (const x of u.links) await S.api.updateEntry(x.id, { voided: true });
        if (u.ev && u.ev.status === 'funded') await S.api.updateEvent(u.ev.id, { status: 'approved' });
        await S.api.addLog({ text: 'The ' + P(u.e.amount) + ' send logged on ' + when(u.e.occurred_at, S.c.tz) + ' was removed. It was logged by mistake.' + (both && u.moved > 0 ? ' The ' + P(u.moved) + ' move recorded for it was removed too.' : '') + (u.ev ? ' ' + u.ev.name + ' is approved and waiting for its money again.' : '') });
        S.undoSend = null; await refresh();
      });
    },
    tab(el) {
      if (S.tab === 'stuff' && S.stuff && !S.stuff.replay && S.stuff.counted.length) { const to = el.dataset.id; run(async () => { await saveCounted(); await refresh(); S.stuff = null; S.tab = to; S.flash = to === 'home' ? 'Saved what you counted. The rest is waiting for you.' : ''; }); return; }
      if (S.tab === 'stuff') S.stuff = null;
      if (S.tab === 'check' && S.chk.done && el.dataset.id !== 'check') S.chk.away = true;
      if (el.dataset.id !== 'home' && el.dataset.id !== 'savings') S.lastSave = null; S.tab = el.dataset.id; S.flash = S.tab === 'home' ? S.flash : ''; S.showThemes = false; render(); },
    themes() { S.showThemes = !S.showThemes; render(); },
    theme(el) { S.theme = +el.dataset.id; store.set('binder-theme', String(S.theme)); render(); },
    view(el) { S.view = el.dataset.id === 'april' ? 'april' : null; S.tab = 'home'; render(); },
    'open-env'(el) { S.openEnv = el.dataset.id; S.tab = 'env'; S.move = { to: '', amount: '', err: '' }; render(); },
    'pick-env'(el) { S.add.envelope = el.dataset.id; S.add.touched = true; S.add.unsure = false; render(); },
    unsure() { S.add.unsure = !S.add.unsure; S.add.touched = false; render(); },
    'pick-acct'(el) { S.add.account = el.dataset.id; S.add.warn = ''; S.add.okShort = ''; render(); },
    'more-accts'() { S.add.more = true; render(); },
    'move-to'(el) { S.move.to = el.dataset.id; S.move.err = ''; render(); },
    reload() { run(async () => { await refresh(); }); },
    'name-edit'() { S.nameEdit = { value: S.data.settings.dash_name || '' }; render(); const f = document.getElementById('dash-name'); if (f) f.focus(); },
    'name-cancel'() { S.nameEdit = null; render(); },
    'name-save'() { const v = String(S.nameEdit.value || '').trim().slice(0, 30); run(async () => { await S.api.setSetting('dash_name', v); S.nameEdit = null; await refresh(); }); },
    'unremove'() { const r = S.removed; if (!r) return; run(async () => { await S.api.updateEntry(r.id, { voided: false }); S.removed = null; await refresh(); }); },
    'ask-cancel'(el) { run(async () => { await S.api.updateRequest(el.dataset.id, { status: 'cancelled' }); await refresh(); }); },
    'cheer-ok'() { store.set('binder-cheer', S.c.monthKey); render(); },
    scenario(el) {
      if (!S.api || !S.api.demo) return;          // never outside practice or the demo
      const id = el.dataset.id; const tz = S.c.tz; const t = tzParts(new Date(), tz); const lastMonth = new Date(Date.UTC(t.y, t.m - 1, 1, 4) - 3 * 86400000).toISOString();
      run(async () => {
        const add = (o) => S.api.addEntry(Object.assign({ note: 'Practice' }, o));
        if (id === 'leftover') {
          for (const x of [['everyday', 2000], ['family', 500], ['extras', 1500]]) if (S.c.envs.some((v) => v.id === x[0])) await add({ kind: 'stuff', amount: x[1], envelope: x[0], occurred_at: lastMonth });
          await refresh(); const need = r2(S.c.leftoverTotal - Math.max(0, S.c.reward)); const short = r2(Math.max(0, -S.c.spare) + need);
          if (short > 0) { await add({ kind: 'money_in', amount: short, to_account: 'bank', note: 'Practice money' }); await refresh(); }
          try { window.localStorage.removeItem('binder-cheer'); } catch (e) {}
          S.scenNote = 'Set up. Last month ended with ' + P(S.c.leftoverTotal) + ' left over. Click See the binder view to see her cards.';
        }
        if (id === 'over') { const evp = S.c.envs.find((v) => v.id === 'everyday'); const seed = evp && !evp.everStuffed ? 3000 : 0;
          if (seed) await add({ kind: 'stuff', amount: seed, envelope: 'everyday', occurred_at: lastMonth });
          await add({ kind: 'money_in', amount: 2000 + seed, to_account: 'cash', note: 'Practice money', occurred_at: lastMonth }); await add({ kind: 'expense', amount: 2000 + seed + Math.max(0, evp ? evp.left : 0), envelope: 'everyday', account: 'cash', note: 'Practice overspend', occurred_at: lastMonth }); await refresh(); S.scenNote = 'Set up. Everyday ended last month ' + P(2000) + ' over. Look under Your attention, then at her Everyday envelope in the binder view.'; }
        if (id === 'send' || id === 'full') {
          if (id === 'full') { const sav = S.c.accounts.find((a) => a.id === 'savings'); const goal = Number(S.data.settings.savings_goal) || 100000; if (sav && sav.balance < goal) { await add({ kind: 'money_in', amount: r2(goal - sav.balance), to_account: 'savings', note: 'Practice savings' }); await refresh(); } }
          const amt = Math.max(15000, S.c.perSend + 5000); const sp = splitFor(amt); const target = S.c.spare < 0 ? 'your envelopes' : S.c.next.name;
          await add({ kind: 'send', amount: amt, to_account: 'bank', note: 'Sent by ' + S.me.display_name, meta: { plan: sp.plan, savings: sp.savings, overflow: sp.overflow, target: target } }); await refresh();
          S.scenNote = 'Set up. A send of ' + P(amt) + ' arrived: ' + P(sp.plan) + ' for the plan, ' + P(sp.savings) + ' for the jar' + (sp.overflow > 0 ? ', ' + P(sp.overflow) + ' for Overflow' : '') + '. Click See the binder view to see her card.';
        }
      });
    },
    jump(el) { const s = document.getElementById(el.dataset.id); if (s && s.scrollIntoView) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    'more-sends'() { S.sendRows = (S.sendRows || 8) + 20; render(); },
    signout() { run(async () => { try { await S.api.signOut(); } catch (e) { if (!isNet(e)) throw e; } try { window.localStorage.removeItem('binder-data-' + S.user.id); window.localStorage.removeItem('binder-last-user'); } catch (e) {} S.offline = false; S.user = null; S.me = null; S.data = null; S.screen = 'login'; S.view = null; }); },
    'save-expense'() {
      const a = S.add; const v = num(a.amount);
      if (v === null || v <= 0) { a.err = 'Type an amount first.'; render(); return; }
      if (v > 1000000) { a.err = 'That amount looks too big. Check the number you typed.'; render(); return; }
      a.err = '';
      const acct = S.c.accounts.find((x) => x.id === a.account); const key = a.account + '|' + r2(v);
      if (acct && r2(acct.balance - v) < 0 && a.okShort !== key) {
        a.okShort = key; a.warn = 'You have ' + P(Math.max(0, acct.balance)) + ' in ' + acct.name + '. This is ' + P(r2(v - Math.max(0, acct.balance))) + ' more. Did you pay another way? Pick it under Paid from. If this is right, tap Save again.'; a.more = true; render(); return;
      }
      a.warn = '';
      run(async () => {
        const env = a.unsure ? 'everyday' : a.envelope;
        const row = { id: uuid(), occurred_at: new Date().toISOString(), kind: 'expense', amount: r2(v), note: a.note.trim(), envelope: env, account: a.account, unsure: a.unsure };
        let waiting = false;
        if (S.offline && navigator.onLine === false) waiting = true;
        else { try { await S.api.addEntry(row); } catch (e) { if (!isNet(e) && S.api) throw e; waiting = true; } }
        if (waiting && S.api && S.api.practice) throw new Error('Failed to fetch'); if (waiting) { outboxAdd(row); S.offline = true; applyLocal(); } else await refresh();
        S.flash = P(v) + (a.unsure ? ' saved. ' + adminName() + ' will sort the envelope. It sits in Everyday for now.' : ' spent from ' + envName(env) + '.') + (waiting ? ' It will send when you are back online.' : '');
        S.add = { amount: '', note: '', envelope: 'everyday', touched: false, unsure: false, account: 'bank', more: false, err: '' };
        S.tab = 'home';
      });
    },
    'sync-now'() { run(async () => { outbox().forEach((x) => { if (x.failed) outboxPatch(x.row.id, { failed: '' }); }); const n = await flush(); await refresh(); if (S.offline) S.error = 'Still no connection. Your expenses are safe on this phone and will send later.'; else if (n) S.flash = n === 1 ? 'Your waiting expense was sent.' : 'Your ' + n + ' waiting expenses were sent.'; }); },
    'bill-other'(el) { const b = S.c.bills.find((x) => x.id === el.dataset.id); if (!b) return; S.billEdit = { id: b.id, amount: String(b.amount), account: 'bank', err: '' }; render(); const f = document.getElementById('bill-amt'); if (f) { f.focus(); f.select && f.select(); } },
    'bill-acct'(el) { if (S.billEdit) { S.billEdit.account = el.dataset.id; render(); } },
    'bill-cancel'() { S.billEdit = null; render(); },
    'bill-save'() {
      const ed = S.billEdit; const b = ed && S.c.bills.find((x) => x.id === ed.id); if (!b) return; const v = num(ed.amount);
      if (v === null || v <= 0 || v > 1000000) { ed.err = v > 1000000 ? 'That amount looks too big. Check the number you typed.' : 'Type what you paid.'; render(); return; }
      if (b.paidEntry) { S.billEdit = null; render(); return; }          // already paid: never a second entry
      run(async () => { await S.api.addEntry({ kind: 'expense', amount: r2(v), note: b.name, envelope: 'bills', account: ed.account, bill_id: b.id }); S.billEdit = null; await refresh(); });
    },
    bill(el) {
      const b = S.c.bills.find((x) => x.id === el.dataset.id); if (!b) return;
      run(async () => {
        await refresh(); const now = S.c.bills.find((x) => x.id === b.id) || b;          // look again first, so two quick taps cannot log it twice
        if (b.paidEntry) { if (now.paidEntry) await S.api.updateEntry(now.paidEntry.id, { voided: true }); }
        else if (!now.paidEntry) await S.api.addEntry({ kind: 'expense', amount: Number(b.amount), note: b.name, envelope: 'bills', account: 'bank', bill_id: b.id });
        await refresh();
      });
    },
    'save-move'() {
      const m = S.move; const from = envById(S.openEnv); const to = envById(m.to); const v = num(m.amount);
      if (!to) { m.err = 'Pick the envelope it is going to.'; render(); return; }
      if (v === null || v <= 0) { m.err = 'Type how much to move.'; render(); return; }
      if (v > from.left) { m.err = 'There is only ' + P(from.left) + ' in ' + from.name + '.'; render(); return; }
      m.err = '';
      run(async () => {
        if (to.protected_in || from.protected_out) await S.api.addRequest({ kind: 'move', title: 'Move from ' + from.name + ' to ' + to.name, amount: r2(v), payload: { from: from.id, to: to.id } });
        else await S.api.addEntry({ kind: 'env_move', amount: r2(v), from_envelope: from.id, to_envelope: to.id, note: '' });
        await refresh(); S.move = { to: '', amount: '', err: '' };
      });
    },
    'cancel-req'(el) { run(async () => { await S.api.updateRequest(el.dataset.id, { status: 'cancelled' }); await refresh(); }); },
    'save-ask'() {
      const a = S.ask; const v = num(a.amount);
      if (!a.title.trim() || v === null || v <= 0) { a.err = 'Add what it is and how much.'; render(); return; }
      a.err = '';
      run(async () => { await S.api.addRequest({ kind: 'extra', title: a.title.trim(), amount: r2(v), payload: {} }); await refresh(); S.ask = { title: '', amount: '', err: '' }; });
    },
    'sort-entry'(el) {
      const e = S.data.entries.find((x) => x.id === el.dataset.id); const env = el.dataset.env; if (!e) return;
      const prev = { envelope: e.envelope, unsure: e.unsure, edit_note: e.edit_note || '' };
      run(async () => {
        const sees = (e.note || 'An expense') + ' is in ' + envName(env) + ' now.';
        await S.api.updateEntry(e.id, { envelope: env, unsure: false, edit_note: 'Put in ' + envName(env) + ' by ' + S.me.display_name, edited_by: S.user.id, edited_at: new Date().toISOString() });
        await S.api.addLog({ text: sees, entry_id: S.api.demo ? undefined : e.id });
        await refresh();
        decided((e.note || 'An expense') + ' put in ' + envName(env), sees, async () => { await S.api.updateEntry(e.id, Object.assign({ edited_by: S.user.id, edited_at: new Date().toISOString() }, prev)); });
      });
    },
    answer(el) {
      const r = S.data.requests.find((x) => x.id === el.dataset.id); const status = el.dataset.status; if (!r) return;
      run(async () => {
        const stamp = { answered_by: S.user.id, answered_at: new Date().toISOString() };
        if (r.kind === 'gap') { const q = 'Question about ' + r.title + '. Do you remember what it was?'; await S.api.updateRequest(r.id, Object.assign({ answer_note: 'Asked about it' }, stamp)); await S.api.addLog({ text: q }); await refresh(); decided('Asked about ' + r.title, q, null); return; }
        let mv = null;
        if (status === 'approved' && r.kind === 'move' && r.payload) mv = await S.api.addEntry({ kind: 'env_move', amount: Number(r.amount), from_envelope: r.payload.from, to_envelope: r.payload.to, note: 'Approved by ' + S.me.display_name });
        await S.api.updateRequest(r.id, Object.assign({ status: status }, stamp));
        const word = status === 'approved' ? 'Approved' : (status === 'talk' ? 'Let us talk about' : 'Not this time for');
        const sees = word + ': ' + r.title + (r.amount ? ', ' + P(r.amount) : '') + '.';
        await S.api.addLog({ text: sees, request_id: S.api.demo ? undefined : r.id });
        await refresh();
        decided(sees.replace(/\.$/, ''), sees, async () => { if (mv) await S.api.updateEntry(mv.id, { voided: true }); await S.api.updateRequest(r.id, { status: 'open', answered_by: null, answered_at: null }); });
      });
    }
  };

  function wire() {
    const root = document.getElementById('app');
    root.addEventListener('click', (ev) => {
      const el = ev.target.closest('[data-act]'); if (!el || el.disabled) return;
      const fn = acts[el.dataset.act]; if (fn) fn(el);
    });
    root.addEventListener('input', (ev) => {
      const el = ev.target; if (!el.dataset) return;
      if (el.dataset.chk) { S.chk.vals[el.dataset.chk] = el.value; if (S.chk.done) { S.chk.done = false; } return; }
      if (el.dataset.fix && S.chk.fix) { S.chk.fix[el.dataset.fix] = el.value; return; }
      if (el.dataset.evamt) { S.evAmt[el.dataset.evamt] = el.value; return; }
      if (!el.dataset.bind) return;
      setPath(el.dataset.bind, el.value);
      if (el.dataset.bind === 'send.amount' || el.dataset.bind === 'send.plan') {
        if (el.dataset.bind === 'send.plan') S.send.touched = el.value !== '';
        else if (!S.send.touched) { const f = document.getElementById('send-plan'); const v = num(el.value); if (f) f.value = v ? String(splitFor(v).plan) : ''; }
        const sv = document.getElementById('send-sav'); if (sv) sv.textContent = sendSavText();
      }
      if (el.dataset.live === 'add') {
        const a = S.add; if (a.err || a.warn) { a.err = ''; a.warn = ''; document.querySelectorAll('.scroll > .err, .scroll > .note').forEach((x) => x.remove()); } const g = guessEnvelope(a.note, S.data.settings.guess_rules);
        if (el.dataset.bind === 'add.note' && g && !a.touched && !a.unsure && a.envelope !== g) { a.envelope = g; render(); const n = document.getElementById('note'); if (n) { n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch (e) {} } return; }
        const gl = document.getElementById('guess'); if (gl) gl.innerHTML = guessLine(g);
        const im = document.getElementById('impact'); if (im) im.innerHTML = impact(envById(a.unsure ? 'everyday' : a.envelope), num(a.amount));
      }
    });
    root.addEventListener('change', (ev) => {
      const el = ev.target; if (!el.dataset) return;
      if (el.dataset.bind === 'send.purpose') { S.send.purpose = el.value; const sv = document.getElementById('send-sav'); if (sv) sv.textContent = sendSavText(); return; }
      if (el.dataset.file === 'remitly') { const f = el.files && el.files[0]; if (f) importRemitly(f); return; }
      if (el.dataset.change === 'month-pick') { S.monthPick = el.value; render(); return; }
      if (el.dataset.change === 'send-purpose') { const sid = el.dataset.id; const val = el.value; run(async () => { await S.api.updateSend(sid, { purpose: val }); await refresh(); }); return; }
      if (el.dataset.change !== 'move-entry') return;
      const e = S.data.entries.find((x) => x.id === el.dataset.id); const env = el.value; if (!e || e.envelope === env) return;
      run(async () => {
        await S.api.updateEntry(e.id, { envelope: env, unsure: false, edit_note: 'Moved to ' + envName(env) + ' by ' + S.me.display_name, edited_by: S.user.id, edited_at: new Date().toISOString() });
        await S.api.addLog({ text: (e.note || 'An expense') + ' moved from ' + envName(e.envelope) + ' to ' + envName(env) + '.', entry_id: S.api.demo ? undefined : e.id });
        await refresh();
      });
    });
    root.addEventListener('submit', (ev) => {
      const f = ev.target; if (!f.dataset || f.dataset.form !== 'login') return;
      ev.preventDefault();
      const email = S.login.email.trim(); const pass = S.login.password;
      if (!email || !pass) { S.login.err = 'Type your email and password.'; render(); return; }
      S.login.err = '';
      run(async () => {
        try { S.user = await S.api.signIn(email, pass); } catch (e) { S.login.err = 'That email and password did not match.'; return; }
        S.login.password = ''; await refresh(); S.screen = 'app';
      });
    });
  }

  function importRemitly(file) {
    run(async () => {
      S.imp = '';
      const text = await (file.text ? file.text() : new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsText(file); }));
      const rows = parseRemitly(text); if (!rows.length) throw new Error('No sends were found in that file. Nothing was imported.');
      const had = {}; (S.data.sends || []).forEach((s) => { had[s.source_id] = true; });
      const fresh = rows.filter((r) => !had[r.source_id]).length;
      for (let i = 0; i < rows.length; i += 200) await S.api.upsertSends(rows.slice(i, i + 200));
      await refresh();
      S.imp = 'Read ' + rows.length + ' sends from the file. ' + (fresh ? fresh + (fresh === 1 ? ' is new.' : ' are new.') : 'All of them were already here.') + ' Every column was kept.';
    });
  }

  async function start() {
    wire();
    const q = new URLSearchParams(window.location.search); const demo = q.get('demo'); const practice = PREVIEW || q.has('practice');
    const t = parseInt(store.get('binder-theme') || '0', 10); S.theme = t >= 0 && t < THEMES.length ? t : 0; S.sound = store.get('binder-sound') !== '0';
    let lost = false;
    try { S.api = demo ? demoApi(demo === 'daddy' ? 'daddy' : 'april') : (practice ? practiceApi(realApi(window.BINDER_CONFIG)) : realApi(window.BINDER_CONFIG)); } catch (e) { S.api = null; lost = true; }
    if (S.api) { try { S.user = await S.api.session(); } catch (e) { lost = true; } }
    if (!S.user && lost) { const last = readJson('binder-last-user', null); if (last && readJson('binder-data-' + last.id, null)) S.user = last; }
    if (S.user) {
      try { await flush(); await refresh(); S.screen = 'app'; } catch (e) { S.user = null; S.screen = 'login'; S.error = 'Could not reach the binder. Check your connection and try again.'; }
    } else { S.screen = 'login'; if (lost) S.error = 'Could not reach the binder. Check your connection and try again.'; }
    window.addEventListener('online', () => { sync(); });
    window.addEventListener('offline', () => { if (S.screen === 'app') { S.offline = true; render(); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
    window.setInterval(sync, 30000);
    if (!PREVIEW && !practice && 'serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
    render();
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { greetParts: greetParts, practiceApi: practiceApi, parseRemitly: parseRemitly, parseCsv: parseCsv, seqOf: seqOf, compute: compute, guessEnvelope: guessEnvelope, periodKey: periodKey, demoApi: demoApi, S: S, start: start, render: render, acts: acts };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); }
})();
