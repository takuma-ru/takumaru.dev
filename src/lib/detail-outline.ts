import { DomUtils, parseDocument } from 'htmlparser2';

export interface DetailHeading {
  readonly id: string;
  readonly label: string;
}

function baseHeadingId(label: string): string {
  const slug = label.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return 'section-' + (slug || 'heading');
}

function uniqueHeadingId(label: string, used: Set<string>): string {
  const base = baseHeadingId(label);
  let id = base;
  let suffix = 2;
  while (used.has(id)) id = base + '-' + suffix++;
  used.add(id);
  return id;
}

export function detailOutline(body: string, beforeLabels: readonly string[] = [], afterLabels: readonly string[] = []) {
  const sourceHeadings = [];
  for (const node of parseDocument(body, { withStartIndices: true }).children) {
    if (node.type !== 'tag' || !/^h[234]$/.test(node.name) || node.startIndex == null) continue;
    const label = DomUtils.textContent(node).trim();
    if (!label) continue;
    sourceHeadings.push({ label, offset: node.startIndex + 1 + node.name.length });
  }

  const used = new Set<string>();
  const beforeSections = beforeLabels.map((label) => ({ id: uniqueHeadingId(label, used), label }));
  const sourceSections = sourceHeadings.map(({ label }) => ({ id: uniqueHeadingId(label, used), label }));
  const afterSections = afterLabels.map((label) => ({ id: uniqueHeadingId(label, used), label }));
  const sections = [...beforeSections, ...sourceSections, ...afterSections];
  if (sections.length < 2) {
    return { body, sections: [] as DetailHeading[], beforeIds: [] as string[], afterIds: [] as string[] };
  }

  let anchored = '';
  let start = 0;
  for (const [index, { offset }] of sourceHeadings.entries()) {
    anchored += body.slice(start, offset) + ` id="${sourceSections[index].id}" tabindex="-1"`;
    start = offset;
  }

  return {
    body: anchored + body.slice(start),
    sections,
    beforeIds: beforeSections.map(({ id }) => id),
    afterIds: afterSections.map(({ id }) => id),
  };
}
