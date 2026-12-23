import type { JSONSchema4 } from '@typescript-eslint/utils/json-schema'

export const noInvalidClassesOptionsSchema: JSONSchema4 = {
  type: 'object',
  properties: {
    disallowUnknownClass: { type: 'boolean' }
  },
  additionalProperties: false
}
