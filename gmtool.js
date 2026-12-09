/* GM Tool for "Pokemon Chuyen Sinh Full LAN" (PKMSVV).
 * Loaded after js/app.min.js (see patch_apk.py). Everything hangs off the game's global `G`.
 *
 *  - Free Kecleon shop purchases          (G.Shop.buy)
 *  - Free Berry purchases                 (G.PKMSVVBerry.buy)
 *  - Free egg-incubator (storage) upgrade (Co-op Coins are lent, then refunded)
 *  - Free Gacha recruiting, both tickets  (G.Gacha.pull / costOf)
 *  - Battle speed x1 / x3 / x5            (G.Game.debugSpeed)
 *  - Damage x1 / x5 / x10                 (G.Enemy.prototype.hurt)
 *
 * Speed and damage boosts only apply to solo play (never co-op / arena / royale / egg rush).
 * The game itself drops boosted runs from the online ranking (debugSpeed flags the run; for the
 * damage boost the run is flagged the same way), so the ranking stays clean.
 */
(function () {
  'use strict';
  if (window.__gmToolLoaded) return;
  window.__gmToolLoaded = true;

  // ------------------------------------------------------------------ settings
  var KEY = 'gmtool.v1';
  var S = { freeShop: false, freeBerry: false, freeInc: false, freeGacha: false, dexAll: true, freeArena: false, freeComp: false, speed: 1, dmg: 1, scale: 1, side: 'R', y: 0.35, open: false };
  try { var raw = localStorage.getItem(KEY); if (raw) { var o = JSON.parse(raw); for (var k in S) if (o && o[k] !== undefined) S[k] = o[k]; } } catch (e) { }
  if ([1, 3, 5].indexOf(S.speed) < 0) S.speed = 1;
  if ([1, 5, 10].indexOf(S.dmg) < 0) S.dmg = 1;
  S.scale = Math.min(1.8, Math.max(0.7, +S.scale || 1));
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

  // ------------------------------------------------------------------ game helpers
  function G_() { return window.G; }
  function solo() {
    try {
      var g = G_();
      if (!g) return false;
      if ((g.Coop && g.Coop.active) || (g.Royale && g.Royale.active) || (g.EggRush && g.EggRush.active)) return false;
      if ((g.PKMSVVArenaSolo && g.PKMSVVArenaSolo.active) || (g.PKMSVVChampionArena && g.PKMSVVChampionArena.active) ||
          (g.PKMSVVArenaPvp && g.PKMSVVArenaPvp.active) || (g.ArenaPvp && g.ArenaPvp.active)) return false;
      var m = String((g.Social && g.Social.room && g.Social.room.mode) || '').toLowerCase();
      if (['royale', 'eggrush', 'arena', 'champion', 'pvp', 'solo'].indexOf(m) >= 0) return false;
      return true;
    } catch (e) { return false; }
  }
  var statusEl = null, lastMsg = '';
  function say(msg) {
    lastMsg = msg;
    if (statusEl) statusEl.textContent = msg;
  }
  function refreshCoins() { try { var g = G_(); g.UI && g.UI.refreshCoins && g.UI.refreshCoins(); } catch (e) { } }

  // ------------------------------------------------------------------ hooks
  function hookGacha(g) {
    var gc = g.Gacha;
    if (!gc || gc.__gm || typeof gc.pull !== 'function' || typeof gc.costOf !== 'function') return;
    var origPull = gc.pull, origCost = gc.costOf;
    gc.costOf = function (save, n, use) {
      if (S.freeGacha) return { t1: 0, t10: 0 };
      return origCost.apply(this, arguments);
    };
    var ALLDEX = null;
    function allDex() { if (!ALLDEX) { ALLDEX = {}; for (var d = 1; d <= 1025; d++) ALLDEX[d] = true; } return ALLDEX; }
    var hasOwn = Object.prototype.hasOwnProperty;
    // The game only lets you recruit species already in the "defeated" Pokedex ledger, so Legendary species that
    // were never defeated are missing from the pool and the pity counter can never fire. Show the pool a full ledger
    // for the duration of the pull, then put the real ledger back (plus the species that were just recruited).
    gc.pull = function (save, n, gen, use) {
      if (!S.dexAll || !save) return pullTickets.apply(this, arguments);
      var had = hasOwn.call(save, 'pkmsvvDefeatedDex'), prev = save.pkmsvvDefeatedDex, res = null;
      save.pkmsvvDefeatedDex = allDex();
      try { res = pullTickets.apply(this, arguments); }
      finally {
        var cur = save;
        if (had && prev && typeof prev === 'object') {
          var keep = {}; for (var kk in prev) keep[kk] = prev[kk];
          if (res && res.length) for (var r = 0; r < res.length; r++) if (res[r] && res[r].dex) keep[res[r].dex] = true;
          cur.pkmsvvDefeatedDex = keep;
        } else if (hasOwn.call(cur, 'pkmsvvDefeatedDex')) { delete cur.pkmsvvDefeatedDex; }
        try { if (res && g.DB && g.DB.save === cur) g.DB.commit(true); } catch (e) { }
      }
      return res;
    };
    function pullTickets(save, n, gen, use) {
      if (!S.freeGacha || !save) return origPull.apply(this, arguments);
      // The real routine always takes tickets: lend only what is missing, then put the exact original
      // counts back. Re-read save.tickets afterwards: other game layers may commit a copy of the save.
      var t = save.tickets || (save.tickets = { t1: 0, t10: 0 });
      var b1 = +t.t1 || 0, b10 = +t.t10 || 0;
      var need1 = (n === 10 && use === 't10') || (n === 100 && use === 't10') ? 0 : n;
      var need10 = use === 't10' ? (n === 100 ? 10 : 1) : 0;
      if (b1 < need1) t.t1 = need1;
      if (b10 < need10) t.t10 = need10;
      var res;
      try { res = origPull.apply(this, arguments); }
      finally {
        var t2 = save.tickets || (save.tickets = {});
        t2.t1 = b1; t2.t10 = b10;
        try { if (res && g.DB && g.DB.save === save) g.DB.commit(true); } catch (e) { }
      }
      if (res) say('Chiêu mộ miễn phí ×' + n + ' (không tốn vé)');
      return res;
    }
    gc.__gm = true;
  }

  function hookShop(g) {
    var sh = g.Shop;
    if (!sh || sh.__gm || typeof sh.buy !== 'function') return;
    var origBuy = sh.buy;
    sh.buy = function (key) {
      var s = g.DB && g.DB.save;
      if (!S.freeShop || !s || typeof key !== 'string') return origBuy.apply(this, arguments);
      var price = 0;
      try {
        price = key.indexOf('tm:') === 0 ? sh.tmPrice(key.slice(3)) : ((sh.ITEMS[key] || {}).price || 0);
      } catch (e) { }
      var before = s.coins;
      if (Number.isSafeInteger(before) && price > before) s.coins = price;   // only lend what is missing
      var r = null;
      try { r = origBuy.apply(this, arguments); }
      finally {
        if (Number.isSafeInteger(before)) {
          s.coins = before;                                                  // net price: 0
          if (r && r.ok) { r.coins = before; try { g.DB.commit(true); } catch (e) { } }
        }
        refreshCoins();
      }
      if (r && r.ok) say('Mua miễn phí: ' + key.replace('tm:', 'TM '));
      return r;
    };
    sh.__gm = true;
  }


  function hookBerry(g) {
    var b = g.PKMSVVBerry;
    if (!b || b.__gm || typeof b.buy !== 'function') return;
    var orig = b.buy;
    var wrapped = function (id) {
      var s = g.DB && g.DB.save;
      if (!S.freeBerry || !s) return orig.apply(this, arguments);
      var price = 0;
      try { var t = b.byId && b.byId[id]; price = (t && +t.price) || 0; } catch (e) { }
      var before = s.coins;
      if (Number.isSafeInteger(before) && price > before) s.coins = price;   // lend only what is missing
      var ok = false;
      try { ok = orig.apply(this, arguments); }
      finally {
        if (Number.isSafeInteger(before)) {
          s.coins = before;                                                  // net price: 0
          if (ok) { try { g.DB.commit(true); } catch (e) { } }
        }
        refreshCoins();
      }
      if (ok) say('Mua Berry miễn phí: ' + id);
      return ok;
    };
    try { b.buy = wrapped; wrapped.__gm = true; b.__gm = (b.buy === wrapped); } catch (e) { }
  }

  function hookDamage(g) {
    var E = g.Enemy;
    if (!E || !E.prototype || E.prototype.hurt.__gm) return;
    var orig = E.prototype.hurt;
    var wrapped = function (amount) {
      if (S.dmg > 1 && +amount > 0 && solo()) {
        arguments[0] = amount * S.dmg;
      }
      return orig.apply(this, arguments);
    };
    wrapped.__gm = true;
    E.prototype.hurt = wrapped;
  }

  function hookPippi(g) {
    var P = g.PKMSVVPippi;
    if (!P || P.__gm || typeof P.train !== 'function') return;
    var orig = P.train, KEYS = ['heal', 'buff', 'slow', 'shield', 'cousin'];
    try {
      P.train = function (save, key, commit) {
        if (!S.freeComp || !save || KEYS.indexOf(key) < 0) return orig.apply(this, arguments);
        if (key === 'cousin' && P.cousinStoryReady && !P.cousinStoryReady(save)) return orig.apply(this, arguments);
        var p = P.data(save);
        if (!p || !p.training || p.training[key] >= 3) return orig.apply(this, arguments);
        var before = p.training[key];
        p.training[key] = before + 1;                      // no training point and no Bond level needed
        try { if (typeof commit === 'function' && commit() === false) throw new Error('save'); }
        catch (e) { p.training[key] = before; return { ok: false, reason: 'save' }; }
        say('Nâng cấp bạn đồng hành miễn phí: ' + key + ' → ' + p.training[key] + '/3');
        return { ok: true, level: p.training[key], points: P.trainingPoints ? P.trainingPoints(save) : 0 };
      };
      P.__gm = true;
    } catch (e) { }
  }

  function installHooks() {
    var g = G_();
    if (!g) return;
    try { hookGacha(g); } catch (e) { }
    try { hookShop(g); } catch (e) { }
    try { hookBerry(g); } catch (e) { }
    try { hookPippi(g); } catch (e) { }
    try { hookDamage(g); } catch (e) { }
  }

  // ------------------------------------------------------------------ periodic enforcement
  var speedApplied = false;

  // ---- egg incubator upgrade (the game's "Kho" = egg storage). The upgrade button lives in a closure, so
  // it cannot be wrapped: lend the missing Co-op Coins while the button is on screen, refund after the level rises.
  var incLoan = 0, incLast = null;
  function incLevel(g, s) {
    try { var q = g.PKMSVVBigUpdateQA; if (!(q && q.incubator)) return null; var i = q.incubator(s); return i.level == null ? 1 : +i.level; } catch (e) { return null; }
  }
  function incubatorTick(g) {
    var s = g.DB && g.DB.save, q = g.PKMSVVBigUpdateQA;
    if (!s || !q || !q.INCUBATOR_LEVELS) return;
    var w = s.pkmsvvCoopLab;
    var btn = document.querySelector('[data-incubator-level]');
    var ok = w && w.machineUnlocked === true && Number.isSafeInteger(w.coopCoins);
    var lvl = incLevel(g, s);
    function setCoins(v) { s.pkmsvvCoopLab = Object.assign({}, s.pkmsvvCoopLab, { coopCoins: Math.max(0, v) }); try { g.DB.commit(true); } catch (e) { } }
    if (!S.freeInc || !ok) {
      if (incLoan > 0 && ok) { setCoins(w.coopCoins - incLoan); }
      incLoan = 0; incLast = null; return;
    }
    if (lvl != null && incLast != null && lvl > incLast) {                  // an upgrade just happened: give the price back
      var refund = 0;
      for (var l = incLast; l < lvl; l++) refund += (q.INCUBATOR_LEVELS[l] && q.INCUBATOR_LEVELS[l].cost) || 0;
      setCoins(w.coopCoins + refund - incLoan);
      incLoan = 0; incLast = lvl;
      say('Nâng cấp máy ấp miễn phí (hoàn ' + refund + ' Xu Đồng Đội)');
      return;
    }
    if (lvl != null) incLast = lvl;
    if (!btn) {                                                             // screen closed: repay what was lent
      if (incLoan > 0) { setCoins(w.coopCoins - incLoan); incLoan = 0; }
      return;
    }
    var cur = +btn.dataset.incubatorLevel, next = q.INCUBATOR_LEVELS[cur];
    if (next && w.coopCoins < next.cost) {
      incLoan += next.cost - w.coopCoins;
      setCoins(next.cost);
    }
    if (btn.disabled && next) btn.disabled = false;
  }
  // ---- Arena Points (Mega / Dynamax / Gigantamax / Z / Tera machine). The spin lives in a closure, so lend the
  // missing 100 points while the machine is on screen; after a spend, hand the 100 back.
  var arLoan = 0, arPrev = null, arFlag = false, AR_COST = 100;
  function arenaTick(g) {
    var s = g.DB && g.DB.save, a = s && s.arenaGacha;
    if (!a || !Number.isSafeInteger(a.points)) { arLoan = 0; arPrev = null; return; }
    var b = document.getElementById('pkmsvv-mega-gacha-pull');
    var vis = !!(b && b.isConnected && b.getBoundingClientRect().width > 0);
    function setPts(v, commit) { a.points = Math.max(0, v); if (commit) { try { g.DB.commit(true); } catch (e) { } } }
    if (!S.freeArena || !vis) {
      var dirty = arLoan > 0 || arFlag;
      if (arLoan > 0) setPts(a.points - arLoan, false);
      if (arFlag) s.pkmsvvChapter7Seen = false;                          // give the story lock back
      arLoan = 0; arFlag = false; arPrev = null;
      if (dirty) { try { g.DB.commit(true); } catch (e) { } }
      return;
    }
    // The machine is story-locked until the first Champion (Chapter 8) falls: open it only while this screen is up.
    if (s.pkmsvvChapter7Seen !== true) { s.pkmsvvChapter7Seen = true; arFlag = true; }
    if (arPrev != null && a.points < arPrev) {                // the game just charged a spin / purchase
      setPts(a.points + AR_COST - arLoan, true);
      arLoan = 0;
      say('Quay Arena miễn phí (hoàn ' + AR_COST + ' Điểm Arena)');
    }
    if (a.points < AR_COST) { arLoan += AR_COST - a.points; setPts(AR_COST, false); }
    arPrev = a.points;
    if (b.disabled && b.dataset.pkmsvvRepeatBusy !== '1') b.disabled = false;
  }
  // a loan must never outlive the app going to the background
  function repayAll() {
    try {
      var g = G_(), s = g && g.DB && g.DB.save;
      if (!s) return;
      if (arFlag) { s.pkmsvvChapter7Seen = false; arFlag = false; g.DB.commit(true); }
      if (arLoan > 0 && s.arenaGacha) { s.arenaGacha.points = Math.max(0, s.arenaGacha.points - arLoan); arLoan = 0; arPrev = null; g.DB.commit(true); }
      if (incLoan > 0 && s.pkmsvvCoopLab) { s.pkmsvvCoopLab = Object.assign({}, s.pkmsvvCoopLab, { coopCoins: Math.max(0, s.pkmsvvCoopLab.coopCoins - incLoan) }); incLoan = 0; g.DB.commit(true); }
    } catch (e) { }
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) repayAll(); });
  window.addEventListener('pagehide', repayAll);

  // ---- instant egg hatching: injects a "complete now" button next to every egg (and one for all eggs).
  function finishEggs(g, ids) {
    var s = g.DB && g.DB.save, q = g.PKMSVVBigUpdateQA;
    if (!s || !q || !s.pkmsvvIncubator || !s.pkmsvvIncubator.eggs) return 0;
    var eggs = s.pkmsvvIncubator.eggs, n = 0;
    Object.keys(eggs).forEach(function (id) {
      if (ids && ids.indexOf(id) < 0) return;
      var e = eggs[id], goal = q.goalFor(e);
      if (e && Number.isInteger(goal) && e.kills < goal) { e.kills = goal; n++; }
    });
    if (n) { try { q.incubator(s); g.DB.commit(true); } catch (e) { } }
    return n;
  }
  function hatchTick(g) {
    var panel = document.querySelector('[data-recruit-egg-panel]'), q = g.PKMSVVBigUpdateQA;
    if (!panel || !q) return;
    var s = g.DB && g.DB.save, eggs = s && s.pkmsvvIncubator && s.pkmsvvIncubator.eggs;
    if (!eggs) return;
    function rerender() { try { q.renderIncubator(panel.parentNode, true); } catch (e) { } }
    var btns = panel.querySelectorAll('[data-recruit-egg]'), pending = 0;
    for (var i = 0; i < btns.length; i++) {
      var id = btns[i].getAttribute('data-recruit-egg'), e = eggs[id];
      if (!e || e.kills >= q.goalFor(e)) continue;
      pending++;
      if (btns[i].parentNode.querySelector('[data-gm-hatch="' + id + '"]')) continue;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn small gold'; b.setAttribute('data-gm-hatch', id); b.textContent = '⚡ Xong ngay';
      b.addEventListener('click', (function (eid) { return function () {
        if (finishEggs(g, [eid])) { say('Trứng đã ấp xong, bấm "Nở trứng" để nhận.'); rerender(); }
      }; })(id));
      btns[i].parentNode.insertBefore(b, btns[i]);
    }
    var all = panel.querySelector('[data-gm-hatchall]');
    if (pending && !all) {
      all = document.createElement('button');
      all.type = 'button'; all.className = 'btn small gold'; all.setAttribute('data-gm-hatchall', '1'); all.textContent = '⚡ Ấp xong TẤT CẢ trứng';
      all.addEventListener('click', function () {
        var n = finishEggs(g, null);
        if (n) { say('Đã ấp xong ' + n + ' trứng, bấm "Nở trứng" để nhận.'); rerender(); }
      });
      var hero = panel.querySelector('.pkmsvv-incubator-hero');
      panel.insertBefore(all, hero ? hero.nextSibling : panel.firstChild);
    } else if (!pending && all) all.remove();
  }
  function tick() {
    installHooks();
    var g = G_();
    if (!g) return;

    // battle speed (Game.debugSpeed flags the run, so it never reaches the ranking)
    try {
      var game = g.Game;
      if (game && typeof game.debugSpeed === 'function') {
        var live = game.player && !game.player.dead && solo();
        if (S.speed > 1 && live) { game.debugSpeed(S.speed); speedApplied = true; }
        else if (speedApplied) { game.debugSpeed(1); speedApplied = false; }
      }
      // damage boost: mark the run like the game's own cheat functions do (own property on the player)
      var pl = game && game.player;
      if (S.dmg > 1 && pl && !pl.__gmFlag) {
        var proto = Object.getPrototypeOf(pl);
        if (proto && typeof proto.gainXp === 'function' && !Object.prototype.hasOwnProperty.call(pl, 'gainXp')) pl.gainXp = proto.gainXp;
        pl.__gmFlag = true;
      }
    } catch (e) { }

    try { incubatorTick(g); } catch (e) { }
    try { arenaTick(g); } catch (e) { }
    try { hatchTick(g); } catch (e) { }

    // buttons the game greys out because tickets / coins are short
    try {
      if (S.freeShop) {
        var b = document.querySelectorAll('[data-pkmk-buy][disabled]');
        for (var i = 0; i < b.length; i++) b[i].removeAttribute('disabled');
      }
      if (S.freeBerry) {
        var bb = document.querySelectorAll('[data-berry-buy][disabled]');
        for (var j = 0; j < bb.length; j++) bb[j].removeAttribute('disabled');
      }
      if (S.freeComp) {
        var P = g.PKMSVVPippi, tbs = document.querySelectorAll('[data-pippi-train][disabled]');
        for (var k2 = 0; k2 < tbs.length; k2++) {
          var sec = tbs[k2].closest('[data-pippi-skill]');
          if (!sec || sec.getAttribute('data-pippi-skill-state') === 'max') continue;
          if (sec.getAttribute('data-pippi-skill') === 'cousin' && P && P.cousinStoryReady && !P.cousinStoryReady(g.DB && g.DB.save)) continue;
          tbs[k2].disabled = false; tbs[k2].textContent = 'Nâng cấp +1 (miễn phí)';
        }
      }
      if (S.freeGacha) {
        ['pull-1', 'pull-10', 'pull-10b', 'pull-100', 'pull-100b'].forEach(function (id) {
          var el = document.getElementById(id);
          if (el && el.disabled) el.disabled = false;
        });
      }
    } catch (e) { }
  }
  setInterval(tick, 250);

  // ------------------------------------------------------------------ UI
  var css = '' +
    '#gmtool{position:fixed;z-index:2147483000;left:0;top:0;font:14px/1.3 system-ui,-apple-system,Roboto,Arial,sans-serif;color:#e9f1ff;' +
    'user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}' +
    '#gmtool *{box-sizing:border-box}' +
    '#gmtool .gm-bub{width:3.2em;height:3.2em;border-radius:50%;background:linear-gradient(145deg,#ffcb3d,#ff7b3d);color:#1b1206;' +
    'font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 10px rgba(0,0,0,.55);border:2px solid #fff8;touch-action:none;cursor:grab}' +
    '#gmtool .gm-panel{display:none;width:19em;max-width:92vw;background:rgba(14,20,36,.96);border:1px solid #5b7bd5;border-radius:.9em;' +
    'box-shadow:0 4px 22px rgba(0,0,0,.6);overflow:hidden}' +
    '#gmtool.gm-open .gm-bub{display:none}' +
    '#gmtool.gm-open .gm-panel{display:block}' +
    '#gmtool .gm-head{display:flex;align-items:center;justify-content:space-between;padding:.55em .8em;background:#1d2b55;font-weight:700;cursor:grab;touch-action:none}' +
    '#gmtool .gm-x{width:2em;height:2em;border-radius:.5em;border:0;background:#33436e;color:#fff;font-size:1em;touch-action:manipulation}' +
    '#gmtool .gm-body{padding:.7em .8em .8em;overflow-y:auto;touch-action:pan-y}' +
    '#gmtool .gm-row{display:flex;align-items:center;justify-content:space-between;gap:.6em;margin:.55em 0}' +
    '#gmtool .gm-lab{font-size:.95em}' +
    '#gmtool .gm-hint{font-size:.75em;color:#93a3c8;margin:-.2em 0 .5em}' +
    '#gmtool .gm-sw{position:relative;width:3em;height:1.7em;flex:none}' +
    '#gmtool .gm-sw input{opacity:0;position:absolute;inset:0;width:100%;height:100%;margin:0;z-index:2}' +
    '#gmtool .gm-sw i{position:absolute;inset:0;border-radius:1em;background:#44506f;transition:background .15s}' +
    '#gmtool .gm-sw i:after{content:"";position:absolute;top:.2em;left:.2em;width:1.3em;height:1.3em;border-radius:50%;background:#fff;transition:left .15s}' +
    '#gmtool .gm-sw input:checked+i{background:#2fbf71}' +
    '#gmtool .gm-sw input:checked+i:after{left:1.5em}' +
    '#gmtool .gm-seg{display:flex;gap:.35em;flex:none}' +
    '#gmtool .gm-seg button{min-width:3em;padding:.45em .5em;border-radius:.55em;border:1px solid #5b7bd5;background:#22305c;color:#dfe8ff;font-weight:700;font-size:.95em;touch-action:manipulation}' +
    '#gmtool .gm-seg button.on{background:#ffcb3d;color:#1b1206;border-color:#ffcb3d}' +
    '#gmtool input[type=range]{width:100%;margin:.2em 0}' +
    '#gmtool .gm-status{margin-top:.6em;padding:.45em .6em;border-radius:.5em;background:#0a1020;color:#9fe7b6;font-size:.8em;min-height:2.2em;word-break:break-word}';
  var st = document.createElement('style'); st.textContent = css;

  var root, bub, panel, head, body;
  var MARGIN = 4;

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  function sw(label, hint, get, set) {
    var row = el('div', 'gm-row');
    row.appendChild(el('span', 'gm-lab', label));
    var w = el('label', 'gm-sw');
    var inp = el('input'); inp.type = 'checkbox'; inp.checked = !!get();
    inp.addEventListener('change', function () { set(inp.checked); save(); });
    w.appendChild(inp); w.appendChild(el('i'));
    row.appendChild(w);
    var frag = document.createDocumentFragment();
    frag.appendChild(row);
    if (hint) frag.appendChild(el('div', 'gm-hint', hint));
    return frag;
  }

  function seg(label, hint, values, fmt, get, set) {
    var row = el('div', 'gm-row');
    row.appendChild(el('span', 'gm-lab', label));
    var box = el('div', 'gm-seg');
    var btns = values.map(function (v) {
      var b = el('button', get() === v ? 'on' : '', fmt(v)); b.type = 'button';
      b.addEventListener('click', function () { set(v); btns.forEach(function (x, i) { x.className = values[i] === v ? 'on' : ''; }); save(); });
      box.appendChild(b); return b;
    });
    row.appendChild(box);
    var frag = document.createDocumentFragment();
    frag.appendChild(row);
    if (hint) frag.appendChild(el('div', 'gm-hint', hint));
    return frag;
  }

  function build() {
    root = el('div'); root.id = 'gmtool';
    bub = el('div', 'gm-bub', 'GM');
    panel = el('div', 'gm-panel');
    head = el('div', 'gm-head');
    head.appendChild(el('span', '', 'GM Tool <small style="opacity:.7;font-weight:600">v3.1</small>'));
    var x = el('button', 'gm-x', '✕'); x.type = 'button';
    head.appendChild(x);
    body = el('div', 'gm-body');

    body.appendChild(sw('Shop: mua miễn phí', 'Kecleon: bấm mua là không mất xu.',
      function () { return S.freeShop; }, function (v) { S.freeShop = v; say(v ? 'Shop miễn phí: BẬT' : 'Shop miễn phí: TẮT'); }));
    body.appendChild(sw('Berry: mua miễn phí', 'Tab Berry ở shop Kecleon: bấm mua là không mất xu.',
      function () { return S.freeBerry; }, function (v) { S.freeBerry = v; say(v ? 'Berry miễn phí: BẬT' : 'Berry miễn phí: TẮT'); }));
    body.appendChild(sw('Nâng cấp kho miễn phí', 'Máy ấp trứng (kho trứng) ở màn Xây dựng: nâng cấp không mất Xu Đồng Đội.',
      function () { return S.freeInc; }, function (v) { S.freeInc = v; say(v ? 'Nâng cấp kho miễn phí: BẬT' : 'Nâng cấp kho miễn phí: TẮT'); }));
    body.appendChild(sw('Chiêu mộ miễn phí', 'Gacha ×1, ×10, ×100: không tốn vé vàng / vé tím.',
      function () { return S.freeGacha; }, function (v) { S.freeGacha = v; say(v ? 'Chiêu mộ miễn phí: BẬT' : 'Chiêu mộ miễn phí: TẮT'); }));
    body.appendChild(sw('Chiêu mộ ra Huyền thoại', 'Mở toàn bộ Pokédex cho pool Chiêu mộ: Huyền thoại chưa hạ gục vẫn ra, bảo hiểm 150 lượt hoạt động.',
      function () { return S.dexAll; }, function (v) { S.dexAll = v; say(v ? 'Chiêu mộ mở toàn Pokédex: BẬT' : 'Chiêu mộ mở toàn Pokédex: TẮT'); }));
    body.appendChild(sw('Quay Arena miễn phí', 'Máy Sức mạnh Đặc biệt (Mega, Dynamax, Z, Tera…): không tốn Điểm Arena.',
      function () { return S.freeArena; }, function (v) { S.freeArena = v; say(v ? 'Quay Arena miễn phí: BẬT' : 'Quay Arena miễn phí: TẮT'); }));
    body.appendChild(sw('Nâng cấp Bạn đồng hành miễn phí', 'Pippi (Phòng nghiên cứu → Bạn đồng hành): nâng kỹ năng không cần điểm huấn luyện / Thân thiết.',
      function () { return S.freeComp; }, function (v) { S.freeComp = v; say(v ? 'Nâng cấp bạn đồng hành: BẬT' : 'Nâng cấp bạn đồng hành: TẮT'); }));
    body.appendChild(el('div', 'gm-hint', 'Ấp trứng: mở màn Máy ấp trứng, mỗi trứng có nút ⚡ Xong ngay (rồi bấm Nở trứng).'));
    body.appendChild(seg('Tốc độ chiến đấu', 'Chỉ khi chơi một mình.', [1, 3, 5], function (v) { return '×' + v; },
      function () { return S.speed; }, function (v) { S.speed = v; say('Tốc độ: ×' + v); tick(); }));
    body.appendChild(seg('Sát thương', 'Nhân sát thương lên quái. Chỉ khi chơi một mình.', [1, 5, 10], function (v) { return '×' + v; },
      function () { return S.dmg; }, function (v) { S.dmg = v; say('Sát thương: ×' + v); tick(); }));

    body.appendChild(el('div', 'gm-lab', 'Cỡ menu'));
    var rg = el('input'); rg.type = 'range'; rg.min = '0.7'; rg.max = '1.8'; rg.step = '0.05'; rg.value = S.scale;
    rg.addEventListener('input', function () { S.scale = +rg.value; applyScale(); place(); });
    rg.addEventListener('change', save);
    body.appendChild(rg);

    statusEl = el('div', 'gm-status', lastMsg || 'Kéo thanh tiêu đề để di chuyển; thả ra sẽ dính vào mép trái/phải.');
    body.appendChild(statusEl);

    panel.appendChild(head); panel.appendChild(body);
    root.appendChild(bub); root.appendChild(panel);
    document.body.appendChild(root);
    applyScale();

    // keep every gesture on the menu away from the game's own input handlers
    ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'touchmove', 'mousedown', 'mouseup', 'click', 'wheel', 'keydown', 'keyup', 'contextmenu']
      .forEach(function (t) { root.addEventListener(t, function (e) { e.stopPropagation(); }); });

    x.addEventListener('click', function () { setOpen(false); });
    attachDrag(bub, true);
    attachDrag(head, false);
    if (S.open) root.classList.add('gm-open');
    window.addEventListener('resize', place);
    window.addEventListener('orientationchange', function () { setTimeout(place, 300); });
    place();
  }

  function applyScale() {
    var base = window.innerHeight < 430 ? 12 : 14;            // short (landscape phone) screens get a denser menu
    root.style.fontSize = (base * S.scale).toFixed(2) + 'px';
    body.style.maxHeight = 'calc(100vh - ' + (4.2 * base * S.scale + 16).toFixed(0) + 'px)';
  }

  function setOpen(v) {
    S.open = !!v; save();
    root.classList.toggle('gm-open', S.open);
    place();
  }

  // Put the menu on its docked side at height S.y (fraction of the free vertical space).
  function place() {
    applyScale();
    var vw = window.innerWidth, vh = window.innerHeight;
    var r = root.getBoundingClientRect();
    var w = r.width, h = r.height;
    var top = Math.min(Math.max(MARGIN, S.y * (vh - h)), Math.max(MARGIN, vh - h - MARGIN));
    var left = S.side === 'L' ? MARGIN : Math.max(MARGIN, vw - w - MARGIN);
    root.style.left = left + 'px';
    root.style.top = top + 'px';
  }

  function attachDrag(handle, tapToggles) {
    var drag = null;
    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button > 0) return;
      var r = root.getBoundingClientRect();
      drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false };
      try { handle.setPointerCapture(e.pointerId); } catch (_) { }
      e.preventDefault();
    });
    handle.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
      drag.moved = true;
      var vw = window.innerWidth, vh = window.innerHeight, r = root.getBoundingClientRect();
      root.style.left = Math.min(Math.max(0, e.clientX - drag.dx), vw - r.width) + 'px';
      root.style.top = Math.min(Math.max(0, e.clientY - drag.dy), vh - r.height) + 'px';
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null;
      try { handle.releasePointerCapture(e.pointerId); } catch (_) { }
      if (d.moved) {
        var vw = window.innerWidth, vh = window.innerHeight, r = root.getBoundingClientRect();
        S.side = (r.left + r.width / 2) < vw / 2 ? 'L' : 'R';          // snap to the nearest vertical edge
        S.y = vh - r.height > 0 ? Math.min(1, Math.max(0, r.top / (vh - r.height))) : 0;
        save(); place();
      } else if (tapToggles) {
        setOpen(true);
      }
    }
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  // The game's own updater would download the official APK, which can never install over this re-signed build.
  function quietUpdater() {
    try {
      var cap = window.Capacitor;
      if (window.PKMSVVUpdater && window.PKMSVVUpdater.setAuto) window.PKMSVVUpdater.setAuto(false);
      else if (cap && cap.nativePromise) cap.nativePromise('PKMSVVUpdater', 'setAuto', { auto: false }).catch(function () { });
    } catch (e) { }
  }
  setTimeout(quietUpdater, 3000);

  function init() {
    if (!document.body) return setTimeout(init, 100);
    document.head.appendChild(st);
    build();
    installHooks();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
