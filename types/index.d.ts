export type Comment = {
  id: string
  rowId: string
  quote: string
  text: string
  isSent: boolean
}

export type Target = { rowId: string; quote: string }

export type Highlight = 'code' | 'bold-italic'

export type Placement = 'band' | 'inline' | 'both'

export type Language = 'en' | 'fr'

// What the person picked in the settings pane; a field left out falls back to
// the plugin's userConfig value.
export type Settings = { highlight?: Highlight; placement?: Placement; language?: Language }

declare module 'claude-code' {
  interface PluginState {
    'inline-comments': {
      comments: Shaped<Comment[]>
      target: Target | null
      lastReply: string | null
      settings: Settings | null
      // The id of the pending comment whose text is being edited.
      editing: string | null
    }
  }
}
