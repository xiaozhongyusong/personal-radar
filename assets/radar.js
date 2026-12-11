'use strict';

const $ = id => document.getElementById(id);
const categories = [
  { key: 'campus', name: '学院通知', ids: [0, 1, 2, 3, 4], showCount: true },
  { key: 'exams', name: '考研升学', ids: [8] },
  { key: 'tech', name: '计算机动态', ids: [10] },
  { key: 'jobs', name: '实习招聘', ids: [9], showCount: true },
  { key: 'events', name: '科技活动', ids: [6] },
  { key: 'deals', name: '福利优惠', ids: [5], showCount: true },
  { key: 'finance', name: '金融财经', ids: [7] }
];
const fallbackNames = [
  '新闻传播学院', '经济学院', '商学院', '计算机学院', '校园重要通知',
  '免费福利与省钱', '科技展与线下活动', '金融与财经', '考研与升学', '实习与就业', '计算机动态'
];
const categoryOrder = [8, 10, 0, 1, 2, 3, 4, 9, 5, 7, 6];
const homePreviews = {
  discoveries: { limit: 8, minimum: { campus: 2 } },
  opportunities: { limit: 10, minimum: { jobs: 4, campus: 1, deals: 2 } }
};
const storedKeys = { saved: 'radar-v2-saved', read: 'radar-v2-read' };
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
});
const reportDateFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', weekday: 'long'
});
const today = () => dateFormat.format(new Date());
const artKey = cat => categories.find(category => category.ids.includes(cat))?.key || 'radar';
const artUrl = key => './assets/' + key + '.jpg';
const iconText = { star: '☆', saved: '★', check: '✓', arrow: '↗' };
let reports = [];
let current = null;
let mode = 'all';
let categoryFilter = null;
let offline = false;
let archiveError = false;
let storageError = false;
let installPrompt = null;
const saved = storageGet(storedKeys.saved);
const read = storageGet(storedKeys.read);

function storageGet(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    storageError = true;
    paintNotice(current, today());
  }
}

function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(text, className) {
  const element = el('button', text, className);
  element.type = 'button';
  return element;
}

function icon(name) {
  const element = el('span', iconText[name] || '', 'icon icon-' + name);
  element.setAttribute('aria-hidden', 'true');
  return element;
}

