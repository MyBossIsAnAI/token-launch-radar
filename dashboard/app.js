/* Token Launch Radar radar-3 — reads window.RADAR, renders offline. */
(function () {
  'use strict';
  var DATA = window.RADAR || { rows: [], comparables: [], multiples: [], caveats: [] };
  var ROWS = DATA.rows || [], BY = {};
  ROWS.forEach(function (r) { BY[r.slug] = r; });
  function $(id) { return document.getElementById(id); }
  function money(n) {
    if (n == null || !isFinite(n)) return '—';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'k';
    return '$' + Math.round(n);
  }
  function pct(n) { return n == null ? '—' : (n >= 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function verdictBadge(v) {
    return '<span class="verdict v-' + v.toLowerCase() + '">' + v + '</span>';
  }

  function renderHero() {
    var ac = DATA.accounting || {}, ev = DATA.evidence || {};
    var farm = ROWS.filter(function (r) { return r.verdict === 'FARM'; }).length;
    var marg = ROWS.filter(function (r) { return r.verdict === 'MARGINAL'; }).length;
    var tiles = [
      [ac.total + ' accounted', ac.ranked + ' ranked · ' + ac.has_token + ' have a token · ' + ac.set_aside + ' set aside'],
      ['Odds AUC ' + (ev.odds_auc || 0).toFixed(3), 'held-out 5-fold · Brier ' + (ev.odds_brier || 0).toFixed(3) + ' vs ' + (ev.odds_base_brier || 0).toFixed(3) + ' base'],
      ['Value miss x' + (ev.walk_forward_median_miss || 0).toFixed(2), 'walk-forward median, older peers fit, newer tested (n=' + ev.walk_forward_n + ')'],
      [farm + ' FARM · ' + marg + ' MARGINAL', 'costed verdicts on all ' + ROWS.length + ' rows'],
      [money(DATA.combined_implied_usd), 'combined odds-weighted implied value'],
      [DATA.watchlist_covered + '/' + DATA.watchlist_total + ' watchlist', 'every watchlist protocol ranked'],
    ];
    $('hero').innerHTML = tiles.map(function (t) {
      return '<div class="stat"><div class="num">' + esc(t[0]) + '</div><div class="lbl">' + esc(t[1]) + '</div></div>';
    }).join('');
    $('evidence').innerHTML =
      '<strong>Evidence first.</strong> Launch value = Huber size curve on ' + ev.peers +
      ' traded peers (log10 mcap = ' + (ev.curve_a || 0).toFixed(2) + ' + ' + (ev.curve_b || 0).toFixed(2) +
      ' x log10 TVL) plus a shrunk category offset. Token odds = logistic model on ' + ev.odds_universe +
      ' peers, tested held-out above. Implied = launch value x odds, range x/' + (ev.range_factor || 0).toFixed(1) +
      ' from residual spread. Every farm plan is costed: gas + T-bill carry + hours.';
  }

  function fillSelect(el, values) {
    el.innerHTML = el.options[0].outerHTML + values.map(function (v) {
      return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('');
  }
  function initFilters() {
    var cats = [], chains = [];
    ROWS.forEach(function (r) {
      if (cats.indexOf(r.category) < 0) cats.push(r.category);
      (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
    });
    fillSelect($('category'), cats.sort());
    fillSelect($('chain'), chains.sort());
    ['q', 'category', 'chain', 'watch', 'sort', 'verdict'].forEach(function (id) {
      $(id).addEventListener('input', renderBoard);
      $(id).addEventListener('change', renderBoard);
    });
  }
  function filteredRows() {
    var q = $('q').value.trim().toLowerCase(), cat = $('category').value,
        chain = $('chain').value, watch = $('watch').checked, verd = $('verdict').value;
    var list = ROWS.filter(function (r) {
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      if (cat && r.category !== cat) return false;
      if (chain && (r.chains || []).indexOf(chain) < 0) return false;
      if (watch && !r.watchlist) return false;
      if (verd && r.verdict !== verd) return false;
      return true;
    });
    var key = {
      implied: function (r) { return r.implied_value_usd; },
      launch: function (r) { return r.launch_value_usd; },
      odds: function (r) { return r.token_odds; },
      tvl: function (r) { return r.tvl_usd; },
      change: function (r) { return r.change_7d == null ? -Infinity : r.change_7d; },
    }[$('sort').value] || function (r) { return r.implied_value_usd; };
    return list.sort(function (a, b) { return key(b) - key(a); });
  }
  function renderBoard() {
    var list = filteredRows();
    var max = ROWS.length ? ROWS[0].implied_value_usd : 1;
    $('count').textContent = list.length + ' of ' + ROWS.length + ' ranked protocols';
    $('rows').innerHTML = list.map(function (r) {
      var w = Math.max(2, Math.round(100 * r.implied_value_usd / max));
      return '<tr><td>' + r.rank + '</td>' +
        '<td><a href="#p/' + esc(r.slug) + '">' + esc(r.name) + '</a>' +
          (r.watchlist ? '<span class="badge">watchlist</span>' : '') +
          '<span class="peer">' + esc(r.category) + ' · ' + esc((r.chains || []).slice(0, 3).join(', ')) + '</span></td>' +
        '<td class="num">' + money(r.tvl_usd) + '<span class="peer">' + pct(r.change_7d) + ' 7d</span></td>' +
        '<td class="num">' + money(r.launch_value_usd) + '</td>' +
        '<td class="num">' + Math.round(r.token_odds * 100) + '%</td>' +
        '<td class="num"><strong>' + money(r.implied_value_usd) + '</strong>' +
          '<span class="peer">' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + '</span>' +
          '<span class="bar" style="width:' + w + '%"></span></td>' +
        '<td>' + verdictBadge(r.verdict) + '<span class="peer">cost ' + money(r.farm_cost_usd) + ' · ' + r.farm_weeks + 'wk</span></td></tr>';
    }).join('') || '<tr><td colspan="7" class="empty">No protocols match.</td></tr>';
  }

  function renderDetail(slug) {
    var r = BY[slug], box = $('detail');
    if (!r) { box.innerHTML = '<p class="empty">Unknown protocol.</p>'; return; }
    var tiles = [
      [money(r.implied_value_usd), 'odds-weighted implied'],
      [money(r.launch_value_usd), 'launch value if it issues'],
      [Math.round(r.token_odds * 100) + '%', 'peer token odds'],
      [money(r.tvl_usd), 'TVL · ' + pct(r.change_7d) + ' 7d'],
      [money(r.value_low_usd) + ' – ' + money(r.value_high_usd), 'residual range'],
      [r.verdict, 'farm verdict · cost ' + money(r.farm_cost_usd)],
    ];
    box.innerHTML =
      '<div class="detail"><h2>#' + r.rank + ' ' + esc(r.name) +
        (r.watchlist ? '<span class="badge">watchlist</span>' : '') + '</h2>' +
      '<p class="lede">' + esc(r.category) + ' · ' + esc((r.chains || []).join(', ')) +
        (r.age_days != null ? ' · tracked ' + r.age_days + ' days' : '') + '</p>' +
      '<div class="tiles">' + tiles.map(function (t) {
        return '<div class="stat"><div class="num">' + esc(t[0]) + '</div><div class="lbl">' + esc(t[1]) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="buildup"><div class="formula">Launch <span>' + money(r.launch_value_usd) +
        '</span> x odds <span>' + Math.round(r.token_odds * 100) + '%</span> = implied <span>' +
        money(r.implied_value_usd) + '</span></div>' +
        '<p>Size curve on traded peers plus category offset (' + r.peer_count +
        ' peers in category); odds from size, age, momentum, chains and category token rate, held-out tested on the cover.</p></div>' +
      '<div class="buildup"><div class="formula">Farm economics: ' + money(r.farm_capital_usd) +
        ' capital · ' + r.farm_weeks + ' weeks · ' + r.farm_txs + ' txs · gas ' + money(r.farm_gas_usd) +
        ' · T-bill carry ' + money(r.farm_carry_usd) + ' · ' + r.farm_hours + ' hours</div>' +
        '<p>All-in cost ' + money(r.farm_cost_usd) + ' before any reward. Verdict ' + r.verdict + '.</p></div>' +
      '<h3>Costed farm plan</h3><ol class="plan">' +
        r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol></div>';
  }

  function renderComparables() {
    $('comparables').innerHTML = (DATA.comparables || []).map(function (c) {
      return '<tr><td>' + esc(c.name) + '</td><td>' + esc(c.category) + '</td>' +
        '<td class="num">' + money(c.tvl_usd) + '</td><td class="num">' + money(c.mcap_usd) +
        '</td><td class="num">' + c.multiple.toFixed(2) + 'x</td></tr>';
    }).join('');
  }
  function renderMethod() {
    var ev = DATA.evidence || {}, ac = DATA.accounting || {};
    $('method-body').innerHTML =
      '<p class="lede">Every one of the ' + ac.total + ' snapshot protocols is accounted: ' +
      ac.ranked + ' ranked (no token, not a wrapped/staked/bridged/CEX/versioned product), ' +
      ac.has_token + ' already have a token, ' + ac.set_aside + ' set aside.</p>' +
      '<p class="lede"><strong>Launch value.</strong> Huber regression of log10 market cap on log10 TVL ' +
      'across ' + ev.peers + ' traded peers (ratio capped at 50x, CEX excluded): slope ' +
      (ev.curve_b || 0).toFixed(2) + ', so value grows slower than TVL. A shrunk category offset ' +
      '(median residual x n/(n+6), capped) adjusts for category. Walk-forward test — fit older peers, ' +
      'predict newer — median miss x' + (ev.walk_forward_median_miss || 0).toFixed(2) + '.</p>' +
      '<p class="lede"><strong>Token odds.</strong> Logistic model on ' + ev.odds_universe +
      ' peers: size, age, 7d momentum, chain count, category token rate. Five-fold held-out AUC ' +
      (ev.odds_auc || 0).toFixed(3) + ', Brier ' + (ev.odds_brier || 0).toFixed(3) +
      ' against ' + (ev.odds_base_brier || 0).toFixed(3) + ' for the base rate.</p>' +
      '<p class="lede"><strong>Implied and verdicts.</strong> Implied = launch value x odds. ' +
      'Farm plans are costed with gas by chain, 4% T-bill carry on locked capital and attention hours; ' +
      'FARM needs odds at least 40% and implied at least $10M, MARGINAL 25% and $3M, else WAIT.</p>';
    $('multiples').innerHTML = (DATA.multiples || []).map(function (m) {
      return '<tr><td>' + esc(m.category) + '</td><td class="num">' + m.peer_count +
        '</td><td class="num">' + m.median_multiple.toFixed(2) + 'x</td><td>' + esc(m.source) + '</td></tr>';
    }).join('');
    $('caveats').innerHTML = (DATA.caveats || []).map(function (c) {
      return '<li>' + esc(c) + '</li>'; }).join('');
  }

  function route() {
    var hash = location.hash || '#board';
    var views = { board: 'view-board', comparables: 'view-comparables', method: 'view-method' };
    var name = 'board', slug = null;
    if (hash.indexOf('#p/') === 0) { name = 'detail'; slug = decodeURIComponent(hash.slice(3)); }
    else if (hash.indexOf('#comparables') === 0) name = 'comparables';
    else if (hash.indexOf('#method') === 0) name = 'method';
    else if (hash.indexOf('#board') === 0) {
      name = 'board';
      var q = hash.split('?')[1] || '';
      q.split('&').forEach(function (kv) {
        var parts = kv.split('='), k = parts[0], v = decodeURIComponent(parts[1] || '');
        if (k === 'category') $('category').value = v;
        if (k === 'chain') $('chain').value = v;
        if (k === 'q') $('q').value = v;
        if (k === 'watch') $('watch').checked = v === '1';
        if (k === 'verdict') $('verdict').value = v;
      });
      renderBoard();
    }
    ['view-board', 'view-detail', 'view-comparables', 'view-method'].forEach(function (id) {
      $(id).hidden = id !== (name === 'detail' ? 'view-detail' : views[name]);
    });
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === name);
    });
    if (name === 'detail') renderDetail(slug);
    window.scrollTo(0, 0);
  }

  $('asof').textContent = DATA.as_of || '';
  renderHero(); initFilters(); renderBoard(); renderComparables(); renderMethod();
  window.addEventListener('hashchange', route);
  route();
})();
