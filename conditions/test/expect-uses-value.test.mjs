// Tests for conditions/3/eslint-rules/expect-uses-value.js
// Run: node --test conditions/test/*.test.mjs   (uses ESLint and typescript-eslint from scaffold/node_modules)
import { createRequire } from 'node:module'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import rule from '../3/eslint-rules/expect-uses-value.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(path.join(here, '..', '..', 'scaffold', 'package.json'))
const { RuleTester } = require('eslint')
const tseslint = require('typescript-eslint')

RuleTester.describe = describe
RuleTester.it = it
RuleTester.afterAll = after

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
})

const error = { messageId: 'constantExpect' }

ruleTester.run('expect-uses-value', rule, {
  valid: [
    'expect(result).toBe(1)',
    'expect(sum(1, 2)).toBe(3)',
    'expect(screen.getByRole("button")).toBeVisible()',
    'expect(obj.value).toEqual({ a: 1 })',
    'expect(items[0]).toBe("a")',
    'expect([a, 1]).toEqual([2, 1])',
    'expect({ key: value }).toEqual({ key: 1 })',
    'expect({ [key]: 1 }).toEqual({ a: 1 })',
    'expect(`id-${id}`).toBe("id-1")',
    'expect(new Date()).toBeTruthy()',
    'expect(await load()).toBe(1)',
    'expect(() => render()).not.toThrow()',
    'expect(<App />).toBeTruthy()',
    'expect(this).toBeDefined()',
    'expect(value as number).toBe(1)',
    'expect(value!).toBe(1)',
    'expect(-count).toBe(-1)',
    'expect(typeof x).toBe("string")',
    'expect.soft(result).toBe(1)',
    'expect.poll(() => count).toBe(1)',
    // Not an assertion call.
    'expect.assertions(1)',
    'expect.any(String)',
    'expect.objectContaining({ a: 1 })',
    'notExpect(1).toBe(1)',
  ],
  invalid: [
    { code: 'expect(1).toBe(1)', errors: [error] },
    { code: 'expect(true).toBe(true)', errors: [error] },
    { code: 'expect("a").toEqual("a")', errors: [error] },
    { code: 'expect(null).toBeNull()', errors: [error] },
    { code: 'expect(undefined).toBeUndefined()', errors: [error] },
    { code: 'expect(NaN).toBeNaN()', errors: [error] },
    { code: 'expect([1, 2]).toHaveLength(2)', errors: [error] },
    { code: 'expect({ a: 1, b: [true] }).toEqual({ a: 1, b: [true] })', errors: [error] },
    { code: 'expect(1 + 2).toBe(3)', errors: [error] },
    { code: 'expect(-1).toBeLessThan(0)', errors: [error] },
    { code: 'expect(`text`).toBe("text")', errors: [error] },
    { code: 'expect(1 as number).toBe(1)', errors: [error] },
    { code: 'expect(() => 1).not.toThrow()', errors: [error] },
    { code: 'expect.soft(1).toBe(1)', errors: [error] },
    { code: 'expect().toBeUndefined()', errors: [error] },
    { code: 'it("x", () => { expect(1).toBe(1); expect(value).toBe(1) })', errors: [error] },
  ],
})
