const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const PUBLIC_DIR = __dirname;
const ADMIN_PASSWORD = 'loop26';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://mavozooclmpfspznrwun.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_GYb_4HfTwWhbDSihMcRnWw_tDp2bDqF';

const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'text/javascript; charset=UTF-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4'
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function supabaseHeaders(extra = {}) {
  return {
    'apikey': SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`,
    ...extra
  };
}

function isAuthorized(req, parsedUrl) {
  const authHeader = req.headers['authorization'];
  const pass = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : parsedUrl.searchParams.get('token');
  return pass === ADMIN_PASSWORD;
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // --- API Endpoints ---
  if (pathname === '/api/keepalive' && req.method === 'GET') {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/applications?select=id&limit=1`, {
        headers: supabaseHeaders()
      });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ ok: r.ok, supabaseStatus: r.status, timestamp: new Date().toISOString() }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (pathname === '/api/login' && req.method === 'POST') {
    try {
      const { password } = JSON.parse((await readBody(req)) || '{}');
      if (password === ADMIN_PASSWORD) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ success: true, message: 'Inloggad!' }));
      } else {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ success: false, message: 'Felaktigt lösenord' }));
      }
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ error: 'Ogiltigt format' }));
    }
    return;
  }

  if (pathname === '/api/apply' && req.method === 'POST') {
    try {
      const payload = JSON.parse((await readBody(req)) || '{}');
      const ssoName = (payload.ssoName || payload.sso_name || '').trim();
      const discord = (payload.discord || '-').trim() || '-';
      const age = (payload.age || '').trim();
      const level = (payload.level || '').trim();
      const motivation = (payload.motivation || '').trim();

      if (!ssoName || !age) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ success: false, error: 'Obligatoriska fält saknas' }));
        return;
      }

      const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/applications`, {
        method: 'POST',
        headers: supabaseHeaders({
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        }),
        body: JSON.stringify({
          sso_name: ssoName,
          discord,
          age,
          level: level || '-',
          motivation: motivation || '-',
          status: 'Ny'
        })
      });

      const dbText = await dbRes.text();
      if (!dbRes.ok) {
        console.error('Supabase insert error:', dbRes.status, dbText);
        res.writeHead(502, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ success: false, error: 'Databasen kunde inte spara ansökan just nu.' }));
        return;
      }

      let saved = null;
      try {
        const parsed = JSON.parse(dbText);
        saved = Array.isArray(parsed) ? parsed[0] : parsed;
      } catch (e) {}

      // Skicka till Discord Webhook om konfigurerat i miljövariabler
      const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
      if (webhookUrl) {
        fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'Ice Pearls Ansökningar',
            embeds: [{
              title: '✨ Ny Medlemsansökan till Ice Pearls! ✨',
              color: 0xD99CAB,
              fields: [
                { name: '👤 SSO-Namn', value: ssoName, inline: true },
                { name: '🎂 Ålder', value: age, inline: true },
                { name: '⭐ SSO-Level', value: level || '-', inline: true },
                { name: '💬 Discord', value: discord, inline: true },
                { name: '📝 Motivering', value: motivation || '-' }
              ],
              footer: { text: 'Ice Pearls • Airstar' },
              timestamp: new Date().toISOString()
            }]
          })
        }).catch(() => {});
      }

      res.writeHead(201, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ success: true, application: saved }));
    } catch (e) {
      console.error('Apply error:', e);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ success: false, error: 'Kunde inte spara ansökan' }));
    }
    return;
  }

  if (pathname === '/api/applications' && req.method === 'GET') {
    if (!isAuthorized(req, parsedUrl)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ error: 'Obehörig åtkomst' }));
      return;
    }
    try {
      const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/applications?select=*&order=created_at.desc`, {
        headers: supabaseHeaders()
      });
      const text = await dbRes.text();
      if (!dbRes.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ error: 'Kunde inte hämta ansökningar från Supabase' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': 'no-store' });
      res.end(text);
    } catch (e) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ error: 'Kunde inte nå Supabase' }));
    }
    return;
  }

  if ((pathname === '/api/applications' || pathname.startsWith('/api/applications/')) && req.method === 'PATCH') {
    if (!isAuthorized(req, parsedUrl)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ error: 'Obehörig' }));
      return;
    }
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const id = pathname.startsWith('/api/applications/')
        ? pathname.replace('/api/applications/', '')
        : (body.id || parsedUrl.searchParams.get('id'));
      const status = body.status;

      if (!id || !status) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ error: 'ID och status krävs' }));
        return;
      }

      const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/applications?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: supabaseHeaders({
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        }),
        body: JSON.stringify({ status })
      });
      const text = await dbRes.text();
      if (!dbRes.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ error: 'Kunde inte uppdatera status i Supabase' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ success: true, data: JSON.parse(text || '[]') }));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ error: 'Felaktig begäran' }));
    }
    return;
  }

  if ((pathname === '/api/applications' || pathname.startsWith('/api/applications/')) && req.method === 'DELETE') {
    if (!isAuthorized(req, parsedUrl)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ error: 'Obehörig' }));
      return;
    }
    try {
      const id = pathname.startsWith('/api/applications/')
        ? pathname.replace('/api/applications/', '')
        : parsedUrl.searchParams.get('id');

      if (!id) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ error: 'ID krävs' }));
        return;
      }

      const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/applications?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: supabaseHeaders()
      });
      if (!dbRes.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ error: 'Kunde inte ta bort ansökan i Supabase' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ success: true }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ error: 'Serverfel vid borttagning' }));
    }
    return;
  }

  // --- Static File Serving ---
  let reqPath = decodeURI(pathname);
  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  } else if (reqPath === '/admin') {
    reqPath = '/admin.html';
  }

  const filePath = path.join(PUBLIC_DIR, reqPath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=UTF-8' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500);
        res.end('Server Error');
      }
    } else {
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}/`);
});
