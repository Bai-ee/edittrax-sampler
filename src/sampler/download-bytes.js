/** Hands bytes to the browser as a file download (nothing leaves the computer). The object URL is revoked after `revokeMs`. */
export function downloadBytes(bytes, name, revokeMs, { rel } = {}) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  a.href = url; a.download = name;
  if (rel) a.rel = rel;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), revokeMs);
}
