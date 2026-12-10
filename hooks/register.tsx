import { atom, read, update } from 'claude-code'
import type { Hook, Register, RenderNode } from 'claude-code'

import type { Comment, Highlight, Language, Placement, Settings, Target } from '../types'

type Range = { start: number; end: number }
type Visible = { letters: string; at: number[] }

const PLUGIN = 'inline-comments'
const SHOWN_QUOTE_LENGTH = 140
const KEPT_QUOTE_LENGTH = 1000
const MATCH_LENGTH = 40
const UNOWNED_MIN_LETTERS = 20
const WORD = /[\p{L}\p{N}]/u
const LINE_MARKER = /^\s*(?:>\s*)*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?/
const LINK_TARGET = /\]\([^)\n]*\)/g
const INLINE_SPANS = [/`[^`\n]*`/g, /\[[^\]\n]*\]\([^)\n]*\)/g, /\*\*[^*\n]+?\*\*/g]
const BOLD_OUTSIDE_CODE = /(`[^`\n]*`)|\*\*/g
const CODE_PART = /(`[^`\n]*`)/
const LINK_TEXT = /\[([^\]\n]*)\]\([^)\n]*\)/g
const SINGLE_STAR = /(^|[^\p{L}\p{N}*])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\p{L}\p{N}*])/gu
const ESCAPED = /\\([\\`*_{}[\]()#+\-.!|<>~])/g
const COMMAND_ECHO =
  /^\s*(?:\/(?:c|comment-settings)(?:\s|$)|<command-name>\/(?:c|comment-settings)<\/command-name>)/
const QUOTE_LINE = /^\s*>\s?/
const SENTENCE_END = /(?<=[.!?…])\s+(?=\S)/u
const PANE = 'inline-comments'
const MAX_PIECES = 60
const PIECE_MIN_LETTERS = 3
const PIECE_LENGTH = 160
const KEPT_ROWS = 50
const SETTINGS_COMMAND = 'comment-settings'
const SETTINGS_PANE = 'inline-comments-settings'

type Quoted = { quote: string; text: string }
type Named = { name: string; about?: string }
type Choice<Value extends string> = Named & { value: Value }

const HIGHLIGHT_VALUES: readonly Highlight[] = ['code', 'bold-italic']
const PLACEMENT_VALUES: readonly Placement[] = ['band', 'inline', 'both']
const LANGUAGE_VALUES: readonly Language[] = ['en', 'fr']

