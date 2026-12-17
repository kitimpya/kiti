// Live votes: the latest anonymous Vote in / Vote out ballots for a race, an area or all of Kenya.
import { esc, fmt, rpc, t, PERSON_ICON } from './common.js';

const SEAT = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Rep', mp: 'MP', mca: 'MCA' };
export function ago(ts) {
  const s = Math.max(1, Math.round((Date.now() - new Date(ts).getTime()) / 1000));
  if (s < 60) return t('justNow');
  const m = Math.round(s / 60); if (m < 60) return `${m} min`;
  const h = Math.round(m / 60); return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`;
}
const item = v => `<li class="feed-item ${v.choice}" style="--c:${esc(v.colour)}">
  <span class="avatar sm ${v.photo ? '' : 'noimg'}">${v.photo ? `<img src="${esc(v.photo)}" alt="" loading="lazy">` : PERSON_ICON}</span>
  <span class="who"><b>${esc(v.name)}</b><small>${v.logo ? `<img class="plogo" src="${esc(v.logo)}" alt="" width="16" height="16">` : ''}${esc(v.party || '')} · ${esc(SEAT[v.seat] || v.seat)}${v.seat === 'president' ? '' : ` · ${esc(v.area || '')}`}${v.county ? ` · ${esc(t('from'))} ${esc(v.county)}` : ''}</small></span>
  <span class="feed-end"><span class="vtag ${v.choice}">${v.choice === 'in' ? '↑ ' + esc(t('votedIn')) : '↓ ' + esc(t('votedOut'))}</span><time datetime="${esc(v.at)}">${esc(ago(v.at))}</time></span></li>`;

function validFeed(data) {
  return data && (data.paused || (Array.isArray(data.in) && Array.isArray(data.out))) ? data : null;
}

/** Fills two lists (Vote in / Vote out). Falls back to all of Kenya when the race has no votes yet. */
export async function renderFeed({ inList, outList, inCount, outCount, inScope, outScope, seat = null, area = null, scopeLabel = '' }) {
  let d = await rpc('kiti_recent_votes', { p_seat: seat, p_area: area, p_limit: 8 }).then(validFeed).catch(() => null);
  let label = scopeLabel;
  if (d && !d.paused && !d.in.length && !d.out.length && (seat || area)) {
    const all = await rpc('kiti_recent_votes', { p_seat: null, p_area: null, p_limit: 8 }).then(validFeed).catch(() => null);
    if (all && !all.paused && (all.in.length || all.out.length)) { d = all; label = t('acrossKenya'); }
  }
  const empty = msg => `<div class="empty">${esc(msg)}</div>`;
  if (inScope) inScope.textContent = label; if (outScope) outScope.textContent = label;
  if (!d || d.paused) { inList.innerHTML = outList.innerHTML = empty(d?.paused ? 'Live results are paused.' : t('noVotesYet')); return; }
  if (inCount) inCount.textContent = fmt(d.today_in || 0);
  if (outCount) outCount.textContent = fmt(d.today_out || 0);
  inList.innerHTML = d.in.length ? `<ul class="feed">${d.in.map(item).join('')}</ul>` : empty(t('noVotesYet'));
  outList.innerHTML = d.out.length ? `<ul class="feed">${d.out.map(item).join('')}</ul>` : empty(t('noVotesYet'));
}

function activity(v) {
  const sw = document.documentElement.lang === 'sw';
  const who = sw ? 'Mtu' : 'Someone';
  const origin = v.county ? ` ${esc(t('from'))} <strong>${esc(v.county)}</strong>` : '';
  const action = sw ? (v.choice === 'in' ? 'amempigia kura ya kumuunga mkono' : 'amempigia kura ya kumwondoa') : t(v.choice === 'in' ? 'votedIn' : 'votedOut');
  return `<li class="feed-item"><span>${who}${origin} <span class="vtag ${v.choice === 'in' ? 'in' : 'out'}">${esc(action)}</span> <strong>${esc(v.name)}</strong></span><time datetime="${esc(v.at)}">${esc(ago(v.at))}</time></li>`;
}

/** One list with Vote in and Vote out mixed, newest first. */
const periods = [
  ['5m','Last 5 minutes','Dakika 5 zilizopita'], ['30m','Last 30 minutes','Dakika 30 zilizopita'],
  ['1h','Last hour','Saa 1 iliyopita'], ['1d','Last 24 hours','Saa 24 zilizopita'],
  ['3d','Last 3 days','Siku 3 zilizopita'], ['7d','Last 7 days','Siku 7 zilizopita'],
  ['1mo','Last 1 month','Mwezi 1 uliopita'], ['3mo','Last 3 months','Miezi 3 iliyopita'],
  ['1y','Last 1 year','Mwaka 1 uliopita']
];
export async function renderLive(args) {
  const { list, inCount, outCount, scope, seat = null, area = null, scopeLabel = '' } = args;
  const sw = document.documentElement.lang === 'sw';
  let filter = list.parentElement.querySelector('.live-period');
  if (!filter) {
    filter = document.createElement('select');
    filter.className = 'live-period';
    list.before(filter);
  }
  if (filter.lang !== (sw ? 'sw' : 'en')) {
    const selected = filter.value || '1d';
    filter.lang = sw ? 'sw' : 'en';
    filter.setAttribute('aria-label', sw ? 'Chuja kura kwa muda' : 'Filter live votes by time');
    filter.replaceChildren(...periods.map(([id,en,ki]) => new Option(sw ? ki : en,id)));
    filter.value = selected;
  }
  filter.onchange = () => renderLive(args);
  const request = filter.onchange;
  if (scope) scope.textContent = scopeLabel;
  for (const count of [inCount,outCount]) if (count) {
    count.parentElement.removeAttribute('title');
    count.textContent = '…';
  }
  list.textContent = '…';
  const d = await rpc('kiti_live_window', { p_period: filter.value, p_seat: seat, p_area: area, p_limit: 14 }).then(validFeed).catch(() => null);
  if (request !== filter.onchange) return;
  if (inCount) inCount.textContent = d && !d.paused ? fmt(d.total_in) : '—';
  if (outCount) outCount.textContent = d && !d.paused ? fmt(d.total_out) : '—';
  if (!d || d.paused) {
    list.textContent = d?.paused ? (sw ? 'Matokeo yamesitishwa.' : 'Live results are paused.') :
      (sw ? 'Kura hazikupatikana. Jaribu tena.' : 'Could not load votes. Please try again.');
    return;
  }
  const all = [...d.in, ...d.out].sort((a,b) => new Date(b.at) - new Date(a.at)).slice(0,14);
  list.innerHTML = all.length ? `<ul class="feed">${all.map(list.closest('.map-column') ? activity : item).join('')}</ul>` :
    `<div class="empty">${sw ? 'Hakuna kura katika kipindi hiki.' : 'No votes in this period.'}</div>`;
}
