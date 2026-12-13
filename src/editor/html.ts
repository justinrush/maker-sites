const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

export const palettes = {
  fern: { background: "#f4f1e8", surface: "#fffdf7", ink: "#22302a", muted: "#5f6b63", accent: "#4f6f52", onAccent: "#ffffff" },
  clay: { background: "#f7efe9", surface: "#fffaf6", ink: "#3a2a24", muted: "#75625a", accent: "#a4553a", onAccent: "#ffffff" },
} as const;

export const typefaces = {
  serif: "Georgia, 'Iowan Old Style', 'Times New Roman', serif",
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
} as const;

export function formatPrice({ amountMinor, currency }: { amountMinor: number; currency: string }): string {
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(amountMinor / 10 ** digits);
}
