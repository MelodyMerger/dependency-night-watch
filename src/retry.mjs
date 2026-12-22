import { log as defaultLog } from './logger.mjs';

function parseDelay(response, bodyText) {
  let delaySec = null;
  const retryAfter = response.headers.get('Retry-After');
  if (retryAfter) {
    const parsed = Number(retryAfter);
    if (!Number.isNaN(parsed)) {
      delaySec = parsed;
    } else {
      const dateVal = Date.parse(retryAfter);
      if (!Number.isNaN(dateVal)) {
        delaySec = Math.max(0, Math.round((dateVal - Date.now()) / 1000));
      }
    }
  }

  if (delaySec === null && bodyText) {
    const jsonMatch = bodyText.match(/"retryDelay"\s*:\s*"([0-9]+(?:\.[0-9]+)?)s"/i) || bodyText.match(/"retryDelay"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (jsonMatch) {
      delaySec = Number(jsonMatch[1]);
    } else {
      const retryInMatch = bodyText.match(/retry\s+in\s+([0-9]+(?:\.[0-9]+)?)s/i) || bodyText.match(/retryDelay[^0-9]*([0-9]+(?:\.[0-9]+)?)/i);
      if (retryInMatch) {
        delaySec = Number(retryInMatch[1]);
      }
    }
  }
  return delaySec;
}

export function createRetryingFetch(baseFetch = globalThis.fetch, sleep = (ms) => new Promise(r => setTimeout(r, ms)), logFn = defaultLog) {
  return async (url, options = {}) => {
    const defaultDelays = [20, 40, 60, 90, 90];
    for (let attempt = 1; attempt <= 5; attempt++) {
      let response;
      try {
        response = await baseFetch(url, options);
      } catch (err) {
        if (attempt === 5) throw err;
        const waitSec = defaultDelays[attempt - 1] || 90;
        logFn('system', `network error, waiting ${waitSec}s (try ${attempt + 1} of 5): ${err.message}`);
        await sleep(waitSec * 1000);
        continue;
      }

      if ([429, 500, 502, 503].includes(response.status)) {
        if (attempt === 5) {
          return response;
        }
        const cloned = response.clone();
        let bodyText = '';
        try {
          bodyText = await cloned.text();
        } catch (err) {
          logFn('system', `Failed to read error body: ${err.message}`);
        }

        const delaySec = parseDelay(response, bodyText);
        let waitSec = 0;
        if (delaySec !== null && !Number.isNaN(delaySec)) {
          waitSec = Math.round(delaySec + 2);
        } else {
          waitSec = defaultDelays[attempt - 1] || 90;
        }

        if (waitSec > 90) {
          waitSec = 90;
        }

        const nextTry = attempt + 1;
        logFn('system', `model busy, waiting ${waitSec}s (try ${nextTry} of 5)`);
        await sleep(waitSec * 1000);
        continue;
      }

      return response;
    }
  };
}
