type Option = { id: string; name: string; is_active: boolean }

/** Active options, plus whatever the vacancy already points at so that saving doesn't clear it. */
export function keepCurrent(options: Option[], current: string | null): { id: string; name: string }[] {
  const shown = options
    .filter((o) => o.is_active || o.id === current)
    .map((o) => ({ id: o.id, name: o.is_active ? o.name : `${o.name} (inactive)` }))
  if (current && !shown.some((o) => o.id === current)) shown.push({ id: current, name: 'Current selection (no longer available)' })
  return shown
}
