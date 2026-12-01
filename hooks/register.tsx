import { atom, read, update } from 'claude-code'
import type { Hook, Register, RenderNode } from 'claude-code'

import type { Comment, Target } from '../types'

type Range = { start: number; end: number }
type Visible = { letters: string; at: number[] }
type Placement = 'band' | 'inline' | 'both'
type Highlight = 'code' | 'bold-italic'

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
const COMMAND_ECHO = /^\s*(?:\/c(?:\s|$)|<command-name>\/c<\/command-name>)/
const QUOTE_LINE = /^\s*>\s?/
const SENTENCE_END = /(?<=[.!?…])\s+(?=\S)/u
const PANE = 'inline-comments'
const PANE_TITLE = 'Comments'
const MAX_PIECES = 60
const PIECE_MIN_LETTERS = 3
const PIECE_LENGTH = 160
const KEPT_ROWS = 50

type Quoted = { quote: string; text: string }

const comments = atom(
  { plugin: 'inline-comments', key: 'comments' } as const,
  [],
  { shape: 'comments-1' },
)

const target = atom({ plugin: 'inline-comments', key: 'target' } as const, null)

const lastReply = atom({ plugin: 'inline-comments', key: 'lastReply' } as const, null)

function placementOf(value: unknown): Placement {
  if (value === 'inline' || value === 'both') {
    return value
  }

  return 'band'
}

