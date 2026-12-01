import { it, expect } from 'vitest'
import { sql } from 'drizzle-orm'

if (!process.env.DATABASE_URL?.includes('ep-icy-block-amxzga79')) {
  throw new Error('Tests must run against the Test branch only')
}

it('connects to the Test branch', async () => {
  const { db } = await import('@/db')
  const res = await db.execute(sql`select 1 as ok`)
  expect(res).toBeTruthy()
})