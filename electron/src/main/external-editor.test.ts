import { describe, expect, it } from 'vitest'
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { editorURL } from './external-editor'
import { bindEditor, defaultBindings, editorForClick } from '../shared/code-links'

describe('chat code links', () => {
  it('matches exact modifiers and swaps conflicting bindings', () => {
    const event = { ctrlKey: true, shiftKey: false, altKey: false, metaKey: false }
    expect(editorForClick(event, defaultBindings)).toBe('vscode')
    expect(editorForClick({ ...event, shiftKey: true }, defaultBindings)).toBe('cursor')
    expect(editorForClick({ ...event, altKey: true }, defaultBindings)).toBe('agentsdock')
    const next = bindEditor(defaultBindings, 'cursor', 0)
    expect(next).toEqual({ agentsdock: 3, vscode: 1, cursor: 0 })
  })
  it('encodes paths, preserves coordinates and rejects escapes and unknown schemes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'editor-test-'))
    try {
      const path = 'a #中?.ts'
      await writeFile(join(root, path), '')
      const search = async (): Promise<never> => { throw new Error('unexpected search') }
      const ref = { path, line: 42, column: 6 }
      for (const editor of ['cursor', 'vscode'] as const) {
        const url = await editorURL(editor, ref, root, search)
        expect(url.startsWith(editor + '://file/')).toBe(true)
        expect(url.endsWith('/a%20%23%E4%B8%AD%3F.ts:42:6')).toBe(true)
      }
      await symlink(__filename, join(root, 'link.ts'))
      for (const invalid of ['../escape.ts', 'link.ts', '/outside.ts']) {
        await expect(editorURL('cursor', { path: invalid }, root, search)).rejects.toThrow()
      }
      await expect(editorURL('other' as 'cursor', ref, root, search)).rejects.toThrow()
      await expect(editorURL('cursor', { path, line: -1 }, root, search)).rejects.toThrow()
    } finally { await rm(root, { recursive: true, force: true }) }
  })
})
