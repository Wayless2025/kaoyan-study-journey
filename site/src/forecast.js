import { el, link } from './dom.js';

const format = (value, unit) => unit === 'percent' ? `前 ${value}%` : `${value} 分`;

function comparison(rows) {
  const table = el('table');
  const header = table.createTHead().insertRow();
  for (const label of ['项目', '卦后押注', '投币取数', '实际']) {
    const cell = el('th', label);
    cell.scope = 'col';
    header.append(cell);
  }

  const body = table.createTBody();
  for (const { label, unit, hexagram, coins, actual } of rows) {
    const row = body.insertRow();
    const name = el('th', label);
    name.scope = 'row';
    row.append(name);
    for (const prediction of [hexagram, coins]) {
      row.insertCell().textContent = format(prediction, unit);
    }
    const result = row.insertCell();
    if (actual === null) {
      result.textContent = '暂无数据';
    } else {
      result.textContent = format(actual, unit);
      const difference = unit === 'percent' ? '个百分点' : '分';
      const gaps = [hexagram, coins].map((value) => Number(Math.abs(value - actual).toFixed(2)));
      result.append(el('small', `两版分别差 ${gaps[0]} / ${gaps[1]} ${difference}`));
    }
  }
  return table;
}

function stagePanel({ id, title, trigger, sha256, reveal }) {
  const section = el('section', '', 'forecast-stage');
  const heading = el('div', '', 'forecast-stage-title');
  heading.append(el('h4', title), el('span', reveal ? '已揭晓' : '已封存', 'forecast-state'));
  section.append(heading, el('p', reveal ? `${reveal.releasedOn} 揭晓` : trigger, 'metadata'));
  if (reveal) {
    const original = link('下载封存原文', `data:application/json;charset=utf-8,${encodeURIComponent(reveal.payload)}`);
    original.download = `odyssey-forecast-${id}.json`;
    section.append(comparison(reveal.rows), original);
  }
  const proof = el('details', '', 'forecast-proof');
  proof.append(el('summary', 'SHA-256 封存校验值'), el('code', sha256));
  section.append(proof);
  return section;
}

export function forecastCard({ sealedOn, stages, guide }, expanded = false) {
  const card = el('details', '', 'forecast');
  card.open = expanded;
  const summary = el('summary', '', 'forecast-title');
  const title = el('span', '', 'forecast-name');
  const date = el('time', `${sealedOn} · 考前封存`, 'forecast-date');
  date.dateTime = sealedOn;
  title.append(date, el('strong', '放榜前，先封一卦'));
  const revealed = stages.filter((stage) => stage.reveal).length;
  summary.append(title, el('span', revealed ? `${revealed} / ${stages.length} 已揭晓` : '等待揭晓', 'forecast-state'));

  const body = el('div', '', 'forecast-body');
  body.append(el('p', '初试前，给未来的自己留了两份猜测。一份取卦意，一份投硬币。等成绩出来，再回来拆开看看。'));
  const methods = el('dl', '', 'forecast-methods');
  methods.append(
    el('dt', '卦后押注'), el('dd', '按初试开场时间起梅花易数，得风泽中孚，六四动，变天泽履，再按卦意押数。'),
    el('dt', '投币取数'), el('dd', '先定各项区间，每项模拟投币六次，按比例换算。四科相加得总分，三项排名各自取数。'),
  );
  const stagesList = el('div', '', 'forecast-stages');
  if (!revealed) stagesList.classList.add('forecast-stages-sealed');
  stagesList.append(...stages.map(stagePanel));
  body.append(methods, stagesList, link('查看封存与揭晓规则', guide));
  card.append(summary, body);
  return card;
}
