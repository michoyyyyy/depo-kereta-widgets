/**
 * Server-side proxy for Vercel Web Analytics.
 * Required environment variables:
 *   VERCEL_TOKEN
 *   ANALYTICS_VERCEL_PROJECT_ID
 * Optional (only for team-owned projects):
 *   ANALYTICS_VERCEL_TEAM_ID
 *
 * The Vercel token is never sent to the browser.
 */
module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed. Use GET." });
  }

  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.ANALYTICS_VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.ANALYTICS_VERCEL_TEAM_ID;

  if (!token || !projectId) {
    return res.status(503).json({
      ok: false,
      error: "Konfigurasi belum lengkap. Tambahkan VERCEL_TOKEN dan ANALYTICS_VERCEL_PROJECT_ID pada Environment Variables project Vercel."
    });
  }

  const now = new Date();
  const until = now.toISOString();
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  async function fetchVisitCount(since) {
    const url = new URL("https://api.vercel.com/v1/query/web-analytics/visits/count");
    url.searchParams.set("projectId", projectId);
    if (teamId) url.searchParams.set("teamId", teamId);
    if (since) {
      url.searchParams.set("since", since);
      url.searchParams.set("until", until);
    }

    const response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      }
    });

    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const apiMessage = body && (body.error?.message || body.error || body.message);
      const detail = typeof apiMessage === "string" ? apiMessage.slice(0, 240) : `HTTP ${response.status}`;
      throw new Error(`Vercel Web Analytics API: ${detail}`);
    }

    const metrics = body && body.data;
    if (!metrics || typeof metrics !== "object") {
      throw new Error("Format jawaban Vercel Web Analytics tidak dikenali.");
    }

    return {
      visitors: Number(metrics.visitors) || 0,
      pageviews: Number(metrics.pageviews) || 0
    };
  }

  try {
    const [last24Hours, last7Days, allTime] = await Promise.all([
      fetchVisitCount(since24h),
      fetchVisitCount(since7d),
      fetchVisitCount(null)
    ]);

    return res.status(200).json({
      ok: true,
      source: "Vercel Web Analytics",
      updatedAt: new Date().toISOString(),
      data: {
        last24Hours,
        last7Days,
        allTime: { pageviews: allTime.pageviews }
      }
    });
  } catch (error) {
    // Avoid returning credentials or raw request details to the client.
    console.error("Vercel Analytics query failed:", error && error.message ? error.message : "Unknown error");
    return res.status(502).json({
      ok: false,
      error: error && error.message ? error.message : "Gagal mengambil statistik dari Vercel Web Analytics."
    });
  }
};
