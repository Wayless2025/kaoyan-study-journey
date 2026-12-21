import { el, link } from './dom.js';

const guide = 'https://github.com/Wayless2025/kaoyan-study-journey/blob/main/%E5%88%9D%E8%AF%95%E5%BD%A9%E8%9B%8B.md';
const groups = [['chatgpt', 'ChatGPT'], ['codex', 'Codex']];
const columns = [['chatgpt','ChatGPT','截图占卜'], ['hexagram','Codex','卦后押注'], ['coins','Codex','投币取数']];

function format({ value, unit }) {
  if (unit === 'percent') return `前 ${value}%`;
  if (unit === 'place') return `第 ${value} 名`;
  if (unit === 'score') return `${value} 分`;
  return value;
}

function difference(prediction, actual) {
  const matching = actual.find(({ unit }) => unit === prediction.unit);
  if (!matching) return '';
  if (prediction.unit === 'result') return prediction.value === matching.value ? '与实际一致' : '与实际不同';
  const unit = { score: '分', place: '名', percent: '个百分点' }[prediction.unit];
  const distance = Number(Math.abs(prediction.value - matching.value).toFixed(2));
  return distance ? `差 ${distance} ${unit}` : '与实际一致';
}

function comparison(rows, seals, preliminary) {
  const estimates = new Map();
  if (preliminary) {
    for (const item of document.querySelectorAll('#estimate [data-key]')) {
      estimates.set(item.dataset.key, { unit:'score', value:Number(item.querySelector('dd').textContent) });
    }
  }
  const wrapper = el('div', '', 'forecast-comparison');
  wrapper.tabIndex = 0;
  wrapper.setAttribute('aria-label', '预测与实际结果对照');
  const table = el('table');
  const header = table.createTHead().insertRow();
  for (const [label, method] of [['项目'], ...columns.map((column) => column.slice(1)), ...(preliminary ? [['本人','考后估分']] : []), ['实际结果']]) {
    const cell = el('th', label);
    cell.scope = 'col';
    if (method) cell.append(el('small', method));
    header.append(cell);
  }
  const body = table.createTBody();
  for (const record of rows) {
    const row = body.insertRow();
    if (record.key === 'total') row.className = 'forecast-total';
    const name = el('th', record.label);
    name.scope = 'row';
    row.append(name);
    for (const [key] of columns) {
      const value = record[key];
      const cell = row.insertCell();
      const seal = seals[key === 'chatgpt' ? 'chatgpt' : 'codex'];
      cell.textContent = value ? format(value) : seal.payload ? '—' : '待揭晓';
      if (value) {
        const gap = difference(value, record.actual);
        if (gap) cell.append(el('small', gap));
      }
    }
    if (preliminary) {
      const value = estimates.get(record.key);
      const cell = row.insertCell();
      cell.textContent = value ? format(value) : '—';
      const gap = value && difference(value, record.actual);
      if (gap) cell.append(el('small', gap));
    }
    row.insertCell().textContent = record.actual.map(format).join(' · ') || '暂无数据';
  }
  wrapper.append(table);
  return wrapper;
}

function proofPanel(seals, id) {
  const proof = el('details', '', 'forecast-proof');
  const list = el('dl');
  for (const [key, label] of groups) {
    const seal = seals[key];
    const description = el('dd');
    description.append(el('code', seal.sha256));
    if (seal.payload) {
      const original = link(`下载 ${label} 封存原文`, `data:application/json;charset=utf-8,${encodeURIComponent(seal.payload)}`);
      original.download = `odyssey-forecast-${key}-${id}.json`;
      description.append(original);
    }
    list.append(el('dt', label), description);
  }
  proof.append(el('summary', '查验封存凭证'), list);
  return proof;
}

function stagePanel({ id, title, trigger, seals, rows }) {
  const section = el('section', '', 'forecast-stage');
  const heading = el('header', '', 'forecast-stage-title');
  const released = Object.values(seals).filter(({ releasedOn }) => releasedOn);
  const preview = id === 'preliminary' && !released.length;
  const status = preview ? '预测分数已公开' : ['已封存', '部分揭晓', '已揭晓'][released.length];
  heading.append(el('h3', title), el('span', status, 'forecast-state'));
  const date = released.map(({ releasedOn }) => releasedOn).sort().at(-1);
  section.append(heading, el('p', preview ? '2026.12.21 · 仅公开预测分数，初试排名待放榜后揭晓。' : date ? `${date} 揭晓` : trigger, 'forecast-muted'));
  if (rows) section.append(comparison(rows, seals, id === 'preliminary'));
  section.append(proofPanel(seals, id));
  return section;
}

function render({ sealedOn, chatgpt, stages }) {
  const source = el('div', '', 'forecast-sources');
  const gpt = el('section');
  gpt.append(
    el('h3', 'ChatGPT'),
    el('p', `${chatgpt.agreedOn} 立约 · ${chatgpt.sealedOn} 归档`, 'forecast-date'),
    el('p', '按我提供的截图归档。截图列出了具体名次和最终录取预测，起卦步骤未随截图提供。'),
  );
  const codex = el('section');
  const methods = el('dl');
  methods.append(
    el('dt', '卦后押注'), el('dd', '以初试开场时间起梅花易数，得风泽中孚，六四动，变天泽履，再按卦意押数。'),
    el('dt', '投币取数'), el('dd', '先定区间，再用六次模拟投币换算每一项。三项排名均以百分比表示。'),
  );
  codex.append(el('h3', 'Codex'), el('p', `${sealedOn} 封存`, 'forecast-date'), methods);
  source.append(gpt, codex);
  const stageList = el('div', '', 'forecast-stages');
  if (stages.some(({ rows }) => rows)) stageList.classList.add('forecast-stages-revealed');
  stageList.append(...stages.map(stagePanel));
  document.getElementById('forecast-sources').replaceChildren(source);
  document.getElementById('forecast-releases').replaceChildren(stageList);
  document.getElementById('forecast-rules').append(link('查看起卦、换算和核验规则', guide));
}

fetch('./forecast.json')
  .then((response) => {
    if (!response.ok) throw new Error('Failed to load forecast');
    return response.json();
  })
  .then(render)
  .catch(() => {
    document.getElementById('forecast-sources').replaceChildren(el('p','彩蛋暂时无法加载。'),link('查看 GitHub 封存记录',guide));
    document.getElementById('forecast-releases').replaceChildren();
  });
