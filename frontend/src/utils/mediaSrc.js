/** Post and reel files of a private profile are only served with the viewer's token. */
export function mediaSrc(url, author, token) {
  if (!url || !token || author?.profileVisibility !== 'private') return url;
  return `${url}${url.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`;
}
