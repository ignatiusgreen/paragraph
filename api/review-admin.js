// Owner side of the Review Portal. Reached only through middleware.js, which requires the archive password.
const crypto = require('crypto');
const { cf, db, enc, clean, ready, normalizeVideoUrl, downloadUrl, send, readBody, streamUrl, streamKick, streamRefresh, expireLinks, parseExpiry } = require('./_db');

const NOTE_COLS = 'id,review_id,parent_id,author_name,author_email,is_team,timecode,body,resolved,created_at,edited_at';
const isId = (s) => /^[0-9a-f-]{36}$/i.test(String(s || ''));

module.exports = async function handler(req, res) {
  try {
    if (!ready()) return send(res, 503, { error: 'Add SUPABASE_SERVICE_KEY in Vercel to turn the review portal on.' });
    const url = new URL(req.url, 'http://x');

    if (req.method === 'GET') {
      if (url.searchParams.get('links')) {   // every link made for one video, with its own all-time numbers
        const id = url.searchParams.get('links');
        if (!isId(id)) return send(res, 400, { error: 'Bad id' });
        const root = await db('GET', 'reviews?id=eq.' + id + '&select=id,source_id&limit=1');
        if (!root || !root[0]) return send(res, 404, { error: 'Not found' });
        await expireLinks();
        const rid = root[0].source_id || root[0].id;
        const links = await db('GET', 'reviews?or=(id.eq.' + rid + ',source_id.eq.' + rid + ')&select=id,token,source_id,recipient,allow_feedback,allow_download,expires_at,status,kind,created_at&order=created_at.asc&limit=200');
        const ids = links.map((l) => l.id);
        const ev = ids.length ? await db('GET', 'review_views?review_id=in.(' + ids.join(',') + ')&select=review_id,event,created_at&order=created_at.desc&limit=20000') : [];
        const st = {}; ids.forEach((i) => { st[i] = { views: 0, plays: 0, downloads: 0, last: null }; });
        ev.forEach((e) => { const x = st[e.review_id]; if (!x) return; if (e.event === 'view') { x.views++; if (!x.last) x.last = e.created_at; } else if (e.event === 'play') x.plays++; else if (e.event === 'download') x.downloads++; });
        return send(res, 200, { root: rid, links: links.map((l) => Object.assign(l, st[l.id])) });
      }
      if (url.searchParams.get('analytics')) {   // views, plays and downloads for the last 30 days
        const since = new Date(Date.now() - 30 * 86400000).toISOString();
        const [reviews, projects, notes, views] = await Promise.all([
          db('GET', 'reviews?select=id,title,label,kind,project_id,recipient,source_id&order=created_at.desc&limit=500'),
          db('GET', 'review_projects?select=id,name&limit=300'),
          db('GET', 'review_notes?select=review_id,resolved,parent_id&limit=5000'),
          db('GET', 'review_views?select=review_id,event,created_at&created_at=gte.' + enc(since) + '&limit=20000'),
        ]);
        const pn = {}; projects.forEach((p) => { pn[p.id] = p.name; });
        const by = {}; reviews.forEach((r) => { by[r.id] = { id: r.id, root: r.source_id || r.id, recipient: r.recipient || null, title: r.title, label: r.label, kind: r.kind, project: r.project_id ? pn[r.project_id] || null : null, views: 0, plays: 0, downloads: 0, open: 0 }; });
        notes.forEach((n) => { const r = by[n.review_id]; if (r && !n.parent_id && !n.resolved) r.open++; });
        const days = []; const idx = {};
        for (let i = 29; i >= 0; i--) { const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); idx[d] = days.length; days.push({ d, views: 0 }); }
        const tot = { views: 0, plays: 0, downloads: 0 };
        views.forEach((v) => {
          const r = by[v.review_id]; if (!r) return;
          if (v.event === 'view') { r.views++; tot.views++; const k = idx[String(v.created_at).slice(0, 10)]; if (k !== undefined) days[k].views++; }
          else if (v.event === 'play') { r.plays++; tot.plays++; }
          else if (v.event === 'download') { r.downloads++; tot.downloads++; }
        });
        return send(res, 200, { totals: tot, days, videos: Object.values(by).sort((x, y) => y.views - x.views || y.plays - x.plays) });
      }
      if (url.searchParams.get('vimeo')) {   // owner-only: every video in the Vimeo library with its best download link (links expire after a few hours)
        const token = process.env.VIMEO_TOKEN;
        if (!token) return send(res, 503, { error: 'VIMEO_TOKEN isn’t set in Vercel.' });
        const out = [];
        let next = '/me/videos?per_page=100&fields=uri,name,download.link,download.quality,download.size,download.type,download.width,download.height';
        for (let i = 0; next && i < 10; i++) {
          const r = await fetch('https://api.vimeo.com' + next, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.vimeo.*+json;version=3.4' } });
          if (!r.ok) return send(res, 502, { error: 'Vimeo said ' + r.status + '. The token needs the video_files scope.' });
          const j = await r.json();
          (j.data || []).forEach((v) => {
            const id = String(v.uri || '').split('/').pop();
            const files = (v.download || []).filter((d) => d.link).sort((a, b) => (b.size || 0) - (a.size || 0));
            const best = files.find((d) => d.quality === 'source') || files[0];
            out.push({ id, name: v.name, size: best ? best.size : null, quality: best ? best.quality : null, url: best ? best.link : null });
          });
          next = j.paging && j.paging.next;
        }
        const body = { total: out.length, missing: out.filter((v) => !v.url).length, videos: out };
        if (url.searchParams.get('file')) {   // open /api/review-admin?vimeo=1&file=1 while signed in and the list downloads as a file
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="vimeo-manifest.json"');
          res.setHeader('Cache-Control', 'no-store');
          return res.end(JSON.stringify(body, null, 1));
        }
        return send(res, 200, body);
      }
      const statsFor = url.searchParams.get('reelstats');
      if (statsFor) {   // a reel's analytics, for the sidebar's rollover panel
        if (!/^[0-9a-f-]{36}$/i.test(statsFor)) return send(res, 400, { error: 'Bad reel' });
        const evs = await db('GET', 'reel_events?reel_id=eq.' + statsFor + '&select=kind,video_id,visitor,seconds,country,city,created_at&order=created_at.desc&limit=5000') || [];
        const views = evs.filter((e) => e.kind === 'view');
        const per = {};
        evs.forEach((e) => {
          if (!e.video_id || e.kind === 'view') return;
          const p = per[e.video_id] || (per[e.video_id] = { id: e.video_id, plays: 0, seconds: 0, downloads: 0 });
          if (e.kind === 'play') p.plays++; else if (e.kind === 'watch') p.seconds += e.seconds || 0; else if (e.kind === 'download') p.downloads++;
        });
        const ids = Object.keys(per);
        const titles = ids.length ? await db('GET', 'site_videos?vimeo_id=in.(' + ids.map(enc).join(',') + ')&select=vimeo_id,title&limit=200') : [];
        (titles || []).forEach((t) => { if (per[t.vimeo_id]) per[t.vimeo_id].title = t.title; });
        const places = {};
        views.forEach((e) => { const k = [e.city, e.country].filter(Boolean).join(', '); if (k) places[k] = (places[k] || 0) + 1; });
        const day = (d) => d.slice(0, 10);
        const since = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10);
        const daily = {};
        views.forEach((e) => { if (day(e.created_at) >= since) daily[day(e.created_at)] = (daily[day(e.created_at)] || 0) + 1; });
        return send(res, 200, {
          views: views.length,
          viewers: new Set(views.map((e) => e.visitor).filter(Boolean)).size,
          plays: evs.filter((e) => e.kind === 'play').length,
          seconds: evs.filter((e) => e.kind === 'watch').reduce((a, e) => a + (e.seconds || 0), 0),
          downloads: evs.filter((e) => e.kind === 'download').length,
          first: views.length ? views[views.length - 1].created_at : null,
          last: views.length ? views[0].created_at : null,
          lastPlace: views.length ? [views[0].city, views[0].country].filter(Boolean).join(', ') : null,
          videos: Object.values(per).sort((a, b) => b.plays - a.plays || b.seconds - a.seconds).slice(0, 6),
          places: Object.entries(places).sort((a, b) => b[1] - a[1]).slice(0, 4),
          daily,
        });
      }
      if (url.searchParams.get('reels')) {   // saved custom reels
        const reels = await db('GET', 'reels?select=id,token,slug,title,nickname,client,vimeo_ids,allow_download,created_at&order=created_at.desc&limit=300');
        return send(res, 200, { reels });
      }
      if (url.searchParams.get('site')) {   // Website Videos section: every video on paragraphfilms.com
        const videos = await db('GET', 'site_videos?select=id,vimeo_id,title,grp,area,pages,video_url,thumb_url,stream_uid,stream_status,tags,sort&order=sort.asc&limit=1000');
        await streamRefresh('site_videos', videos);
        (videos || []).forEach((v) => { if (v.stream_uid && v.stream_status === 'ready') v.stream_url = streamUrl(v.stream_uid); });
        return send(res, 200, { videos });
      }
      const id = url.searchParams.get('id');
      if (id) {
        if (!isId(id)) return send(res, 400, { error: 'Bad id' });
        const notes = await db('GET', 'review_notes?review_id=eq.' + id + '&select=' + NOTE_COLS + '&order=created_at.asc&limit=1000');
        return send(res, 200, { notes });
      }
      const REV = 'id,token,source_id,recipient,allow_feedback,allow_download,expires_at,stream_uid,stream_status,title,client,video_url,status,kind,label,project_id,request_status,requested_name,requested_email,requested_message,requested_at,created_at';
      await expireLinks();
      const projects = await db('GET', 'review_projects?select=id,name,client,created_at&order=created_at.desc&limit=300');
      let reviews = await db('GET', 'reviews?select=' + REV + '&order=created_at.desc&limit=500');
      const notes = await db('GET', 'review_notes?select=review_id,resolved,parent_id&limit=5000');
      await streamRefresh('reviews', reviews);
      const stat = {};
      notes.forEach((n) => { const s = stat[n.review_id] || (stat[n.review_id] = { open: 0, done: 0 }); if (!n.parent_id) { if (n.resolved) s.done++; else s.open++; } });
      const nlinks = {}; reviews.forEach((r) => { if (r.source_id) nlinks[r.source_id] = (nlinks[r.source_id] || 0) + 1; });
      const live = {}; const nowT = Date.now();
      reviews.forEach((r) => { if (r.status === 'open' && !(r.expires_at && new Date(r.expires_at).getTime() <= nowT)) { const k = r.source_id || r.id; live[k] = (live[k] || 0) + 1; } });
      reviews = reviews.filter((r) => !r.source_id);   // tracked copies live inside their video's detail panel
      return send(res, 200, { projects, reviews: reviews.map((r) => Object.assign(r, { links: nlinks[r.id] || 0, active_links: live[r.id] || 0, open: (stat[r.id] || {}).open || 0, done: (stat[r.id] || {}).done || 0 })) });
    }

    if (req.method === 'POST') {
      const b = await readBody(req);
      const a = b.action;

      if (a === 'create') {
        const title = clean(b.title, 140), client = clean(b.client, 140), video = normalizeVideoUrl(b.video_url);
        if (!title) return send(res, 400, { error: 'Give the review a title.' });
        if (!video) return send(res, 400, { error: 'The video link must be a full https:// link to an MP4 file.' });
        const token = crypto.randomBytes(18).toString('base64url');
        const kind = b.kind === 'presentation' ? 'presentation' : 'review';
        const label = clean(b.label, 40) || null;
        const project_id = isId(b.project_id) ? b.project_id : null;
        const row = await db('POST', 'reviews?select=id,token,title,client,video_url,status,kind,label,project_id,created_at', { token, title, client: client || null, video_url: video, kind, label, project_id, recipient: clean(b.recipient, 120) || null, allow_feedback: b.allow_feedback !== false, allow_download: b.allow_download !== false, expires_at: (parseExpiry(b.expires_at).value || null) }, 'return=representation');
        Object.assign(row[0], await streamKick('reviews', row[0].id, video, title));   // send to fast hosting right away
        return send(res, 200, { review: row[0] });
      }
      if (a === 'update') {
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        const patch = {};
        if (b.status === 'open' || b.status === 'closed') patch.status = b.status;
        if (b.title !== undefined) { patch.title = clean(b.title, 140); if (!patch.title) return send(res, 400, { error: 'Title can’t be empty.' }); }
        if (b.client !== undefined) patch.client = clean(b.client, 140) || null;
        if (b.kind === 'review' || b.kind === 'presentation') patch.kind = b.kind;
        if (b.recipient !== undefined) patch.recipient = clean(b.recipient, 120) || null;
        if (typeof b.allow_feedback === 'boolean') patch.allow_feedback = b.allow_feedback;
        if (typeof b.allow_download === 'boolean') patch.allow_download = b.allow_download;
        if (b.expires_at !== undefined) { const ex = parseExpiry(b.expires_at); if (!ex.ok) return send(res, 400, { error: 'That date isn’t valid.' }); patch.expires_at = ex.value; if (ex.value && new Date(ex.value) > new Date() && b.status === undefined) patch.status = 'open'; if (ex.value && new Date(ex.value) <= new Date()) patch.status = 'closed'; }
        if (b.label !== undefined) patch.label = clean(b.label, 40) || null;
        if (b.project_id !== undefined) patch.project_id = isId(b.project_id) ? b.project_id : null;
        if (b.video_url !== undefined) { const v = normalizeVideoUrl(b.video_url); if (!v) return send(res, 400, { error: 'The video link must be a full https:// link.' }); patch.video_url = v; }
        if (patch.video_url) { patch.stream_uid = null; patch.stream_status = null; }
        await db('PATCH', 'reviews?id=eq.' + b.id, patch);
        if (patch.status === 'open' && b.expires_at === undefined) await db('PATCH', 'reviews?id=eq.' + b.id + '&expires_at=lt.' + encodeURIComponent(new Date().toISOString()), { expires_at: null }).catch(() => {});   // reopening an expired link clears the old date
        if (patch.video_url) { const cur = await db('GET', 'reviews?id=eq.' + b.id + '&select=title&limit=1'); await streamKick('reviews', b.id, patch.video_url, cur && cur[0] && cur[0].title); }
        return send(res, 200, { ok: true });
      }
      if (a === 'duplicate') {   // a new link to the same video, for one recipient, tracked separately
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        const src = await db('GET', 'reviews?id=eq.' + b.id + '&select=title,client,video_url,label,project_id,source_id,stream_uid,stream_status,id&limit=1');
        if (!src || !src[0]) return send(res, 404, { error: 'Not found' });
        const root = src[0].source_id || src[0].id;
        const have = await db('GET', 'reviews?source_id=eq.' + root + '&select=id&limit=200');
        if ((have || []).length >= 100) return send(res, 400, { error: 'That’s a lot of links for one video. Delete some you no longer need.' });
        const recipient = clean(b.recipient, 120);
        if (!recipient) return send(res, 400, { error: 'Say who this link is for so you can tell the numbers apart.' });
        const token = crypto.randomBytes(18).toString('base64url');
        const x = src[0];
        const row = await db('POST', 'reviews?select=id,token,recipient,allow_feedback,created_at', { token, title: x.title, client: x.client, video_url: x.video_url, label: x.label, project_id: x.project_id, kind: 'presentation', source_id: root, recipient, allow_feedback: b.allow_feedback !== false, allow_download: b.allow_download !== false, expires_at: (parseExpiry(b.expires_at).value || null), stream_uid: x.stream_uid, stream_status: x.stream_status }, 'return=representation');
        return send(res, 200, { link: row[0] });
      }
      if (a === 'delete') {
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        await db('DELETE', 'reviews?id=eq.' + b.id);
        return send(res, 200, { ok: true });
      }
      if (a === 'resolve') {
        if (!isId(b.note_id)) return send(res, 400, { error: 'Bad id' });
        await db('PATCH', 'review_notes?id=eq.' + b.note_id, { resolved: !!b.resolved });
        return send(res, 200, { ok: true });
      }
      if (a === 'delete_note') {
        if (!isId(b.note_id)) return send(res, 400, { error: 'Bad id' });
        await db('DELETE', 'review_notes?id=eq.' + b.note_id);
        return send(res, 200, { ok: true });
      }
      if (a === 'note') {   // a note or reply from the Paragraph team
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        const body = clean(b.body, 3000);
        if (!body) return send(res, 400, { error: 'Write something first.' });
        let parent = null;
        if (b.parent_id) {
          if (!isId(b.parent_id)) return send(res, 400, { error: 'Bad id' });
          const p = await db('GET', 'review_notes?id=eq.' + b.parent_id + '&review_id=eq.' + b.id + '&select=id,parent_id&limit=1');
          if (!p || !p[0]) return send(res, 400, { error: 'That note no longer exists.' });
          parent = p[0].parent_id || p[0].id;
        }
        const row = await db('POST', 'review_notes?select=' + NOTE_COLS, { review_id: b.id, parent_id: parent, author_name: clean(b.name, 80) || 'Paragraph', is_team: true, body }, 'return=representation');
        return send(res, 200, { note: row[0] });
      }
      if (a === 'request') {   // approve or decline a viewer's request to leave notes
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        if (b.decision === 'approve') await db('PATCH', 'reviews?id=eq.' + b.id, { kind: 'review', request_status: 'approved' });
        else await db('PATCH', 'reviews?id=eq.' + b.id, { request_status: 'declined' });
        return send(res, 200, { ok: true });
      }
      if (a === 'project_create') {
        const name = clean(b.name, 140);
        if (!name) return send(res, 400, { error: 'Give the project a name.' });
        const row = await db('POST', 'review_projects?select=id,name,client,created_at', { name, client: clean(b.client, 140) || null }, 'return=representation');
        return send(res, 200, { project: row[0] });
      }
      if (a === 'project_update') {
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        const patch = {};
        if (b.name !== undefined) { patch.name = clean(b.name, 140); if (!patch.name) return send(res, 400, { error: 'Name can’t be empty.' }); }
        if (b.client !== undefined) patch.client = clean(b.client, 140) || null;
        await db('PATCH', 'review_projects?id=eq.' + b.id, patch);
        return send(res, 200, { ok: true });
      }
      if (a === 'project_delete') {   // videos stay, they just leave the folder
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        await db('DELETE', 'review_projects?id=eq.' + b.id);
        return send(res, 200, { ok: true });
      }
      if (a === 'site_upload_start') {   // Upload video: make a library row and a Cloudflare Stream upload link the browser sends the file to (tus, in pieces)
        const token = process.env.CLOUDFLARE_API_TOKEN, acct = process.env.CLOUDFLARE_ACCOUNT_ID;
        if (!token || !acct) return send(res, 503, { error: 'Video hosting isn’t set up (Cloudflare keys missing).' });
        const size = Math.floor(Number(b.size));
        if (!(size > 0) || size > 30e9) return send(res, 400, { error: 'That file is empty or bigger than 30 GB.' });
        const title = clean(b.title, 160), grp = clean(b.grp, 80) || 'Uploads', area = b.area === 'Films' ? 'Films' : 'Brands';
        if (!title) return send(res, 400, { error: 'Give the video a title.' });
        const b64 = (x) => Buffer.from(String(x)).toString('base64');
        const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + acct + '/stream?direct_user=true', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Tus-Resumable': '1.0.0', 'Upload-Length': String(size), 'Upload-Metadata': 'name ' + b64(title) + ',maxDurationSeconds ' + b64(21600) },
        });
        const loc = r.headers.get('location'), uid = r.headers.get('stream-media-id');
        if (!r.ok || !loc || !uid) { const t = await r.text().catch(() => ''); return send(res, 502, { error: 'Cloudflare wouldn’t start the upload (' + r.status + '). ' + t.slice(0, 120) }); }
        // Library rows are keyed by a numeric id (Vimeo's for older videos); uploads get a 13-digit one that can't clash.
        const vid = String(Date.now());
        const host = process.env.CLOUDFLARE_STREAM_SUBDOMAIN || 'customer-huj8xg5h2triagb2.cloudflarestream.com';
        const row = await db('POST', 'site_videos?select=id,vimeo_id,title,grp,area,pages,video_url,thumb_url,stream_uid,stream_status,tags,sort', {
          vimeo_id: vid, title, grp, area, pages: [], stream_uid: uid, stream_status: 'uploading', sort: -1,
          thumb_url: 'https://' + host + '/' + uid + '/thumbnails/thumbnail.jpg?time=2s&height=720',
        }, 'return=representation');
        return send(res, 200, { video: row && row[0], upload: loc });
      }
      if (a === 'site_upload_done' || a === 'site_upload_abort') {   // the browser finished sending the file, or gave up
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        const cur = await db('GET', 'site_videos?id=eq.' + b.id + '&select=id,vimeo_id,stream_uid&limit=1');
        const v = cur && cur[0];
        if (!v || String(v.vimeo_id).length < 13) return send(res, 404, { error: 'Not an uploaded video.' });
        if (a === 'site_upload_abort') {
          if (v.stream_uid) await cf('DELETE', '/stream/' + v.stream_uid).catch(() => {});
          await db('DELETE', 'site_videos?id=eq.' + v.id);
          return send(res, 200, { ok: true });
        }
        await db('PATCH', 'site_videos?id=eq.' + v.id, { stream_status: 'inprogress', updated_at: new Date().toISOString() });
        return send(res, 200, { ok: true });
      }
      if (a === 'site_update') {   // set or clear the Dropbox (or other direct) link for a site video, rename, regroup
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        const patch = { updated_at: new Date().toISOString() };
        if (b.video_url !== undefined) {
          if (String(b.video_url).trim() === '') patch.video_url = null;
          else { const v = normalizeVideoUrl(b.video_url); if (!v) return send(res, 400, { error: 'The link must be a full https:// link to a video file.' }); patch.video_url = v; }
        }
        if (b.title !== undefined) { patch.title = clean(b.title, 160); if (!patch.title) return send(res, 400, { error: 'Title can’t be empty.' }); }
        if (b.tags !== undefined) patch.tags = [...new Set((Array.isArray(b.tags) ? b.tags : []).map((t) => clean(t, 24).toLowerCase()).filter(Boolean))].slice(0, 16);
        if (b.grp !== undefined) { patch.grp = clean(b.grp, 80); if (!patch.grp) return send(res, 400, { error: 'Group can’t be empty.' }); }
        if (b.video_url !== undefined) { patch.stream_uid = null; patch.stream_status = null; }
        const row = await db('PATCH', 'site_videos?id=eq.' + b.id + '&select=id,vimeo_id,title,grp,area,pages,video_url,thumb_url,stream_uid,stream_status,tags,sort', patch, 'return=representation');
        if (b.video_url !== undefined && row && row[0] && row[0].video_url) Object.assign(row[0], await streamKick('site_videos', row[0].id, row[0].video_url, row[0].title));
        return send(res, 200, { video: row && row[0] });
      }
      if (a === 'stream_move' || a === 'stream_sync') {   // copy site videos to fast hosting (Cloudflare Stream), or refresh their processing status
        const token = process.env.CLOUDFLARE_API_TOKEN, acct = process.env.CLOUDFLARE_ACCOUNT_ID;
        if (!token || !acct) return send(res, 400, { error: 'Fast hosting isn’t set up yet. Add the Cloudflare token in Vercel first.' });
        const cf = async (method, path, body) => {
          const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + acct + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || j.success === false) throw new Error((j.errors && j.errors[0] && j.errors[0].message) || ('Cloudflare said ' + r.status));
          return j.result;
        };
        const COLS = 'id,vimeo_id,title,video_url,stream_uid,stream_status';
        const one = isId(b.id) ? '&id=eq.' + b.id : '';
        const out = { started: 0, ready: 0, processing: 0, failed: [] };
        if (a === 'stream_move') {
          const lim = Math.max(1, Math.min(Number(b.limit) || 1, 20));
          const rows = await db('GET', 'site_videos?video_url=not.is.null&stream_uid=is.null' + one + '&select=' + COLS + '&order=sort.asc&limit=' + lim);
          for (const v of rows || []) {
            try {
              const r = await cf('POST', '/stream/copy', { url: downloadUrl(v.video_url), meta: { name: v.title, vimeo_id: v.vimeo_id }, requireSignedURLs: false });
              await db('PATCH', 'site_videos?id=eq.' + v.id, { stream_uid: r.uid, stream_status: 'inprogress', updated_at: new Date().toISOString() });
              out.started++;
            } catch (e) { out.failed.push({ title: v.title, error: String(e.message || e).slice(0, 160) }); }
          }
        } else {
          const rows = await db('GET', 'site_videos?stream_uid=not.is.null&stream_status=neq.ready' + one + '&select=' + COLS + '&limit=100');
          for (const v of rows || []) {
            try {
              const r = await cf('GET', '/stream/' + v.stream_uid);
              const st = r.readyToStream ? 'ready' : (r.status && r.status.state === 'error' ? 'error' : 'inprogress');
              if (st !== v.stream_status) await db('PATCH', 'site_videos?id=eq.' + v.id, { stream_status: st, updated_at: new Date().toISOString() });
              if (st === 'error') out.failed.push({ title: v.title, error: (r.status && (r.status.errorReasonText || r.status.errorReasonCode)) || 'Processing failed' });
            } catch (e) { out.failed.push({ title: v.title, error: String(e.message || e).slice(0, 160) }); }
          }
        }
        const all = await db('GET', 'site_videos?select=stream_uid,stream_status&limit=1000');
        out.total = all.length; out.ready = all.filter((x) => x.stream_status === 'ready').length; out.processing = all.filter((x) => x.stream_uid && x.stream_status !== 'ready' && x.stream_status !== 'error').length;
        return send(res, 200, out);
      }
      if (a === 'site_thumb') {   // choose a still for a site video: a JPEG captured in the portal (data URL), or { clear: true } to remove it
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        const patch = { updated_at: new Date().toISOString() };
        if (b.clear) patch.thumb_url = null;
        else {
          const m = /^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/.exec(String(b.image || ''));
          if (!m) return send(res, 400, { error: 'That image didn’t come through. Try again.' });
          const buf = Buffer.from(m[1], 'base64');
          if (buf.length < 2000 || buf.length > 3 * 1024 * 1024) return send(res, 400, { error: 'That image is the wrong size.' });
          const cur = await db('GET', 'site_videos?id=eq.' + b.id + '&select=vimeo_id&limit=1');
          if (!cur || !cur[0]) return send(res, 404, { error: 'Video not found' });
          const name = cur[0].vimeo_id + '-' + Date.now().toString(36) + '.jpg';
          const base = (process.env.SUPABASE_URL || 'https://dujhgnnphqmcskfpbmll.supabase.co').replace(/\/$/, '');
          const key = process.env.SUPABASE_SERVICE_KEY;
          const up = await fetch(base + '/storage/v1/object/site-thumbs/' + name, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'image/jpeg', 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' }, body: buf });
          if (!up.ok) return send(res, 502, { error: 'Couldn’t save the image (' + up.status + ').' });
          patch.thumb_url = base + '/storage/v1/object/public/site-thumbs/' + name;
        }
        const row = await db('PATCH', 'site_videos?id=eq.' + b.id + '&select=id,vimeo_id,title,grp,area,pages,video_url,thumb_url,stream_uid,stream_status,tags,sort', patch, 'return=representation');
        return send(res, 200, { video: row && row[0] });
      }
      if (a === 'reel_save') {   // create or update a custom reel: title, client, ordered list of site video ids
        const ids = [...new Set((Array.isArray(b.vimeo_ids) ? b.vimeo_ids : []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))].slice(0, 100);
        const title = clean(b.title, 140);
        if (!title) return send(res, 400, { error: 'Give the reel a name.' });
        if (!ids.length) return send(res, 400, { error: 'Pick at least one video.' });
        const row = { title, nickname: clean(b.nickname, 60) || null, client: clean(b.client, 140) || null, vimeo_ids: ids, allow_download: b.allow_download === true, updated_at: new Date().toISOString() };
        const cols = 'id,token,slug,title,nickname,client,vimeo_ids,allow_download,created_at';
        // Short link: /reel/<slug>. Typed by the owner, or made from the reel name for a new reel. Must be unique.
        const mk = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
        const taken = async (sl) => { const x = await db('GET', 'reels?slug=eq.' + enc(sl) + (b.id && isId(b.id) ? '&id=neq.' + b.id : '') + '&select=id&limit=1'); return !!(x && x[0]); };
        if (b.slug !== undefined && String(b.slug).trim() !== '') {
          const sl = mk(b.slug);
          if (!sl) return send(res, 400, { error: 'The short link can use letters, numbers and dashes.' });
          if (/^[0-9a-f]{16,}$/.test(sl)) return send(res, 400, { error: 'Pick a short link with a few letters in it.' });
          if (await taken(sl)) return send(res, 400, { error: '“' + sl + '” is already used by another reel. Try another short link.' });
          row.slug = sl;
        } else if (b.slug !== undefined && b.id) row.slug = null;
        else if (!b.id) {
          let base = mk(title) || 'reel', sl = base, n = 2;
          if (/^[0-9a-f]{16,}$/.test(sl)) sl = base = 'reel-' + base.slice(0, 8);
          while (await taken(sl)) sl = base + '-' + n++;
          row.slug = sl;
        }
        let out;
        if (b.id) {
          if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
          out = await db('PATCH', 'reels?id=eq.' + b.id + '&select=' + cols, row, 'return=representation');
        } else {
          row.token = crypto.randomBytes(12).toString('hex');
          out = await db('POST', 'reels?select=' + cols, row, 'return=representation');
        }
        return send(res, 200, { reel: out && out[0] });
      }
      if (a === 'reel_delete') {
        if (!isId(b.id)) return send(res, 400, { error: 'Bad id' });
        await db('DELETE', 'reels?id=eq.' + b.id);
        return send(res, 200, { ok: true });
      }
      return send(res, 400, { error: 'Unknown action' });
    }

    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    return send(res, 500, { error: 'Something went wrong: ' + String(e.message || e).slice(0, 160) });
  }
};
