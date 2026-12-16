import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Button } from '@/components/ui/button'

test('a Button submits its form by default', () => {
  expect(renderToStaticMarkup(createElement(Button, null, 'Go'))).toContain('type="submit"')
})

test('an explicit type="button" is respected', () => {
  expect(renderToStaticMarkup(createElement(Button, { type: 'button' }, 'Copy'))).toContain('type="button"')
})
