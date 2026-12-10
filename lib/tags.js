// One steady color per tag (category), used by list avatars, filter tags and the Inbox cards.
const COLORS = ['#7b4f8b', '#1f8a7a', '#2f6f9f', '#c2410c', '#b0405e', '#4f7d63', '#a8640a', '#5b6b85'];
export function tagColor(label) {
  let h = 0;
  for (const ch of label || '?') h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

// The three letters shown in a tag's circle: "Family" -> FAM, "TaskAI" -> TAS.
export function tagLetters(label) {
  return [...(label || '').normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '')].slice(0, 3).join('').toUpperCase();
}
