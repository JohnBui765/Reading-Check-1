/* The prompt the owner pastes into Claude or ChatGPT. Pure: no DOM, no saved data. */

export const fileName = chapter => 'recall-' + chapter.id + '.json';

/* A line only the prompt contains: reply.js uses it to notice when the prompt itself is pasted back. */
export const PROMPT_MARK = 'Make a test that checks which of its key takeaways I have really learnt.';

export function buildPrompt(chapter) {
  const text = (chapter.text || '').trim();
  const example = {
    app: 'recall', id: chapter.id,
    questions: [{ n: 1, ask: ['first wording', 'second wording', 'third wording'] }],
    answers: [{ n: 1, idea: 'the idea in one sentence', points: ['first point', 'second point'], quote: 'exact words from my pages', note: '' }],
    choices: [{ n: 1, q: 'the situation and the question', right: 'the right option', wrong: ['a wrong option', 'another wrong option'], why: 'why it is right, in one sentence' }],
    warning: ''
  };
  return `I've read the book chapter ${text ? 'at the end of this message' : 'in the screenshots I have attached'}. ${PROMPT_MARK}

1. FIND THE KEY TAKEAWAYS
Find the 3 to 5 ideas most worth keeping after I've forgotten the details.
- Write each as a general idea I could use outside this chapter ("Vaccines protect people by training the immune system"), not an event ("Jenner tested his idea on a boy") or a topic ("Vaccines").
- Use only my pages, even if you know the book or the subject.
- For each idea, write the 2 or 3 short, separate points a complete answer must include, and one quote of under 20 words copied exactly from my pages.

2. WRITE 3 QUESTIONS FOR EACH IDEA
All 3 ask for the same idea in different words, because I'll be asked on different days. The complete answer to each one must be the idea itself, including how it works or why it matters. Each question must:
- have one clear answer in my pages, which I can give in 1 to 3 sentences
- make sense on its own a month from now, so name the person or topic and never say "in this chapter"
- not include or hint at any part of its answer

Example for the vaccine idea:
- Good: How can a vaccine protect someone from a disease they have never had?
- Too small: When was the first vaccine given?
- Gives the answer away: How does training the immune system protect people?
- Too vague: What should we know about vaccines?

3. WRITE 1 MULTIPLE-CHOICE QUESTION FOR EACH IDEA
It checks that I can use the idea, not only repeat it. For each one:
- Describe a new everyday situation that is not in my pages, in 1 or 2 short sentences. Then ask what will probably happen, what explains it, or what someone should do. The idea alone must be enough to answer.
- Write 1 right option and 2 wrong ones. Each wrong option must be a mistake that a person who misunderstood the idea would really make, and it must be clearly wrong according to my pages.
- Make all 3 options about equally long and detailed, so the right one doesn't stand out. Never use "all of these" or "none of these".

Example for the vaccine idea: A girl is vaccinated against a disease that nobody near her has. A year later, a visitor brings it to her town. What will probably happen to her?
- Right: She will stay well, because her body already knows how to fight it.
- Wrong: She will stay well only if the medicine is still in her blood.
- Wrong: She will fall ill, because a vaccine helps only people who are already ill.

4. CHECK YOUR WORK
Rewrite any question that breaks a rule or asks only for a detail. Make sure no two ideas have the same answer, only one option of each multiple-choice question can be right, and every quote is in my pages word for word.

5. REPLY WITH ONE FILE
Make a file I can download, named ${fileName(chapter)}, that contains only JSON in exactly this shape. Don't show me what is in it, because I haven't taken the test yet. If you can't make files, reply with the JSON in one code block and nothing else.

${JSON.stringify(example, null, 2)}

- Put the most important idea first, and keep the lists in this order. The same "n" means the same idea in all three lists.
- "note": only if the book is wrong or disputed about this idea. Say so in one sentence. Otherwise leave it empty.
- "warning": only if my pages stop before the chapter ends, or never explain the idea in its title. Say so in one sentence without giving any idea away. Otherwise leave it empty.
- Write in the language of my pages, in simple words.

BOOK: ${chapter.book || 'not given'}
CHAPTER: ${chapter.title || 'not given'}
${text ? `
MY PAGES START
${text}
MY PAGES END` : `
My pages are attached as screenshots.`}
`;
}