function artImage(key, className, lazy = true) {
  const image = el('img', undefined, className);
  image.src = artUrl(key);
  image.alt = '';
  image.decoding = 'async';
  if (lazy) image.loading = 'lazy';
  image.addEventListener('error', () => { image.hidden = true; });
  return image;
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function flatten(report) {
  return (report?.categories || []).flatMap((rows, cat) =>
    Array.isArray(rows) ? rows.filter(row => row && typeof row === 'object').map(row => ({
      ...row, cat, id: row.id || row.url || row.title
    })) : []
  );
}

const isNew = item => item.first_seen === current?.day;
const isCurrent = (item, day) => (!item.deadline || item.deadline >= day)
  && (item.kind !== 'opportunity' || !item.event_date || item.event_date >= day);
const isOpportunity = item => item.kind === 'opportunity' || (!item.kind && !!item.deadline);
const canAct = item => item.eligibility === 'eligible' && isOpportunity(item);
const isInternship = item => item.cat === 9;
const fitScore = item => Number.isInteger(item.fit_score) && item.fit_score > 0 ? item.fit_score : 0;
const fitTags = item => isInternship(item) && Array.isArray(item.fit_tags)
  ? item.fit_tags.filter(tag => typeof tag === 'string' && tag.trim()) : [];
const opportunityDate = item => item.deadline || item.event_date || '9999';

function rankInternships(rows) {
  const jobs = rows.filter(isInternship);
  if (!jobs.some(fitScore)) return rows;
  jobs.sort((a, b) =>
    fitScore(b) - fitScore(a) || opportunityDate(a).localeCompare(opportunityDate(b))
  );
  let next = 0;
  return rows.map(item => isInternship(item) ? jobs[next++] : item);
}

function itemTitle(item) {
  return isInternship(item) && item.city ? item.event || item.title : item.title || item.event;
}

function itemMeta(item, names, feature) {
  const meta = el('div', undefined, 'item-meta');
  if (!feature) meta.append(el('span', names[item.cat] || '资讯', 'item-kind'));
  if (!feature && item.priority === 'high') meta.append(el('span', '重点', 'highlight'));
  if (!isOpportunity(item) && item.eligibility === 'unknown') meta.append(el('span', '资格待核实', 'unknown'));
  if (item.official) meta.append(el('span', '安大域名'));
  if (item.source) meta.append(el('span', item.source));
  if (item.published) meta.append(el('time', '发布 ' + item.published));
  return meta;
}

function fact(name, value, style) {
  const element = el('span', undefined, style ? 'fact ' + style : 'fact');
  element.append(icon(name), el('span', value));
  return element;
}

function itemFacts(item) {
  const facts = el('div', undefined, 'facts');
  if (item.deadline) facts.append(fact('calendar', '截止 ' + item.deadline, 'fact-date'));
  if (item.event_date) facts.append(fact('calendar', '活动 ' + item.event_date));
  if (item.city) facts.append(fact('pin', item.city));
  if (isOpportunity(item) && item.eligibility === 'eligible') {
    facts.append(fact('check', isInternship(item) ? '接受本科' : '资格明确'));
  }
  if (isOpportunity(item) && item.eligibility === 'unknown') {
    facts.append(fact('check', '资格待核实', 'fact-warning'));
  }
  if ([item.deadline, item.event_date].some(day => day && day < today())) {
    facts.append(el('span', '日期已过', 'fact fact-warning'));
  }
  for (const tag of fitTags(item).slice(0, 3)) facts.append(el('span', tag, 'fact fact-fit'));
  return facts;
}

function actionLabel(control, symbol, label, pressed) {
  control.replaceChildren(icon(symbol), el('span', label));
  control.setAttribute('aria-pressed', String(pressed));
}

function itemActions(item, article) {
  const actions = el('div', undefined, 'actions');
  const save = button();
  const mark = button();
  const sync = () => {
    article.classList.toggle('read', !!read[item.id]);
    actionLabel(save, saved[item.id] ? 'saved' : 'star', saved[item.id] ? '已收藏' : '收藏', !!saved[item.id]);
    actionLabel(mark, 'check', read[item.id] ? '取消已读' : '标为已读', !!read[item.id]);
  };

  const url = safeUrl(item.url);
  if (url) {
    const link = el('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.append(icon('arrow'), el('span', '查看原文'));
    link.addEventListener('click', () => {
      read[item.id] = true;
      persist(storedKeys.read, read);
      if (mode === 'unread') render();
      else sync();
    });
    actions.append(link);
  }
  save.addEventListener('click', () => {
    if (saved[item.id]) delete saved[item.id];
    else saved[item.id] = item;
    persist(storedKeys.saved, saved);
    if (mode === 'saved') render();
    else sync();
  });
  mark.addEventListener('click', () => {
    if (read[item.id]) delete read[item.id];
    else read[item.id] = true;
    persist(storedKeys.read, read);
    if (mode === 'unread') render();
    else sync();
  });
  actions.append(save, mark);
  sync();
  return actions;
}

function evidence(label, quote) {
  const details = el('details', undefined, 'evidence');
  details.append(el('summary', label), el('p', quote));
  return details;
}

function card(item, names, style = 'compact') {
  const key = artKey(item.cat);
  const article = el('article', undefined, 'item item-' + style + ' art-' + key);
  const body = el('div', undefined, style === 'feature' ? 'feature-body' : 'item-main');
  const title = el('h3', itemTitle(item));
  const meta = itemMeta(item, names, style === 'feature');
  if (style === 'feature') {
    const cover = el('div', undefined, 'feature-cover');
    const copy = el('div', undefined, 'feature-copy');
    copy.append(el('span', names[item.cat] || '资讯', 'item-kind'), title);
    cover.append(artImage(key, undefined, false), copy);
    article.append(cover, body);
  } else {
    const row = el('div', undefined, 'item-row');
    const thumb = el('div', undefined, 'item-thumb');
    thumb.append(artImage(key));
    row.append(thumb, body);
    article.append(row);
    body.append(meta, title);
  }

  const facts = itemFacts(item);
  if (style === 'opportunity' && facts.childElementCount) body.append(facts);
  if (item.summary) body.append(el('p', item.summary, 'item-summary'));
  if (style === 'feature' && meta.childElementCount) body.append(meta);
  if (style !== 'opportunity' && facts.childElementCount) body.append(facts);
  if (isInternship(item) && item.city) body.append(el('p', item.duration_evidence || '实习时长待核实', 'item-detail'));
  if (item.date_evidence) body.append(evidence('日期依据', item.date_evidence));
  if (item.eligibility_evidence) body.append(evidence('资格依据', item.eligibility_evidence));
  if (item.action) body.append(el('p', '建议 · ' + item.action, 'item-detail'));
  body.append(itemActions(item, article));
  return article;
}

function mountCategories() {
  for (const category of categories) {
    const control = button(undefined, 'category-button');
    control.dataset.category = category.key;
    control.setAttribute('aria-pressed', 'false');
    const caption = el('span', undefined, 'category-caption');
    caption.append(el('span', category.name));
    if (category.showCount) {
      const count = el('span', undefined, 'category-count');
      count.id = 'category-count-' + category.key;
      count.hidden = true;
      control.setAttribute('aria-describedby', count.id);
      caption.append(count);
    }
    control.append(artImage(category.key, undefined, false), caption);
    control.addEventListener('click', () => {
      categoryFilter = categoryFilter === category ? null : category;
      render();
      if (categoryFilter && matchMedia('(max-width: 690px)').matches) {
        $('content').scrollIntoView({ block: 'start' });
      }
    });
    $('categories').append(control);
  }
}

function sectionShell(title, className, count) {
  const section = el('section', undefined, className);
  const heading = el('div', undefined, 'section-head');
  heading.append(el('h2', title));
  if (count !== undefined) heading.append(el('span', count + ' 条', 'section-count'));
  section.append(heading);
  return section;
}

function partitionPreview(rows, type) {
  const preview = homePreviews[type];
  if (!preview || rows.length <= preview.limit) return [rows, []];

  const reserved = new Set();
  for (const [key, minimum] of Object.entries(preview.minimum)) {
    rows.filter(item => artKey(item.cat) === key).slice(0, minimum).forEach(item => reserved.add(item));
  }

  const visible = [];
  const more = [];
  let remaining = preview.limit - reserved.size;
  for (const item of rows) {
    if (reserved.has(item)) visible.push(item);
    else if (remaining > 0) {
      visible.push(item);
      remaining--;
    } else more.push(item);
  }
  return [visible, more];
}

function feedSection(title, rows, names, type, empty) {
  const section = sectionShell(title, type, rows.length);
  const panel = el('div', undefined, 'section-panel');
  if (rows.length) {
    const [visible, more] = partitionPreview(rows, type);
    const renderRow = (item, i) => {
      const style = type === 'discoveries' && i === 0 ? 'feature'
        : type === 'opportunities' || isOpportunity(item) ? 'opportunity' : 'compact';
      return card(item, names, style);
    };
    visible.forEach((item, i) => panel.append(renderRow(item, i)));
    if (more.length) {
      const details = el('details', undefined, 'feed-more');
      const summary = el('summary', '展开其余 ' + more.length + ' 条');
      const extra = el('div');
      more.forEach((item, i) => extra.append(renderRow(item, visible.length + i)));
      details.addEventListener('toggle', () => {
        summary.textContent = details.open ? '收起其余 ' + more.length + ' 条' : '展开其余 ' + more.length + ' 条';
      });
      details.append(summary, extra);
      panel.append(details);
    }
  } else {
    panel.append(el('p', empty, 'empty'));
  }
  section.append(panel);
  return section;
}

function catalogue(rows, names) {
  const section = sectionShell('分类目录', 'catalogue');
  const grid = el('div', undefined, 'catalogue-grid');
  for (const cat of categoryOrder) {
    if (!names[cat]) continue;
    const list = rows.filter(item => item.cat === cat);
    const status = current.status?.[cat];
    const group = el('details', undefined, 'group');
    const summary = el('summary');
    summary.append(artImage(artKey(cat), 'group-icon'), el('span', names[cat]), el('span', list.length + ' 条', 'group-count'));
    if (status?.failed) summary.append(el('span', '检索不完整'));
    group.append(summary);
    if (status) group.append(el('p', '搜索 ' + status.ok + '/' + status.planned + ' 成功 · 原始结果 ' + status.raw + ' 条', 'group-stat'));
    for (const site of status?.websites || []) {
      const state = site.state === 'ok' ? '读取到文章 ' + site.articles + ' 篇' : site.state === 'no_articles' ? '未取得有效文章（不代表没有更新）' : '访问失败';
      group.append(el('p', site.host + ' · ' + (site.method === 'deepseek_fetch' ? 'DeepSeek 网页读取' : site.method === 'mixed' ? '官网直读 + DeepSeek' : '官网直读') + ' · ' + state, 'group-stat'));
    }
    if (!list.length) group.append(el('p', status?.ok === 0 ? '检索未成功，可以查看历史日报。' : '暂无其他情报。', 'empty'));
    list.forEach(item => group.append(card(item, names, isOpportunity(item) ? 'opportunity' : 'compact')));
    grid.append(group);
  }
  section.append(grid);
  return section;
}

function paintNotice(report, day, expired = false) {
  const lines = [];
  if (offline) lines.push('正在使用缓存，日报可能尚未更新。');
  if (archiveError) lines.push('历史日报暂时无法读取。');
  if (report?.day && report.day < day) lines.push('正在查看 ' + report.day + ' 的日报。');
  if (expired) lines.push('已隐藏过期机会。');
  const failed = (report?.status || []).reduce((total, item) => total + (item.failed || 0), 0);
  if (failed) lines.push(failed + ' 项搜索未成功，本期内容可能不完整。');
  if (storageError) lines.push('当前浏览器无法保存收藏或已读记录。');
  $('notice').textContent = lines.join('\n');
  $('notice').hidden = !lines.length;
}

function render() {
  if (!current) return;
  const main = document.querySelector('main');
  main.dataset.reportDay = '';
  const day = today();
  const latest = current === reports[0];
  const entries = flatten(current);
  const all = latest ? entries.filter(item => isCurrent(item, day)) : entries;
  const actions = all.filter(item => isCurrent(item, day) && canAct(item));
  const names = current.names || fallbackNames;
  const reportDate = new Date(current.day + 'T00:00:00+08:00');
  $('hero-day').textContent = Number.isNaN(reportDate.getTime()) ? '日报' : reportDateFormat.format(reportDate);
  $('hero-day').dateTime = current.day || '';
  $('hero-title').textContent = current.day === day ? '今日雷达' : '雷达日报';
  $('updated').textContent = '日报更新 · ' + (current.updated || '未知');
  $('total').textContent = all.length;
  $('new').textContent = all.filter(isNew).length;
  $('important').textContent = actions.length;
  paintNotice(current, day, all.length < entries.length);

  for (const control of $('categories').children) {
    control.setAttribute('aria-pressed', String(control.dataset.category === categoryFilter?.key));
  }
  for (const category of categories) {
    if (!category.showCount) continue;
    const count = $('category-count-' + category.key);
    count.textContent = all.filter(item => category.ids.includes(item.cat)).length + ' 条';
    count.hidden = false;
  }
  for (const control of $('tabs').querySelectorAll('button')) {
    control.setAttribute('aria-pressed', String(control.dataset.mode === mode));
  }
  $('clear-category').hidden = !categoryFilter;

  let rows = mode === 'saved' ? Object.values(saved) : all;
  if (mode === 'new') rows = rows.filter(isNew);
  if (mode === 'unread') rows = rows.filter(item => !read[item.id]);
  if (categoryFilter) rows = rows.filter(item => categoryFilter.ids.includes(item.cat));
  const query = $('query').value.trim().toLowerCase();
  if (query) rows = rows.filter(item => [
    item.title, item.event, item.summary, item.source, item.city, names[item.cat], ...fitTags(item)
  ].join(' ').toLowerCase().includes(query));
  if (mode !== 'saved') rows = rankInternships(rows);

  const content = $('content');
  content.replaceChildren();
  if (mode !== 'all' || query || categoryFilter) {
    const title = mode === 'saved' ? '我的收藏' : categoryFilter?.name
      || (query ? '搜索结果' : mode === 'new' ? '本期新增' : '未读情报');
    content.append(feedSection(title, rows, names, 'results', mode === 'saved' ? '暂无符合条件的收藏。' : '暂无符合条件的情报。'));
  } else {
    if (latest) {
      const discovery = rows.filter(item => isNew(item) && !isOpportunity(item)).sort((a, b) =>
        categoryOrder.indexOf(a.cat) - categoryOrder.indexOf(b.cat)
        || Number(b.priority === 'high') - Number(a.priority === 'high')
        || (b.published || '').localeCompare(a.published || '')
      );
      const opportunities = rankInternships([...actions].sort((a, b) =>
        Number(a.cat === 6) - Number(b.cat === 6)
        || opportunityDate(a).localeCompare(opportunityDate(b))
        || categoryOrder.indexOf(a.cat) - categoryOrder.indexOf(b.cat)
      ));
      const board = el('div', undefined, 'frontpage');
      const discoverySection = feedSection(current.day === day ? '今天新发现' : '本期新发现', discovery, names, 'discoveries', '本期暂无新资讯。');
      const opportunitySection = feedSection('可以报名或投递', opportunities, names, 'opportunities', '本期暂无已确认可参与的机会。');
      board.append(discoverySection, opportunitySection);
      content.append(board);
    }
    content.append(catalogue(rows, names));
  }
  main.dataset.reportDay = current.day || '';
}

async function fetchJSON(path) {
  const response = await fetch(path, { cache: 'no-store' });
  if (!response.ok) throw Error('HTTP ' + response.status);
  if (response.headers.get('X-Radar-Offline') === '1') offline = true;
  return response.json();
}

async function load() {
  $('refresh').disabled = true;
  offline = false;
  archiveError = false;
  try {
    const latest = await fetchJSON('./news.json');
    if (!Array.isArray(latest?.categories)) throw Error('Invalid report');
    latest.day = latest.day || String(latest.updated || '').slice(0, 10);
    let archive = [];
    try {
      const result = await fetchJSON('./history.json');
      if (Array.isArray(result)) archive = result;
      else archiveError = true;
    } catch {
      archiveError = true;
    }
    reports = [latest, ...archive.filter(report => report?.day !== latest.day && Array.isArray(report?.categories))];
    const choices = $('days');
    choices.replaceChildren();
    reports.forEach((report, i) => {
      const option = el('option', (i === 0 ? '最新 · ' : '') + (report.day || '未知日期'));
      option.value = String(i);
      choices.append(option);
    });
    current = latest;
    render();
  } catch {
    if (current) {
      offline = true;
      render();
    } else {
      $('notice').hidden = false;
      $('notice').textContent = '无法读取日报。请检查网络后刷新。';
    }
  } finally {
    $('refresh').disabled = false;
  }
}

$('query').addEventListener('input', render);
$('refresh').addEventListener('click', load);
$('days').addEventListener('change', () => {
  current = reports[Number($('days').value)] || reports[0];
  render();
});
$('tabs').addEventListener('click', event => {
  const next = event.target.closest('button')?.dataset.mode;
  if (!next) return;
  mode = next;
  render();
});
$('clear-category').addEventListener('click', () => {
  categoryFilter = null;
  render();
});
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  $('install').hidden = false;
});
$('install').addEventListener('click', async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  installPrompt = null;
  $('install').hidden = true;
});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
mountCategories();
load();
