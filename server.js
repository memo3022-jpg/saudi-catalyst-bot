'use strict';
/* بوت محفزات السعودي — نسخة مستقلة للاستضافة الخارجية
   Node.js >= 18، بدون أي مكتبات خارجية. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const COMPANIES = JSON.parse(fs.readFileSync(path.join(ROOT, 'companies.json'), 'utf8'));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

/* ---------- حالة محفوظة: عدّاد الاستخدام + آخر مسح ---------- */
let state = { usage: { totalOpens: 0, users: {}, days: {} }, dashboard: null };
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
try { state = Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); } catch (e) {}
let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(STATE_FILE, JSON.stringify(state)); } catch (e) { console.error('save:', e.message); }
  }, 400);
}
function riyadhNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Riyadh' }));
}
function todayKey() {
  const d = riyadhNow();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function usageView() {
  const t = todayKey();
  const day = state.usage.days[t] || { opens: 0, users: {} };
  return {
    totalOpens: state.usage.totalOpens,
    users: Object.keys(state.usage.users).length,
    todayOpens: day.opens,
    todayUsers: Object.keys(day.users).length
  };
}
function recordVisit(deviceId) {
  const id = String(deviceId || 'anonymous').slice(0, 80);
  const t = todayKey();
  if (!state.usage.days[t]) state.usage.days[t] = { opens: 0, users: {} };
  state.usage.totalOpens++;
  state.usage.users[id] = true;
  state.usage.days[t].opens++;
  state.usage.days[t].users[id] = true;
  // تنظيف الأيام القديمة (أكثر من 60 يومًا)
  const keys = Object.keys(state.usage.days).sort();
  while (keys.length > 60) delete state.usage.days[keys.shift()];
  saveState();
  return usageView();
}

/* ---------- أدوات نص عربي ---------- */
function norm(s) {
  return String(s || '')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/["«»“”'()\[\]{}:،؛.!؟\-–—\/|]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}
function stripHtml(s) {
  let out = String(s || '');
  for (let i = 0; i < 3; i++) {
    out = out
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
      .replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
      .replace(/<[^>]*>/g, ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}
function decodeEntities(s) {
  return stripHtml(String(s || '').replace(/<!\[CDATA\[|\]\]>/g, ''));
}
const GENERIC = new Set(['العربية', 'الوطنية', 'العالمية', 'المتحدة', 'الأهلية', 'الاتحاد', 'الغاز', 'الزجاج', 'سند', 'علم', 'سال', 'مكة', 'طيبة', 'الرياض', 'الجزيرة', 'الأول', 'تداول', 'المملكة', 'العقارية', 'البحري', 'سلامة', 'ولاء', 'عناية', 'أمانة', 'المتقدمة', 'التصنيع', 'الدريس', 'جرير', 'نقي', 'وفرة', 'ثمار', 'الموارد', 'صادرات', 'باتك', 'ريدان', 'تهامة', 'مسك', 'شاكر', 'بوان', 'أسلاك', 'فيبكو', 'سيسكو', 'مبكو', 'تكوين', 'هرفي', 'نادك', 'جاهز', 'تنمية', 'المراعي', 'سدافكو', 'الدوائية', 'كيمانول', 'اللجين', 'أميانتيت', 'جبسكو', 'متطورة', 'أيان', 'الخزف', 'المصافي', 'ينساب', 'سبكيم']);
function matchCompany(title) {
  const t = ' ' + norm(title) + ' ';
  let best = null, bestLen = 0;
  for (const c of COMPANIES) {
    const names = [c.name].concat(c.aliases || []);
    for (const n of names) {
      const nn = norm(n);
      if (nn.length < 3) continue;
      // أخبار الصناديق العقارية (ريت) لا تُنسب لشركة عادية تحمل اسمًا مشابهًا
      if (t.includes(' ريت ') && !nn.includes('ريت')) continue;
      const atStart = t.trimStart().startsWith(nn);
      const afterCompany = t.includes(' شركه ' + nn + ' ') || t.includes(' مجلس اداره ' + nn + ' ');
      const hit = t.includes(' ' + nn + ' ') || atStart;
      if (!hit) continue;
      // الأسماء العامة وحدها لا تكفي إلا في بداية العنوان أو بعد «شركة»
      if (GENERIC.has(n) && !atStart && !afterCompany) continue;
      if (nn.length > bestLen) { best = c; bestLen = nn.length; }
    }
  }
  return best;
}

/* ---------- تصنيف الخبر والحكم ---------- */
function classify(title, summary) {
  const x = norm(title + ' ' + summary);
  const has = (...ws) => ws.some(w => x.includes(norm(w)));
  let type = 'خبر شركة', sentiment = 'محايد', reason = 'خبر عام، أثره على السهم غير واضح حتى يظهر أثره المالي.';
  let base = 18;
  if (has('خسائر متراكمة', 'الخسائر المتراكمة')) {
    type = 'خسائر متراكمة'; sentiment = 'سلبي'; base = 8;
    reason = 'الخسائر المتراكمة تضعف المركز المالي وقد تفرض إجراءات نظامية على الشركة.';
  } else if (has('تخفيض رأس المال', 'تخفيض راس المال', 'خفض رأس المال')) {
    type = 'تخفيض رأس مال'; sentiment = 'سلبي'; base = 10;
    reason = 'تخفيض رأس المال غالبًا لإطفاء خسائر متراكمة، وهو سلبي على السهم غالبًا.';
  } else if (has('حقوق أولوية', 'حقوق الاولوية')) {
    type = 'زيادة رأس مال'; sentiment = 'سلبي'; base = 14;
    reason = 'زيادة رأس المال بحقوق أولوية تخفف قيمة سهمك وتطلب دفعًا إضافيًا، سلبية قصير الأجل غالبًا.';
  } else if (has('توزيع أرباح', 'توزيع ارباح', 'أرباح نقدية', 'ارباح نقدية', 'توزيعات نقدية')) {
    type = 'توزيع أرباح'; sentiment = 'إيجابي'; base = 34;
    reason = 'توزيع الأرباح عائد نقدي للمساهم ويدل غالبًا على قوة مالية.';
  } else if (has('منح سهم', 'أسهم منحة', 'اسهم منحة', 'زيادة رأس المال عن طريق منح', 'زيادة راس المال عن طريق منح')) {
    type = 'منح أسهم'; sentiment = 'إيجابي'; base = 30;
    reason = 'منح الأسهم يرفع عدد أسهمك ويدل غالبًا على قوة المركز المالي.';
  } else if (has('زيادة رأس المال', 'زيادة راس المال')) {
    type = 'زيادة رأس مال'; sentiment = 'محايد'; base = 18;
    reason = 'زيادة رأس المال أثرها يعتمد على طريقتها والغرض منها.';
  } else if (has('ترسية', 'توقيع عقد', 'عقد بقيمة', 'مشروع بقيمة', 'اتفاقية', 'مذكرة تفاهم', 'استحواذ', 'اندماج', 'طاقة إنتاجية', 'توسع', 'افتتاح', 'تدشين')) {
    type = 'عقد / مشروع'; sentiment = 'إيجابي'; base = 28;
    reason = 'عقد أو مشروع جديد يعني إيرادات قادمة محتملة للشركة.';
  } else if (has('ارتفاع أرباح', 'ارتفاع ارباح', 'نمو أرباح', 'نمو ارباح', 'تحولت للربحية', 'أرباح قياسية', 'ارتفاع صافي الربح', 'زيادة صافي الربح')) {
    type = 'نتائج مالية'; sentiment = 'إيجابي'; base = 32;
    reason = 'نمو الأرباح يدعم قيمة السهم وتقييمه.';
  } else if (has('انخفاض أرباح', 'انخفاض ارباح', 'تراجع أرباح', 'تراجع ارباح', 'خسائر', 'صافي خسارة', 'أثر سلبي', 'اثر سلبي', 'انخفاض إيرادات', 'انخفاض ايرادات', 'تراجع إيرادات')) {
    type = 'نتائج مالية'; sentiment = 'سلبي'; base = 8;
    reason = 'تراجع الأرباح أو الخسائر يضغط على تقييم السهم.';
  } else if (has('نتائج', 'أرباح الربع', 'ارباح الربع', 'القوائم المالية', 'النتائج المالية')) {
    type = 'نتائج مالية'; sentiment = 'محايد'; base = 20;
    reason = 'نتائج مالية، الحكم يعتمد على نمو الأرباح مقارنة بالفترة السابقة.';
  } else if (has('كبار الملاك')) {
    type = 'كبار الملاك'; sentiment = 'محايد'; base = 14;
    reason = 'تغير ملكيات كبار الملاك إشارة متابعة، ليست حكمًا وحده.';
  } else if (has('ملكية الأجانب', 'ملكية الاجانب', 'المستثمرين الأجانب')) {
    type = 'ملكية الأجانب'; sentiment = 'محايد'; base = 12;
    reason = 'تغير ملكية الأجانب إشارة تدفقات، ليست حكمًا وحده.';
  }
  return { type, sentiment, reason, base };
}
function numAfter(x, re) {
  const m = x.match(re);
  return m ? parseFloat(m[1]) : null;
}
function extract(title, summary) {
  const x = (title + ' ' + summary).replace(/٪/g, '%').replace(/,/g, '');
  return {
    dividendPct: numAfter(x, /توزيع[^%]{0,60}?(\d+(?:\.\d+)?)\s*%/),
    lossesPct: numAfter(x, /خسائر متراكمة[^%]{0,80}?(\d+(?:\.\d+)?)\s*%/),
    profitChangePct: numAfter(x, /(?:ارتفاع|نمو|زيادة)[^%]{0,40}?(?:أرباح|ارباح|صافي الربح)[^%]{0,40}?(\d+(?:\.\d+)?)\s*%/),
    contractValueMn: (() => {
      const m = x.match(/(?:بقيمة|قيمته|قيمتها)\s*(\d+(?:\.\d+)?)\s*(مليار|مليون)/);
      if (!m) return null;
      return parseFloat(m[1]) * (m[2] === 'مليار' ? 1000 : 1);
    })()
  };
}

/* ---------- جلب الأخبار ---------- */
async function fetchText(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms || 15000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar,en' }, signal: ctrl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}
async function fetchJson(url, ms) {
  return JSON.parse(await fetchText(url, ms));
}
const NEWS_QUERIES = [
  'إعلانات الشركات تداول السعودية',
  'توزيع أرباح شركة سعودية تداول',
  'نتائج مالية شركة سعودية أرباح',
  'ترسية عقد شركة سعودية',
  'خسائر متراكمة شركة سعودية',
  'زيادة رأس مال شركة سعودية'
];
async function fetchNewsGoogle() {
  const items = [];
  await Promise.all(NEWS_QUERIES.map(async q => {
    const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:2d') + '&hl=ar&gl=SA&ceid=SA:ar';
    try {
      const xml = await fetchText(url, 15000);
      const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
      for (const b of blocks) {
        const pick = tag => {
          const m = b.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>'));
          return m ? decodeEntities(m[1]) : '';
        };
        let title = pick('title');
        const source = pick('source');
        if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3)).trim();
        const link = pick('link');
        const pub = pick('pubDate');
        const desc = pick('description');
        if (title && link) items.push({ title, link, summary: desc || title, publishedAt: pub ? new Date(pub).toISOString() : new Date().toISOString(), source: source || 'أخبار قوقل' });
      }
    } catch (e) { console.error('news query failed:', q, e.message); }
  }));
  return items;
}
async function fetchNewsArgaam() {
  const html = await fetchText('https://www.argaam.com/ar', 15000);
  const items = [];
  const re = /<a[^>]+href="(\/ar\/article\/articledetail\/id\/\d+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && items.length < 40) {
    const title = stripHtml(m[2]);
    if (title.length < 15) continue;
    items.push({ title, link: 'https://www.argaam.com' + m[1], summary: title, publishedAt: new Date().toISOString(), source: 'أرقام' });
  }
  return items;
}

/* ---------- بيانات السوق (Yahoo) ---------- */
function rsi14(closes) {
  if (closes.length < 15) return null;
  let gain = 0, loss = 0;
  for (let i = closes.length - 14; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  if (loss === 0) return 100;
  const rs = (gain / 14) / (loss / 14);
  return Math.round((100 - 100 / (1 + rs)) * 10) / 10;
}
async function fetchMarket() {
  const quotes = {};
  // شموع يومية لكل شركة (سعر + حجم + سيولة + متوسط 20 يومًا) بتزامن محدود
  const queue = COMPANIES.slice();
  async function worker() {
    while (queue.length) {
      const c = queue.shift();
      try {
        const j = await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/' +
          c.symbol + '.SR?range=3mo&interval=1d', 12000);
        const res = j && j.chart && j.chart.result && j.chart.result[0];
        const q = res && res.indicators && res.indicators.quote && res.indicators.quote[0];
        if (!q) continue;
        const closes = (q.close || []).filter(v => v != null);
        const vols = (q.volume || []).filter(v => v != null);
        const highs = (q.high || []).filter(v => v != null);
        const lows = (q.low || []).filter(v => v != null);
        if (!closes.length) continue;
        const price = closes[closes.length - 1];
        const prev = closes.length > 1 ? closes[closes.length - 2] : price;
        const volume = vols.length ? vols[vols.length - 1] : null;
        const vol20 = vols.slice(-21, -1);
        const avgVolume20 = vol20.length ? Math.round(vol20.reduce((a, b) => a + b, 0) / vol20.length) : null;
        quotes[c.symbol] = {
          price: Math.round(price * 100) / 100,
          changePct: prev ? Math.round(((price - prev) / prev) * 10000) / 100 : null,
          volume,
          avgVolume20,
          liquidityMn: volume != null ? Math.round(price * volume / 10000) / 100 : null,
          rsi: rsi14(closes),
          support: lows.length ? Math.round(Math.min.apply(null, lows.slice(-20)) * 100) / 100 : null,
          resistance: highs.length ? Math.round(Math.max.apply(null, highs.slice(-20)) * 100) / 100 : null
        };
      } catch (e) { /* شركة واحدة فاشلة لا توقف المسح */ }
    }
  }
  await Promise.all(Array.from({ length: 16 }, worker));
  // مؤشر تاسي من شموع الساعة (اليومي قد يكون ناقصًا بالمصدر)
  let tasi = null, tasiChangePct = null;
  try {
    const j = await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/%5ETASI.SR?range=5d&interval=60m', 15000);
    const res = j && j.chart && j.chart.result && j.chart.result[0];
    const closes = ((res && res.indicators && res.indicators.quote && res.indicators.quote[0] && res.indicators.quote[0].close) || []).filter(v => v != null);
    if (closes.length) {
      tasi = Math.round(closes[closes.length - 1] * 100) / 100;
      const meta = res.meta || {};
      const prevClose = meta.chartPreviousClose || meta.previousClose;
      if (prevClose) tasiChangePct = Math.round(((tasi - prevClose) / prevClose) * 10000) / 100;
    }
  } catch (e) { console.error('tasi failed:', e.message); }
  return { quotes, tasi, tasiChangePct };
}

/* ---------- المسح والتقييم ---------- */
let scanning = false;
let lastScanAt = 0;
async function scan(force) {
  if (scanning) return state.dashboard;
  if (!force && Date.now() - lastScanAt < 4 * 60 * 1000) return state.dashboard;
  scanning = true;
  try {
    let raw = await fetchNewsGoogle();
    if (raw.length < 5) {
      try { raw = raw.concat(await fetchNewsArgaam()); } catch (e) { console.error('argaam fallback:', e.message); }
    }
    const seen = new Set();
    const cutoff = Date.now() - 3 * 24 * 3600 * 1000;
    raw = raw.filter(n => {
      const k = norm(n.title).slice(0, 90);
      if (seen.has(k)) return false;
      seen.add(k);
      return new Date(n.publishedAt).getTime() >= cutoff;
    }).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, 60);

    const market = await fetchMarket();
    const byCode = {};
    COMPANIES.forEach(c => { byCode[c.symbol] = c; });

    const news = raw.map((n, i) => {
      const company = matchCompany(n.title);
      const cls = classify(n.title, n.summary);
      const ext = extract(n.title, n.summary);
      const q = company ? market.quotes[company.symbol] : null;
      let score = cls.base;
      if (ext.dividendPct) score += Math.min(20, ext.dividendPct * 0.8);
      if (ext.profitChangePct) score += Math.min(18, ext.profitChangePct * 0.4);
      if (ext.contractValueMn) score += Math.min(15, Math.log10(ext.contractValueMn + 1) * 5);
      if (ext.lossesPct) score -= Math.min(25, ext.lossesPct * 0.5);
      if (q) {
        if (q.avgVolume20 && q.volume) score += Math.max(-6, Math.min(16, (q.volume / q.avgVolume20 - 1) * 8));
        if (q.liquidityMn != null) score += Math.min(12, Math.log10(q.liquidityMn + 1) * 6);
        if (q.changePct != null) score += Math.max(-8, Math.min(8, q.changePct));
        if (q.changePct != null && Math.abs(q.changePct) >= 9) score -= 12;
        if (q.rsi != null && q.rsi > 75) score -= 6;
      }
      if (cls.sentiment === 'سلبي') score = Math.min(score, 34);
      score = Math.max(0, Math.min(100, Math.round(score)));
      const exhausted = !!(q && q.changePct != null && q.changePct >= 9);
      return {
        id: i + 1,
        title: n.title,
        summary: n.summary === n.title ? '' : n.summary,
        link: n.link,
        source: n.source,
        publishedAt: n.publishedAt,
        company: company ? company.name : null,
        symbol: company ? company.symbol : null,
        type: cls.type,
        sentiment: company ? cls.sentiment : 'محايد',
        reason: company ? cls.reason : 'خبر عام — لا سهم محدد.',
        score,
        dividendPct: ext.dividendPct,
        lossesPct: ext.lossesPct,
        profitChangePct: ext.profitChangePct,
        contractValueMn: ext.contractValueMn,
        exhausted,
        price: q ? q.price : null,
        changePct: q ? q.changePct : null,
        volume: q ? q.volume : null,
        avgVolume20: q ? q.avgVolume20 : null,
        liquidityMn: q ? q.liquidityMn : null,
        rsi: q ? q.rsi : null,
        support: q ? q.support : null,
        resistance: q ? q.resistance : null,
        stopLoss: q && q.support ? Math.round(q.support * 0.99 * 100) / 100 : null,
        target1: q && q.resistance ? Math.round(q.resistance * 1.02 * 100) / 100 : null,
        target2: q && q.resistance ? Math.round(q.resistance * 1.06 * 100) / 100 : null
      };
    }).sort((a, b) => b.score - a.score);
    // إبقاء أخبار الشركات المطابقة أساسًا، وحذف تكرار نفس الشركة والنوع
    const matched = news.filter(n => n.symbol);
    const pool = matched.length >= 8 ? matched : news;
    const seenKey = new Set();
    const deduped = pool.filter(n => {
      if (!n.symbol) return true;
      const k = n.symbol + '|' + n.type + '|' + (n.dividendPct || '') + '|' + (n.lossesPct || '');
      if (seenKey.has(k)) return false;
      seenKey.add(k);
      return true;
    });
    news.length = 0;
    news.push.apply(news, deduped);

    const rows = Object.keys(market.quotes).map(code => Object.assign(
      { symbol: code, company: byCode[code] ? byCode[code].name : code }, market.quotes[code]));
    const advancers = rows.filter(r => r.changePct > 0).length;
    const decliners = rows.filter(r => r.changePct < 0).length;
    const totalLiquidityMn = Math.round(rows.reduce((a, r) => a + (r.liquidityMn || 0), 0) * 100) / 100;
    const topLiquidity = rows.slice().sort((a, b) => (b.liquidityMn || 0) - (a.liquidityMn || 0)).slice(0, 10);
    const surges = rows.filter(r => r.changePct > 0 && (r.liquidityMn || 0) >= 1)
      .sort((a, b) => b.changePct - a.changePct).slice(0, 10);
    const nearLimit = rows.filter(r => r.changePct != null && Math.abs(r.changePct) >= 9)
      .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, 10);

    state.dashboard = {
      lastRefresh: new Date().toISOString(),
      inSession: inSession(),
      market: { tasi: market.tasi, tasiChangePct: market.tasiChangePct, advancers, decliners, totalLiquidityMn, topLiquidity, surges, nearLimit },
      news,
      prices: Object.fromEntries(rows.map(r => [r.symbol, { company: r.company, price: r.price, changePct: r.changePct }]))
    };
    lastScanAt = Date.now();
    saveState();
    console.log('scan done:', news.length, 'news,', rows.length, 'quotes, tasi', market.tasi);
    return state.dashboard;
  } catch (e) {
    console.error('scan failed:', e.message);
    return state.dashboard;
  } finally { scanning = false; }
}
function inSession() {
  const d = riyadhNow();
  const day = d.getDay(); // الأحد 0 ... الخميس 4
  if (day === 5 || day === 6) return false;
  const mins = d.getHours() * 60 + d.getMinutes();
  return mins >= 10 * 60 && mins <= 15 * 60 + 10;
}
/* مسح كل 5 دقائق وقت الجلسة */
setInterval(() => { if (inSession()) scan(false); }, 60 * 1000);
scan(true);

/* ---------- خادم الويب ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 100000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
let lastManualRefresh = 0;
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/health') return sendJson(res, 200, { ok: true, lastRefresh: state.dashboard && state.dashboard.lastRefresh });
    if (p === '/api/dashboard' && req.method === 'GET') {
      if (!state.dashboard) await scan(true);
      return sendJson(res, 200, Object.assign({}, state.dashboard, { usage: usageView(), inSession: inSession() }));
    }
    if (p === '/api/visit' && req.method === 'POST') {
      const body = await readBody(req);
      return sendJson(res, 200, { usage: recordVisit(body.deviceId) });
    }
    if (p === '/api/refresh' && req.method === 'POST') {
      if (Date.now() - lastManualRefresh < 60 * 1000) {
        return sendJson(res, 429, { error: 'انتظر دقيقة بين كل تحديث يدوي' });
      }
      lastManualRefresh = Date.now();
      await scan(true);
      return sendJson(res, 200, Object.assign({}, state.dashboard, { usage: usageView(), inSession: inSession() }));
    }
    // ملفات ثابتة
    const file = p === '/' ? '/index.html' : p;
    const full = path.join(ROOT, 'public', path.normalize(file).replace(/^(\.\.[/\\])+/, ''));
    if (!full.startsWith(path.join(ROOT, 'public'))) { res.writeHead(403); return res.end('Forbidden'); }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('غير موجود'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
      res.end(data);
    });
  } catch (e) {
    console.error(e);
    sendJson(res, 500, { error: 'خطأ داخلي' });
  }
});
server.listen(PORT, () => console.log('بوت محفزات السعودي يعمل على المنفذ', PORT));
