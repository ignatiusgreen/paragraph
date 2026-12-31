// Public: which Vimeo videos on paragraphfilms.com now have a direct video file (hosted on Dropbox or elsewhere).
// Returns { map: { "<vimeo id>": "<video url>" } }. The site only uses this once a link has been set in the portal.
const { db, ready, send, streamUrl, streamRefresh } = require('./_db');

module.exports = async function handler(req, res) {
  try {
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'Method not allowed' }); }
    if (!ready()) return send(res, 200, { map: {} });
    const rows = await db('GET', 'site_videos?or=(video_url.not.is.null,thumb_url.not.is.null,stream_uid.not.is.null)&select=id,vimeo_id,video_url,thumb_url,stream_uid,stream_status&limit=1000');
    await streamRefresh('site_videos', rows);   // a video still processing is checked, so it appears as soon as it's ready
    const map = {}, thumbs = {}, files = {};
    (rows || []).forEach((r) => { if (r.video_url) { files[r.vimeo_id] = r.video_url; map[r.vimeo_id] = r.video_url; }
      if (r.stream_uid && r.stream_status === 'ready') map[r.vimeo_id] = streamUrl(r.stream_uid); if (r.thumb_url) thumbs[r.vimeo_id] = r.thumb_url; });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.end(JSON.stringify({ map, thumbs, files }));
  } catch (e) {
    return send(res, 200, { map: {} });
  }
};
