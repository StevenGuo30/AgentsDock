export type CodeEditor = 'agentsdock' | 'vscode' | 'cursor'
export interface EditorLocation { path: string; line?: number; column?: number }
export type CodeLinkBindings = Record<CodeEditor, number>

export const defaultBindings: CodeLinkBindings = { agentsdock: 0, vscode: 1, cursor: 3 }
export const bindingKey = 'agentsdock.codeLinkBindings.v1'

export function readBindings(): CodeLinkBindings {
  try {
    const { agentsdock, vscode, cursor } = JSON.parse(localStorage.getItem(bindingKey) ?? '{}')
    const masks = [agentsdock, vscode, cursor]
    if (masks.every(m => Number.isInteger(m) && m >= 0 && m < 16) && new Set(masks).size === 3) {
      return { agentsdock, vscode, cursor }
    }
  } catch { /* Storage may be unavailable in an embedded view. */ }
  return defaultBindings
}

export function bindEditor(previous: CodeLinkBindings, editor: CodeEditor, mask: number): CodeLinkBindings {
  const next = { ...previous }
  const conflict = (Object.keys(next) as CodeEditor[]).find(key => next[key] === mask)
  if (conflict) next[conflict] = previous[editor]
  next[editor] = mask
  return next
}

export function editorForClick(event: Pick<MouseEvent, 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>, bindings: CodeLinkBindings): CodeEditor {
  const mask = +event.ctrlKey + 2 * +event.shiftKey + 4 * +event.altKey + 8 * +event.metaKey
  return bindings.vscode === mask ? 'vscode' : bindings.cursor === mask ? 'cursor' : 'agentsdock'
}
