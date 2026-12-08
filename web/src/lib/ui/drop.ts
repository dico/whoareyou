// What was dragged in from another site: a picture's web address. A browser gives a picture
// dragged from a page (Facebook) as HTML with the <img> in it, and as a link, which can be the
// page the picture links to; the <img> comes first, then the link, then plain text.

const web = (value: string | undefined) => (value && /^https?:\/\//i.test(value) ? value : null);

/** The address of a picture dragged in from a web page, or null (files, text that is no address). */
export function droppedUrl(data: Pick<DataTransfer, 'getData'> | null | undefined): string | null {
  if (!data) return null;
  const html = data.getData('text/html');
  const img = /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1]?.replace(/&amp;/g, '&');
  const link = data
    .getData('text/uri-list')
    .split(/\r?\n/)
    .find((line) => line && !line.startsWith('#'));
  return web(img) ?? web(link?.trim()) ?? web(data.getData('text/plain').trim());
}

/** Whether a drag carries something that could be a picture: a file, or a web address. */
export function carriesPicture(types: readonly string[], urls: boolean): boolean {
  return (
    types.includes('Files') ||
    (urls && (types.includes('text/uri-list') || types.includes('text/html')))
  );
}
