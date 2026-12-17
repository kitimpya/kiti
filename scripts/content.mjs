// Content pages. Legal pages are DRAFTS for review by a Kenyan advocate before launch.
const UPDATED = '17 December 2026';
export const pages = [
  {
    path: '/about/', title: 'About KITI.CO.KE', label: 'about', priority: 0.5,
    description: 'KITI.CO.KE is an independent, unofficial Kenyan political information and public participation platform.',
    html: `<p><b>Kiti ni ya nani? Every seat matters.</b> KITI.CO.KE helps people in Kenya explore leaders and aspirants by county, constituency and ward, compare profiles and take part in clearly labelled, unofficial participation rounds.</p>
<h2>What KITI is not</h2>
<ul><li>KITI is not affiliated with the Independent Electoral and Boundaries Commission (IEBC), any political party, candidate or government body.</li>
<li>KITI does not run elections. Its rounds are self-selected online activities. They are not scientific opinion polls and they are not election results.</li>
<li>Being "voted out" of a KITI round has no effect on anyone's eligibility or standing in a real election.</li></ul>
<h2>Principles</h2>
<ul><li><b>Free.</b> No subscriptions, paid votes, paid registration, paid verification or paid rankings.</li>
<li><b>Neutral.</b> The same information standard applies to every party and person.</li>
<li><b>Sourced and dated.</b> Every public record shows where it came from and when.</li>
<li><b>Private ballots.</b> Individual choices are never published or sold, and political views are never used for advertising.</li></ul>
<h2>Data sources</h2>
<ul><li>Leaders: KITI leaders source file dated 16 December 2026, cross-referenced with the National Assembly members list as at 22 May 2023. Records are being verified against official sources.</li>
<li>Parties: Office of the Registrar of Political Parties (ORPP) registers.</li>
<li>Registered voters: IEBC, registered voters per county assembly ward, 2022 general election.</li>
<li>Official MP portraits: Parliament of Kenya (parliament.go.ke).</li></ul>
<h2 id="credits">Credits</h2>
<ul><li>Ward boundaries: American Red Cross, "Administrative Wards in Kenya 1450", licensed CC BY 4.0.</li>
<li>County, constituency and ward names and codes: Independent Electoral and Boundaries Commission (IEBC), Kenya.</li>
<li>Party register and symbols: Office of the Registrar of Political Parties.</li>
<li>Icons: Lucide (ISC licence). Typeface: Bricolage Grotesque (SIL Open Font License).</li></ul>`
  },
  {
    path: '/methodology/', title: 'Voting methodology', label: 'how it works', priority: 0.6,
    description: 'How unofficial rounds on KITI.CO.KE work: eligibility, one ballot per round, hidden totals, elimination rules, ties and publication.',
    html: `<p>This page sets out the rules that the server applies. Administrators cannot change individual ballots or published results.</p>
<h2>Who can take part</h2>
<p>Anyone in Kenya can vote. There is no sign-up and no email. Votes are accepted only from internet connections located in Kenya, and each connection gets one vote per race per round. People sharing one connection (a household, office or some mobile networks) may find that only one of them can vote in a race each round. A vote does not prove citizenship, age or voter registration, so results reflect people who chose to take part, not the electorate.</p>
<h2>Contests and rounds</h2>
<ul><li>Each contest is one seat in one electoral area for one season: President (Kenya), Governor, Senator or Woman Representative (a county), Member of Parliament (a constituency) or MCA (a ward).</li>
<li>Each contest has up to <b>12 aspirants</b>. Aspirants are either approved by moderators after registering, or listed by KITI after a public nomination. Current officeholders (President, Governors, Senators, Woman Representatives and MPs) are included in their own seat's contest, marked <b>incumbent</b>, so the public can vote them in or out. Being listed on KITI, as an incumbent or otherwise, does not mean the person is running in 2027 or is a registered IEBC candidate. Existing officeholders are shown for information and are not contestants unless they are listed as aspirants.</li>
<li>Rounds run three times a day and close at 7:00 am, 1:00 pm and 8:00 pm EAT (administrators can change these times), results are published straight away, and the next round opens with the remaining aspirants. Administrators can change the reveal time or pause publication, and every change is logged.</li>
<li>An aspirant added during an open round joins that round. A round with only one aspirant never eliminates anyone.</li></ul>
<h2>Ballots</h2>
<ul><li>One vote per connection, per race, per round: either <b>Vote in</b> (support) or <b>Vote out</b> for one aspirant. For President you may say which county you are voting from; this is optional and only used to colour the county map.</li>
<li>Votes are checked on the server: the round must be open, the aspirant must be in the round, the connection must be in Kenya and must not have voted in that race already. Duplicates are rejected.</li>
<li>A ballot cannot be changed after it is cast. Nobody, including administrators, can edit or delete ballots through the platform.</li>
<li>Results are shown live: each aspirant's share of all Vote in votes in the race, with Vote in and Vote out counts. The map shades each area in the party colour of the aspirant leading on Vote in. Live results are switched off while publication is paused, for example during the legal blackout before an election.</li></ul>
<h2>Counting rule</h2>
<ol><li>After the closing time, Vote in and Vote out ballots are counted for each aspirant.</li>
<li>If fewer ballots than the contest's published minimum were cast, nobody is eliminated.</li>
<li>Otherwise, the aspirant with the highest net Vote out (Vote out minus Vote in) is eliminated, if that number is above zero.</li>
<li>If two or more aspirants tie for the highest net Vote out, nobody is eliminated in that round.</li>
<li>Everyone not eliminated moves to the next round. The contest ends when one aspirant remains.</li></ol>
<h2>Publication</h2>
<p>Results are published per round with the total ballots and each aspirant's Vote in and Vote out counts. Once published they are locked. Publication can be paused during legally restricted periods, including the five days before an election and election day, when the Publication of Electoral Opinion Polls Act (Cap. 7B) prohibits publishing electoral opinion poll results.</p>
<h2>What results mean</h2>
<p>Results show what self-selected KITI participants did. They are not representative of Kenyan voters, they are not an opinion poll and they do not predict any election.</p>
<p class="small">Current status: public voting is switched off while security, privacy and legal checks are completed.</p>`
  },
  {
    path: '/privacy/', title: 'Privacy policy', label: 'legal · draft', draft: true, updated: UPDATED, priority: 0.3,
    description: 'How KITI.CO.KE collects, uses and protects personal data under the Kenya Data Protection Act.',
    html: `<p>This policy explains how KITI.CO.KE ("KITI", "we") processes personal data in line with the Data Protection Act (Cap. 411C, formerly No. 24 of 2019) and guidance from the Office of the Data Protection Commissioner (ODPC).</p>
<h2>What we collect</h2>
<ul><li><b>Browsing:</b> no account is needed. To count visits and people online, your browser sends a random browser identifier. We store only salted hashes; several tabs in one browser count as one person online. We do not store IP addresses or device fingerprints in our database for statistics.</li>
<li><b>Staff accounts:</b> email address and sign-in times for KITI staff who use the admin area. Visitors do not need an account.</li>
<li><b>Nominations:</b> the name of the person you nominate, the seat, any party, reason or contact for them you choose to give, and your name. We do not ask for your email or phone number.</li>
<li><b>Ballots:</b> which aspirant you voted in or out, in which round, and when. A ballot reveals a political opinion, which is sensitive personal data. We store it only to run the round, prevent duplicates and count results.</li>
<li><b>Voting:</b> no account is needed. To keep voting to Kenya and to one vote per connection, we read the country and network (IP) address your connection reports. We store only a salted one-way hash of the address, tied to that round, never the address itself. If you choose a county when voting for President, that county is stored with the vote.</li>
<li><b>Aspirant profiles:</b> the information aspirants choose to publish.</li>
<li><b>Reports and corrections:</b> your message and any contact details you choose to give.</li></ul>
<h2>How we use it</h2>
<ul><li>To run rounds, prevent abuse and publish aggregate results.</li>
<li>Individual ballots are never published, sold, shared with parties or candidates, or used for advertising or profiling.</li>
<li>Advertising, if shown, is contextual and nonpolitical. It never uses your political choices.</li></ul>
<h2>Lawful basis</h2>
<p>Consent, which you give when you accept the participation rules and can withdraw by deleting your account. Legitimate interests are used for basic security and statistics. <i>[Advocate to confirm the basis for processing sensitive data and the ODPC registration category.]</i></p>
<h2>Storage, security and retention</h2>
<p>Data is stored with Supabase (database hosting) and the website is served by Cloudflare. Database tables are private and reached only through permission-checked functions. Daily statistics hashes are deleted within two days. Ballots are kept for the season and for an audit period after it, then deleted or anonymised. <i>[Set exact retention periods.]</i> Cross-border transfers to these processors are covered by their data processing terms. <i>[Advocate to confirm transfer safeguards.]</i></p>
<h2>Your rights</h2>
<p>You can ask to access, correct or delete your personal data, object to processing, or withdraw consent, using the <a href="/contact/">contact form</a>. You can also complain to the ODPC at <a href="https://www.odpc.go.ke/">odpc.go.ke</a>.</p>
<h2>Children</h2><p>KITI is not intended for people under 18, and under-18s may not create accounts.</p>`
  },
  {
    path: '/terms/', title: 'Terms of use', label: 'legal · draft', draft: true, updated: UPDATED, priority: 0.3,
    description: 'Terms for using KITI.CO.KE, an unofficial civic participation platform.',
    html: `<h2>1. The service</h2><p>KITI.CO.KE is a free, independent and unofficial civic information and participation platform. It is not affiliated with the IEBC or any party, and it does not conduct elections or opinion polls.</p>
<h2>2. Accounts</h2><p>You must be 18 or older. One person, one account. Using several accounts, automation, bots or bought accounts to influence rounds is prohibited and leads to removal of the accounts and their ballots before results are published.</p>
<h2>3. Aspirant profiles</h2><p>Only the person named, or someone authorised by them, may create an aspirant profile. Information must be true. Registration and verification are free. KITI may refuse or remove profiles that break these terms or the <a href="/guidelines/">community guidelines</a>.</p>
<h2>4. Results</h2><p>Results describe self-selected participants only and must not be presented as an opinion poll, survey or election result. If you share them, include this disclaimer and the date.</p>
<h2>5. Content and corrections</h2><p>Public records are based on dated sources and may contain errors. Use the correction form to report them. KITI does not endorse any person or party.</p>
<h2>6. Acceptable use</h2><p>Do not harass, defame, impersonate, incite violence or hatred, spread electoral disinformation, scrape the service at abusive rates or try to break its security.</p>
<h2>7. Liability</h2><p>The service is provided as is. <i>[Advocate to complete limitation of liability, governing law (Kenya) and dispute resolution.]</i></p>
<h2>8. Changes</h2><p>We will post changes on this page with a new date.</p>`
  },
  {
    path: '/cookies/', title: 'Cookies and local storage', label: 'legal · draft', draft: true, updated: UPDATED, priority: 0.2,
    description: 'KITI.CO.KE uses no tracking cookies. This page lists the browser storage the site uses.',
    html: `<p>KITI does not use advertising or cross-site tracking cookies.</p>
<ul><li><b>kiti-theme, kiti-lang</b> (local storage): your light or dark mode and language choice.</li>
<li><b>kiti-visitor</b> (local storage) and <b>kiti-session</b> (session storage): random identifiers used to count visits and people online. Only salted hashes reach our server.</li>
<li><b>sb-…-auth-token</b> (local storage): keeps you signed in if you create an account. It is cleared when you sign out.</li></ul>
<p>If advertising is added later (for example Google AdSense), this page and the consent controls will be updated before any advertising cookies are set.</p>`
  },
  {
    path: '/guidelines/', title: 'Community guidelines', label: 'rules', priority: 0.3,
    description: 'Rules for aspirants and participants on KITI.CO.KE.',
    html: `<ul><li>Be truthful. Do not impersonate anyone or invent credentials.</li>
<li>No hate speech, ethnic incitement, threats or harassment, whether in manifestos, biographies or reports.</li>
<li>No defamatory claims about other people. Criticise policies, not private lives.</li>
<li>No vote buying, coordinated fake accounts or bots. One person, one account.</li>
<li>No electoral disinformation, such as false dates, places or procedures for real elections.</li>
<li>Respect privacy. Do not post anyone's ID number, phone number or home address.</li></ul>
<p>Moderators may edit formatting, refuse, hide or remove content that breaks these rules. Every moderation action is logged. You can appeal through the <a href="/contact/">contact form</a>.</p>`
  },
  {
    path: '/corrections/', title: 'Corrections and reporting', label: 'accuracy', priority: 0.3,
    description: 'How to report errors or request corrections on KITI.CO.KE.',
    html: `<p>Every profile and area page has a <b>Report or correct</b> button. Tell us what is wrong and, if possible, link to an official source such as parliament.go.ke, orpp.or.ke, iebc.or.ke or the Kenya Gazette.</p>
<ol><li>We acknowledge reports in the moderation queue.</li><li>An editor checks the claim against official sources.</li><li>Corrections are made with an updated source date. Records that conflict with another source are marked <i>under review</i> until resolved.</li></ol>
<p>Removal requests from the person named are prioritised. Officeholders' public roles remain listed, but personal information that is not about their public role can be removed.</p>
<p><button class="btn lime" type="button" data-report="/corrections/" data-report-type="site">Send a correction</button></p>`
  },
  {
    path: '/contact/', title: 'Contact', label: 'contact', priority: 0.3,
    description: 'Contact KITI.CO.KE about corrections, privacy requests, sponsorships or anything else.',
    html: `<p>Use this form for corrections, privacy requests (access, correction, deletion), sponsorship enquiries or other messages. Include contact details if you want a reply.</p>
<p><button class="btn lime" type="button" data-report="/contact/" data-report-type="site" data-report-title="General enquiry">Send a message</button></p>
<p class="small">KITI is independent and is not the IEBC. For official voter registration or election matters, contact the <a href="https://www.iebc.or.ke/">IEBC</a>.</p>`
  },
  {
    path: '/results/', title: 'Published results', label: 'results', priority: 0.5, script: '/assets/results.js',
    description: 'Published results of unofficial KITI.CO.KE rounds. Not election results and not opinion polls.',
    html: `<p>Results appear here once a round has been closed and published. They describe self-selected KITI participants only. They are not election results or opinion polls.</p><div id="resultsRoot"><p class="dim">Loading…</p></div>`
  },
  {
    path: '/account/', title: 'Your account', label: 'account', noindex: true, script: '/assets/account.js',
    description: 'Manage your KITI.CO.KE account.',
    html: `<div id="accountRoot"><p class="dim">Loading…</p></div>`
  },
  {
    path: '/admin/', title: 'Administration', label: 'staff only', noindex: true, script: '/assets/admin.js',
    description: 'KITI.CO.KE administration.',
    html: `<div id="adminRoot"><p class="dim">Loading…</p></div>`
  }
];
