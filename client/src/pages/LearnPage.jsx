import { useEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck, ExternalLink, ChevronDown, Search, AlertTriangle, CheckCircle2, HelpCircle, PlayCircle } from 'lucide-react';
import { useStore } from '../store';
import { allFindings } from '../analyze';
import { CONDS } from '../knowledge';
import { askAI, aiCheckClaim } from '../ai';
import { Card, Pill, Skeleton, Empty } from '../components/ui';

/* ---------- health news via Google News RSS (free, no key) ---------- */
function parseRss(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  return [...doc.querySelectorAll('item')].slice(0, 10).map(it => ({
    title: it.querySelector('title')?.textContent || '',
    link: it.querySelector('link')?.textContent || '',
    date: it.querySelector('pubDate')?.textContent || '',
    source: it.querySelector('source')?.textContent || 'News',
  })).filter(x => x.title && x.link);
}
const NEWS_URL = q => 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:14d') + '&hl=en-US&gl=US&ceid=US:en';
const PROXIES = [
  u => u, // direct (works if CORS ever allowed)
  u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
  u => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
];
async function fetchNews(query) {
  let lastErr;
  for (const wrap of PROXIES) {
    try {
      const r = await fetch(wrap(NEWS_URL(query)));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const items = parseRss(await r.text());
      if (items.length) return items;
      lastErr = new Error('empty feed');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('news fetch failed');
}

/* ---------- myth vs fact knowledge base ---------- */
const MYTHS = [
  { claim: /crack.*egg|egg.*cholesterol|eggs.*heart/i, verdict: 'partly', topic: 'Heart health',
    truth: 'For most healthy people, dietary cholesterol in eggs has only a small effect on blood cholesterol — the bigger drivers are saturated fat, smoking and inactivity. If you have diabetes or established heart disease, follow your doctor\u2019s advice on egg intake.', src: 'https://www.heart.org/en/newsroom/press-releases/healthy-eating/eggs-and-cardiovascular-disease' },
  { claim: /detox|cleanse|juice fast/i, verdict: 'myth', topic: 'Detox',
    truth: 'Your liver and kidneys already detoxify your body 24/7. Juice cleanses and "detox" products have no proven benefit and can be dangerous (very low calorie, high sugar, unregulated supplements).', src: 'https://www.nhs.uk/live-well/eat-well/is-a-detox-diet-a-good-idea/' },
  { claim: /8.*glass.*water|must drink.*water.*day/i, verdict: 'partly', topic: 'Hydration',
    truth: 'There is no magic "8 glasses" rule — needs vary by size, climate and activity. Thirst is a reliable guide for most healthy people; pale-yellow urine is a good sign you\u2019re hydrated.', src: 'https://www.bmj.com/content/368/bmj.m1135' },
  { claim: /feed.*cold|cold.*feed|feed a fever/i, verdict: 'myth', topic: 'Colds & flu',
    truth: 'Colds are caused by viruses — food neither causes nor cures them. The old "feed a cold, starve a fever" advice has no scientific basis. Rest, fluids and paracetamol help symptoms.', src: 'https://www.nhs.uk/conditions/common-cold/' },
  { claim: /vaccin.*autism|mmr.*autism/i, verdict: 'myth', topic: 'Vaccines',
    truth: 'The 1998 study claiming an MMR-autism link was fraudulent, retracted, and its author struck off. Multiple studies of millions of children found no link. Vaccines are among the most studied interventions in medicine.', src: 'https://www.who.int/news-room/feature-stories/detail/vaccines-and-immunization-safety' },
  { claim: /sugar.*hyperactiv/i, verdict: 'myth', topic: 'Children',
    truth: 'Controlled studies show sugar does not cause hyperactivity in children. Parents who *expect* a sugar effect often report one — a well-documented placebo-by-proxy effect.', src: 'https://www.cochranelibrary.com/cdsr/doi/10.1002/14651858.CD009419' },
  { claim: /cracking.*knuckle|knuckle.*arthritis/i, verdict: 'partly', topic: 'Joints',
    truth: 'Habitual knuckle cracking doesn\u2019t cause arthritis — studies of decades-long crackers found no damage. It can, however, reduce grip strength and annoy the people around you.', src: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC2672627/' },
  { claim: /antibiotic.*cold|cold.*antibiotic/i, verdict: 'myth', topic: 'Antibiotics',
    truth: 'Colds are viral — antibiotics do nothing and fuel antibiotic resistance. Only take them when a clinician prescribes them for a bacterial infection, and always finish the course.', src: 'https://www.who.int/news-room/fact-sheets/detail/antimicrobial-resistance' },
  { claim: /natural.*safe|herbal.*no side effect/i, verdict: 'myth', topic: 'Supplements',
    truth: '"Natural" doesn\u2019t mean safe — herbal products can interact with medicines (St John\u2019s Wort + antidepressants, ginkgo + blood thinners) and many contain unlisted ingredients. Tell your doctor about everything you take.', src: 'https://www.nhs.uk/live-well/use-medicines-safely/' },
  { claim: /shave.*hair.*thicker|hair.*grow.*back.*thicker/i, verdict: 'myth', topic: 'Hair',
    truth: 'Shaving doesn\u2019t change hair thickness or growth rate — the blunt cut just feels coarser as it grows. Hair growth is governed by hormones and genetics.', src: 'https://www.aad.org/public/diseases/hair-loss' },
  { claim: /flu.*shot.*give.*flu|vaccine.*make.*sick/i, verdict: 'myth', topic: 'Vaccines',
    truth: 'Injected flu vaccines contain inactivated virus and cannot cause flu. A mild sore arm or low fever for a day is a normal immune response, not infection.', src: 'https://www.cdc.gov/flu/prevent/keyfacts.html' },
  { claim: /sweat.*detox|sauna.*toxins/i, verdict: 'myth', topic: 'Detox',
    truth: 'Sweat is mostly water and salt — trace amounts of other compounds, not a meaningful "toxin flush." Saunas are fine for relaxation but don\u2019t detoxify you.', src: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5941775/' },
  { claim: /carbon.*dioxide.*poison/i, verdict: 'partly', topic: 'First aid',
    truth: 'You cannot get CO2 poisoning from exhaling — your body regulates blood CO2 tightly. The real danger is *inhaling* CO2 buildup in enclosed spaces, or confusing CO2 with carbon monoxide (CO), which IS deadly.', src: 'https://www.nhs.uk/conditions/carbon-monoxide-poisoning/' },
  { claim: /phone.*brain.*tumou?r|mobile.*cancer.*brain/i, verdict: 'partly', topic: 'Technology',
    truth: 'Decades of research show no consistent link between mobile-phone use and brain tumours; the radiation is non-ionizing (unlike X-rays). IARC classifies it "possibly carcinogenic" out of caution — the evidence is weak and confounded. Using speakerphone or wired earphones reduces exposure anyway.', src: 'https://www.who.int/news-room/questions-and-answers/item/radiation-electromagnetic-fields' },
  { claim: /swallowed.*gum.*7.*year|gum.*stomach.*years/i, verdict: 'myth', topic: 'Digestion',
    truth: 'Swallowed gum passes through your gut like anything else (it\u2019s not digestible, but it moves on). It only becomes a problem in large amounts or combined with other indigestibles — and never in small children.', src: 'https://www.mayoclinic.org/diseases-conditions/intussusception/expert-answers/chewing-gum/faq-20057821' },
  { claim: /you.*use.*10.*brain|we.*only.*10.*percent/i, verdict: 'myth', topic: 'Neuroscience',
    truth: 'Brain imaging shows virtually all brain regions are active across a day — the "10%" claim is a myth with no scientific origin. Unused-looking areas in a single scan are just doing less *at that moment*.', src: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4301633/' },
  { claim: /microwave.*cancer|microwave.*nutrient/i, verdict: 'myth', topic: 'Cooking',
    truth: 'Microwave radiation is non-ionizing and can\u2019t make food radioactive or carcinogenic — the same physics as your phone. Nutrient loss is comparable to other cooking methods; shorter cook times can actually preserve more.', src: 'https://www.cancer.gov/about-cancer/causes-prevention/risk/diet/microwaved-foods' },
  { claim: /stomach.*ulcer.*stress.*only|ulcer.*just.*stress/i, verdict: 'myth', topic: 'Ulcers',
    truth: 'Most ulcers are caused by H. pylori bacteria or NSAID painkillers — not stress or spicy food. Eradicating H. pylori cures most ulcers; stress management helps recovery but isn\u2019t the root cause.', src: 'https://www.nhs.uk/conditions/stomach-ulcer/' },
  { claim: /genetically.*modified.*food.*harm/i, verdict: 'partly', topic: 'Food',
    truth: 'The overwhelming scientific consensus (WHO, NAS, dozens of national academies) is that GM foods currently on the market are as safe as conventional foods. Risks, when studied, are case-specific — not inherent to the technology.', src: 'https://www.who.int/news-room/questions-and-answers/item/food-derived-from-genetically-modified-organisms' },
  { claim: /energy.*drink.*hydrating|energy drink.*rehydrat/i, verdict: 'myth', topic: 'Hydration',
    truth: 'Energy drinks are high in caffeine and sugar — they dehydrate you net (caffeine is a mild diuretic) and can cause heart-rhythm problems, especially mixed with alcohol or during exercise.', src: 'https://www.cdc.gov/healthy-weight-growth/be-active/energy-drinks.html' },
  { claim: /pain.*means.*damage|hurt.*injury.*always/i, verdict: 'partly', topic: 'Pain',
    truth: 'Pain is an output of your nervous system, not a direct measure of tissue damage — you can have pain with no injury (phantom limb) and serious injury with little pain (some fractures). It\u2019s a signal to investigate, not a verdict.', src: 'https://www.ninds.nih.gov/health-information/disorders/chronic-pain' },
  { claim: /multivitamin.*prevent.*disease|vitamins.*prevent.*cancer/i, verdict: 'myth', topic: 'Supplements',
    truth: 'Large trials (including the Physicians\u2019 Health Study and COSMOS) found multivitamins don\u2019t prevent heart disease, cancer or early death in well-nourished adults. They\u2019re useful only for documented deficiencies or specific needs (pregnancy folate, B12 in deficiency).', src: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/vitamin-supplementation-to-prevent-cardiovascular-disease-and-cancer-preventive-medication' },
  { claim: /organic.*more.*nutritious|organic.*healthier/i, verdict: 'partly', topic: 'Food',
    truth: 'Organic farming reduces pesticide residues and may benefit the environment, but studies show minimal nutritional differences vs conventional produce. "Organic" is a farming method label, not a health guarantee — washing matters more.', src: 'https://www.nhs.uk/live-well/eat-well/why-are-organic-foods-different-from-non-organic-foods/' },
  { claim: /you.*catch.*cold.*weather|cold weather.*get.*sick/i, verdict: 'partly', topic: 'Colds',
    truth: 'Cold weather doesn\u2019t *cause* colds — viruses do. But cold, dry air helps viruses survive and spread, and people cluster indoors in winter, so yes, you\u2019re more likely to catch one. Dress warmly for comfort, not immunity.', src: 'https://www.nhs.uk/conditions/common-cold/' },
];

const VERDICT_META = {
  myth: { label: 'MYTH', cls: 'bad', icon: AlertTriangle },
  partly: { label: 'PARTLY TRUE', cls: 'warn', icon: HelpCircle },
  true: { label: 'TRUE', cls: 'ok', icon: CheckCircle2 },
};

function mythCheck(text) {
  const hit = MYTHS.find(m => m.claim.test(text.toLowerCase()));
  return hit || 'NO_MATCH';
}

function timeAgo(d) {
  const t = new Date(d);
  if (isNaN(t)) return '';
  const h = (Date.now() - t.getTime()) / 36e5;
  if (h < 24) return Math.max(1, Math.round(h)) + 'h ago';
  return Math.round(h / 24) + 'd ago';
}

export default function LearnPage() {
  const S = useStore();
  const [wiki, setWiki] = useState({});
  const [openWiki, setOpenWiki] = useState(null);
  const [claim, setClaim] = useState('');
  const [checked, setChecked] = useState(null);
  const [vids, setVids] = useState({}); // query -> true when iframe loaded
  const [checking, setChecking] = useState(false);
  const [aiQ, setAiQ] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiAns, setAiAns] = useState(null);

  const found = allFindings(S.docs || []);
  const conds = [...found.conds, ...(S.conds || []).filter(n => !found.conds.some(c => c.n.toLowerCase() === n.toLowerCase())).map(n => ({ n }))];
  const condNames = conds.map(c => c.n).slice(0, 4);
  // personalised queries first, then a rotating pool of general health topics —
  // fetched lazily in batches so the feed behaves like an infinite scroll
  const allQueries = useMemo(() => {
    const extra = ['health news', 'diabetes', 'heart disease', 'mental health', 'cancer screening', 'vaccines', 'nutrition', 'sleep health', 'hypertension', 'medical research', 'public health', 'covid-19', 'WHO health', 'healthy ageing'];
    return [...new Set([...condNames, ...extra])];
  }, [condNames.join(',')]);
  const fetchedRef = useRef(new Set());
  const loadingRef = useRef(false);

  const [newsItems, setNewsItems] = useState([]);
  const [feedState, setFeedState] = useState('loading'); // loading | more | done | error
  const sentinelRef = useRef(null);

  async function loadBatch() {
    if (loadingRef.current) return;
    const next = allQueries.filter(q => !fetchedRef.current.has(q)).slice(0, 4);
    if (!next.length) { setFeedState('done'); return; }
    loadingRef.current = true;
    next.forEach(q => fetchedRef.current.add(q));
    const results = await Promise.all(next.map(q => fetchNews(q).then(items => ({ q, items })).catch(() => ({ q, items: [] }))));
    loadingRef.current = false;
    setNewsItems(prev => {
      const seen = new Set(prev.map(x => x.title.toLowerCase().slice(0, 60)));
      const fresh = [];
      results.forEach(r => r.items.forEach(it => {
        const key = it.title.toLowerCase().slice(0, 60);
        if (!seen.has(key)) { seen.add(key); fresh.push({ ...it, for: r.q }); }
      }));
      const merged = [...prev, ...fresh].sort((a, b) => new Date(b.date) - new Date(a.date));
      return merged;
    });
    const remaining = allQueries.some(q => !fetchedRef.current.has(q));
    setFeedState(remaining ? 'more' : 'done');
  }

  // initial load + reset when conditions change
  useEffect(() => {
    fetchedRef.current = new Set();
    setNewsItems([]); setFeedState('loading');
    loadBatch();
  }, [allQueries.join('|')]);

  // infinite scroll sentinel
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && feedState === 'more') loadBatch();
    }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [feedState, allQueries.join('|'), newsItems.length]);

  async function toggleWiki(name) {
    if (openWiki === name) { setOpenWiki(null); return; }
    setOpenWiki(name);
    if (wiki[name]) return;
    const c = CONDS.find(([re]) => re.test(name));
    const title = c ? c[1].wiki : name;
    try {
      const r = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title));
      const j = await r.json();
      setWiki(w => ({ ...w, [name]: j.extract || 'No summary available.' }));
    } catch (e) { setWiki(w => ({ ...w, [name]: 'Could not load summary.' })); }
  }

  async function checkText(text) {
    const local = mythCheck(text);
    if (local !== 'NO_MATCH') { setChecked(local); return; }
    setChecking(true); setChecked(null);
    const ai = await aiCheckClaim(text);
    setChecking(false);
    if (ai) setChecked({ ...ai, ai: true });
    else setChecked('NO_MATCH');
  }

  async function doCheck(e) {
    e?.preventDefault();
    await checkText(claim);
  }

  async function doAsk(e) {
    e.preventDefault();
    if (!aiQ.trim() || aiBusy) return;
    setAiBusy(true); setAiAns(null);
    const ans = await askAI(aiQ.trim(), { maxTokens: 450 });
    setAiBusy(false);
    setAiAns(ans || 'The assistant is unavailable right now — try again in a moment.');
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Learn</h1>
        <p className="page-sub">Health news matched to your conditions, plain-language explainers, and a myth-vs-fact checker. Always verify with a qualified professional.</p>
      </div>

      {/* myth checker */}
      <Card title="Myth vs fact" sub="spot fake health advice — 24 common myths checked against reliable sources">
        <form className="row-gap" onSubmit={doCheck}>
          <input className="inp" style={{ flex: 1 }} placeholder="Type a health claim or myth…" value={claim} onChange={e => setClaim(e.target.value)} />
          <button className="btn primary" type="submit" disabled={!claim.trim() || checking}>{checking ? 'Checking…' : <><Search size={15} /> Check</>}</button>
        </form>
        {!claim && (
          <div className="chips" style={{ marginTop: 12 }}>
            {['vaccines cause autism', 'cracking knuckles causes arthritis', 'you must drink 8 glasses of water', 'microwaves cause cancer', 'organic food is more nutritious', 'swallowed gum stays in your stomach for 7 years'].map(ex => (
              <button key={ex} className="pill info" style={{ cursor: 'pointer' }} onClick={() => { setClaim(ex); checkText(ex); }}>{ex}</button>
            ))}
          </div>
        )}
        {checking && <p className="muted" style={{ marginTop: 10, fontSize: '.82rem' }}>Asking the AI checker…</p>}
        {claim && !checked && !checking && <p className="muted" style={{ marginTop: 10, fontSize: '.82rem' }}>Press Check (or Enter) to verify that claim — local database first, AI for anything else.</p>}
        {checked === 'NO_MATCH' && <p className="muted" style={{ marginTop: 10 }}>No matching entry — this claim isn't in the knowledge base. Verify it at <a href="https://www.who.int/" target="_blank" rel="noreferrer">WHO</a>, <a href="https://www.nhs.uk/" target="_blank" rel="noreferrer">NHS</a> or <a href="https://www.cdc.gov/" target="_blank" rel="noreferrer">CDC</a> before trusting it.</p>}
        {checked && checked !== 'NO_MATCH' && (() => {
          const m = VERDICT_META[checked.verdict];
          const MIcon = m.icon;
          return (
            <div className={'sev-' + m.cls + ' box-sm'} style={{ marginTop: 12 }}>
              <b><MIcon size={14} style={{ verticalAlign: -2 }} /> {m.label} — {checked.topic}{checked.ai ? ' · AI answer' : ''}</b>
              <p style={{ margin: '6px 0 0' }}>{checked.truth}</p>
              {checked.src && (checked.ai
                ? <span className="muted" style={{ fontSize: '.8rem' }}>Source: {checked.src}</span>
                : <a href={checked.src} target="_blank" rel="noreferrer" style={{ fontSize: '.8rem' }}>Verify at source ↗</a>)}
            </div>
          );
        })()}
      </Card>

      {/* AI health assistant */}
      <Card title="Ask the health assistant" sub="any health question — AI answers in plain words, instant">
        <form className="row-gap" onSubmit={doAsk}>
          <input className="inp" style={{ flex: 1 }} placeholder="e.g. Is it safe to take ibuprofen with my blood pressure tablets?" value={aiQ} onChange={e => setAiQ(e.target.value)} />
          <button className="btn primary" type="submit" disabled={!aiQ.trim() || aiBusy}>{aiBusy ? 'Thinking…' : 'Ask'}</button>
        </form>
        {aiAns && (
          <div className="sev-info box-sm" style={{ marginTop: 12 }}>
            <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{aiAns}</p>
          </div>
        )}
        <p className="muted" style={{ fontSize: '.76rem', marginTop: 10 }}><ShieldCheck size={12} style={{ verticalAlign: -1 }} /> Powered by a free AI service — answers are general information, not medical advice. For anything serious, see a doctor or pharmacist.</p>
      </Card>

      {/* explainers */}
      {conds.length > 0 && (
        <Card title="Your conditions, explained" sub="tap to expand a plain-language summary">
          <div className="chips">
            {conds.map((c, i) => (
              <button key={i} className={'pill ' + (openWiki === c.n ? 'ok' : 'info')} style={{ cursor: 'pointer' }} onClick={() => toggleWiki(c.n)}>
                {c.n} <ChevronDown size={12} />
              </button>
            ))}
          </div>
          {openWiki && (
            <div className="sev-info box-sm" style={{ marginTop: 10 }}>
              <b>{openWiki}</b>
              <p style={{ margin: '6px 0 0' }}>{wiki[openWiki] || 'Loading…'}</p>
              <a href={'https://en.wikipedia.org/wiki/' + encodeURIComponent(openWiki)} target="_blank" rel="noreferrer" style={{ fontSize: '.78rem' }}>Read full article ↗</a>
            </div>
          )}
        </Card>
      )}

      {/* video explainers — YouTube embeds, click to load */}
      <Card title="Video explainers" sub="tap a video to load it — matched to your conditions">
        <div className="vid-grid">
          {[...condNames.slice(0, 3), 'everyday health tips'].map(q => (
            <div key={q} className="vid-card">
              <div className="vid-frame">
                {vids[q] ? (
                  <iframe src={'https://www.youtube-nocookie.com/embed?listType=search&list=' + encodeURIComponent(q + ' explained') + '&rel=0'} title={q} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" />
                ) : (
                  <button className="vid-facade" onClick={() => setVids(v => ({ ...v, [q]: true }))}>
                    <PlayCircle size={34} />
                    <b>{q}</b>
                    <span className="muted" style={{ fontSize: '.74rem' }}>Tap to load video</span>
                  </button>
                )}
              </div>
              <a className="vid-open" href={'https://www.youtube.com/results?search_query=' + encodeURIComponent(q + ' health explained')} target="_blank" rel="noreferrer">More on YouTube ↗</a>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: '.76rem', marginTop: 10 }}><ShieldCheck size={12} style={{ verticalAlign: -1 }} /> Videos come from YouTube search — check the channel's credibility before following medical advice in any video.</p>
      </Card>

      {/* MaHaHealthHub — infinite-scroll health news */}
      <Card title="MaHaHealthHub" sub={condNames.length ? 'personalised for: ' + condNames.join(', ') + ' — scroll for more' : 'general health news — add conditions in Menu for a personalised feed. Scroll, it keeps loading.'}>
        {feedState === 'loading' && newsItems.length === 0 && <Skeleton lines={4} />}
        {feedState === 'error' && newsItems.length === 0 && <Empty text="News feed unavailable right now — check your connection and retry." />}
        {newsItems.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {newsItems.map((it, i) => (
              <a key={i} href={it.link} target="_blank" rel="noreferrer" className="news-item">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: '.9rem', display: 'block' }}>{it.title}</b>
                  <span className="muted" style={{ fontSize: '.76rem' }}>{it.source} · {timeAgo(it.date)}{it.for !== 'health news' ? ' · for ' + it.for : ''}</span>
                </div>
                <ExternalLink size={15} style={{ flexShrink: 0, marginTop: 3 }} />
              </a>
            ))}
            <div ref={sentinelRef} style={{ height: 1 }} />
            {feedState === 'more' && <p className="muted" style={{ textAlign: 'center', fontSize: '.8rem' }}>Loading more stories…</p>}
            {feedState === 'done' && newsItems.length > 0 && <p className="muted" style={{ textAlign: 'center', fontSize: '.78rem' }}>You're all caught up — {newsItems.length} stories loaded.</p>}
          </div>
        )}
        {feedState !== 'loading' && newsItems.length === 0 && <div ref={sentinelRef} style={{ height: 1 }} />}
        {feedState === 'more' && newsItems.length === 0 && <p className="muted" style={{ textAlign: 'center', fontSize: '.8rem' }}>Loading more stories…</p>}
        {feedState !== 'loading' && newsItems.length === 0 && <Empty text="No recent news found — pull down topics by adding conditions in Menu." />}
        <p className="muted" style={{ fontSize: '.76rem', marginTop: 12 }}><ShieldCheck size={12} style={{ verticalAlign: -1 }} /> MaHaHealthHub pulls live from Google News RSS — personalised to your conditions first, then general health topics as you scroll. Headlines link to the original publisher — always check the source before acting on health news.</p>
      </Card>
    </div>
  );
}
