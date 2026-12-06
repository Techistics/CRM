import { describe, expect, it } from 'vitest'

import { canMovePipelineBackward } from './authz'

describe('canMovePipelineBackward', () => {
  it('allows admins but never PRO members to move leads backward', () => {
    expect(canMovePipelineBackward('ADMIN')).toBe(true)
    expect(canMovePipelineBackward('PRO')).toBe(false)
  })
})