function highlightOf(value: unknown): Highlight {
  if (value === 'bold-italic') {
    return value
  }

  return 'code'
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

function listed(pending: readonly Comment[]): string[] {
  return pending.map(
    (one, index) =>
      `${index + 1}. Passage : « ${one.quote} »\n   Commentaire : ${one.text}`,
  )
}

function briefing(pending: readonly Comment[]): string {
  return [
    "Commentaires de l'utilisateur sur ta réponse précédente.",
    'Chaque commentaire porte sur le passage cité : tiens-en compte avant de répondre.',
    '',
    ...listed(pending),
  ].join('\n')
}

function request(pending: readonly Comment[]): string {
  return [
    'Je commente ces passages de ta réponse, tiens-en compte :',
    '',
    ...listed(pending),
  ].join('\n')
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

async function send($: Engine, chosen: readonly Comment[]) {
  const ids = new Set(chosen.map(one => one.id))
  await update($, comments, marking(ids, true))

  try {
    const result = await $.prompt.submit({ text: request(chosen), asUser: true })

    if (result.drop !== undefined) {
      await update($, comments, marking(ids, false))
      $.ui.toast('The comment was not sent.')
    }
  } catch {
    await update($, comments, marking(ids, false))
    $.ui.toast('The comment could not be sent.')
  }
}

export const register: Register = (on, options) => {
  const placement = placementOf(options.placement)
  const showsBand = placement !== 'inline'
  const showsInline = placement !== 'band'
  const highlight = highlightOf(options.highlight)
  let bandId: string | undefined
  // A comment typed as `/c <text>` before its passage was picked in the pane.
  let waiting = ''

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'c',
      description:
        'Comment a passage of the reply: the selected one, or pick it in a pane; sent with your next prompt',
      argumentHint: '[comment]',
    })

    return next(e)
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
      waiting = text
      const opened = await $.ui.open({ id: PANE, title: PANE_TITLE })

      if (opened.isPlaced) {
        return {}
      }

      const hint =
        'Select a passage of a reply first, or quote it with > in your prompt and write your comment under it.'

      // With no surface attached (the phone app over Remote Control), nothing a
      // mod draws shows, but a command's text does: say it there.
      if ((await $.session.surfaces()).length === 0) {
        return { text: `The Comments pane cannot be drawn here. ${hint}` }
      }

      $.ui.toast(hint)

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
    if (e.props.command !== 'c') {
      return next(e)
    }

    const { Box } = $.ui.resolve(e)

    return <Box display="none" />
  })

  on('ui.render', { component: 'ContextMenu' }, ($, e, next) => {
    const selected = e.props.selection

    if (selected === undefined || flatten(selected.text) === '') {
      return next(e)
    }

    const { Button, Text } = $.ui.resolve(e)
    const start = async () => {
      await update($, target, () => ({
        rowId: selected.requestId ?? e.props.row?.requestId ?? '',
        quote: flatten(selected.text),
      }))

      if (bandId !== undefined) {
        await $.ui.focus({ requestId: bandId, key: 'draft' })
      }
    }

    return (
      <Button key="comment" onPress={start}>
        Comment <Text dimColor>Type it in the box above the prompt</Text>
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

    const result = await next(
      pending.length === 0
        ? e
        : { ...e, context: [...(e.context ?? []), briefing(pending)] },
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
    const draft = await read($, target)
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

    const card = (one: Comment) => (
      <Box
        key={`pane-card:${one.id}`}
        flexDirection="column"
        borderStyle="round"
        borderDimColor
        paddingX={1}
      >
        <Text bold italic maxLines={2}>
          « {shorten(one.quote)} »
        </Text>
        <Text maxLines={4}>{one.text}</Text>
        <Box flexDirection="row" gap={1}>
          <Button
            key={`pane-delete:${one.id}`}
            label="Delete"
            onPress={() => remove($, one.id)}
          />
          <Button key={`pane-send:${one.id}`} label="Send" onPress={() => send($, [one])} />
        </Box>
      </Box>
    )

    const chooser =
      draft !== null ? (
        <Box key="pane-draft" flexDirection="column" borderStyle="round" paddingX={1}>
          <Text bold italic maxLines={3}>
            « {shorten(draft.quote)} »
          </Text>
          <Input
            key="pane-input"
            placeholder="Your comment"
            submitLabel="Add"
            onSubmit={async (value: string) => {
              const text = value.trim()

              if (text !== '') {
                await addComment($, draft, text)
              }
            }}
          />
          <Button
            key="pane-other"
            label="Another passage"
            onPress={() => update($, target, () => null)}
          />
        </Box>
      ) : reply === null ? (
        <Text key="pane-empty" dimColor>
          No reply yet to comment on.
        </Text>
      ) : (
        <Box key="pane-pieces" flexDirection="column" gap={1}>
          <Text bold>
            {waiting === ''
              ? 'Tap the passage to comment:'
              : `Tap the passage your comment is about: « ${shorten(waiting)} »`}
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
            {pending.length} pending, sent with your next prompt
          </Text>
        )}
        {pending.map(card)}
        <Box key="pane-actions" flexDirection="row" gap={1}>
          {pending.length > 1 && (
            <Button key="pane-send-all" label="Send all" onPress={() => send($, pending)} />
          )}
          <Button key="pane-close" label="Close" onPress={close} />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    bandId = e.requestId
    const draft = await read($, target)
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
    const card = (one: Comment) => (
      <Box
        key={`card:${one.id}`}
        flexDirection="column"
        borderStyle="round"
        borderDimColor
        paddingX={1}
      >
        <Text bold italic maxLines={2}>
          « {shorten(one.quote)} »
        </Text>
        <Box borderStyle="single" borderDimColor paddingX={1}>
          <Text maxLines={4}>{one.text}</Text>
        </Box>
        <Box flexDirection="row" gap={1}>
          <Button key={`delete:${one.id}`} label="Delete" onPress={() => remove($, one.id)} />
          <Button key={`send:${one.id}`} label="Send" onPress={() => send($, [one])} />
        </Box>
      </Box>
    )

    return (
      <Box flexDirection="column">
        {pending.map(card)}
        {draft !== null && (
          <Box
            key="draft-card"
            flexDirection="column"
            borderStyle="round"
            paddingX={1}
          >
            <Text bold italic maxLines={2}>
              « {shorten(draft.quote)} »
            </Text>
            <Box borderStyle="single" borderDimColor paddingX={1}>
              <Input
                key="draft"
                placeholder="Your comment, then Enter"
                submitLabel="add"
                autoFocus
                onSubmit={save}
              />
            </Box>
            <Box flexDirection="row" gap={1}>
              <Button
                key="draft-cancel"
                label="Cancel"
                onPress={() => update($, target, () => null)}
              />
            </Box>
          </Box>
        )}
        {pending.length > 0 && (
          <Box flexDirection="row" gap={1}>
            <Text dimColor>
              {pending.length} pending, sent with your next prompt
            </Text>
            {pending.length > 1 && (
              <Button key="send-all" label="Send all" onPress={() => send($, pending)} />
            )}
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
          {one.isSent ? ' (sent)' : ' (pending)'}
        </Text>
        {!one.isSent && (
          <Button
            key={`delete:${one.id}`}
            label="Delete"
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
