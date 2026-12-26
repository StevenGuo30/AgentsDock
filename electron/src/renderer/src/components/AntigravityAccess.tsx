import { useEffect } from 'react'
import { Shield } from 'lucide-react'
import { t } from '@shared/i18n'
import type { AntigravityMode } from '@shared/types'
import { useAppStore } from '../store/app-store'

const labels = {
  default: 'antigravity.default', 'accept-edits': 'antigravity.edits',
  auto: 'antigravity.auto', plan: 'antigravity.plan', full_access: 'antigravity.full'
} as const

export function useAntigravityCatalog(enabled: boolean) {
  const generation = useAppStore(state => state.profileGeneration)
  useEffect(() => {
    if (enabled && !window.agentsDock.sharedChat) {
      // The main process publishes only results from the current server scope.
      void window.agentsDock.runtime.catalog(false).catch(() => undefined)
    }
  }, [enabled, generation])
}

export function AntigravityAccess({ value, modes, onChange }: {
  value?: AntigravityMode | null
  modes?: AntigravityMode[]
  onChange: (mode: AntigravityMode) => void
}) {
  const catalog = useAppStore(state => state.runtimeCatalog?.backends.antigravity)
  const options = modes ?? catalog?.antigravity_modes ?? Object.keys(labels)
  return <label className="codex-permission-chip antigravity-access">
    <Shield size={14} aria-hidden="true" />
    <span>{t('antigravity.access')}</span>
    <select aria-label={t('antigravity.access')} value={value ?? 'default'}
      onChange={event => {
        const mode = event.target.value as AntigravityMode
        if (mode !== 'full_access' || window.confirm(t('antigravity.confirm'))) onChange(mode)
      }}>
      {(Object.keys(labels) as AntigravityMode[]).map(id =>
        <option key={id} disabled={id !== 'full_access' && !options.includes(id)} value={id}>{t(labels[id])}</option>)}
    </select>
  </label>
}
