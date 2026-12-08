import { readFile, lstat } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { loadForecast } from './forecast.mjs';

const repo = 'https://github.com/Wayless2025/kaoyan-study-journey';
const raw = 'https://raw.githubusercontent.com/Wayless2025/kaoyan-study-journey/main';
const pathUrl = (name) => name.split('/').map(encodeURIComponent).join('/');
const workUrl = (path) => path ? `${repo}/tree/main/${pathUrl(path)}` : repo;
const archiveUrl = (path) => `${repo}/blob/main/${pathUrl(path)}`;
const subjects = ['政治', '英语一', '数学', '408'];

function parseDiary(text) {
  return text.split(/^## /m).slice(1).map((entry) => {
    const [heading, ...paragraphs] = entry.trim().split(/\n\s*\n/);
    const match = /^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(heading);
    if (!match) throw new Error(`无法识别日记标题 ${heading}`);
    const date = match.slice(1).map((part) => part.padStart(2, '0')).join('-');
    const encouragement = paragraphs.indexOf('### 一句鼓励');
    const body = encouragement < 0 ? paragraphs : paragraphs.slice(0, encouragement);
    return {
      date,
      archivedAt: body.find((part) => part.startsWith('首次归档：'))?.slice(5) ?? '',
      text: body.filter((part) => !/^(首次归档：|\*\*|——)/.test(part)),
      poem: body.find((part) => part.startsWith('**'))?.replace(/^\*\*|\*\*$/g, '') ?? '',
      attribution: body.find((part) => part.startsWith('——'))?.slice(2) ?? '',
      encouragement: encouragement >= 0 ? paragraphs.slice(encouragement + 1) : [],
    };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

function parseCheckins(text) {
  const rows = [];
  const pattern = /^\| (\d{4}-\d{2}-\d{2}) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| \[([^\]]+)\]\(([^)]+)\)/gm;
  for (const [, date, shanbay, bubei, practice, politics, imageLabel, relative] of text.matchAll(pattern)) {
    const [path, hash] = relative.split('#');
    rows.push({
      date, counts: [shanbay, bubei, practice, politics].map((part) => part.trim()),
      imageLabel, url: `${repo}/blob/main/${encodeURIComponent('背诵打卡')}/${path}${hash ? '#' + hash : ''}`,
    });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

function normalize(record) {
  const numerator = record.ratio?.[0] ?? record.score;
  const denominator = record.ratio?.[1] ?? record.maximum;
  const author = [record.teacher, record.series].filter(Boolean).join(' ');
  const orbitGroup = record.kind === '模拟题' ? author || '其他模拟题'
    : [record.variant, record.part].filter(Boolean).join(' · ') || record.kind || '待分类';
  const secondPass = /二刷/.test(record.title);
  const group = [
    record.subject, record.kind, record.kind === '模拟题' ? record.year || '' : '',
    author, record.variant ?? '', record.part ?? '',
    record.part === '阅读' ? (record.text_number ? '单篇' : '整套') : '',
    secondPass ? '二刷' : '', denominator,
  ].filter(Boolean).join(' · ');
  return {
    id: String(record.id), subject: record.subject || '待分类', kind: record.kind || '待分类',
    title: record.short || record.title, originalTitle: record.title, year: record.year ?? null,
    volume: record.volume === '—' ? null : record.volume, textNumber: record.text_number ?? null,
    score: numerator ?? null, max: denominator ?? null, scoreExpression: record.score_expression ?? null,
    secondPass, part: record.part ?? '', group,
    orbitGroup, date: record.published_at?.slice(0, 10) || '', publishedAt: record.published_at || '',
    examDate: record.exam_date?.slice(0, 10) || '', time: record.minutes ?? null, notes: record.notes ?? null,
    source: record.source,
    folder: workUrl(record.folder === '.' ? '' : record.folder),
    images: (record.images ?? []).filter(({file}) => file).map(({ file, available, bytes }) =>
      ({file, src: `${raw}/${pathUrl(file)}`, link: archiveUrl(file), available, bytes})),
  };
}

export async function buildData(repository) {
  const [manifest, diary, checkins, home, mission, forecast] = await Promise.all([
    readFile(join(repository, 'archive-manifest.json'), 'utf8').then(JSON.parse),
    readFile(join(repository, '每日记录.md'), 'utf8'),
    readFile(join(repository, '背诵打卡', 'README.md'), 'utf8'),
    readFile(join(repository, 'README.md'), 'utf8'),
    readFile(join(repository, 'site', 'mission.json'), 'utf8').then(JSON.parse),
    loadForecast(),
  ]);
  const unique = [...new Map(manifest.map((record) => [String(record.id),record])).values()];
  let missingMedia = 0;
  for (const record of unique) {
    await Promise.all((record.images ?? []).map(async (item) => {
      const file=item.file || '';
      if (!/\.(webp|png|jpe?g|avif|gif)$/i.test(file) || /[\\:]/.test(file) || file.split('/').some((part)=>!part||part==='..'||part==='.')) {
        throw new Error(`图片路径无效 ${record.id}`);
      }
      const path = resolve(repository,file);
      const rootRelative = relative(repository,path);
      if (!rootRelative || rootRelative.startsWith('..') || isAbsolute(rootRelative)) throw new Error(`图片路径无效 ${record.id}`);
      const info=await lstat(path).catch(()=>null);
      item.available=info?.isFile() ?? false;
      item.bytes=item.available ? info.size : 0;
      if (!item.available) missingMedia++;
    }));
  }
  if (missingMedia) console.warn(`归档中有 ${missingMedia} 张图片在本次检出中缺失`);
  const practices = unique.reverse().map(normalize);
  const logs = parseDiary(diary.replace(/\r\n/g, '\n'));
  const trail = parseCheckins(checkins.replace(/\r\n/g, '\n'));
  for (const [label, records] of [['日记', logs], ['打卡', trail]]) {
    if (new Set(records.map(({ date }) => date)).size !== records.length) throw new Error(`${label}日期有重复`);
  }
  if (!practices.length || !logs.length || !trail.length) throw new Error('归档数据不完整');
  const reading = ['一刷', '二刷'].map((round) => {
    const section = (home.split(`#### ${round}`)[1] ?? home.split(`### ${round}`)[1] ?? '').split(/\n#{1,4} /)[0];
    return {
      round,
      rows: [...section.matchAll(/^\| (\d{4}年) \| (.*?) \| (?:\[查看图片\]\(([^)]+)\)|—) \|\s*$/gm)].map(([, year, cells, target]) => ({
        year, cells: cells.split(' | '), url: target ? `${repo}/tree/main/${target}` : null,
      })),
    };
  });
  return {
    repo, examDate: mission.examDate, mission, subjects, practices, logs, trail, reading,
    counts: Object.fromEntries(subjects.map((subject) => [subject, practices.filter((entry) => entry.subject === subject).length])),
    images: practices.reduce((total, entry) => total + entry.images.length, 0),
    checkinUrl: archiveUrl('背诵打卡/README.md'),
    workbook: archiveUrl('背诵打卡/2026/2026年每日背诵统计.xlsx'),
    diaryUrl: archiveUrl('每日记录.md'),
    forecast: { ...forecast, guide: archiveUrl('初试彩蛋.md') },
    checkinImageCount: Number(checkins.match(/共 (\d+) 张打卡图/)?.[1] ?? 0),
  };
}
