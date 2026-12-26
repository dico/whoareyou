/**
 * Sends a file from /uploads on the public routes (the info screen, wishlist links), with the
 * headers already set on `res`. A file that is gone or cannot be read is a 404: a bare stream
 * without an error listener would stop the whole app.
 */
export function sendUpload(res, absPath) {
  res.sendFile(absPath, { dotfiles: 'allow' }, (err) => {
    if (!err || res.headersSent) return;
    res.removeHeader('Content-Type');
    res.set('Cache-Control', 'no-store');
    res.status(404).json({ error: 'Not found' });
  });
}
