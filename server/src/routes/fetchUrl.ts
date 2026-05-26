import { Router } from 'express';
import type { Request, Response } from 'express';

export const fetchUrlRouter = Router();

// Block SSRF: localhost + RFC-1918 ranges
function isPrivateUrl(url: URL): boolean {
  const h = url.hostname.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0') return true;
  if (h.endsWith('.local')) return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (m) {
    const [, a, b] = m.map(Number);
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}

function htmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim().replace(/\s+/g, ' ') : '';
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, text };
}

fetchUrlRouter.post('/', async (req: Request, res: Response) => {
  const { url } = req.body as { url?: unknown };
  if (!url || typeof url !== 'string') {
    res.status(400).json({ error: 'url is required' });
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      res.status(400).json({ error: 'Only http/https URLs are supported' });
      return;
    }
  } catch {
    res.status(400).json({ error: 'Invalid URL' });
    return;
  }

  if (isPrivateUrl(parsed)) {
    res.status(403).json({ error: 'URL not allowed' });
    return;
  }

  try {
    const ac = new AbortController();
    const tid = setTimeout(() => ac.abort(), 15000);
    const fetchRes = await fetch(url, {
      signal: ac.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        'Accept': 'text/html,text/plain,application/json,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
    });
    clearTimeout(tid);

    if (!fetchRes.ok) {
      res.status(502).json({ error: `Upstream HTTP ${fetchRes.status}` });
      return;
    }

    const ct = fetchRes.headers.get('content-type') ?? '';
    const raw = await fetchRes.text();

    let title = '';
    let text = raw;

    if (ct.includes('text/html')) {
      const extracted = htmlToText(raw);
      title = extracted.title;
      text = extracted.text;
    }

    // Truncate to ~50k chars to keep context manageable
    const MAX = 50000;
    if (text.length > MAX) {
      text = text.slice(0, MAX) + '\n\n[...content truncated at 50,000 characters...]';
    }

    res.json({ url, title, text });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Fetch failed';
    res.status(502).json({ error: msg });
  }
});
