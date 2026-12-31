const platforms = ['ios', 'android', 'web'];
const valid = (v) => typeof v === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v);
function older(a, b) {
  const parts = b.split('.').map(Number);
  for (const [i, n] of a.split('.').map(Number).entries()) {
    if (n !== parts[i]) return n < parts[i];
  }
  return false;
}

function validate(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Invalid policy');
  for (const [os, rule] of Object.entries(config)) {
    if (!platforms.includes(os) || !rule || typeof rule !== 'object' || Array.isArray(rule))
      throw Error('Unknown platform');
    const { notice, latest, minimum, blocked = [], appleId } = rule;
    if (
      notice &&
      !(
        typeof notice.id === 'string' &&
        /^[\w-]{1,64}$/.test(notice.id) &&
        typeof notice.title === 'string' &&
        notice.title.trim() &&
        notice.title.length <= 80 &&
        typeof notice.body === 'string' &&
        notice.body.trim() &&
        notice.body.length <= 800
      )
    )
      throw Error('Invalid notice');
    if (!Array.isArray(blocked) || blocked.length > 100) throw Error('Invalid blocked versions');
    if (latest !== undefined || minimum !== undefined || blocked.length) {
      if (
        os === 'web' ||
        !valid(latest) ||
        (os === 'ios' && (typeof appleId !== 'string' || !/^\d{6,15}$/.test(appleId))) ||
        (minimum !== undefined && (!valid(minimum) || older(latest, minimum))) ||
        !blocked.every((v) => valid(v) && older(v, latest))
      )
        throw Error('Invalid update settings');
    }
  }
  return config;
}

function decision(config, os, version) {
  if (!platforms.includes(os) || !valid(version)) return null;
  const { notice, latest, minimum, blocked = [], appleId } = config[os] || {};
  const result = {
    notice: notice ? { id: notice.id, title: notice.title, body: notice.body } : null,
  };
  if (latest && older(version, latest)) {
    result.update = {
      version: latest,
      required: !!(minimum && older(version, minimum)) || blocked.includes(version),
    };
    if (os === 'ios') result.update.appleId = String(appleId);
  }
  return result;
}
function policies() {
  let config = validate(JSON.parse(process.env.APP_POLICY_JSON || '{}'));
  let loaded = false;
  let refreshAt = 0,
    refreshing;
  const url = process.env.APP_POLICY_URL;
  if (url && new URL(url).protocol !== 'https:') throw Error('Use HTTPS for APP_POLICY_URL');
  // Optional static JSON on the website. Keep serving the last good rules during outages.
  async function refresh() {
    try {
      const source = new URL(url);
      if (source.hostname === 'raw.githubusercontent.com')
        source.searchParams.set('minute', String(Math.floor(Date.now() / 60000)));
      const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw Error();
      const text = await response.text();
      if (text.length > 20000) throw Error();
      config = validate(JSON.parse(text));
      loaded = true;
    } catch {
      console.warn('Policy refresh failed, keeping previous settings');
    } finally {
      refreshing = undefined;
    }
  }
  function ensureFresh() {
    if (url && Date.now() >= refreshAt) {
      refreshAt = Date.now() + 60000;
      refreshing = refresh();
    }
    return refreshing;
  }
  return {
    ensureFresh,
    async handle(req, res) {
      const parts = req.url.split('/');
      if (req.method !== 'GET' || parts.length !== 5) return res.writeHead(404).end();
      await ensureFresh();
      const result = decision(config, parts[3], parts[4]);
      res.writeHead(result ? 200 : 400, {
        'Content-Type': 'application/json',
        'X-Policy-Source': url ? (loaded ? 'remote' : 'fallback') : 'local',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(JSON.stringify(result));
    },
    denied(m) {
      const result = decision(config, m.platform, m.version);
      // Legacy clients have no version. Retire them once a minimum is enabled.
      return result
        ? !!result.update?.required
        : platforms.some((os) => config[os]?.minimum || config[os]?.blocked?.length);
    },
  };
}
module.exports = { policies, decision, validate };
