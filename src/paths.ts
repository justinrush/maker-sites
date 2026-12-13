// Shareable addresses on a shop hostname. Slugs never change once assigned, so these links stay stable.
export function productPath(slug: string): string {
  return `/products/${encodeURIComponent(slug)}`;
}

export function postPath(slug: string): string {
  return `/posts/${encodeURIComponent(slug)}`;
}
