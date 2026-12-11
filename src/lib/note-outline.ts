import { DomUtils, parseDocument } from 'htmlparser2';

export function noteOutline(body: string) {
  const sections = [];
  const used = new Set<string>();
  for (const node of parseDocument(body, { withStartIndices: true }).children) {
    if (node.type !== 'tag' || !/^h[234]$/.test(node.name) || node.startIndex == null) continue;
    const label = DomUtils.textContent(node).trim();
    if (!label) continue;
    const slug = label.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    const base = 'section-' + (slug || 'heading');
    let id = base;
    let suffix = 2;
    while (used.has(id)) id = base + '-' + suffix++;
    used.add(id);
    sections.push({ id, label, offset: node.startIndex + 1 + node.name.length });
  }

  if (sections.length < 2) return { body, sections: [] };
  let anchored = '';
  let start = 0;
  for (const { id, offset } of sections) {
    anchored += body.slice(start, offset) + ` id="${id}" tabindex="-1"`;
    start = offset;
  }
  return { body: anchored + body.slice(start), sections };
}
