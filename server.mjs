import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || '/data';
const DB_FILE = path.join(DATA_DIR, 'daymark.json');
const APP_DIR = path.resolve('app');
const MAX_BODY = 1024 * 1024;
const allowedOffsets = new Set([0, 5, 15, 60, 1440]);
const repeatValues = new Set(['none', 'daily', 'weekdays', 'weekly', 'monthly']);
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json', '.json':'application/json' };

await fs.mkdir(DATA_DIR, { recursive: true });
let db = await readDb();
const vapid = await loadVapid();
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', vapid.publicKey, vapid.privateKey);

async function readDb() {
  try { return JSON.parse(await fs.readFile(DB_FILE, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return { clients: {} }; }
}
async function saveDb() {
  const temp = DB_FILE + '.tmp';
  await fs.writeFile(temp, JSON.stringify(db), { mode: 0o600 });
  await fs.rename(temp, DB_FILE);
}
async function loadVapid() {
  const file = path.join(DATA_DIR, 'vapid.json');
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const keys = webpush.generateVAPIDKeys();
    await fs.writeFile(file, JSON.stringify(keys), { mode: 0o600, flag: 'wx' });
    return keys;
  }
}
function json(res, status, value) {
  res.writeHead(status, { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' });
  res.end(JSON.stringify(value));
}
function sameOrigin(req) {
  const origin = req.headers.origin;
  return !origin || origin === `https://${req.headers.host}` || origin === `http://${req.headers.host}`;
}
async function body(req) {
  let value = '';
  for await (const chunk of req) {
    value += chunk;
    if (value.length > MAX_BODY) throw Object.assign(new Error('Request is too large.'), { status:413 });
  }
  try { return value ? JSON.parse(value) : {}; }
  catch { throw Object.assign(new Error('Invalid JSON.'), { status:400 }); }
}
function clientFor(req) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  return token && db.clients[token] ? [token, db.clients[token]] : null;
}
function isoDate(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : '';
}
function nextEvent(value, repeat) {
  const next = new Date(value);
  if (repeat === 'daily') next.setDate(next.getDate() + 1);
  else if (repeat === 'weekdays') { do { next.setDate(next.getDate() + 1); } while (next.getDay() === 0 || next.getDay() === 6); }
  else if (repeat === 'weekly') next.setDate(next.getDate() + 7);
  else if (repeat === 'monthly') next.setMonth(next.getMonth() + 1);
  return next.toISOString();
}
function normalizeReminder(input, previous) {
  const id = String(input.id || '').slice(0, 120);
  const eventAt = isoDate(input.eventAt);
  if (!id || !eventAt) return null;
  const repeat = repeatValues.has(input.repeat) ? input.repeat : 'none';
  const offset = allowedOffsets.has(Number(input.reminderOffset)) ? Number(input.reminderOffset) : 0;
  const sameSchedule = previous && (eventAt === previous.sourceEventAt || eventAt === previous.eventAt)
    && previous.reminderOffset === offset && previous.repeat === repeat;
  const snoozeUntil = isoDate(input.snoozeUntil);
  let lastFiredAt = sameSchedule ? previous.lastFiredAt : '';
  let effectiveEventAt = sameSchedule ? previous.eventAt : eventAt;
  const effectiveSnooze = snoozeUntil || (sameSchedule ? previous.snoozeUntil : '');
  let nextAt = effectiveSnooze || new Date(Date.parse(effectiveEventAt) - offset * 60000).toISOString();
  const reportedFiredAt = isoDate(input.notifiedFor);
  if (!effectiveSnooze && reportedFiredAt && reportedFiredAt === nextAt) {
    lastFiredAt = nextAt;
    if (repeat === 'none') nextAt = '';
    else {
      do {
        effectiveEventAt = nextEvent(effectiveEventAt, repeat);
        nextAt = new Date(Date.parse(effectiveEventAt) - offset * 60000).toISOString();
      } while (Date.parse(nextAt) <= Date.now());
    }
  } else if (lastFiredAt && repeat === 'none' && !effectiveSnooze) {
    nextAt = '';
  }
  return {
    id, title: String(input.title || 'Reminder').slice(0, 160), repeat, reminderOffset: offset,
    eventAt: effectiveEventAt, sourceEventAt: sameSchedule ? previous.sourceEventAt : eventAt,
    snoozeUntil: effectiveSnooze, lastFiredAt, nextAt
  };
}
function dueTasks(client, now) {
  return Object.values(client.reminders || {}).filter(task => task.nextAt && Date.parse(task.nextAt) <= now && task.lastFiredAt !== task.nextAt);
}
async function deliverDue() {
  const now = Date.now();
  let changed = false;
  for (const [token, client] of Object.entries(db.clients)) {
    for (const reminder of dueTasks(client, now)) {
      const firedAt = reminder.nextAt;
      try {
        await webpush.sendNotification(client.subscription, JSON.stringify({
          title: 'Daymark reminder', body: reminder.title, tag: 'daymark-' + reminder.id, url: './'
        }), { TTL: 3600 });
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          delete db.clients[token]; changed = true; break;
        }
        console.error('Push delivery failed:', error.statusCode || error.message);
        continue;
      }
      reminder.lastFiredAt = firedAt;
      reminder.snoozeUntil = '';
      client.fired = [...(client.fired || []), { id: reminder.id, firedAt, eventAt: reminder.eventAt }].slice(-100);
      if (reminder.repeat === 'none') reminder.nextAt = '';
      else {
        do {
          reminder.eventAt = nextEvent(reminder.eventAt, reminder.repeat);
          reminder.nextAt = new Date(Date.parse(reminder.eventAt) - reminder.reminderOffset * 60000).toISOString();
        } while (Date.parse(reminder.nextAt) <= now);
      }
      changed = true;
    }
  }
  if (changed) await saveDb();
}

const server = createServer(async (req, res) => {
  try {
    if (!sameOrigin(req)) return json(res, 403, { error:'Cross-origin requests are not allowed.' });
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok:true });
    if (req.method === 'GET' && url.pathname === '/api/config') return json(res, 200, { publicKey:vapid.publicKey });

    if (req.method === 'POST' && url.pathname === '/api/subscribe') {
      const value = await body(req);
      if (!value.subscription?.endpoint?.startsWith('https://') || !value.subscription?.keys?.p256dh || !value.subscription?.keys?.auth) {
        return json(res, 400, { error:'A valid browser push subscription is required.' });
      }
      const token = randomBytes(32).toString('base64url');
      db.clients[token] = { subscription:value.subscription, reminders:{}, fired:[] };
      await saveDb();
      return json(res, 201, { token });
    }

    if (req.method === 'POST' && url.pathname === '/api/sync') {
      const pair = clientFor(req);
      if (!pair) return json(res, 401, { error:'Enable closed-page alerts again to reconnect this device.' });
      const [token, client] = pair;
      const value = await body(req);
      if (!Array.isArray(value.reminders) || value.reminders.length > 500) return json(res, 400, { error:'Invalid reminder list.' });
      const old = client.reminders || {}, next = {};
      for (const input of value.reminders) {
        if (input.done || input.archived) continue;
        const reminder = normalizeReminder(input, old[String(input.id)]);
        if (reminder) next[reminder.id] = reminder;
      }
      client.reminders = next;
      await saveDb();
      return json(res, 200, { reminders:Object.values(next).map(({id,eventAt,lastFiredAt})=>({id,eventAt,lastFiredAt})), fired:client.fired || [] });
    }

    if (req.method === 'POST' && url.pathname === '/api/unsubscribe') {
      const pair = clientFor(req);
      if (!pair) return json(res, 401, { error:'This device is not connected.' });
      delete db.clients[pair[0]];
      await saveDb();
      return json(res, 200, { ok:true });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 404, { error:'Not found.' });
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const file = path.resolve(APP_DIR, '.' + pathname);
    if (file !== APP_DIR && !file.startsWith(APP_DIR + path.sep)) return json(res, 403, { error:'Forbidden.' });
    try {
      const data = await fs.readFile(file);
      res.writeHead(200, { 'content-type':mime[path.extname(file)] || 'application/octet-stream', 'cache-control':path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch { json(res, 404, { error:'Not found.' }); }
  } catch (error) {
    json(res, error.status || 500, { error:error.status ? error.message : 'Server error.' });
  }
});

setInterval(() => deliverDue().catch(error => console.error('Reminder scheduler failed:', error.message)), 15000);
server.listen(PORT, '0.0.0.0', () => console.log(`Daymark listening on port ${PORT}`));