// Every word the mod shows or sends, in each language it speaks. The
// languages are named in themselves, so either can be found from the other.
const WORDS = {
  en: {
    comment: 'Comment',
    commentsTitle: 'Comments',
    settingsTitle: 'Comment settings',
    commandComment:
      'Comment a passage of the reply: the selected one, or pick it in a pane; sent with your next prompt',
    commandArgument: '[comment]',
    commandSettings: 'Choose how a commented passage looks, where comments show and the language',
    settingsNoSurface:
      'The settings pane cannot be drawn here: open it from the desktop app or a terminal.',
    commentsNoSurface: 'The Comments pane cannot be drawn here.',
    hint: 'Select a passage of a reply first, or quote it with > in your prompt and write your comment under it.',
    delete: 'Delete',
    send: 'Send',
    edit: 'Edit',
    addAnother: 'Add a comment',
    save: 'Save',
    sendAll: 'Send all',
    cancel: 'Cancel',
    close: 'Close',
    settings: 'Settings',
    add: 'Add',
    yourComment: 'Your comment',
    yourCommentEnter: 'Your comment, then Enter to add it',
    anotherPassage: 'Another passage',
    noReply: 'No reply yet to comment on.',
    tapPassage: 'Tap the passage to comment:',
    tapPassageFor: (quote: string) => `Tap the passage your comment is about: « ${quote} »`,
    newComment: 'New comment',
    waiting: (count: number) =>
      `${count === 1 ? '1 comment' : `${count} comments`} · sent with your next prompt`,
    isSent: ' (sent)',
    isPending: ' (pending)',
    notSent: 'The comment was not sent.',
    sendFailed: 'The comment could not be sent.',
    notSaved: 'The setting applies to this session but could not be saved.',
    highlightTitle: 'Commented passage',
    highlightAbout: 'How a passage you comment is marked in the reply.',
    placementTitle: 'Comments',
    placementAbout: 'Where your comments show until they are sent.',
    languageTitle: 'Language',
    languageAbout: "The mod's buttons and texts, and what it sends to Claude.",
    settingsFoot: 'A choice applies at once and is kept for your next sessions.',
    highlights: {
      code: {
        name: 'Code style',
        about:
          'Bold italic on a shaded background. Links and formatting inside the passage are dropped while it is marked.',
      },
      'bold-italic': {
        name: 'Bold italic',
        about: 'Bold italic only. Links and code inside the passage are kept.',
      },
    },
    placements: {
      band: {
        name: 'Above the prompt',
        about: 'Each comment waits in a box above the prompt, with Send and Delete.',
      },
      inline: { name: 'In the reply', about: 'Each comment shows under the paragraph it is about.' },
      both: { name: 'Both', about: 'Above the prompt and in the reply.' },
    },
    // The sentence the settings pane marks to preview each style, with the
    // real marking code, so the preview is what a reply will look like.
    sample:
      'Your comment rides along with your next prompt, and the passage you comment, with its [link](https://example.com) and `code`, is marked like this in the reply.',
    sampleQuote: 'the passage you comment, with its link and code, is marked like this',
    briefingHead: "The user's comments on your previous reply.",
    briefingRule: 'Each comment is about the quoted passage: take it into account before you reply.',
    requestHead: 'I am commenting on these passages of your reply, take them into account:',
    passage: 'Passage',
    commentWord: 'Comment',
  },
  fr: {
    comment: 'Commenter',
    commentsTitle: 'Commentaires',
    settingsTitle: 'Réglages des commentaires',
    commandComment:
      'Commenter un passage de la réponse : celui sélectionné, ou à choisir dans une fenêtre ; part avec ton prochain message',
    commandArgument: '[commentaire]',
    commandSettings: 'Choisir l’aspect du passage commenté, l’emplacement des commentaires et la langue',
    settingsNoSurface:
      'La fenêtre des réglages ne peut pas s’afficher ici : ouvre-la depuis l’app de bureau ou un terminal.',
    commentsNoSurface: 'La fenêtre Commentaires ne peut pas s’afficher ici.',
    hint: 'Sélectionne d’abord un passage d’une réponse, ou cite-le avec > dans ton message et écris ton commentaire en dessous.',
    delete: 'Supprimer',
    send: 'Envoyer',
    edit: 'Modifier',
    addAnother: 'Ajouter un commentaire',
    save: 'Enregistrer',
    sendAll: 'Tout envoyer',
    cancel: 'Annuler',
    close: 'Fermer',
    settings: 'Réglages',
    add: 'Ajouter',
    yourComment: 'Ton commentaire',
    yourCommentEnter: 'Ton commentaire, puis Entrée pour l’ajouter',
    anotherPassage: 'Un autre passage',
    noReply: 'Pas encore de réponse à commenter.',
    tapPassage: 'Touche le passage à commenter :',
    tapPassageFor: (quote: string) => `Touche le passage que ton commentaire concerne : « ${quote} »`,
    newComment: 'Nouveau commentaire',
    waiting: (count: number) =>
      count === 1
        ? '1 commentaire · part avec ton prochain message'
        : `${count} commentaires · partent avec ton prochain message`,
    isSent: ' (envoyé)',
    isPending: ' (en attente)',
    notSent: 'Le commentaire n’a pas été envoyé.',
    sendFailed: 'Le commentaire n’a pas pu être envoyé.',
    notSaved: 'Le réglage vaut pour cette session, mais il n’a pas pu être enregistré.',
    highlightTitle: 'Passage commenté',
    highlightAbout: 'Comment un passage que tu commentes est marqué dans la réponse.',
    placementTitle: 'Commentaires',
    placementAbout: 'Où tes commentaires s’affichent en attendant d’être envoyés.',
    languageTitle: 'Langue',
    languageAbout: 'Les boutons et les textes du mod, et ce qu’il envoie à Claude.',
    settingsFoot: 'Un choix s’applique tout de suite et reste pour les prochaines sessions.',
    highlights: {
      code: {
        name: 'Style code',
        about:
          'Gras italique sur fond grisé. Les liens et la mise en forme du passage disparaissent tant qu’il est marqué.',
      },
      'bold-italic': {
        name: 'Gras italique',
        about: 'Gras italique seul. Les liens et le code du passage sont gardés.',
      },
    },
    placements: {
      band: {
        name: 'Au-dessus de la zone de saisie',
        about:
          'Chaque commentaire attend dans une boîte au-dessus de la zone de saisie, avec Envoyer et Supprimer.',
      },
      inline: {
        name: 'Dans la réponse',
        about: 'Chaque commentaire s’affiche sous le paragraphe qu’il concerne.',
      },
      both: { name: 'Les deux', about: 'Au-dessus de la zone de saisie et dans la réponse.' },
    },
    sample:
      'Ton commentaire part avec ton prochain message, et le passage que tu commentes, avec son [lien](https://example.com) et son `code`, est marqué ainsi dans la réponse.',
    sampleQuote: 'le passage que tu commentes, avec son lien et son code, est marqué ainsi',
    briefingHead: 'Commentaires de l’utilisateur sur ta réponse précédente.',
    briefingRule: 'Chaque commentaire porte sur le passage cité : tiens-en compte avant de répondre.',
    requestHead: 'Je commente ces passages de ta réponse, tiens-en compte :',
    passage: 'Passage',
    commentWord: 'Commentaire',
  },
} satisfies Record<Language, unknown>

type Words = (typeof WORDS)['en']

const LANGUAGE_NAMES: Record<Language, Named> = {
  en: { name: 'English' },
  fr: { name: 'Français' },
}

function choicesOf<Value extends string>(
  values: readonly Value[],
  named: Record<Value, Named>,
): Choice<Value>[] {
  return values.map(value => ({ value, ...named[value] }))
}

const comments = atom(
  { plugin: 'inline-comments', key: 'comments' } as const,
  [],
  { shape: 'comments-1' },
)

const target = atom({ plugin: 'inline-comments', key: 'target' } as const, null)

const lastReply = atom({ plugin: 'inline-comments', key: 'lastReply' } as const, null)

// The choices made in the settings pane, for this session; `$.store` keeps
// them for the next ones, under STORE_KEY.
const settings = atom({ plugin: 'inline-comments', key: 'settings' } as const, null)
const STORE_KEY = 'settings'

const editing = atom({ plugin: 'inline-comments', key: 'editing' } as const, null)

function placementOf(value: unknown, fallback: Placement = 'band'): Placement {
  if (value === 'band' || value === 'inline' || value === 'both') {
    return value
  }

  return fallback
}

function highlightOf(value: unknown, fallback: Highlight = 'code'): Highlight {
  if (value === 'code' || value === 'bold-italic') {
    return value
  }

  return fallback
}

function languageOf(value: unknown, fallback: Language = 'en'): Language {
  if (value === 'en' || value === 'fr') {
    return value
  }

  return fallback
}

// Keeps only the known values of what the store held, so a value written by
// another version of the mod is dropped instead of misread.
function settingsOf(value: unknown): Settings {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const found: Settings = {}

  if (raw.highlight === 'code' || raw.highlight === 'bold-italic') {
    found.highlight = raw.highlight
  }

  if (raw.placement === 'band' || raw.placement === 'inline' || raw.placement === 'both') {
    found.placement = raw.placement
  }

  if (raw.language === 'en' || raw.language === 'fr') {
    found.language = raw.language
  }

  return found
}

