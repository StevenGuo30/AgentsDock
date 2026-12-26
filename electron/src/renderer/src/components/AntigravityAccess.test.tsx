import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AntigravityAccess } from './AntigravityAccess'
import { newChatPermissions } from '../store/app-store'
import { selectableChatBackendChoices } from '@shared/runtime-catalog'
import type { Health, RuntimeCatalog } from '@shared/types'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('requires a matching server and keeps Antigravity independent of Gemini API credentials', () => {
  const catalog = { backends: { antigravity: { native_credentials_present: true } } } as unknown as RuntimeCatalog
  expect(selectableChatBackendChoices(null, catalog)).not.toContain('antigravity')
  const health = { capabilities: { antigravity_backend: { available: true } } } as Health
  expect(selectableChatBackendChoices(health, catalog)).toContain('antigravity')
})

it('only enables full access after confirmation and never inherits it in another chat', () => {
  const onChange = vi.fn()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  render(<AntigravityAccess modes={['default', 'plan']} onChange={onChange} />)
  const select = screen.getByRole('combobox')
  expect(screen.getByRole('option', { name: 'Auto' })).toBeDisabled()
  fireEvent.change(select, { target: { value: 'full_access' } })
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.change(select, { target: { value: 'full_access' } })
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(onChange).toHaveBeenCalledWith('full_access')
  expect(newChatPermissions({ antigravity_permission_mode: 'full_access' }, 'antigravity'))
    .toEqual({ antigravity_permission_mode: 'default' })
})
