// A small, local nearest-example classifier. The user must accept each tag.
// Character trigrams tolerate partial words and minor spelling changes.
const examples = {
  medical: [
    'need medicine',
    'insulin',
    'bleeding',
    'injured',
    'medical',
    'hospital',
    'ambulance',
    'heart attack',
    'cannot breathe',
  ],
  trapped: ['stuck', 'stranded', 'trapped', 'cannot leave', 'on roof', 'water rising', 'cut off'],
  child: ['children', 'baby', 'kids', 'infant', 'toddler'],
  elderly: ['elderly', 'grandmother', 'grandfather', 'senior citizen'],
  pregnant: ['pregnant', 'pregnancy'],
  disabled: ['disabled', 'wheelchair', 'cannot walk'],
  fire: ['flames', 'smoke', 'fire', 'burning'],
  police: ['police', 'violence', 'attacked'],
}
function grams(s) {
  const padded = ' ' + s + ' ',
    set = new Set()
  for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3))
  return set
}
const vectors = Object.entries(examples).map(([k, v]) => [k, v.map(grams)])
function similarity(a, b) {
  return [...a].filter((x) => b.has(x)).length / Math.sqrt(a.size * b.size)
}
export function suggest(s) {
  const tokens = s.toLowerCase().match(/[a-z]+/g) || []
  const windows = tokens.flatMap((_, i) => [1, 2, 3].map((n) => grams(tokens.slice(i, i + n).join(' '))))
  return vectors
    .filter(([, samples]) => samples.some((v) => windows.some((w) => similarity(v, w) > 0.71)))
    .map(([k]) => k)
}
