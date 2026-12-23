import { expect, test } from 'vitest'
import { MasterCSSError } from '@master/css-schema'
import { normalizeBindingError } from '../src/normalize-error'

test('keeps the message of errors that Wasm throws as strings', () => {
  const cause = 'missing field `files` at line 1 column 2'
  expect(normalizeBindingError(cause, 'tooling')).toMatchObject({ code: 'INTERNAL', domain: 'tooling', message: cause, cause })
  expect(normalizeBindingError('{"code":"LEXER_ERROR","message":"structured"}')).toMatchObject({ code: 'LEXER_ERROR', message: 'structured' })
  for (const empty of ['', undefined, null, 1]) {
    expect(normalizeBindingError(empty).message).toBe('Master CSS binding operation failed.')
  }
  expect(normalizeBindingError(new MasterCSSError({ code: 'A', domain: 'binding', message: 'b' })).code).toBe('A')
})
