export function nameInitials(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0].charAt(0).toUpperCase();
  if (words.length === 1) return first;
  return first + words[1].charAt(0).toUpperCase();
}
