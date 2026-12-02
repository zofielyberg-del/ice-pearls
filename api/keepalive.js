const SUPABASE_URL = process.env.SUPABASE_URL || 'https://mavozooclmpfspznrwun.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_GYb_4HfTwWhbDSihMcRnWw_tDp2bDqF';

module.exports = async (req, res) => {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/applications?select=id&limit=1`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      }
    });
    return res.status(200).json({
      ok: r.ok,
      supabaseStatus: r.status,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
