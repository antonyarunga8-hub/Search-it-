import { Tokenizer } from 'htmlparser2';

export interface RawPage { title?: string; language?: string; meta: Map<string, string>; jsonLd: string[]; passwordField: boolean }
const LIMIT = 200_000, WANTED = new Set(['html', 'title', 'meta', 'input', 'script']);
/**
 * Reads the few facts we need from a page written by a stranger, in one pass and without building a tree.
 * Tree parsers take quadratic time on deeply nested tags, which would let a tiny page freeze the service.
 */
export function readPage(body: string): RawPage {
  const page: RawPage = { meta: new Map(), jsonLd: [], passwordField: false };
  let tag = '', attrs: Record<string, string> = {}, name = '', value = '', text: string | null = null;
  const addText = (s: string) => { if (text !== null && text.length < LIMIT) text += s; };
  const open = () => {
    if (tag === 'html') page.language ??= attrs.lang;
    else if (tag === 'meta') { const k = (attrs.name ?? attrs.property)?.toLowerCase(); if (k && attrs.content && page.meta.size < 200 && !page.meta.has(k)) page.meta.set(k, attrs.content); }
    else if (tag === 'input') page.passwordField ||= attrs.type?.toLowerCase() === 'password';
    else if (tag === 'title' && page.title === undefined || tag === 'script' && attrs.type?.toLowerCase() === 'application/ld+json' && page.jsonLd.length < 10) text = '';
  };
  const close = (closing: string) => {
    if (text === null) return;
    if (closing === 'title' && tag === 'title') page.title = text; else if (closing === 'script' && tag === 'script') page.jsonLd.push(text); else return;
    text = null;
  };
  const skip = () => undefined;
  const t = new Tokenizer({ decodeEntities: true }, {
    onopentagname: (a, b) => { if (text !== null) return; const n = b - a < 12 ? body.slice(a, b).toLowerCase() : ''; tag = WANTED.has(n) ? n : ''; attrs = {}; },
    onattribname: (a, b) => { name = tag && b - a < 40 ? body.slice(a, b).toLowerCase() : ''; value = ''; },
    onattribdata: (a, b) => { if (name && value.length < 2000) value += body.slice(a, Math.min(b, a + 2000)); },
    onattribentity: (c) => { if (name && value.length < 2000) value += String.fromCodePoint(c); },
    onattribend: () => { if (name && !Object.hasOwn(attrs, name)) attrs[name] = value; },
    onopentagend: open, onselfclosingtag: open,
    ontext: (a, b) => addText(body.slice(a, Math.min(b, a + LIMIT))), ontextentity: (c) => addText(String.fromCodePoint(c)),
    onclosetag: (a, b) => { if (b - a < 12) close(body.slice(a, b).toLowerCase()); },
    oncdata: skip, oncomment: skip, ondeclaration: skip, onprocessinginstruction: skip, onend: skip,
  });
  t.write(body); t.end();
  return page;
}
