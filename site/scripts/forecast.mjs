import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export async function loadForecast() {
  const file = new URL('../forecast.json', import.meta.url);
  const { sealedOn, stages, chatgpt } = JSON.parse(await readFile(file, 'utf8'));
  const { agreedOn, sealedOn: screenshotStoredOn } = chatgpt;
  return {
    sealedOn, chatgpt: { agreedOn, sealedOn: screenshotStoredOn },
    stages: stages.map((stage) => publicStage(stage, sealedOn, chatgpt)),
  };
}

function checkedSeal(id, { sha256, reveal }, sealedOn, agreedOn) {
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error(`彩蛋校验值无效 ${id}`);
  if (!reveal) return { seal: { sha256 } };

  const { releasedOn, payload } = reveal;
  if (typeof payload !== 'string' || createHash('sha256').update(payload, 'utf8').digest('hex') !== sha256) {
    throw new Error(`彩蛋原文与封存校验值不一致 ${id}`);
  }

  const proof = JSON.parse(payload);
  if (proof.version !== 1 || proof.sealedOn !== sealedOn || proof.stage !== id ||
      !/^[a-f0-9]{64}$/.test(proof.salt) || !/^\d{4}-\d{2}-\d{2}$/.test(releasedOn) || releasedOn < sealedOn ||
      (agreedOn && (proof.source !== 'ChatGPT' || proof.agreedOn !== agreedOn))) {
    throw new Error(`彩蛋揭晓日期或封存信息无效 ${id}`);
  }

  return { seal: { sha256, releasedOn, payload }, predictions: proof.predictions };
}

function numeric(value, key, unit, integer = true) {
  const valid = integer ? Number.isInteger(value) : Number.isFinite(value);
  const inRange = unit === 'percent' ? value > 0 && value <= 100 : value >= (unit === 'score' ? 0 : 1);
  if (!valid || !inRange) {
    throw new Error(`彩蛋数值无效 ${key}`);
  }
  return { value, unit };
}

function actualValues(value, item) {
  const { key, unit } = item;
  if (value == null) return [];
  if (unit === 'result') {
    if (typeof value !== 'string' || !value.trim()) throw new Error(`录取状态无效 ${key}`);
    return [{ value, unit }];
  }
  if (unit !== 'percent' || typeof value === 'number') return [numeric(value, key, unit, unit !== 'percent')];
  return ['place', 'percent'].filter((kind) => value[kind] != null)
    .map((kind) => numeric(value[kind], key, kind, kind === 'place'));
}

// Score-only extract verified on 2026-12-21. The sealed files also contain rankings.
const scores = {
  "chatgpt": {
    "politics": 67,
    "english": 73,
    "math": 116,
    "cs": 126,
    "total": 382
  },
  "hexagram": {
    "politics": 74,
    "english": 76,
    "math": 127,
    "cs": 121,
    "total": 398
  },
  "coins": {
    "politics": 69,
    "english": 81,
    "math": 112,
    "cs": 136,
    "total": 398
  }
};

function publicStage(stage, sealedOn, chatgpt) {
  const { id, title, trigger, items } = stage;
  const codex = checkedSeal(id, stage, sealedOn);
  const screenshot = checkedSeal(id, chatgpt.stages[id], chatgpt.sealedOn, chatgpt.agreedOn);
  const publicStage = { id, title, trigger, seals: { chatgpt: screenshot.seal, codex: codex.seal } };
  if (id !== 'preliminary' && !codex.predictions && !screenshot.predictions) return publicStage;

  const actual = stage.actual ?? stage.reveal?.actual ?? {};
  const entries = id === 'ranking' ? [...items, { key: 'admission', label: '最终录取结果', unit: 'result' }] : items;
  const rows = entries.map((item) => {
    const { key, label, unit } = item;
    const preview = id === 'preliminary' && unit === 'score';
    function projected(method, sealed, type) {
      const revealed = method === 'chatgpt' ? screenshot.predictions : codex.predictions;
      if (preview && revealed && sealed !== scores[method][key]) throw new Error('估分与封存原件不符');
      if (!revealed && !preview) return null;
      return numeric(sealed ?? scores[method][key], key, type);
    }
    const gpt = screenshot.predictions?.[key];
    if (unit === 'result' && screenshot.predictions && gpt !== '拟录取') {
      throw new Error('截图中的录取预测无效');
    }
    const chatgptValue = unit === 'result' ? (gpt ? { value: gpt, unit } : null)
      : projected('chatgpt', gpt, unit === 'percent' ? 'place' : unit);
    const codexValue = (method) => unit === 'result' ? null :
      projected(method, codex.predictions?.[method]?.[key], unit);
    return {
      key, label, chatgpt: chatgptValue, hexagram: codexValue('hexagram'), coins: codexValue('coins'),
      actual: actualValues(actual[key], item),
    };
  });
  return { ...publicStage, rows };
}
