// Vercel serverless function. Keeps the Gemini API key on the server.
// Set GEMINI_API_KEY in Vercel: Project Settings > Environment Variables.
// A visitor may send their own key in the x-user-key header as a fallback
// when the server key runs out; it is used only for that request and never stored here.

const MODEL_RE = /^gemini-[a-z0-9.\-]+$/i;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  const userKey = String(req.headers["x-user-key"] || "").trim();
  const serverKey = (process.env.GEMINI_API_KEY || "").trim();
  const key = userKey || serverKey;

  if (!key) {
    return res.status(500).json({ error: { message: "Server is missing GEMINI_API_KEY." }, keyProblem: true });
  }

  try {
    // GET: list models (used by the Test connection button)
    if (req.method === "GET") {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
        headers: { "x-goog-api-key": key }
      });
      const j = await r.json().catch(() => ({}));
      return res.status(r.status).json({ ...j, keyProblem: r.status === 401 || r.status === 403 });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: { message: "Method not allowed." } });
    }

    const { model = "gemini-2.5-flash", body } = req.body || {};
    if (!MODEL_RE.test(String(model)) || !body || typeof body !== "object") {
      return res.status(400).json({ error: { message: "Bad request." } });
    }

    const r = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body)
      }
    );
    const j = await r.json().catch(() => ({}));
    const msg = j?.error?.message || "";
    const quota = r.status === 429 && /exhaust|perday|per day|billing|limit: 0/i.test(msg);
    const badKey = r.status === 401 || r.status === 403 || (r.status === 400 && /api key/i.test(msg));

    return res.status(r.status).json({ ...j, keyProblem: quota || badKey });
  } catch (e) {
    return res.status(502).json({ error: { message: "Could not reach Gemini." } });
  }
}
