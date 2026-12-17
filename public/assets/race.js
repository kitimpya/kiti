// A self-contained race card: aspirants, live Vote in share, Vote in / Vote out, and open slots to nominate.
import { $$, esc, fmt, rpc, cached, uncache, toast, icon, t, openNominate, PERSON_ICON } from './common.js';

const MAX = 12, MIN_SLOTS = 5;
const SEAT = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Rep', mp: 'MP', mca: 'MCA' };
const BADGE = { incumbent: 'incumbent', owner_listed: 'listed by KITI', verified: 'verified' };

export async function mountRace(el, { seat, area, county = null, title = null }) {
  el.innerHTML = `<div class="card-b"><p class="dim">${esc(t('loading'))}</p></div>`;
  const draw = async () => {
    const c = await cached(`contest:${seat}:${area}`, () => rpc('kiti_contest', { p_seat: seat, p_area: area }), 30000).catch(() => null);
    const round = c?.current_round, live = c?.live, open = !!(c?.voting_enabled && round?.is_open);
    const entries = (c?.contest ? c.entries : []).slice();
    const row = id => live?.rows.find(r => r.aspirant_id === id) || { pct: 0, in: 0, out: 0 };
    entries.sort((a, b) => row(b.id).in - row(a.id).in || (a.sort_order ?? 100) - (b.sort_order ?? 100));
    let mine = null;
    if (open && entries.length) { try { mine = await cached(`mine:${round.id}`, () => rpc('kiti_my_vote', { p_round: round.id }), 30000); } catch {} }
    const people = entries.map(p => {
      const r = row(p.id), col = p.party_colour || '#8d84a0', lead = live?.leader === p.id;
      const pressed = ch => mine?.aspirant_id === p.id && mine?.choice === ch;
      return `<li class="race-row${lead ? ' lead' : ''}" style="--c:${esc(col)}">
        <span class="avatar ${p.photo ? '' : 'noimg'}">${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : PERSON_ICON}</span>
        <span class="who">${p.leader_slug ? `<a href="/leaders/${esc(p.leader_slug)}/">${esc(p.name)}</a>` : `<b>${esc(p.name)}</b>`}
          <small>${p.party_logo ? `<img class="plogo" src="${esc(p.party_logo)}" alt="" width="18" height="18">` : ''}${esc(p.party || '')}${BADGE[p.verification] ? ` · ${esc(BADGE[p.verification])}` : ''}</small>
          ${live ? `<span class="livebar"><i style="width:${Math.max(r.pct, r.in ? 2 : 0)}%;background:${esc(col)}"></i></span>
          <span class="livepct"><b>${r.pct.toFixed(1)}%</b> · ${fmt(r.in)} in · ${fmt(r.out)} out${lead ? ` <span class="badge lead">${esc(t('leading'))}</span>` : ''}</span>` : ''}</span>
        <span class="votes">
          <button class="btn sm vote in" data-v="in" data-id="${esc(p.id)}" data-n="${esc(p.name)}" ${!open || mine ? 'disabled' : ''} aria-pressed="${pressed('in')}">${icon('arrow-up')}${esc(t('voteIn'))}</button>
          <button class="btn sm vote out" data-v="out" data-id="${esc(p.id)}" data-n="${esc(p.name)}" ${!open || mine ? 'disabled' : ''} aria-pressed="${pressed('out')}">${icon('arrow-down')}${esc(t('voteOut'))}</button>
        </span></li>`;
    }).join('');
    const slots = Array.from({ length: entries.length >= MAX ? 0 : Math.max(1, MIN_SLOTS - entries.length) }, () => `<li class="race-row slot">
        <span class="avatar slot-av">${icon('plus', 'sm')}</span><span class="who"><b>${esc(t('openSlot'))}</b></span>
        <span class="votes"><button class="btn sm" data-nom>${icon('user-plus', 'sm')}${esc(t('join'))}</button></span></li>`).join('');
    el.innerHTML = `<div class="card-h race-h"><h2>${esc(title || SEAT[seat])}</h2>${live ? `<span class="livetag"><i></i>${fmt(live.total)} ${esc(t('votes'))}</span>` : ''}</div>
      <ul class="race">${people}${slots}</ul>
      ${mine ? `<p class="race-note">${icon('check', 'sm')} ${esc(t('youVoted'))}. ${esc(t('newRound'))}</p>` : ''}`;
    $$('[data-v]', el).forEach(b => b.onclick = async () => {
      $$('[data-v]', el).forEach(x => x.disabled = true);
      try {
        await rpc('kiti_cast_vote', { p_round: round.id, p_aspirant: b.dataset.id, p_choice: b.dataset.v, p_county: seat === 'president' ? county : null });
        toast(`${b.dataset.v === 'in' ? t('voteIn') : t('voteOut')}: ${b.dataset.n} ✓`);
      } catch (e) { toast(e.message); }
      uncache(`contest:${seat}:${area}`); uncache(`mine:${round.id}`); draw();
    });
    $$('[data-nom]', el).forEach(b => b.onclick = () => openNominate({ seat, area }));
  };
  await draw();
  return draw;
}
