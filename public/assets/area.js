// County, constituency and ward pages: just the races, Vote in / Vote out and live results.
import { initShell, $, uncache } from './common.js';
import { mountRace } from './race.js';
import { renderFeed } from './feed.js';

const cfg = JSON.parse($('#areaData')?.textContent || '{}');
window.KITI_NOMINATE = { seat: cfg.seats?.[0], area: cfg.code };
initShell();

const box = $('#areaRaces');
const redraws = [];
if (box) {
  for (const seat of cfg.seats || []) {
    const el = document.createElement('article'); el.className = 'card race-card'; box.append(el);
    const area = seat === 'president' ? 'KE' : seat === 'mp' && cfg.constituency ? cfg.constituency : cfg.code;
    mountRace(el, { seat, area, county: cfg.county || null }).then(fn => redraws.push(fn));
  }
  const feed = () => renderFeed({ inList: $('#inList'), outList: $('#outList'), inCount: $('#inCount'), outCount: $('#outCount'), area: cfg.code });
  if ($('#inList')) feed();
  setInterval(() => { if (document.visibilityState === 'visible') { uncache('contest:'); redraws.forEach(f => f()); if ($('#inList')) feed(); } }, 30000);
}
