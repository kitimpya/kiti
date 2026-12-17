// English and Kiswahili interface strings. Kiswahili draft: please have a native editor review.
const DICT = {
  en: {
    online: 'online', visits: 'visits', today: 'today', join: 'Nominate aspirant', support: 'Support us',
    theme: 'Switch light or dark mode', lang: 'Kiswahili', langCode: 'SW',
    heroSub: 'Every seat matters.', facts: '47 counties. 6 elective positions. Your voice.',
    disclaimer: 'KITI.CO.KE is independent and unofficial. It is not affiliated with the IEBC, does not run elections, and its rounds are not opinion polls or election results.',
    seat: 'seat', president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Rep',
    mp: 'MP', mca: 'MCA', president_l: 'President', governor_l: 'Governor', senator_l: 'Senator',
    woman_rep_l: 'Woman Representative', mp_l: 'Member of Parliament', mca_l: 'Member of County Assembly',
    kenya: 'Kenya', search: 'Find a county, constituency or ward', zoomIn: 'Zoom in', zoomOut: 'Zoom out', reset: 'Reset map',
    nationalContest: 'national contest', countyContest: 'county contest', constituencyContest: 'constituency contest', wardContest: 'ward contest',
    pickCounty: 'Pick a county on the map', pickConstituency: 'Pick a constituency on the map', pickWard: 'Pick a ward on the map',
    round: 'round', status: 'status', inRace: 'in the race', nextReveal: 'next daily reveal', closesIn: 'round closes in',
    noRound: 'No unofficial round is open here yet', noRoundBody: 'When verified aspirants join this contest, they will appear here with Vote in and Vote out buttons.',
    officeholder: 'Current officeholder', officeholderNote: 'Officeholder · not a contestant', noOfficeholder: 'No officeholder record for this seat yet.',
    voteIn: 'Vote in', voteOut: 'Vote out', votingOff: 'Public voting is switched off until security, privacy and legal checks are complete.',
    contestants: 'Aspirants', underReview: 'under review', verified: 'verified', selfRegistered: 'self-registered', ownerListed: 'listed by KITI', incumbent: 'incumbent', tabVote: 'Vote', justNow: 'just now', from: 'from', acrossKenya: 'Across Kenya', liveVotedIn: 'Live: voted in', liveVotedOut: 'Live: voted out', liveVotes: 'Live votes', tabResults: 'Results', tabNominate: 'Nominate', tabLeaders: 'Leaders', tabMore: 'Menu', openSlot: 'Open slot', openSlotBody: 'Know someone who should be in this race? Nominate them.', voteHow: 'From Kenya, each connection can vote in one candidate and vote out as many others as you like per race each round. One vote per candidate. No sign-up needed.', leading: 'leading', liveResults: 'live', votes: 'votes', youVoted: 'You voted', newRound: 'A new round opens at the next reveal (7 AM, 1 PM or 8 PM).', whichCounty: 'Which county are you voting from?', preferNot: 'Prefer not to say', leadingIn: 'Leading', noVotesYet: 'No votes yet. Be the first.',
    votedIn: 'voted in', votedOut: 'voted out', noPublished: 'No published results for this contest yet.', noElim: 'Nobody has been voted out of this contest.',
    history: 'Round history', noHistory: 'No rounds have been published for this contest.',
    how: 'How it works', share: 'Share', report: 'Report or correct', profile: 'Profile',
    signIn: 'Sign in', signOut: 'Sign out', account: 'Account', close: 'Close', cancel: 'Cancel', send: 'Send',
    loading: 'Loading…', mapError: 'Map could not load. Check your connection and retry.', retry: 'Retry',
    statsDef: 'Online = open tabs active in the last 90 seconds. Visits = browsing sessions. Counted on our server without cookies for tracking or political data.',
    seatsLabel: 'Choose an elective seat', published: 'published', eliminatedIn: 'out in round', supportTotal: 'support'
  },
  sw: {
    online: 'mtandaoni', visits: 'ziara', today: 'leo', join: 'Pendekeza mwaniaji', support: 'Tuunge mkono',
    theme: 'Badilisha mwanga au giza', lang: 'English', langCode: 'EN',
    heroSub: 'Kila kiti ni muhimu.', facts: 'Kaunti 47. Nyadhifa 6 za kuchaguliwa. Sauti yako.',
    disclaimer: 'KITI.CO.KE ni huru na si rasmi. Haihusiani na IEBC, haiendeshi uchaguzi, na raundi zake si kura za maoni wala matokeo ya uchaguzi.',
    seat: 'kiti', president: 'Rais', governor: 'Gavana', senator: 'Seneta', woman_rep: 'Mwakilishi wa Wanawake',
    mp: 'Mbunge', mca: 'MCA', president_l: 'Rais', governor_l: 'Gavana', senator_l: 'Seneta',
    woman_rep_l: 'Mwakilishi wa Wanawake', mp_l: 'Mbunge', mca_l: 'Mjumbe wa Bunge la Kaunti',
    kenya: 'Kenya', search: 'Tafuta kaunti, eneo bunge au wadi', zoomIn: 'Kuza', zoomOut: 'Punguza', reset: 'Rudisha ramani',
    nationalContest: 'shindano la kitaifa', countyContest: 'shindano la kaunti', constituencyContest: 'shindano la eneo bunge', wardContest: 'shindano la wadi',
    pickCounty: 'Chagua kaunti kwenye ramani', pickConstituency: 'Chagua eneo bunge kwenye ramani', pickWard: 'Chagua wadi kwenye ramani',
    round: 'raundi', status: 'hali', inRace: 'wanaowania', nextReveal: 'ufunuo ujao wa kila siku', closesIn: 'raundi inafungwa baada ya',
    noRound: 'Hakuna raundi isiyo rasmi iliyofunguliwa hapa bado', noRoundBody: 'Wawaniaji waliothibitishwa wakijiunga, wataonekana hapa na vitufe vya Mpigie na Mtoe.',
    officeholder: 'Anayeshikilia wadhifa sasa', officeholderNote: 'Mshikilizi wa wadhifa · si mshindani', noOfficeholder: 'Bado hakuna rekodi ya mshikilizi wa kiti hiki.',
    voteIn: 'Mpigie', voteOut: 'Mtoe', votingOff: 'Upigaji kura wa umma umezimwa hadi ukaguzi wa usalama, faragha na sheria ukamilike.',
    contestants: 'Wawaniaji', underReview: 'inakaguliwa', verified: 'amethibitishwa', selfRegistered: 'amejisajili', ownerListed: 'ameorodheshwa na KITI', incumbent: 'aliye madarakani', tabVote: 'Piga kura', justNow: 'sasa hivi', from: 'kutoka', acrossKenya: 'Kote Kenya', liveVotedIn: 'Moja kwa moja: wamewekwa', liveVotedOut: 'Moja kwa moja: wametolewa', liveVotes: 'Kura moja kwa moja', tabResults: 'Matokeo', tabNominate: 'Pendekeza', tabLeaders: 'Viongozi', tabMore: 'Menyu', openSlot: 'Nafasi wazi', openSlotBody: 'Unamjua mtu anayefaa kuwania? Mpendekeze.', voteHow: 'Ukiwa Kenya, kwa kila raundi ya kila kinyang’anyiro, unaweza kumweka mgombea mmoja na kuwatoa wengine wengi upendavyo. Kura moja kwa kila mgombea kwa kila muunganisho wa intaneti.', leading: 'anaongoza', liveResults: 'moja kwa moja', votes: 'kura', youVoted: 'Umepiga kura', newRound: 'Raundi mpya inafunguliwa baada ya saa 2 usiku.', whichCounty: 'Unapiga kura ukiwa kaunti gani?', preferNot: 'Sipendi kusema', leadingIn: 'Wanaoongoza', noVotesYet: 'Hakuna kura bado. Kuwa wa kwanza.',
    votedIn: 'walioungwa mkono', votedOut: 'walioondolewa', noPublished: 'Bado hakuna matokeo yaliyochapishwa kwa shindano hili.', noElim: 'Hakuna aliyeondolewa katika shindano hili.',
    history: 'Historia ya raundi', noHistory: 'Hakuna raundi iliyochapishwa kwa shindano hili.',
    how: 'Jinsi inavyofanya kazi', share: 'Shiriki', report: 'Ripoti au sahihisha', profile: 'Wasifu',
    signIn: 'Ingia', signOut: 'Toka', account: 'Akaunti', close: 'Funga', cancel: 'Ghairi', send: 'Tuma',
    loading: 'Inapakia…', mapError: 'Ramani haikupakia. Angalia mtandao na ujaribu tena.', retry: 'Jaribu tena',
    statsDef: 'Mtandaoni = vichupo vilivyo hai ndani ya sekunde 90. Ziara = vipindi vya kuvinjari. Huhesabiwa kwenye seva yetu bila vidakuzi vya ufuatiliaji wala data ya kisiasa.',
    seatsLabel: 'Chagua kiti cha uchaguzi', published: 'imechapishwa', eliminatedIn: 'aliondolewa raundi', supportTotal: 'uungwaji'
  }
};
let lang = 'en';
try { lang = localStorage.getItem('kiti-lang') === 'sw' ? 'sw' : 'en'; } catch {}
export const getLang = () => lang;
export function setLang(l) { lang = l === 'sw' ? 'sw' : 'en'; try { localStorage.setItem('kiti-lang', lang); } catch {} applyI18n(); }
export function t(key) { return (DICT[lang] && DICT[lang][key]) ?? DICT.en[key] ?? key; }
export function applyI18n(root = document) {
  document.documentElement.lang = lang === 'sw' ? 'sw' : 'en';
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-attr]').forEach(el => {
    for (const pair of el.dataset.i18nAttr.split(';')) { const [a, k] = pair.split(':'); if (a && k) el.setAttribute(a, t(k)); }
  });
}
