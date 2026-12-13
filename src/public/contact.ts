// Only schemes that open a messaging app or mail client; anything else (javascript:, data:, http:) is dropped.
const allowedSchemes = new Set(["https:", "mailto:", "sms:", "tel:"]);

export interface ContactSubject {
  title: string;
  url: string;
}

export function contactHref(contactUrl: string, about?: ContactSubject): string | null {
  let parsed: URL;
  try {
    parsed = new URL(contactUrl.trim());
  } catch {
    return null;
  }
  if (!allowedSchemes.has(parsed.protocol)) return null;
  if (parsed.protocol !== "mailto:" || !about) return parsed.href;

  const [address, query = ""] = parsed.href.slice("mailto:".length).split("?", 2);
  const params = query.split("&").filter(Boolean);
  if (params.some((param) => /^subject=/i.test(param))) return parsed.href;

  // Mail clients render "+" literally, so encode spaces as %20 rather than using URLSearchParams.
  params.push(`subject=${encodeURIComponent(`About "${about.title}"`)}`);
  if (!params.some((param) => /^body=/i.test(param))) {
    params.push(`body=${encodeURIComponent(`${about.url}\n\n`)}`);
  }
  return `mailto:${address}?${params.join("&")}`;
}
