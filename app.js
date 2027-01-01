/* April's Binder. Plain JavaScript, no build step.
   Nothing personal lives in this file: names, bills, amounts and word lists all come from the database. */
(function () {
  'use strict';

  // ---------- small helpers ----------
  const P = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const whole = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const r2 = (n) => Math.round(n * 100) / 100;
  const num = (v) => { const n = parseFloat(v); return isNaN(n) ? null : n; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
  function monthName(tz) { return new Date().toLocaleDateString('en-US', { timeZone: tz, month: 'long' }); }

  // ---------- the numbers ----------
  function compute(data, now) {
    const tz = (data.settings.timezone) || 'Asia/Manila';
    const live = data.entries.filter((e) => !e.voided);
    const envs = data.envelopes.filter((v) => v.active !== false).sort((a, b) => a.sort - b.sort).map((v) => {
      const key = periodKey(now, v.period, tz);
      const inPeriod = (e) => v.period === 'event' || periodKey(e.occurred_at, v.period, tz) === key;
      let spent = 0, moved = 0;
      live.forEach((e) => {
        if (!inPeriod(e)) return;
        if (e.kind === 'expense' && e.envelope === v.id) spent += Number(e.amount);
        if (e.kind === 'env_move' && e.to_envelope === v.id) moved += Number(e.amount);
        if (e.kind === 'env_move' && e.from_envelope === v.id) moved -= Number(e.amount);
      });
      const plan = Number(v.plan);
      return Object.assign({}, v, { plan: plan, spent: r2(spent), moved: r2(moved), left: r2(plan + moved - spent), inPeriod: inPeriod });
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
      const paid = live.find((e) => e.kind === 'expense' && e.bill_id === b.id && periodKey(e.occurred_at, 'month', tz) === monthKey);
      return Object.assign({}, b, { paidEntry: paid || null });
    });
    return { tz: tz, envs: envs, accounts: accounts, bills: bills, live: live };
  }

  function guessEnvelope(text, rules) {
    const n = ' ' + String(text || '').toLowerCase() + ' ';
    if (n.trim().length < 3) return '';
    for (const r of (rules || [])) { if ((r.words || []).some((w) => n.indexOf(String(w).toLowerCase()) !== -1)) return r.envelope; }
    return '';
  }

  // ---------- talking to the database ----------
  function realApi(cfg) {
    const sb = window.supabase.createClient(cfg.url, cfg.key);
    const must = (res) => { if (res.error) throw new Error(res.error.message); return res.data; };
    return {
      demo: false,
      async session() { const s = must(await sb.auth.getSession()); return s.session ? s.session.user : null; },
      async signIn(email, password) { const res = await sb.auth.signInWithPassword({ email: email, password: password }); if (res.error) throw new Error(res.error.message); return res.data.user; },
      async signOut() { await sb.auth.signOut(); },
      async loadAll() {
        const [profiles, accounts, envelopes, bills, settings, entries, requests, log] = await Promise.all([
          sb.from('profiles').select('*'), sb.from('accounts').select('*'), sb.from('envelopes').select('*'), sb.from('bills').select('*'),
          sb.from('settings').select('*'), sb.from('entries').select('*').order('occurred_at', { ascending: false }).limit(1000),
          sb.from('requests').select('*').order('created_at', { ascending: false }).limit(200),
          sb.from('change_log').select('*').order('at', { ascending: false }).limit(50)
        ]);
        const st = {}; must(settings).forEach((r) => { st[r.key] = r.value; });
        return { profiles: must(profiles), accounts: must(accounts), envelopes: must(envelopes), bills: must(bills), settings: st, entries: must(entries), requests: must(requests), log: must(log) };
      },
      async addEntry(row) { return must(await sb.from('entries').insert(row).select().single()); },
      async updateEntry(id, patch) { return must(await sb.from('entries').update(patch).eq('id', id).select().single()); },
      async addRequest(row) { return must(await sb.from('requests').insert(row).select().single()); },
      async updateRequest(id, patch) { return must(await sb.from('requests').update(patch).eq('id', id).select().single()); },
      async addLog(row) { return must(await sb.from('change_log').insert(row).select().single()); }
    };
  }

  // A pretend database with made up numbers, used by ?demo=april and ?demo=daddy. Nothing is saved.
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
      entries: [], requests: [], log: []
    };
    const mk = (o) => Object.assign({ id: id(), created_at: new Date().toISOString(), created_by: me, occurred_at: new Date().toISOString(), note: '', unsure: false, voided: false, edit_note: '', envelope: null, from_envelope: null, to_envelope: null, account: null, bill_id: null }, o);
    db.entries.push(mk({ kind: 'expense', amount: 450, note: 'Groceries', envelope: 'everyday', account: 'bank', created_by: 'u-april', occurred_at: ago(5) }));
    db.entries.push(mk({ kind: 'expense', amount: 1200, note: 'Cabinet', envelope: 'everyday', account: 'bank', unsure: true, created_by: 'u-april', occurred_at: ago(20) }));
    db.requests.push({ id: id(), created_at: ago(3), created_by: 'u-april', kind: 'extra', title: 'Dance class', amount: 1200, payload: {}, status: 'open', answer_note: '' });
    const clone = (x) => JSON.parse(JSON.stringify(x));
    return {
      demo: true,
      async session() { return { id: me, email: role + '@demo' }; },
      async signIn() { return { id: me }; },
      async signOut() {},
      async loadAll() { return clone(db); },
      async addEntry(row) { const e = mk(row); db.entries.unshift(e); return clone(e); },
      async updateEntry(i, patch) { const e = db.entries.find((x) => x.id === i); Object.assign(e, patch); return clone(e); },
      async addRequest(row) { const r = Object.assign({ id: id(), created_at: new Date().toISOString(), created_by: me, status: 'open', payload: {}, answer_note: '' }, row); db.requests.unshift(r); return clone(r); },
      async updateRequest(i, patch) { const r = db.requests.find((x) => x.id === i); Object.assign(r, patch); return clone(r); },
      async addLog(row) { const l = Object.assign({ id: id(), at: new Date().toISOString(), by: me }, row); db.log.unshift(l); return clone(l); }
    };
  }

  // ---------- state ----------
  const S = {
    api: null, user: null, me: null, admin: null, data: null, c: null,
    screen: 'loading', tab: 'home', view: null, openEnv: null, busy: false, error: '', flash: '',
    theme: 0, showThemes: false,
    add: { amount: '', note: '', envelope: 'everyday', touched: false, unsure: false, account: 'bank', more: false, err: '' },
    move: { to: '', amount: '', err: '' },
    ask: { title: '', amount: '', err: '' },
    login: { email: '', password: '', err: '' }
  };
  const THEMES = [
    { name: 'Cotton Candy', ground: '#F6F9FF', main: '#BCDDFB', soft: '#FDE7EF', accent: '#FBD0DF', strong: '#EE7FA8', deep: '#9C2B5B', line: '#DCE6F5' },
    { name: 'Cinnamoroll', ground: '#F3F8FF', main: '#BCDDFB', soft: '#E3F0FF', accent: '#CFE3FA', strong: '#5AA9F0', deep: '#1F4E9C', line: '#D5E3F5' },
    { name: 'Kirby', ground: '#FFF7FA', main: '#FBD0DF', soft: '#FDE7EF', accent: '#FBD0DF', strong: '#EE7FA8', deep: '#9C2B5B', line: '#F3DCE6' },
    { name: 'Matcha Latte', ground: '#FAF9EF', main: '#CFE3B8', soft: '#EEF4E1', accent: '#D5E6BE', strong: '#9CC27A', deep: '#3F6B2A', line: '#E1E8CF' }
  ];
  const store = { get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} } };

  const adminName = () => (S.admin && S.admin.display_name) || 'your partner';
  const isAdmin = () => !!S.me && S.me.role === 'daddy';
  const showAprilView = () => !isAdmin() || S.view === 'april';
  const envById = (id) => S.c.envs.find((v) => v.id === id);
  const envName = (id) => { const v = S.data.envelopes.find((x) => x.id === id); return v ? v.name : 'No envelope'; };
  const acctName = (id) => { const a = S.data.accounts.find((x) => x.id === id); return a ? a.name : ''; };
  const leftText = (n) => n < 0 ? P(-n) + ' over' : P(n);

  function recompute() { S.c = compute(S.data, new Date()); }

  async function refresh() {
    S.data = await S.api.loadAll();
    S.me = S.data.profiles.find((p) => p.id === S.user.id) || null;
    S.admin = S.data.profiles.find((p) => p.role === 'daddy') || null;
    recompute();
  }

  async function run(fn) {
    if (S.busy) return;
    S.busy = true; S.error = '';
    try { await fn(); } catch (e) { S.error = (e && e.message) || 'Something went wrong. Nothing was saved.'; }
    S.busy = false; render();
  }

  // ---------- screens ----------
  function shell(inner, nav) {
    const t = THEMES[S.theme] || THEMES[0];
    const vars = isAdmin() && !showAprilView() ? '' : ['ground', 'main', 'soft', 'accent', 'strong', 'deep', 'line'].map((k) => '--' + k + ':' + t[k]).join(';');
    return '<div class="' + (isAdmin() && !showAprilView() ? 'dash' : 'binder') + '" style="' + vars + '">' +
      (S.api && S.api.demo ? '<div class="demo">Demo with made up numbers. Nothing is saved.</div>' : '') +
      (S.error ? '<div class="err" role="alert">' + esc(S.error) + '</div>' : '') +
      inner + (nav || '') + '</div>';
  }

  function loginScreen() {
    return '<div class="login"><img src="icons/icon-192.png" alt=""><h1>April\'s Binder</h1>' +
      '<form data-form="login"><label for="li-email">Email</label><input id="li-email" type="email" autocomplete="username" autocapitalize="none" value="' + esc(S.login.email) + '" data-bind="login.email">' +
      '<label for="li-pass">Password</label><input id="li-pass" type="password" autocomplete="current-password" data-bind="login.password">' +
      (S.login.err ? '<div class="err" role="alert">' + esc(S.login.err) + '</div>' : '') +
      '<button class="btn primary" type="submit"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Signing in' : 'Sign in') + '</button></form></div>';
  }

  function notMember() {
    return '<div class="login"><img src="icons/icon-192.png" alt=""><h1>April\'s Binder</h1><p>This login is not set up for the binder.</p><button class="btn" data-act="signout">Sign out</button></div>';
  }

  function aprilNav() {
    const item = (id, label, icon, big) => '<button class="tab' + (S.tab === id ? ' on' : '') + (big ? ' big' : '') + '" data-act="tab" data-id="' + id + '"' + (S.tab === id ? ' aria-current="page"' : '') + '>' + icon + '<span>' + label + '</span></button>';
    const ic = (d) => '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
    return '<nav class="tabs" aria-label="Main">' +
      item('home', 'Binder', ic('<rect x="6" y="3" width="13" height="18" rx="2"/><path d="M4 7h3M4 12h3M4 17h3"/>')) +
      item('activity', 'Activity', ic('<path d="M7 3h10v18l-5-3-5 3z"/><path d="M10 8h4M10 12h4"/>')) +
      item('add', 'Add', ic('<path d="M12 5v14M5 12h14"/>'), true) +
      item('ask', 'Ask', ic('<path d="M5 5h14v10H10l-4 4v-4H5z"/>')) +
      item('more', 'More', ic('<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>')) + '</nav>';
  }

  function envRow(v) {
    if (v.period === 'event') return '<div class="envrow ghost"><img src="' + ART.events + '" alt=""><div><div class="cap">' + esc(v.name) + '</div><div class="mid">No event planned yet</div><div class="small">Asking for an event is coming in the next update.</div></div></div>';
    const per = v.period === 'week' ? 'this week' : 'this month';
    return '<button class="envrow" data-act="open-env" data-id="' + v.id + '" aria-label="Open ' + esc(v.name) + ' envelope"><img src="' + (ART[v.id] || ART.bills) + '" alt=""><span><span class="cap">' + esc(v.name) + '</span><span class="big' + (v.left < 0 ? ' red' : '') + '">' + leftText(v.left) + '</span><span class="small">' + P(v.spent) + ' spent of ' + whole(v.plan + v.moved) + ' ' + per + '</span></span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#50608A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>';
  }

  function jar() {
    const sav = S.c.accounts.find((a) => a.id === 'savings'); if (!sav) return '';
    const goal = Number(S.data.settings.savings_goal) || 100000; const pct = Math.max(0, Math.min(1, sav.balance / goal));
    const order = [1000, 500, 1000, 200, 100, 1000, 500, 50, 1000, 200];
    const notes = order.map((d, i) => { const lift = (9 - i) / 9; return '<img alt="" src="art/note-' + d + '.webp" style="left:' + (15 + ((i * 29) % 3) * 10 + ((i * 7) % 3)) + '%;top:' + (76 - lift * Math.max(0, pct * 61 - 15)) + '%;transform:rotate(' + ((((i * 47) % 9) - 4) * 5) + 'deg)">'; }).join('');
    return '<div class="card jarcard"><div class="jar" aria-hidden="true"><img src="art/jar-back.webp" alt=""><div class="jarcash">' + (pct > 0.02 ? notes : '') + '</div><img src="art/jar-front.webp" alt=""></div><div><div class="script">Our savings jar</div><div class="big">' + P(sav.balance) + '</div><div class="small">' + Math.round(pct * 100) + '% of the ' + whole(goal) + ' goal</div></div></div>';
  }

  function homeScreen() {
    const c = S.c; const ev = c.envs.find((v) => v.id === 'everyday');
    const fromAdmin = S.data.log.filter((l) => S.admin && l.by === S.admin.id).slice(0, 4);
    return '<div class="scroll">' +
      '<div class="head"><div><div class="small">' + esc(monthName(c.tz)) + '</div><h1>Hi ' + esc(isAdmin() ? ((S.data.profiles.find((p) => p.role === 'april') || {}).display_name || 'there') : S.me.display_name) + '</h1></div><button class="pill" data-act="themes" aria-expanded="' + S.showThemes + '">Themes</button></div>' +
      (S.showThemes ? '<div class="card themes">' + THEMES.map((t, i) => '<button class="themebtn' + (S.theme === i ? ' on' : '') + '" data-act="theme" data-id="' + i + '" aria-pressed="' + (S.theme === i) + '"><span class="sw" style="background:linear-gradient(135deg,' + t.main + ' 50%,' + t.accent + ' 50%)"></span>' + t.name + '</button>').join('') + '</div>' : '') +
      (S.flash ? '<div class="flash" role="status">' + esc(S.flash) + '</div>' : '') +
      (ev ? '<div class="hero"><div class="small strong">Left in Everyday this week</div><div class="huge' + (ev.left < 0 ? ' red' : '') + '">' + leftText(ev.left) + '</div><div class="small">' + P(ev.spent) + ' used of ' + whole(ev.plan + ev.moved) + '. Bills have their own envelope.</div></div>' : '') +
      '<h2>My binder</h2>' + c.envs.map(envRow).join('') + jar() +
      '<div class="card"><h2>Where the money sits</h2>' + c.accounts.map((a) => '<div class="line"><span>' + esc(a.name) + '</span><b>' + P(a.balance) + '</b></div>').join('') + '<div class="small">Envelopes are labels on this money. Spending from an envelope also takes it out of the account you paid from.</div></div>' +
      (fromAdmin.length ? '<div class="card soft"><h2>From ' + esc(adminName()) + '</h2>' + fromAdmin.map((l) => '<div class="line"><span>' + esc(l.text) + '</span><span class="small nowrap">' + esc(when(l.at, c.tz)) + '</span></div>').join('') + '</div>' : '') +
      '</div>';
  }

  function addScreen() {
    const c = S.c; const a = S.add; const rules = S.data.settings.guess_rules;
    const g = guessEnvelope(a.note, rules); const amt = num(a.amount);
    const lane = envById(a.unsure ? 'everyday' : a.envelope) || c.envs[0];
    const tiles = c.envs.filter((v) => v.period !== 'event').map((v) => { const on = !a.unsure && a.envelope === v.id; return '<button class="tile' + (on ? ' on' : '') + '" style="' + (on ? 'background:' + (TINT[v.id] || '#EEE') : '') + '" data-act="pick-env" data-id="' + v.id + '" aria-pressed="' + on + '"><img src="' + (ART[v.id] || ART.bills) + '" alt=""><span class="cap">' + esc(v.name) + '</span><b>' + leftText(v.left) + '</b><span class="tiny">' + esc(v.hint) + '</span></button>'; }).join('');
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
    const label = e.kind === 'expense' ? envName(e.envelope) + ', ' + acctName(e.account) : (e.kind === 'env_move' ? 'Envelope move' : e.kind);
    const title = e.kind === 'env_move' ? envName(e.from_envelope) + ' to ' + envName(e.to_envelope) : (e.note || 'No note');
    return '<div class="row"><span class="dot" style="background:' + (DOT[e.envelope || e.from_envelope] || '#9AA8C7') + '"></span><div class="grow"><div class="rt">' + esc(title) + (e.unsure ? ' <span class="tag">' + esc(adminName()) + ' to sort</span>' : '') + '</div><div class="small">' + esc(label) + ', ' + esc(when(e.occurred_at, tz)) + (e.edit_note ? '. ' + esc(e.edit_note) : '') + '</div></div><b class="nowrap">' + P(e.amount) + '</b></div>';
  }

  function activityScreen() {
    const c = S.c; const rows = c.live.slice(0, 80);
    return '<div class="scroll"><h1>Activity</h1>' + (rows.length ? '<div class="card list">' + rows.map((e) => entryRow(e, c.tz)).join('') + '</div>' : '<div class="card"><div class="small">Nothing yet. Your first expense will show up here.</div></div>') + '</div>';
  }

  function envScreen() {
    const c = S.c; const v = envById(S.openEnv) || c.envs[0]; const m = S.move;
    const per = v.period === 'week' ? 'this week' : 'this month';
    const log = c.live.filter((e) => v.inPeriod(e) && ((e.kind === 'expense' && e.envelope === v.id) || (e.kind === 'env_move' && (e.from_envelope === v.id || e.to_envelope === v.id))));
    const paidCount = c.bills.filter((b) => b.paidEntry).length;
    const billList = v.id !== 'bills' ? '' : '<div class="card"><div class="line"><h2>' + esc(monthName(c.tz)) + ' bills</h2><b class="deep">' + paidCount + ' of ' + c.bills.length + ' paid</b></div>' +
      c.bills.map((b) => '<div class="row"><div class="grow"><div class="rt' + (b.paidEntry ? ' done' : '') + '">' + esc(b.name) + '</div><div class="small">' + P(b.amount) + ', ' + esc(b.due_note) + '</div></div><button class="mini' + (b.paidEntry ? ' on' : '') + '" data-act="bill" data-id="' + b.id + '" aria-pressed="' + !!b.paidEntry + '"' + (S.busy ? ' disabled' : '') + '>' + (b.paidEntry ? 'Paid' : 'Mark paid') + '</button></div>').join('') +
      '<div class="small">Tapping Mark paid logs it for you. If the amount was different this month, add it as an expense.</div></div>';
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
      '<div class="envhead"><img src="' + (ART[v.id] || ART.bills) + '" alt=""><div class="script">' + esc(v.name) + '</div><div class="huge' + (v.left < 0 ? ' red' : '') + '" role="status">' + leftText(v.left) + '</div><div class="small">' + P(v.spent) + ' spent of ' + whole(v.plan + v.moved) + ' ' + per + '.</div></div>' +
      billList + moveCard +
      (waiting.length ? '<div class="card soft"><h2>Waiting for ' + esc(adminName()) + '</h2>' + waiting.map((r) => '<div class="row"><div class="grow"><div class="rt">' + esc(r.title) + '</div><div class="small">' + P(r.amount) + '</div></div><button class="mini" data-act="cancel-req" data-id="' + r.id + '">Cancel</button></div>').join('') + '<div class="small">Nothing moves until ' + esc(adminName()) + ' says yes.</div></div>' : '') +
      '<h2 class="script">In and out</h2><div class="card list">' + (log.length ? log.map((e) => entryRow(e, c.tz)).join('') : '<div class="small pad">Nothing yet ' + per + '.</div>') + '</div></div>';
  }

  function askScreen() {
    const a = S.ask; const c = S.c; const ex = c.envs.find((v) => v.id === 'extras');
    const mine = S.data.requests.filter((r) => r.kind === 'extra').slice(0, 12);
    const label = { open: 'Waiting for ' + adminName(), approved: 'Approved', declined: 'Not this time', talk: 'Let us talk', done: 'Done', cancelled: 'Cancelled' };
    return '<div class="scroll"><h1>Something extra</h1>' +
      (ex ? '<div class="hero softbg"><div class="small strong">Extras envelope for ' + esc(monthName(c.tz)) + '</div><div class="huge">' + leftText(ex.left) + '</div><div class="small">Of ' + whole(ex.plan + ex.moved) + ' for the month.</div></div>' : '') +
      '<div class="card"><label for="ask-t">What do you have in mind?</label><input id="ask-t" class="field" type="text" placeholder="Dance class" value="' + esc(a.title) + '" data-bind="ask.title"><label for="ask-a">How much will it cost?</label><input id="ask-a" class="field" type="number" inputmode="decimal" placeholder="0.00" value="' + esc(a.amount) + '" data-bind="ask.amount">' +
      (a.err ? '<div class="err" role="alert">' + esc(a.err) + '</div>' : '') +
      '<button class="btn primary" data-act="save-ask"' + (S.busy ? ' disabled' : '') + '>Share with ' + esc(adminName()) + '</button></div>' +
      (mine.length ? '<div class="card"><h2>Your requests</h2>' + mine.map((r) => '<div class="row"><div class="grow"><div class="rt">' + esc(r.title) + '</div><div class="small deep">' + esc(label[r.status] || r.status) + (r.answer_note ? '. ' + esc(r.answer_note) : '') + '</div></div><b class="nowrap">' + P(r.amount) + '</b></div>').join('') + '</div>' : '') + '</div>';
  }

  function moreScreen() {
    return '<div class="scroll"><h1>More</h1><div class="card"><div class="small">Stuffing your envelopes, the weekly balance check and planning an event are coming in the next update.</div></div>' +
      (isAdmin() ? '<button class="btn" data-act="view" data-id="dash">Back to my dashboard</button>' : '') +
      '<button class="btn" data-act="reload">Refresh</button><button class="btn" data-act="signout">Sign out</button><div class="small">Signed in as ' + esc(S.me.display_name) + '.</div></div>';
  }

  // ---------- the dashboard ----------
  function dashScreen() {
    const c = S.c; const tz = c.tz;
    const unsure = c.live.filter((e) => e.unsure && e.kind === 'expense');
    const open = S.data.requests.filter((r) => r.status === 'open');
    const envOpts = c.envs.filter((v) => v.period !== 'event');
    const items = unsure.map((e) => '<div class="ritem"><div class="rkind"><span class="dot" style="background:#D9A441"></span>NOT SURE EXPENSE</div><div class="rtitle">' + esc(e.note || 'No note') + ', ' + P(e.amount) + '</div><div class="rsub">Added ' + esc(when(e.occurred_at, tz)) + '. It sits in ' + esc(envName(e.envelope)) + ' for now.</div><div class="ropts">' + envOpts.map((v) => '<button class="dbtn" data-act="sort-entry" data-id="' + e.id + '" data-env="' + v.id + '">Put in ' + esc(v.name) + '</button>').join('') + '</div></div>')
      .concat(open.map((r) => {
        const kind = r.kind === 'move' ? 'MOVE NEEDS YOUR OK' : (r.kind === 'extra' ? 'EXTRA REQUEST' : 'REQUEST');
        return '<div class="ritem"><div class="rkind"><span class="dot" style="background:#D9A441"></span>' + kind + '</div><div class="rtitle">' + esc(r.title) + (r.amount ? ', ' + P(r.amount) : '') + '</div><div class="rsub">Asked ' + esc(when(r.created_at, tz)) + '. Nothing happens until you answer.</div><div class="ropts"><button class="dbtn primary" data-act="answer" data-id="' + r.id + '" data-status="approved">Approve</button><button class="dbtn" data-act="answer" data-id="' + r.id + '" data-status="talk">Let us talk</button><button class="dbtn" data-act="answer" data-id="' + r.id + '" data-status="declined">Decline</button></div></div>';
      }));
    const total = r2(c.accounts.reduce((a, x) => a + x.balance, 0));
    const lanes = envOpts.map((v) => { const cap = v.plan + v.moved; const scale = Math.max(cap, v.spent, 1); const within = Math.min(v.spent, cap) / scale * 100; const over = Math.max(0, v.spent - cap) / scale * 100;
      return '<div class="lane"><div class="line"><b>' + esc(v.name) + '</b><span><b>' + P(v.spent) + '</b> of ' + whole(cap) + (v.period === 'week' ? ' this week' : ' this month') + '</span></div><div class="bar"><div style="width:' + within.toFixed(1) + '%;background:#0B5D4B"></div><div style="width:' + over.toFixed(1) + '%;background:#D9A441"></div></div><div class="rsub">' + (v.left < 0 ? P(-v.left) + ' over' : P(v.left) + ' left') + (v.moved ? '. ' + (v.moved > 0 ? P(v.moved) + ' moved in' : P(-v.moved) + ' moved out') : '') + '</div></div>'; }).join('');
    const recent = c.live.slice(0, 25).map((e) => '<tr><td>' + esc(when(e.occurred_at, tz)) + '</td><td>' + esc(e.kind === 'env_move' ? envName(e.from_envelope) + ' to ' + envName(e.to_envelope) : (e.note || 'No note')) + (e.edit_note ? '<div class="rsub">' + esc(e.edit_note) + '</div>' : '') + '</td><td class="r">' + P(e.amount) + '</td><td>' + (e.kind === 'expense' ? '<label class="sr" for="mv-' + e.id + '">Envelope</label><select id="mv-' + e.id + '" data-change="move-entry" data-id="' + e.id + '">' + envOpts.map((v) => '<option value="' + v.id + '"' + (e.envelope === v.id ? ' selected' : '') + '>' + esc(v.name) + '</option>').join('') + '</select>' : 'Move') + '</td><td>' + esc(acctName(e.account)) + '</td></tr>').join('');
    return '<div class="dwrap"><header class="dhead"><div><div class="brand">April\'s Binder</div><h1>' + esc(S.me.display_name) + '\'s dashboard</h1><div class="rsub">' + esc(new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })) + '</div></div><div class="dacts"><button class="dbtn" data-act="view" data-id="april">See the binder view</button><button class="dbtn" data-act="reload">Refresh</button><button class="dbtn" data-act="signout">Sign out</button></div></header>' +
      '<section class="dcard"><div class="line"><h2>Review</h2><b class="amber">' + (items.length ? items.length + (items.length === 1 ? ' item open' : ' items open') : 'All clear') + '</b></div>' + (items.length ? '<div class="rgrid">' + items.join('') + '</div>' : '<div class="rsub">Nothing needs you right now.</div>') + '</section>' +
      '<div class="dgrid"><section class="dcard"><h2>Plan against actual</h2>' + lanes + '</section>' +
      '<section class="dcard"><h2>Account balances</h2>' + c.accounts.map((a) => '<div class="line"><span>' + esc(a.name) + '</span><b>' + P(a.balance) + '</b></div>').join('') + '<div class="line top"><b>Total</b><b>' + P(total) + '</b></div><div class="rsub">Starting balances plus every entry since. Nothing here is typed over.</div></section></div>' +
      '<section class="dcard"><h2>Recent activity</h2>' + (recent ? '<div class="tablewrap"><table><thead><tr><th>When</th><th>What</th><th class="r">Amount</th><th>Envelope</th><th>Paid from</th></tr></thead><tbody>' + recent + '</tbody></table></div><div class="rsub">Changing an envelope here moves the expense and tells April you moved it.</div>' : '<div class="rsub">No entries yet.</div>') + '</section>' +
      '<section class="dcard"><h2>Change log, visible to ' + esc((S.data.profiles.find((p) => p.role === 'april') || {}).display_name || 'both of you') + '</h2>' + (S.data.log.length ? S.data.log.slice(0, 15).map((l) => '<div class="line"><span>' + esc(l.text) + '</span><span class="rsub nowrap">' + esc(when(l.at, tz)) + '</span></div>').join('') : '<div class="rsub">Nothing yet.</div>') + '</section></div>';
  }

  // ---------- drawing ----------
  function render() {
    const root = document.getElementById('app'); if (!root) return;
    let html;
    if (S.screen === 'loading') html = '<div class="boot"><img src="icons/icon-192.png" alt=""><p>Opening your binder</p></div>';
    else if (S.screen === 'login') html = shell(loginScreen());
    else if (!S.me) html = shell(notMember());
    else if (isAdmin() && !showAprilView()) html = shell(dashScreen());
    else {
      const body = S.tab === 'add' ? addScreen() : S.tab === 'activity' ? activityScreen() : S.tab === 'env' ? envScreen() : S.tab === 'ask' ? askScreen() : S.tab === 'more' ? moreScreen() : homeScreen();
      html = shell(body, aprilNav());
    }
    const sc = root.querySelector('.scroll'); const keep = sc ? sc.scrollTop : 0; const sameTab = root.getAttribute('data-tab') === S.tab;
    root.innerHTML = html; root.setAttribute('data-tab', S.tab);
    const sc2 = root.querySelector('.scroll'); if (sc2 && sameTab) sc2.scrollTop = keep;
  }

  function setPath(path, value) { const p = path.split('.'); S[p[0]][p[1]] = value; }

  // ---------- actions ----------
  const acts = {
    tab(el) { S.tab = el.dataset.id; S.flash = S.tab === 'home' ? S.flash : ''; S.showThemes = false; render(); },
    themes() { S.showThemes = !S.showThemes; render(); },
    theme(el) { S.theme = +el.dataset.id; store.set('binder-theme', String(S.theme)); render(); },
    view(el) { S.view = el.dataset.id === 'april' ? 'april' : null; S.tab = 'home'; render(); },
    'open-env'(el) { S.openEnv = el.dataset.id; S.tab = 'env'; S.move = { to: '', amount: '', err: '' }; render(); },
    'pick-env'(el) { S.add.envelope = el.dataset.id; S.add.touched = true; S.add.unsure = false; render(); },
    unsure() { S.add.unsure = !S.add.unsure; S.add.touched = false; render(); },
    'pick-acct'(el) { S.add.account = el.dataset.id; render(); },
    'more-accts'() { S.add.more = true; render(); },
    'move-to'(el) { S.move.to = el.dataset.id; S.move.err = ''; render(); },
    reload() { run(async () => { await refresh(); }); },
    signout() { run(async () => { await S.api.signOut(); S.user = null; S.me = null; S.data = null; S.screen = 'login'; S.view = null; }); },
    'save-expense'() {
      const a = S.add; const v = num(a.amount);
      if (v === null || v <= 0) { a.err = 'Type an amount first.'; render(); return; }
      a.err = '';
      run(async () => {
        const env = a.unsure ? 'everyday' : a.envelope;
        await S.api.addEntry({ kind: 'expense', amount: r2(v), note: a.note.trim(), envelope: env, account: a.account, unsure: a.unsure });
        await refresh();
        S.flash = P(v) + (a.unsure ? ' saved. ' + adminName() + ' will sort the envelope. It sits in Everyday for now.' : ' spent from ' + envName(env) + '.');
        S.add = { amount: '', note: '', envelope: 'everyday', touched: false, unsure: false, account: 'bank', more: false, err: '' };
        S.tab = 'home';
      });
    },
    bill(el) {
      const b = S.c.bills.find((x) => x.id === el.dataset.id); if (!b) return;
      run(async () => {
        if (b.paidEntry) await S.api.updateEntry(b.paidEntry.id, { voided: true });
        else await S.api.addEntry({ kind: 'expense', amount: Number(b.amount), note: b.name, envelope: 'bills', account: 'bank', bill_id: b.id });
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
      run(async () => {
        const note = 'Put in ' + envName(env) + ' by ' + S.me.display_name;
        await S.api.updateEntry(e.id, { envelope: env, unsure: false, edit_note: note, edited_by: S.user.id, edited_at: new Date().toISOString() });
        await S.api.addLog({ text: (e.note || 'An expense') + ' is in ' + envName(env) + ' now.', entry_id: S.api.demo ? undefined : e.id });
        await refresh();
      });
    },
    answer(el) {
      const r = S.data.requests.find((x) => x.id === el.dataset.id); const status = el.dataset.status; if (!r) return;
      run(async () => {
        if (status === 'approved' && r.kind === 'move' && r.payload) await S.api.addEntry({ kind: 'env_move', amount: Number(r.amount), from_envelope: r.payload.from, to_envelope: r.payload.to, note: 'Approved by ' + S.me.display_name });
        await S.api.updateRequest(r.id, { status: status, answered_by: S.user.id, answered_at: new Date().toISOString() });
        const word = status === 'approved' ? 'Approved' : (status === 'talk' ? 'Let us talk about' : 'Not this time for');
        await S.api.addLog({ text: word + ': ' + r.title + (r.amount ? ', ' + P(r.amount) : '') + '.', request_id: S.api.demo ? undefined : r.id });
        await refresh();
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
      const el = ev.target; if (!el.dataset || !el.dataset.bind) return;
      setPath(el.dataset.bind, el.value);
      if (el.dataset.live === 'add') {
        const a = S.add; const g = guessEnvelope(a.note, S.data.settings.guess_rules);
        if (el.dataset.bind === 'add.note' && g && !a.touched && !a.unsure && a.envelope !== g) { a.envelope = g; render(); const n = document.getElementById('note'); if (n) { n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch (e) {} } return; }
        const gl = document.getElementById('guess'); if (gl) gl.innerHTML = guessLine(g);
        const im = document.getElementById('impact'); if (im) im.innerHTML = impact(envById(a.unsure ? 'everyday' : a.envelope), num(a.amount));
      }
    });
    root.addEventListener('change', (ev) => {
      const el = ev.target; if (!el.dataset || el.dataset.change !== 'move-entry') return;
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

  async function start() {
    wire();
    const q = new URLSearchParams(window.location.search); const demo = q.get('demo');
    const t = parseInt(store.get('binder-theme') || '0', 10); S.theme = t >= 0 && t < THEMES.length ? t : 0;
    try {
      S.api = demo ? demoApi(demo === 'daddy' ? 'daddy' : 'april') : realApi(window.BINDER_CONFIG);
      S.user = await S.api.session();
      if (S.user) { await refresh(); S.screen = 'app'; } else S.screen = 'login';
    } catch (e) { S.screen = 'login'; S.error = 'Could not reach the binder. Check your connection and try again.'; }
    render();
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { compute: compute, guessEnvelope: guessEnvelope, periodKey: periodKey, demoApi: demoApi, S: S, start: start, render: render, acts: acts };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); }
})();
