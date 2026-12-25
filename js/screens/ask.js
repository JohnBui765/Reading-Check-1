/* Getting the questions: a prompt goes out to an AI chat, and a file comes back.
   This screen never shows an idea, a fact or a quote: that is the answer key. */
import { PlainError } from '../engine/plain-error.js';
import { buildPrompt, marksOf } from '../engine/prompt.js';
import { readReply } from '../engine/reply.js';
import { copyText, readText } from '../parts/clipboard.js';
import { content } from '../parts/content.js';
import { html, onTap } from '../parts/dom.js';
import { onFile } from '../parts/files.js';
import { page } from '../parts/page.js';
import { isUsedBy } from '../parts/run.js';
import { many } from '../parts/words.js';
import { up } from '../router.js';
import * as library from '../store/library.js';
import { finishing } from '../store/state.js';

function headingOf(kind, { ideas, facts }) {
  if (kind === 'facts') return facts.length ? 'Get more facts' : 'Get the facts';
  return ideas.length ? 'Get new questions' : 'Get your questions';
}

const bodyOf = (heading, hasPages) => html`
  <p class="note" id="message" role="alert" hidden></p>
  <h2 class="big-title">${heading}</h2>
  <ol class="steps">
    <li><button class="cta" id="copy">Copy the prompt</button></li>
    <li><p>Paste it into a new chat in Claude or ChatGPT${hasPages ? '.' : ' and attach your screenshots.'}</p></li>
    <li><div>
      <p>Bring the file back.</p>
      <div class="pair"><button class="cta ghost" id="choose">Choose the file</button><button class="cta ghost" id="paste">Paste the reply</button></div>
      <input type="file" id="fileIn" hidden>
      <div id="replyBox" hidden>
        <textarea class="field" id="reply" aria-label="The reply" placeholder="Paste the reply here"></textarea>
        <button class="cta ghost" id="use">Use this reply</button>
      </div>
    </div></li>
  </ol>`;

/* kind: 'all' for ideas and facts, 'facts' for more facts only */
export default async function ask({ id, kind }) {
  const chapter = library.chapter(id);
  const [words, types, text, study] = await Promise.all([content('prompt'), content('fact-types'), library.pages(id), library.study(id)]);
  /* made before the tap: an iPhone only copies at the very moment of the tap */
  const prompt = buildPrompt({ words, types, chapter, text, kind, known: study.facts.map(f => f.q) });

  const screen = page({ name: 'ask', title: chapter.title, back: `/chapter/${id}`, body: bodyOf(headingOf(kind, chapter), text.trim()) });
  const $ = selector => screen.querySelector(selector);

  function tell(message) {
    $('#message').textContent = message;
    $('#message').hidden = false;
    $('.body').scrollTop = 0;
  }

  /* New ideas take the place of the old ones, so the owner has to agree. Facts are only added. */
  function mayReplace(reply) {
    const old = chapter.ideas.length;
    if (!reply.ideas.length || !old) return true;
    const tested = chapter.ideas.some(p => p.level) ? ' Your old reports are kept.' : '';
    const running = isUsedBy(id) ? ' Your unfinished test will be deleted too.' : '';
    return confirm(`Replace the ${many(old, 'idea')} you have now?${tested}${running}`);
  }

  async function take(reply) {
    let read;
    try {
      read = readReply(reply, { id, text, marks: marksOf(words), types, known: study.facts });
    } catch (error) {
      if (!(error instanceof PlainError)) throw error;
      return tell(error.message);
    }
    if (!mayReplace(read)) return undefined;
    await finishing(read.ideas.length && isUsedBy(id) ? ['run'] : [], gone => library.addQuestions(id, read, gone));
    return up(`/chapter/${id}`);
  }

  onTap($('#copy'), async () => {
    if (!await copyText(prompt)) return tell('The phone did not allow copying. Try once more.');
    $('#copy').textContent = 'Copied';
    setTimeout(() => { $('#copy').textContent = 'Copy the prompt'; }, 2000);
  });
  $('#choose').addEventListener('click', () => $('#fileIn').click());
  onFile($('#fileIn'), reply => (reply === null ? tell('The file could not be opened. Try choosing it again.') : take(reply)));
  onTap($('#paste'), async () => {
    const reply = await readText();
    if (reply) return take(reply);
    if (reply === '') return tell('There is nothing to paste yet. Copy the whole reply in the chat first.');
    $('#replyBox').hidden = false;   /* the phone didn't let the app read the clipboard: the owner pastes it */
    return $('#reply').focus();
  });
  onTap($('#use'), () => take($('#reply').value));
  return screen;
}
