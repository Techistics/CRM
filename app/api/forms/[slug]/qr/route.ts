import { and, eq, isNull } from 'drizzle-orm'

import { db } from '@/db'
import { forms, tenants } from '@/db/schema'
import { generateFormQr } from '@/lib/forms/qr'
import { getSession } from '@/lib/auth'
import { resolveTenantAccess } from '@/lib/tenant-access'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const session = await getSession()
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const tenantId = session.tenantId ?? session.superAdminActiveTenantId
  if (!tenantId) return Response.json({ error: 'Workspace context not found' }, { status: 403 })

  const [tenant] = await db
    .select()
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), isNull(tenants.deletedAt)))
    .limit(1)
  if (!tenant || tenant.status !== 'active') {
    return Response.json({ error: 'Workspace not found' }, { status: 404 })
  }

  const actor = await resolveTenantAccess(session.userId, tenant)
  if (!actor || actor.role !== 'ADMIN') {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { slug } = await params
  const [form] = await db
    .select({ id: forms.id, slug: forms.slug })
    .from(forms)
    .where(
      and(
        eq(forms.slug, slug),
        eq(forms.tenantId, tenant.id),
      ),
    )
    .limit(1)

  if (!form) return Response.json({ error: 'Form not found' }, { status: 404 })

  const format = new URL(request.url).searchParams.get('format') ?? 'svg'
  if (format !== 'svg' && format !== 'png') {
    return Response.json({ error: 'Format must be svg or png' }, { status: 400 })
  }
  const preview = new URL(request.url).searchParams.get('preview')
  if (preview !== null && preview !== '1') {
    return Response.json({ error: 'Preview must be 1' }, { status: 400 })
  }

  const qr = await generateFormQr(form.slug)
  const safeSlug = form.slug.replace(/[^a-zA-Z0-9_-]/g, '_')
  const headers = new Headers({
    'Content-Disposition': `${preview === '1' ? 'inline' : 'attachment'}; filename="${safeSlug}.${format}"`,
    'Cache-Control': 'private, no-store',
  })

  if (format === 'svg') {
    headers.set('Content-Type', 'image/svg+xml; charset=utf-8')
    return new Response(qr.svg, { headers })
  }

  const base64 = qr.pngDataUrl.replace(/^data:image\/png;base64,/, '')
  headers.set('Content-Type', 'image/png')
  return new Response(Buffer.from(base64, 'base64'), { headers })
}
