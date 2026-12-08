import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export async function loadForecast() {
  const file = new URL('../forecast.json', import.meta.url);
  const { sealedOn, stages } = JSON.parse(await readFile(file, 'utf8'));
  return { sealedOn, stages: stages.map((stage) => publicStage(stage, sealedOn)) };
}

function publicStage({ id, title, trigger, sha256, items, reveal }, sealedOn) {
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error(`彩蛋校验值无效 ${id}`);
  const stage = { id, title, trigger, sha256, items };
  if (!reveal) return stage;

  const { releasedOn, payload, actual = {} } = reveal;
  if (typeof payload !== 'string' || createHash('sha256').update(payload, 'utf8').digest('hex') !== sha256) {
    throw new Error(`彩蛋原文与封存校验值不一致 ${id}`);
  }

  const proof = JSON.parse(payload);
  if (proof.version !== 1 || proof.sealedOn !== sealedOn || proof.stage !== id ||
      !/^[a-f0-9]{64}$/.test(proof.salt) || !/^\d{4}-\d{2}-\d{2}$/.test(releasedOn) || releasedOn < sealedOn) {
    throw new Error(`彩蛋揭晓日期或封存信息无效 ${id}`);
  }

  const rows = items.map(({ key, label, unit }) => {
    const hexagram = proof.predictions?.hexagram?.[key];
    const coins = proof.predictions?.coins?.[key];
    const result = actual[key] ?? null;
    if (!Number.isInteger(hexagram) || !Number.isInteger(coins) ||
        (result !== null && !Number.isFinite(result))) throw new Error(`彩蛋数值无效 ${id}/${key}`);
    return { label, unit, hexagram, coins, actual: result };
  });
  return { ...stage, reveal: { releasedOn, payload, rows } };
}
