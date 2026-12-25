/* The prompt that the owner pastes into Claude or ChatGPT. Pure.
   Its words are content, so they are in data/prompt.json and data/fact-types.json: change them there, not here. */

export const fileName = id => `recall-${id}.json`;

/* The sentence that only a prompt contains, one for each kind. reply.js uses it to notice when the prompt itself is pasted back. */
export const marksOf = words => Object.values(words.kinds).map(kind => kind.mark);

/* kind: 'all' for ideas and facts, 'facts' for more facts only.  known: questions of facts that the chapter already has. */
export function buildPrompt({ words, types, chapter, text = '', kind = 'all', known = [] }) {
  const plan = words.kinds[kind];
  const pages = text.trim();
  const source = pages ? 'text' : 'screenshots';
  const sample = { app: 'recall', id: chapter.id };
  for (const name of plan.file) sample[name] = words.sample[name];

  /* what stands in {curly} brackets in the words */
  const blanks = {
    pages,
    where: words.where[source],
    book: chapter.book || words.end.unknown,
    title: chapter.title || words.end.unknown,
    file: fileName(chapter.id),
    types: types.map(t => `- ${t.id}: ${t.asks}. Example: ${t.example}`).join('\n'),
    sample: JSON.stringify(sample, null, 2)
  };
  const fill = lines => lines.join('\n').replace(/\{(\w+)\}/g, (found, name) => blanks[name] ?? found);

  const sections = plan.sections.map((name, i) => {
    const { title, lines } = words.sections[name];
    return `${i + 1}. ${title}\n${fill(lines)}`;
  });
  return [
    fill([`${plan.hello} ${plan.mark}`]),
    ...sections,
    fill(plan.rules.map(name => words.rules[name])),
    ...(known.length ? [`${words.known}\n${known.map(q => `- ${q}`).join('\n')}`] : []),
    fill(words.end.names),
    fill(words.end[source])
  ].join('\n\n') + '\n';
}
