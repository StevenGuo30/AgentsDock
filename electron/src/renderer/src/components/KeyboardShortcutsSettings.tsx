import { useState } from 'react'
import { bindEditor, bindingKey, defaultBindings, readBindings, type CodeEditor } from '@shared/code-links'
import { t } from '@shared/i18n'
import {
  APP_SHORTCUT_GROUPS,
  shortcutDisplay,
  shortcutIsAvailable,
  shortcutKeycaps,
  shortcutTranslationKey,
  type ShortcutPlatform
} from '@shared/shortcuts'
import { useLocale } from '../lib/i18n'
import { currentShortcutPlatform } from './ShortcutTooltip'

export function KeyboardShortcutsSettings({
  platform = currentShortcutPlatform()
}: {
  platform?: ShortcutPlatform
}) {
  const [bindings, setBindings] = useState(readBindings)
  const save = (next: typeof bindings) => {
    localStorage.setItem(bindingKey, JSON.stringify(next))
    setBindings(next)
  }
  const modifiers = ['Ctrl', 'Shift', platform === 'mac' ? 'Option' : 'Alt', platform === 'mac' ? '⌘' : 'Meta']
  useLocale()

  return <section className="app-settings-section" aria-labelledby="app-settings-shortcuts-title">
    <header><h2 id="app-settings-shortcuts-title">{t('settings.keyboardShortcuts')}</h2></header>
    <div className="app-settings-shortcut-groups">
      <section className="app-settings-shortcut-group">
        <h3>{t('codeLinks.title')}</h3>
        <div className="app-settings-list">
          {(['agentsdock', 'vscode', 'cursor'] as CodeEditor[]).map((id, i) => <div key={id} className="app-settings-row">
            <label className="app-settings-row-title" htmlFor={'binding-' + id}>{['AgentsDock', 'VS Code', 'Cursor'][i]}</label>
            <select className="app-settings-select" id={'binding-' + id} value={bindings[id]} onChange={event => save(bindEditor(bindings, id, Number(event.target.value)))}>
              {Array.from({ length: 16 }, (_, mask) => <option key={mask} value={mask}>
                {[...modifiers.filter((_, bit) => mask & (1 << bit)), t('codeLinks.click')].join(' + ')}
              </option>)}
            </select>
          </div>)}
        </div>
        <button className="quiet-button" type="button" onClick={() => save(defaultBindings)}>{t('codeLinks.reset')}</button>
      </section>
      {APP_SHORTCUT_GROUPS.map(group => <section
        key={group.id}
        className="app-settings-shortcut-group"
        aria-labelledby={`app-settings-shortcuts-${group.id}`}
      >
        <h3 id={`app-settings-shortcuts-${group.id}`}>{t(`shortcuts.group.${group.id}`)}</h3>
        <ul className="app-settings-list">
          {group.shortcuts.map(shortcut => <li key={shortcut} className="app-settings-row app-settings-shortcut-row">
            <span className="app-settings-row-title">{t(shortcutTranslationKey(shortcut))}</span>
            {shortcutIsAvailable(shortcut, platform)
              ? <span className="app-settings-shortcut-keys">
                  <span className="sr-only">{shortcutDisplay(shortcut, platform)}</span>
                  {shortcutKeycaps(shortcut, platform).map((key, index) => <kbd key={`${key}-${index}`} className="app-settings-shortcut-key" aria-hidden="true">{key}</kbd>)}
                </span>
              : <span className="app-settings-value app-settings-shortcut-unavailable">{t('shortcuts.macOnly')}</span>}
          </li>)}
        </ul>
      </section>)}
    </div>
  </section>
}
