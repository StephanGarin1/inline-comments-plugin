export type Comment = {
  id: string
  rowId: string
  quote: string
  text: string
  isSent: boolean
}

export type Target = { rowId: string; quote: string }

declare module 'claude-code' {
  interface PluginState {
    'inline-comments': {
      comments: Shaped<Comment[]>
      target: Target | null
      lastReply: string | null
    }
  }
}