function flatten(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function shorten(text: string): string {
  const flat = flatten(text)

  if (flat.length <= SHOWN_QUOTE_LENGTH) {
    return flat
  }

  return `${flat.slice(0, SHOWN_QUOTE_LENGTH)}...`
}

function lettersOf(text: string): string {
  let letters = ''

  for (const char of text) {
    if (WORD.test(char)) {
      letters += char.toLowerCase()
    }
  }

  return letters
}

function isFence(line: string): boolean {
  return line.trimStart().startsWith('```')
}

function markerLength(line: string): number {
  return LINE_MARKER.exec(line)?.[0].length ?? 0
}

function spansOf(line: string, pattern: RegExp): Range[] {
  return [...line.matchAll(pattern)].map(match => ({
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }))
}

function isInside(spans: readonly Range[], index: number): boolean {
  return spans.some(span => index >= span.start && index < span.end)
}

function visibleOf(source: string): Visible {
  const visible: Visible = { letters: '', at: [] }
  let isFenced = false
  let offset = 0

  for (const line of source.split('\n')) {
    if (isFence(line)) {
      isFenced = !isFenced
    } else {
      const hidden = isFenced
        ? []
        : [{ start: 0, end: markerLength(line) }, ...spansOf(line, LINK_TARGET)]
      let index = 0

      for (const char of line) {
        if (WORD.test(char) && !isInside(hidden, index)) {
          const lower = char.toLowerCase()
          const at = offset + index
          visible.letters += lower
          visible.at.push(...Array.from({ length: lower.length }, () => at))
        }

        index += char.length
      }
    }

    offset += line.length + 1
  }

  return visible
}

function rangeBetween(
  source: string,
  visible: Visible,
  first: number,
  last: number,
): Range {
  const start = visible.at[first] ?? 0
  const lastAt = visible.at[last] ?? start
  const point = source.codePointAt(lastAt) ?? 0

  return { start, end: lastAt + (point > 0xffff ? 2 : 1) }
}

function rangeOf(
  source: string,
  visible: Visible,
  quote: string,
  isOwned: boolean,
): Range | undefined {
  const wanted = lettersOf(quote)

  if (wanted.length < (isOwned ? 1 : UNOWNED_MIN_LETTERS)) {
    return undefined
  }

  const whole = visible.letters.indexOf(wanted)

  if (whole !== -1) {
    return rangeBetween(source, visible, whole, whole + wanted.length - 1)
  }

  if (!isOwned) {
    return undefined
  }

  const tail = wanted.slice(-MATCH_LENGTH)
  const head = visible.letters.indexOf(wanted.slice(0, MATCH_LENGTH))
  const last = head === -1 ? -1 : visible.letters.indexOf(tail, head)

  if (last === -1 || last - head > wanted.length * 2) {
    return undefined
  }

  return rangeBetween(source, visible, head, last + tail.length - 1)
}

function merged(ranges: readonly Range[]): Range[] {
  const result: Range[] = []

  for (const range of [...ranges].sort((left, right) => left.start - right.start)) {
    const previous = result[result.length - 1]

    if (previous !== undefined && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end)
    } else {
      result.push({ ...range })
    }
  }

  return result
}

function widened(line: string, range: Range): Range {
  const spans = INLINE_SPANS.flatMap(pattern => spansOf(line, pattern))
  let { start, end } = range

  for (let pass = 0; pass < 3; pass += 1) {
    for (const span of spans) {
      if (start > span.start && start < span.end) {
        start = span.start
      }

      if (end > span.start && end < span.end) {
        end = span.end
      }
    }
  }

  return { start, end }
}

function cellsOf(line: string, range: Range): Range[] {
  if (!line.trimStart().startsWith('|')) {
    return [range]
  }

  const cells: Range[] = []
  let from = range.start

  for (let index = range.start; index <= range.end; index += 1) {
    if (index === range.end || line[index] === '|') {
      cells.push({ start: from, end: index })
      from = index + 1
    }
  }

  return cells
}

function trimmed(line: string, range: Range): Range {
  let { start, end } = range

  while (start < end && /\s/.test(line[start] ?? '')) {
    start += 1
  }

  while (end > start && /\s/.test(line[end - 1] ?? '')) {
    end -= 1
  }

  return { start, end }
}

function wholeWords(line: string, range: Range): Range {
  let { start, end } = range

  while (start > 0 && WORD.test(line[start - 1] ?? '')) {
    start -= 1
  }

  while (end < line.length && WORD.test(line[end] ?? '')) {
    end += 1
  }

  return { start, end }
}

