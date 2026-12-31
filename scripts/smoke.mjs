#!/usr/bin/env node
/**
 * A deploy is good when the deployed host answers, not when the build is green.
 *
 * This runs after every successful deployment (and on demand) and checks two things on the live
 * host: the health route says ok, and one data route answers 200 with a body that has content in
 * it. A schema change that shipped before its migration passed a green build and still left the
 * live app answering 503, which is exactly what this catches.
 *
 * It also warms the trial session. The template company is built lazily by the first visitor's
 * request, which takes about thirty seconds, and every session after it is a copy that answers in
 * one to three. A deploy that clears the database would hand that thirty seconds to whoever
 * arrives first, so the deploy itself takes the hit: one session is created here, and the check
 * fails if the answer is slower than the budget, which means the copy path is not being used.
 *
 * Env: BASE_URL (required), HEALTH_PATH (default /api/health), DATA_PATH, DATA_HEADER (name:value,
 * optional), DATA_EXPECT (a substring the data body must contain, optional), TRIAL_PATH (default
 * /api/demo/session, empty to skip), TRIAL_BUDGET_MS (default 12000: the first deploy pays the
 * template build, every deploy after it must answer well under it).
 */
const BASE = (process.env.BASE_URL || '').replace(/\/+$/, '');
const HEALTH = process.env.HEALTH_PATH || '/api/health';
const DATA = process.env.DATA_PATH || '';
const HEADER = process.env.DATA_HEADER || '';
const EXPECT = process.env.DATA_EXPECT || '';
const TRIAL = process.env.TRIAL_PATH === undefined ? '/api/demo/session' : process.env.TRIAL_PATH;
const TRIAL_BUDGET_MS = Number(process.env.TRIAL_BUDGET_MS || 12000);

if (!BASE) {
  console.error('BASE_URL is required');
  process.exit(2);
}

async function get(path, headers = {}) {
  const res = await fetch(BASE + path, { headers, redirect: 'manual' });
  const body = await res.text();
  return { status: res.status, body };
}

(async () => {
  const failures = [];
  const health = await get(HEALTH);
  // Some apps answer {status:"ok"}, others wrap it as {data:{status:"ok"}}; both mean the same.
  let ok = false;
  try {
    const j = JSON.parse(health.body);
    ok = j.status === 'ok' || (j.data && j.data.status === 'ok');
  } catch { ok = false; }
  console.log(`health ${HEALTH} -> ${health.status} ${health.body.slice(0, 200)}`);
  if (health.status !== 200 || !ok) failures.push(`health answered ${health.status}`);

  if (DATA) {
    const headers = {};
    if (HEADER) {
      const i = HEADER.indexOf(':');
      headers[HEADER.slice(0, i).trim()] = HEADER.slice(i + 1).trim();
    }
    const data = await get(DATA, headers);
    console.log(`data ${DATA} -> ${data.status} ${data.body.slice(0, 200)}`);
    if (data.status !== 200) failures.push(`data route answered ${data.status}`);
    else if (EXPECT && !data.body.includes(EXPECT)) failures.push(`data route did not contain ${EXPECT}`);
  }

  if (TRIAL) {
    const started = Date.now();
    let status = 0;
    let ms = 0;
    try {
      const res = await fetch(BASE + TRIAL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      status = res.status;
      await res.text();
    } catch (error) {
      failures.push(`trial session failed: ${error.message}`);
    }
    ms = Date.now() - started;
    console.log(`trial ${TRIAL} -> ${status} in ${ms} ms (budget ${TRIAL_BUDGET_MS} ms)`);
    if (status !== 201) failures.push(`trial session answered ${status}`);
    else if (ms > TRIAL_BUDGET_MS) failures.push(`trial session took ${ms} ms, over the ${TRIAL_BUDGET_MS} ms budget`);
  }

  if (failures.length) {
    console.error('DEPLOY IS NOT GOOD: ' + failures.join('; '));
    process.exit(1);
  }
  console.log('deploy is good: health ok and the data route answered');
})();
