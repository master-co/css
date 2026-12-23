import { ESLint, type Linter } from 'eslint'
import { expect, test } from 'vitest'
import plugin from '../src'

const baseConfig: Linter.Config = {
  files: ['**/*.jsx'],
  plugins: {
    '@master/css': plugin
  },
  languageOptions: {
    parserOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      ecmaFeatures: {
        jsx: true
      }
    }
  }
}

function createESLint(rules: Linter.RulesRecord) {
  return new ESLint({
    overrideConfigFile: true,
    overrideConfig: [{
      ...baseConfig,
      rules
    }]
  })
}

test('names a setting that is not a list of matchers', async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [{
      ...baseConfig,
      settings: { '@master/css': { classFunctions: 'tw' } },
      rules: { '@master/css/sort-classes': 'error' }
    }]
  })
  await expect(eslint.lintText('<div className="block" />', { filePath: 'index.jsx' }))
    .rejects.toThrow('settings["@master/css"].classFunctions must be an array of strings.')
})

test('links each rule to the documentation host', () => {
  for (const [name, rule] of Object.entries(plugin.rules)) {
    expect(rule.meta.docs?.url).toBe(`https://css.master.co/guide/code-linting#${name}`)
  }
})

test('accepts no-invalid-classes rule options explicitly', async () => {
  const [result] = await createESLint({
    '@master/css/no-invalid-classes': ['error', { disallowUnknownClass: true }]
  }).lintText(`<div className="unknown-class" />`, { filePath: 'index.jsx' })

  expect(result.messages).toHaveLength(1)
  expect(result.messages[0].ruleId).toBe('@master/css/no-invalid-classes')
})

test('rejects unknown no-invalid-classes rule options', async () => {
  await expect(createESLint({
    '@master/css/no-invalid-classes': ['error', { classAttributes: ['className'] }]
  }).lintText("<div className=\"(display:block)\" />", { filePath: 'index.jsx' }))
    .rejects.toThrow()
})

test('rejects rule options for rules configured through settings only', async () => {
  await expect(createESLint({
    '@master/css/sort-classes': ['error', { classAttributes: ['className'] }]
  }).lintText("<div className=\"(display:block)\" />", { filePath: 'index.jsx' }))
    .rejects.toThrow()

  await expect(createESLint({
    '@master/css/no-conflicting-classes': ['error', { classFunctions: ['ctl'] }]
  }).lintText("<div className=\"(display:block)\" />", { filePath: 'index.jsx' }))
    .rejects.toThrow()
})

test('recommends the source config', () => {
  expect(plugin.configs.recommended).toEqual([plugin.configs.source])
})