function plainOf(text: string): string {
  return text
    .split(CODE_PART)
    .map(part =>
      part.length >= 2 && part.startsWith('`') && part.endsWith('`')
        ? part.slice(1, -1)
        : part
            .replace(LINK_TEXT, '$1')
            .replace(/\*\*/g, '')
            .replace(SINGLE_STAR, '$1$2')
            .replace(ESCAPED, '$1')
            .replace(/`/g, ''),
    )
    .join('')
}

function emphasized(text: string, highlight: Highlight): string {
  if (highlight === 'code') {
    return `***\`${plainOf(text)}\`***`
  }

  const kept = text.replace(
    BOLD_OUTSIDE_CODE,
    (match: string, code: string | undefined) => code ?? '',
  )

  return `***${kept}***`
}

function markedLine(
  line: string,
  lineStart: number,
  spans: readonly Range[],
  highlight: Highlight,
): string {
  const marker = markerLength(line)
  const local = spans
    .map(span => ({
      start: Math.max(span.start - lineStart, marker),
      end: Math.min(span.end - lineStart, line.length),
    }))
    .filter(span => span.start < span.end)
    .map(span => widened(line, wholeWords(line, span)))
  const pieces = merged(local)
    .flatMap(span => cellsOf(line, span))
    .map(span => trimmed(line, span))
    .filter(span => span.start < span.end && WORD.test(line.slice(span.start, span.end)))

  return pieces.reduceRight(
    (text, span) =>
      text.slice(0, span.start) +
      emphasized(text.slice(span.start, span.end), highlight) +
      text.slice(span.end),
    line,
  )
}

function marked(
  source: string,
  ranges: readonly Range[],
  highlight: Highlight,
): string {
  const spans = merged(ranges)

  if (spans.length === 0) {
    return source
  }

  let isFenced = false
  let offset = 0

  return source
    .split('\n')
    .map(line => {
      const lineStart = offset
      offset += line.length + 1

      if (isFence(line)) {
        isFenced = !isFenced

        return line
      }

      return isFenced ? line : markedLine(line, lineStart, spans, highlight)
    })
    .join('\n')
}

function preview(highlight: Highlight, words: Words): string {
  const range = rangeOf(words.sample, visibleOf(words.sample), words.sampleQuote, true)

  return range === undefined ? words.sample : marked(words.sample, [range], highlight)
}

function splitChunks(source: string): string[] {
  const chunks: string[] = []
  let current: string[] = []
  let isFenced = false

  for (const line of source.split('\n')) {
    if (isFence(line)) {
      isFenced = !isFenced
    }

    if (!isFenced && line.trim() === '') {
      if (current.length > 0) {
        chunks.push(current.join('\n'))
        current = []
      }
    } else {
      current.push(line)
    }
  }

  if (current.length > 0) {
    chunks.push(current.join('\n'))
  }

  return chunks
}

function anchorOf(chunks: readonly string[], quote: string): number {
  const tail = lettersOf(quote).slice(-MATCH_LENGTH)

  if (tail === '') {
    return -1
  }

  return chunks.findIndex(chunk =>
    lettersOf(chunk.replace(LINK_TARGET, ']')).includes(tail),
  )
}

function listed(pending: readonly Comment[], words: Words): string[] {
  // French puts a space before a colon, English does not.
  const colon = words === WORDS.fr ? ' :' : ':'

  return pending.map(
    (one, index) =>
      `${index + 1}. ${words.passage}${colon} « ${one.quote} »\n   ${words.commentWord}${colon} ${one.text}`,
  )
}

function briefing(pending: readonly Comment[], words: Words): string {
  return [words.briefingHead, words.briefingRule, '', ...listed(pending, words)].join('\n')
}

function request(pending: readonly Comment[], words: Words): string {
  return [words.requestHead, '', ...listed(pending, words)].join('\n')
}

function commentOn(id: string, chosen: Target, text: string): Comment {
  return {
    id,
    rowId: chosen.rowId,
    quote: chosen.quote.slice(0, KEPT_QUOTE_LENGTH),
    text,
    isSent: false,
  }
}

function marking(ids: ReadonlySet<string>, isSent: boolean) {
  return (list: readonly Comment[]) =>
    list.map(one => (ids.has(one.id) ? { ...one, isSent } : one))
}

// A prompt that quotes a passage (`> passage`) then says something about it:
// each quote and the lines under it, up to the next quote, make one comment.
function quotedOf(prompt: string): Quoted[] {
  const found: Quoted[] = []
  let quote: string[] = []
  let words: string[] = []

  const flush = () => {
    const passage = flatten(quote.join(' '))
    const text = words.join('\n').trim()

    if (passage !== '' && text !== '') {
      found.push({ quote: passage, text })
    }

    quote = []
    words = []
  }

  for (const line of prompt.split('\n')) {
    if (QUOTE_LINE.test(line)) {
      if (words.some(word => word.trim() !== '')) {
        flush()
      }

      words = []
      quote.push(line.replace(QUOTE_LINE, ''))
    } else if (quote.length > 0) {
      words.push(line)
    }
  }

  flush()

  return found
}

function isQuoted(reply: string, quote: string): boolean {
  return rangeOf(reply, visibleOf(reply), quote, true) !== undefined
}

// The reply cut into pieces a person can tap: each line, long lines cut at
// their sentences, code blocks left out.
function piecesOf(reply: string): string[] {
  const pieces: string[] = []
  let isFenced = false

  for (const line of reply.split('\n')) {
    if (isFence(line)) {
      isFenced = !isFenced
    } else if (!isFenced && !/^\s*\|?\s*:?-{3,}/.test(line)) {
      const plain = flatten(plainOf(line.slice(markerLength(line)).replace(/\|/g, ' ')))

      for (const sentence of plain.split(SENTENCE_END)) {
        if (lettersOf(sentence).length >= PIECE_MIN_LETTERS) {
          pieces.push(sentence)
        }
      }
    }
  }

  return pieces.slice(0, MAX_PIECES)
}

function label(text: string): string {
  return text.length <= PIECE_LENGTH ? text : `${text.slice(0, PIECE_LENGTH)}...`
}

type Engine = Parameters<Hook<'command.run'>>[0]

// The replies drawn so far, by row id, newest last: tells which reply a
// quote comes from, so even a short passage is marked in that reply alone.
const drawn = new Map<string, string>()

function remember(rowId: string, text: string) {
  drawn.delete(rowId)
  drawn.set(rowId, text)

  for (const old of drawn.keys()) {
    if (drawn.size <= KEPT_ROWS) {
      break
    }

    drawn.delete(old)
  }
}

function rowOf(quote: string): string {
  const wanted = lettersOf(quote)

  if (wanted === '') {
    return ''
  }

  const rows = [...drawn.entries()].reverse()

  return rows.find(([, text]) => visibleOf(text).letters.includes(wanted))?.[0] ?? ''
}

async function addComment($: Engine, chosen: Target, text: string) {
  const added = commentOn(String(await $.clock.now()), chosen, text)
  await update($, comments, list => [...list, added])
  await update($, target, () => null)
}

async function remove($: Engine, id: string) {
  await update($, comments, list => list.filter(one => one.id !== id))
}

// Replaces a pending comment's text; an emptied text keeps the old one.
async function rewrite($: Engine, id: string, value: string) {
  const text = value.trim()

  if (text !== '') {
    await update($, comments, list => list.map(one => (one.id === id ? { ...one, text } : one)))
  }

  await update($, editing, () => null)
}

// Opens a new comment on the passage an existing comment is about.
async function addOn($: Engine, one: Comment) {
  await update($, editing, () => null)
  await update($, target, () => ({ rowId: one.rowId, quote: one.quote }))
}

async function send($: Engine, chosen: readonly Comment[], words: Words) {
  const ids = new Set(chosen.map(one => one.id))
  await update($, comments, marking(ids, true))

  try {
    const result = await $.prompt.submit({ text: request(chosen, words), asUser: true })

    if (result.drop !== undefined) {
      await update($, comments, marking(ids, false))
      $.ui.toast(words.notSent)
    }
  } catch {
    await update($, comments, marking(ids, false))
    $.ui.toast(words.sendFailed)
  }
}

// The two slash commands, described in the mod's language.
async function registerCommands($: Engine, words: Words) {
  await $.command.register({
    name: 'c',
    description: words.commandComment,
    argumentHint: words.commandArgument,
  })
  await $.command.register({ name: SETTINGS_COMMAND, description: words.commandSettings })
}

// Saves a choice of the settings pane: in the session (every drawing that
// reads it is drawn again) and in the mod's store, for the next sessions.
async function choose($: Engine, change: Settings, inUse: Words) {
  await update($, settings, old => ({ ...old, ...change }))
  const saved = await read($, settings)
  const words = change.language === undefined ? inUse : WORDS[change.language]

  if (change.language !== undefined) {
    await registerCommands($, words)
    // The pane's tab takes the new language's title.
    await openSettings($, words)
  }

  try {
    await $.store.set(STORE_KEY, { ...saved })
  } catch {
    $.ui.toast(words.notSaved)
  }
}

type Applied = { placement: Placement; highlight: Highlight; language: Language }

// The settings in force: the pane's choices, else the userConfig values.
async function applied($: Engine, defaults: Applied): Promise<Applied> {
  const saved = await read($, settings)

  return {
    placement: placementOf(saved?.placement, defaults.placement),
    highlight: highlightOf(saved?.highlight, defaults.highlight),
    language: languageOf(saved?.language, defaults.language),
  }
}

async function openSettings($: Engine, words: Words) {
  const opened = await $.ui.open({ id: SETTINGS_PANE, title: words.settingsTitle })

  return opened.isPlaced
}

// The band's gear: closes the settings pane while it is the one shown, else
// opens it (or brings its tab to the front).
async function toggleSettings($: Engine, words: Words) {
  const shown = (await $.ui.panes()).some(pane => pane.id === SETTINGS_PANE && pane.isShown)

  if (shown) {
    await $.ui.close({ id: SETTINGS_PANE })
  } else {
    await openSettings($, words)
  }
}

export const register: Register = (on, options) => {
  // The plugin's userConfig values: what applies until the settings pane is used.
  const defaults: Applied = {
    placement: placementOf(options.placement),
    highlight: highlightOf(options.highlight),
    language: languageOf(options.language),
  }
  // A comment typed as `/c <text>` before its passage was picked in the pane.
  let waiting = ''
  // What the person typed in a comment being edited, for its Save button.
  const typed = new Map<string, string>()

  on('session.start', async ($, e, next) => {
    try {
      const stored = await $.store.get(STORE_KEY)

      if (stored !== undefined) {
        await update($, settings, () => settingsOf(stored))
      }
    } catch {
      // An unreadable store leaves the userConfig values in place.
    }

    const { language } = await applied($, defaults)
    await registerCommands($, WORDS[language])

    return next(e)
  })

  on('command.run', { command: SETTINGS_COMMAND }, async $ => {
    const words = WORDS[(await applied($, defaults)).language]

    if (await openSettings($, words)) {
      return {}
    }

    return { text: words.settingsNoSurface }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)

    if (e.agentId === undefined && e.answer.trim() !== '') {
      await update($, lastReply, () => e.answer)
    }

    return result
  })

  on('command.run', { command: 'c' }, async ($, e) => {
    const text = e.args.trim()
    const selection = await $.ui.selection()
    const armed = await read($, target)
    const live =
      selection !== undefined && flatten(selection.text) !== ''
        ? { rowId: selection.requestId ?? '', quote: flatten(selection.text) }
        : undefined
    const chosen = live ?? armed ?? undefined

    if (chosen === undefined) {
      const words = WORDS[(await applied($, defaults)).language]
      waiting = text
      const opened = await $.ui.open({ id: PANE, title: words.commentsTitle })

      if (opened.isPlaced) {
        return {}
      }

      // With no surface attached (the phone app over Remote Control), nothing a
      // mod draws shows, but a command's text does: say it there.
      if ((await $.session.surfaces()).length === 0) {
        return { text: `${words.commentsNoSurface} ${words.hint}` }
      }

      $.ui.toast(words.hint)

      return {}
    }

    if (text === '') {
      await update($, target, () => chosen)

      return {}
    }

    await addComment($, chosen, text)

    return {}
  })

  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    if (!COMMAND_ECHO.test(e.props.text)) {
      return next(e)
    }

    const { Box } = $.ui.resolve(e)

    return <Box display="none" />
  })

  on('ui.render', { component: 'CommandOutput' }, ($, e, next) => {
    if (e.props.command !== 'c' && e.props.command !== SETTINGS_COMMAND) {
      return next(e)
    }

    const { Box } = $.ui.resolve(e)

    return <Box display="none" />
  })

  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const selected = e.props.selection

    if (selected === undefined || flatten(selected.text) === '') {
      return next(e)
    }

    const words = WORDS[(await applied($, defaults)).language]
    const { Button } = $.ui.resolve(e)
    const start = () =>
      update($, target, () => ({
        rowId: selected.requestId ?? e.props.row?.requestId ?? '',
        quote: flatten(selected.text),
      }))

    return (
      <Button key="comment" onPress={start}>
        {words.comment}
      </Button>
    )
  })

  on('prompt.submit', async ($, e, next) => {
    const isOwn = e.origin.kind === 'plugin' && e.origin.name === PLUGIN

    if (e.command !== undefined || e.isMeta === true || isOwn) {
      return next(e)
    }

    const pending = (await read($, comments)).filter(one => !one.isSent)
    const reply = await read($, lastReply)
    const quoted = quotedOf(e.text).filter(
      one => reply === null || isQuoted(reply, one.quote),
    )

    if (pending.length === 0 && quoted.length === 0) {
      return next(e)
    }

    const words = WORDS[(await applied($, defaults)).language]
    const result = await next(
      pending.length === 0
        ? e
        : { ...e, context: [...(e.context ?? []), briefing(pending, words)] },
    )

    if (result.drop === undefined) {
      const now = String(await $.clock.now())
      const added = quoted.map((one, index) => ({
        ...commentOn(`${now}-q${index}`, { rowId: rowOf(one.quote), quote: one.quote }, one.text),
        isSent: true,
      }))
      const ids = new Set(pending.map(one => one.id))
      await update($, comments, list => [...marking(ids, true)(list), ...added])
    }

    return result
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const words = WORDS[(await applied($, defaults)).language]
    const draft = await read($, target)
    const edited = await read($, editing)
    const pending = (await read($, comments)).filter(one => !one.isSent)
    const reply = await read($, lastReply)
    const close = () => $.ui.close({ id: PANE })
    const pick = async (piece: string) => {
      const chosen = { rowId: rowOf(piece), quote: piece }

      if (waiting !== '') {
        const text = waiting
        waiting = ''
        await addComment($, chosen, text)
      } else {
        await update($, target, () => chosen)
      }
    }

    // One pending comment: the passage, the comment (or, while it is edited,
    // a field holding it), then its buttons on a row of their own: Edit and
    // Add a comment on the left, Delete and Send on the right.
    const card = (one: Comment) => {
      const isEdited = one.id === edited

      return (
        <Box
          key={`pane-card:${one.id}`}
          flexDirection="column"
          borderStyle="round"
          borderDimColor={!isEdited}
          paddingX={1}
        >
          <Text bold italic maxLines={2}>
            « {shorten(one.quote)} »
          </Text>
          {isEdited ? (
            <Box
              flexDirection="column"
              borderStyle="single"
              borderDimColor
              paddingX={1}
              marginTop="sm"
            >
              <Input
                key={`pane-edit:${one.id}`}
                value={one.text}
                rows={3}
                submitLabel={words.save}
                autoFocus
                onInput={(value: string) => {
                  typed.set(one.id, value)
                }}
                onSubmit={(value: string) => rewrite($, one.id, value)}
              />
            </Box>
          ) : (
            <Text maxLines={4}>{one.text}</Text>
          )}
          <Box flexDirection="row" justifyContent="space-between" gap={1} marginTop="sm">
            <Box flexDirection="row" gap={1}>
              {!isEdited && (
                <Button
                  key={`pane-edit-start:${one.id}`}
                  label={words.edit}
                  dimColor
                  onPress={() => update($, editing, () => one.id)}
                />
              )}
              {!isEdited && (
                <Button
                  key={`pane-add:${one.id}`}
                  label={words.addAnother}
                  dimColor
                  onPress={() => addOn($, one)}
                />
              )}
            </Box>
            <Box flexDirection="row" gap={1}>
              {isEdited ? (
                <Button
                  key={`pane-edit-cancel:${one.id}`}
                  label={words.cancel}
                  dimColor
                  onPress={() => update($, editing, () => null)}
                />
              ) : (
                <Button
                  key={`pane-delete:${one.id}`}
                  label={words.delete}
                  dimColor
                  onPress={() => remove($, one.id)}
                />
              )}
              {isEdited ? (
                <Button
                  key={`pane-edit-save:${one.id}`}
                  label={words.save}
                  onPress={() => rewrite($, one.id, typed.get(one.id) ?? one.text)}
                />
              ) : (
                <Button
                  key={`pane-send:${one.id}`}
                  label={words.send}
                  onPress={() => send($, [one], words)}
                />
              )}
            </Box>
          </Box>
        </Box>
      )
    }

    const chooser =
      draft !== null ? (
        <Box key="pane-draft" flexDirection="column" borderStyle="round" paddingX={1}>
          <Text bold italic maxLines={3}>
            « {shorten(draft.quote)} »
          </Text>
          <Box flexDirection="column" borderStyle="single" borderDimColor paddingX={1} marginTop="sm">
            <Input
              key="pane-input"
              placeholder={words.yourComment}
              submitLabel={words.add}
              rows={3}
              onSubmit={async (value: string) => {
                const text = value.trim()

                if (text !== '') {
                  await addComment($, draft, text)
                }
              }}
            />
          </Box>
          <Box flexDirection="row" justifyContent="flex-end" marginTop="sm">
            <Button
              key="pane-other"
              label={words.anotherPassage}
              dimColor
              onPress={() => update($, target, () => null)}
            />
          </Box>
        </Box>
      ) : reply === null ? (
        <Text key="pane-empty" dimColor>
          {words.noReply}
        </Text>
      ) : (
        <Box key="pane-pieces" flexDirection="column" gap={1}>
          <Text bold>
            {waiting === '' ? words.tapPassage : words.tapPassageFor(shorten(waiting))}
          </Text>
          {piecesOf(reply).map((piece, index) => (
            <Button
              key={`pane-piece:${index}`}
              label={label(piece)}
              onPress={() => pick(piece)}
            />
          ))}
        </Box>
      )

    return (
      <Box flexDirection="column" gap={1}>
        {chooser}
        {pending.length > 0 && (
          <Text key="pane-pending" dimColor>
            {words.waiting(pending.length)}
          </Text>
        )}
        {pending.map(card)}
        <Box key="pane-actions" flexDirection="row" gap={1}>
          {pending.length > 1 && (
            <Button
              key="pane-send-all"
              label={words.sendAll}
              onPress={() => send($, pending, words)}
            />
          )}
          <Button
            key="pane-settings"
            label={words.settings}
            onPress={() => openSettings($, words)}
          />
          <Button key="pane-close" label={words.close} onPress={close} />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: SETTINGS_PANE }, async ($, e) => {
    const { Box, Button, Markdown, Text } = $.ui.resolve(e)
    const close = () => $.ui.close({ id: SETTINGS_PANE })
    const now = await applied($, defaults)
    const words = WORDS[now.language]

    // One choice: a radio bullet the person clicks, what it does under it,
    // and for a style, a sentence marked in that style.
    const option = <Value extends string>(
      field: keyof Settings,
      choice: Choice<Value>,
      selected: Value,
      sample?: string,
    ) => (
      <Box key={`${field}:${choice.value}`} flexDirection="column">
        <Button
          key={`${field}-pick:${choice.value}`}
          plain
          dimColor={choice.value !== selected}
          onPress={() => choose($, { [field]: choice.value }, words)}
        >
          {choice.value === selected ? '● ' : '○ '}
          {choice.name}
        </Button>
        {(choice.about !== undefined || sample !== undefined) && (
          <Box flexDirection="column" paddingLeft={2}>
            {choice.about !== undefined && <Text dimColor>{choice.about}</Text>}
            {sample !== undefined && (
              <Markdown key={`${field}-preview:${choice.value}`} text={sample} />
            )}
          </Box>
        )}
      </Box>
    )

    const section = (key: string, title: string, about: string, rows: RenderNode[]) => (
      <Box key={key} flexDirection="column" borderStyle="round" borderDimColor paddingX={1} gap={1}>
        <Box flexDirection="column">
          <Text bold>{title}</Text>
          <Text dimColor>{about}</Text>
        </Box>
        {rows}
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1}>
        {section(
          'settings-highlight',
          words.highlightTitle,
          words.highlightAbout,
          choicesOf(HIGHLIGHT_VALUES, words.highlights).map(choice =>
            option('highlight', choice, now.highlight, preview(choice.value, words)),
          ),
        )}
        {section(
          'settings-placement',
          words.placementTitle,
          words.placementAbout,
          choicesOf(PLACEMENT_VALUES, words.placements).map(choice =>
            option('placement', choice, now.placement),
          ),
        )}
        {section(
          'settings-language',
          words.languageTitle,
          words.languageAbout,
          choicesOf(LANGUAGE_VALUES, LANGUAGE_NAMES).map(choice =>
            option('language', choice, now.language),
          ),
        )}
        <Text dimColor>{words.settingsFoot}</Text>
        <Box flexDirection="row">
          <Button key="settings-close" role="dismiss" label={words.close} onPress={close} />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const draft = await read($, target)
    const edited = await read($, editing)
    const now = await applied($, defaults)
    const words = WORDS[now.language]
    const showsBand = now.placement !== 'inline'
    const pending = showsBand
      ? (await read($, comments)).filter(one => !one.isSent)
      : []

    if (e.props.hasSurvey || (draft === null && pending.length === 0)) {
      return next(e)
    }

    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const save = async (value: string) => {
      const text = value.trim()

      if (draft === null || text === '') {
        return
      }

      await addComment($, draft, text)
    }

    // One pending comment: the passage, the comment (or, while it is edited,
    // a field holding it), then its buttons on a row of their own: Edit and
    // Add a comment on the left, Delete and Send on the right.
    const card = (one: Comment) => {
      const isEdited = one.id === edited

      return (
        <Box
          key={`card:${one.id}`}
          flexDirection="column"
          borderStyle="round"
          borderDimColor={!isEdited}
          paddingX={1}
        >
          <Text bold italic maxLines={2}>
            « {shorten(one.quote)} »
          </Text>
          {isEdited ? (
            <Box
              flexDirection="column"
              borderStyle="single"
              borderDimColor
              paddingX={1}
              marginTop="sm"
            >
              <Input
                key={`edit:${one.id}`}
                value={one.text}
                rows={3}
                submitLabel={words.save}
                autoFocus
                onInput={(value: string) => {
                  typed.set(one.id, value)
                }}
                onSubmit={(value: string) => rewrite($, one.id, value)}
              />
            </Box>
          ) : (
            <Text maxLines={4}>{one.text}</Text>
          )}
          <Box flexDirection="row" justifyContent="space-between" gap={1} marginTop="sm">
            <Box flexDirection="row" gap={1}>
              {!isEdited && (
                <Button
                  key={`edit-start:${one.id}`}
                  label={words.edit}
                  dimColor
                  onPress={() => update($, editing, () => one.id)}
                />
              )}
              {!isEdited && (
                <Button
                  key={`add:${one.id}`}
                  label={words.addAnother}
                  dimColor
                  onPress={() => addOn($, one)}
                />
              )}
            </Box>
            <Box flexDirection="row" gap={1}>
              {isEdited ? (
                <Button
                  key={`edit-cancel:${one.id}`}
                  label={words.cancel}
                  dimColor
                  onPress={() => update($, editing, () => null)}
                />
              ) : (
                <Button
                  key={`delete:${one.id}`}
                  label={words.delete}
                  dimColor
                  onPress={() => remove($, one.id)}
                />
              )}
              {isEdited ? (
                <Button
                  key={`edit-save:${one.id}`}
                  label={words.save}
                  onPress={() => rewrite($, one.id, typed.get(one.id) ?? one.text)}
                />
              ) : (
                <Button
                  key={`send:${one.id}`}
                  label={words.send}
                  onPress={() => send($, [one], words)}
                />
              )}
            </Box>
          </Box>
        </Box>
      )
    }

    // The head row stays on top, where a band too tall for its rows is never
    // cut: what waits on the left, the settings gear in the right corner.
    // Send all closes the band, at the right under the cards' Send buttons.
    return (
      <Box flexDirection="column">
        <Box
          key="band-head"
          flexDirection="row"
          justifyContent="space-between"
          alignItems="center"
          paddingX={1}
        >
          <Text dimColor>
            {pending.length === 0 ? words.newComment : words.waiting(pending.length)}
          </Text>
          <Button
            key="settings"
            label={words.settings}
            plain
            dimColor
            onPress={() => toggleSettings($, words)}
          >
            <Text size="heading">⚙</Text>
          </Button>
        </Box>
        {draft !== null && (
          <Box key="draft-card" flexDirection="column" borderStyle="round" paddingX={1}>
            <Text bold italic maxLines={2}>
              « {shorten(draft.quote)} »
            </Text>
            <Box
              flexDirection="column"
              borderStyle="single"
              borderDimColor
              paddingX={1}
              marginTop="sm"
            >
              <Input
                key="draft"
                placeholder={words.yourCommentEnter}
                submitLabel={words.add}
                rows={3}
                autoFocus
                onSubmit={save}
              />
            </Box>
            <Box flexDirection="row" justifyContent="flex-end" marginTop="sm">
              <Button
                key="draft-cancel"
                label={words.cancel}
                dimColor
                onPress={() => update($, target, () => null)}
              />
            </Box>
          </Box>
        )}
        {pending.map(card)}
        {pending.length > 1 && (
          <Box
            key="band-foot"
            flexDirection="row"
            justifyContent="flex-end"
            paddingX={1}
            marginTop="sm"
          >
            <Button
              key="send-all"
              label={words.sendAll}
              onPress={() => send($, pending, words)}
            />
          </Box>
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.props.isSummary !== true) {
      remember(e.requestId, e.props.text)
    }

    const candidates = (await read($, comments)).filter(
      one => one.rowId === e.requestId || one.rowId === '',
    )
    const { placement, highlight, language } = await applied($, defaults)
    const words = WORDS[language]
    const showsInline = placement !== 'band'

    if (candidates.length === 0 || (e.props.isSummary === true && !showsInline)) {
      return next(e)
    }

    const visible = visibleOf(e.props.text)
    const located = candidates.flatMap(one => {
      const isOwned = one.rowId === e.requestId
      const range = rangeOf(e.props.text, visible, one.quote, isOwned)

      return isOwned || range !== undefined ? [{ one, range }] : []
    })
    const mine = located.map(item => item.one)

    if (mine.length === 0) {
      return next(e)
    }

    const { Box, Button, Markdown, Text } = $.ui.resolve(e)

    const note = (one: Comment) => (
      <Box key={`comment:${one.id}`} flexDirection="column" paddingLeft={2}>
        <Text dimColor>| {shorten(one.quote)}</Text>
        <Text dimColor={one.isSent}>
          {'-> '}
          {one.text}
          {one.isSent ? words.isSent : words.isPending}
        </Text>
        {!one.isSent && (
          <Button
            key={`delete:${one.id}`}
            label={words.delete}
            onPress={() =>
              update($, comments, list =>
                list.filter(other => other.id !== one.id),
              )
            }
          />
        )}
      </Box>
    )

    if (e.props.isSummary === true) {
      return (
        <Box flexDirection="column">
          {await next(e)}
          {mine.map(note)}
        </Box>
      )
    }

    const text = marked(
      e.props.text,
      located.flatMap(item => (item.range === undefined ? [] : [item.range])),
      highlight,
    )

    if (!showsInline) {
      return next({ ...e, props: { ...e.props, text } })
    }

    const chunks = splitChunks(text)

    if (chunks.length === 0) {
      return (
        <Box flexDirection="column">
          {await next({ ...e, props: { ...e.props, text } })}
          {mine.map(note)}
        </Box>
      )
    }

    const placed = mine.map(one => {
      const found = anchorOf(chunks, one.quote)

      return {
        one,
        at: found === -1 ? chunks.length - 1 : found,
      }
    })
    const stops = [...new Set(placed.map(item => item.at))].sort(
      (left, right) => left - right,
    )
    const firstStop = stops[0] ?? chunks.length - 1
    const head = await next({
      ...e,
      props: {
        ...e.props,
        text: chunks.slice(0, firstStop + 1).join('\n\n'),
      },
    })
    const rows: RenderNode[] = [head]

    stops.forEach((stop, index) => {
      if (index > 0) {
        const from = (stops[index - 1] ?? 0) + 1
        rows.push(
          <Markdown
            key={`part:${from}`}
            text={chunks.slice(from, stop + 1).join('\n\n')}
          />,
        )
      }

      placed
        .filter(item => item.at === stop)
        .forEach(item => rows.push(note(item.one)))
    })

    const lastStop = stops[stops.length - 1] ?? chunks.length - 1

    if (lastStop < chunks.length - 1) {
      rows.push(
        <Markdown
          key={`part:${lastStop + 1}`}
          text={chunks.slice(lastStop + 1).join('\n\n')}
        />,
      )
    }

    return <Box flexDirection="column">{rows}</Box>
  })
}
