import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { CodeEditor, EditorLocation } from '../shared/code-links'
import type { WorkspaceSearchPage } from '../shared/types'
import { t } from '../shared/i18n'

function outside(root: string, path: string): boolean {
  const part = relative(root, path)
  return part === '..' || part.startsWith('..' + sep) || isAbsolute(part)
}

/** Only file deep links to installed editors. Never execute a renderer-supplied command or URL. */
export async function editorURL(
  editor: Exclude<CodeEditor, 'agentsdock'>, location: EditorLocation, root: string,
  search: (query: string) => Promise<WorkspaceSearchPage>
): Promise<string> {
  const { path, line, column } = location
  if ((editor !== 'cursor' && editor !== 'vscode') || !isAbsolute(root)
    || typeof path !== 'string' || !path || path.length > 4096 || /[\x00-\x1f:]/.test(path)
    || path.split('/').includes('..') || (column !== undefined && line === undefined)
    || [line, column].some(n => n !== undefined && (!Number.isSafeInteger(n) || n < 1 || n > 2147483647))) {
    throw new Error(t('editor.thatFileReferenceIsNotASafeWorkspacePath'))
  }
  let target = resolve(root, path)
  if (outside(root, target)) throw new Error(t('editor.thatFileReferenceIsOutsideThisChatSWorkingDirectory'))
  if (!isAbsolute(path) && !await stat(target).catch(() => null)) {
    const page = await search(path)
    const matches = page.entries.filter(entry => entry.kind === 'file' && entry.path.endsWith('/' + path))
    if (matches.length > 1 || page.truncated) throw new Error(t('editor.ambiguousReference', { reference: path }))
    if (matches.length === 1) target = resolve(root, matches[0].path)
  }
  const file = await realpath(target).catch(() => null)
  if (!file || !(await stat(file)).isFile()) throw new Error(t('editor.referenceNotFound', { reference: path }))
  if (outside(await realpath(root), file) || file.includes(':')) throw new Error(t('editor.thatFileReferenceIsOutsideThisChatSWorkingDirectory'))
  const suffix = line ? ':' + line + (column ? ':' + column : '') : ''
  return editor + '://file' + file.split('/').map(encodeURIComponent).join('/') + suffix
}
