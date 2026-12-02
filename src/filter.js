// Small, deliberately conservative word list (substring match after removing spaces/symbols).
const BAD = [
  'ควย', 'เหี้ย', 'สัส', 'เย็ด', 'แตด', 'ส้นตีน', 'อีดอก', 'กะหรี่', 'ไอ้สัตว์', 'อีสัตว์', 'พ่อมึงตาย', 'แม่มึงตาย',
  'fuck', 'shit', 'bitch', 'cunt', 'asshole', 'motherf', 'pussy',
];

const norm = (t) => t.toLowerCase().normalize('NFC').replace(/[\s.\-_*~+!@#$%^&()=|\\/,'"`]+/g, '').replace(/(.)\1{2,}/g, '$1$1');

export function hasBadWords(text) {
  const n = norm(text);
  return BAD.some((w) => n.includes(w));
}

export function hasLink(text) {
  return /(https?:\/\/|www\.|\.(com|net|org|co|io|me|ly|th|xyz)\b|line\.me|t\.me\/)/i.test(text);
}
