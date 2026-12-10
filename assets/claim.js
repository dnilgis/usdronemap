/* "Claim this listing" links. One place builds them and counts the clicks.
   The listing id rides in the URL fragment (claim.html#id=...), which analytics does not record, and the click
   event carries only where the link was (directory, map, profile, state, model): no id, name or contact. */
(function () {
  'use strict';
  var me = document.currentScript && document.currentScript.src || '';
  var BASE = me ? me.replace(/assets\/claim\.js(\?.*)?$/, '') : '';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // claim.html#id=<listing id>, or #n=<name>&c=<city>&s=<state> where a page lists a row without its id.
  function href(id, base) { return (base == null ? BASE : base) + 'claim.html#id=' + encodeURIComponent(id); }
  function hrefByName(n, c, s, base) {
    return (base == null ? BASE : base) + 'claim.html#n=' + encodeURIComponent(n) + '&c=' + encodeURIComponent(c || '') + '&s=' + encodeURIComponent(s);
  }
  function link(url, from, text) { return '<a class="claim-link" data-claim="' + esc(from) + '" href="' + esc(url) + '">' + esc(text || 'Claim it') + '</a>'; }
  function line(url, from) { return '<span class="claim-line">Is this your business? ' + link(url, from) + '</span>'; }
  function idFrom(a) {
    var m = /[?&]id=([^&#]*)/.exec(a.getAttribute('href') || '');
    return m ? decodeURIComponent(m[1]) : null;
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a.claim-link');
    if (a && typeof window.gtag === 'function') window.gtag('event', 'claim_click', { claim_from: a.getAttribute('data-claim') || 'other' });
  });
  // State pages: every card that is not already a verified partner. Model pages: every operator row.
  function enhance() {
    var cards = document.querySelectorAll('.lcard:not(.v) > a.more');
    for (var i = 0; i < cards.length; i++) {
      var id = idFrom(cards[i]);
      if (id && !cards[i].parentNode.querySelector('.claim-line')) cards[i].insertAdjacentHTML('afterend', line(href(id), 'state'));
    }
    var rows = document.querySelectorAll('table.ops tbody tr');
    for (var j = 0; j < rows.length; j++) {
      var td = rows[j].cells;
      if (!td || td.length < 3 || td[0].querySelector('.claim-link')) continue;
      var a = td[0].querySelector('a'), rid = a && idFrom(a);
      var url = rid ? href(rid) : hrefByName(td[0].textContent.trim(), td[1].textContent.trim(), td[2].textContent.trim());
      td[0].insertAdjacentHTML('beforeend', ' ' + link(url, 'model', 'Claim'));
    }
  }
  window.UDMClaim = { href: href, hrefByName: hrefByName, link: link, line: line, enhance: enhance };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enhance); else enhance();
})();
