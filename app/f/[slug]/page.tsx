import { and, asc, eq } from 'drizzle-orm'
import { Cormorant_Garamond, Inter } from 'next/font/google'
import { notFound } from 'next/navigation'

import { db } from '@/db'
import { forms, offices, tenants } from '@/db/schema'
import { PublicForm } from '@/components/forms/PublicForm'
import { getFormFields } from '@/lib/forms/field-definition'

const formDisplayFont = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-form-display',
  display: 'swap',
})

const formSansFont = Inter({
  subsets: ['latin'],
  variable: '--font-form-sans',
  display: 'swap',
})

export default async function PublicFormPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const [form] = await db
    .select({
      tenantId: forms.tenantId,
      tenantName: tenants.name,
      fields: forms.fields,
    })
    .from(forms)
    .innerJoin(tenants, eq(forms.tenantId, tenants.id))
    .where(and(eq(forms.slug, slug), eq(forms.isActive, true)))
    .limit(1)

  if (!form) notFound()

  const activeOffices = await db
    .select({ id: offices.id, name: offices.name })
    .from(offices)
    .where(and(eq(offices.tenantId, form.tenantId), eq(offices.isActive, true)))
    .orderBy(asc(offices.sortOrder), asc(offices.name))

  return (
    <div className={`${formDisplayFont.variable} ${formSansFont.variable}`}>
      <PublicForm
        tenantName={form.tenantName}
        offices={activeOffices}
        fields={getFormFields(form.fields)}
        slug={slug}
        sansFontClassName={formSansFont.className}
      />
    </div>
  )
}
