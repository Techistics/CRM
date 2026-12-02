import { and, asc, eq, isNull } from 'drizzle-orm'

import { db } from '@/db'
import { forms, offices, tenantMembers, users } from '@/db/schema'
import { requireTenantAdminSession } from '@/lib/tenant-server'
import { FORM_OFFICE_AUTOASSIGN_ENABLED } from '@/lib/forms/config'

import FormsManagementClient from './FormsManagementClient'

export default async function FormsPage() {
  const { tenant } = await requireTenantAdminSession()

  const [formRows, officeRows, members] = await Promise.all([
    db
      .select({
        id: forms.id,
        name: forms.name,
        slug: forms.slug,
        isActive: forms.isActive,
        assignmentMode: forms.assignmentMode,
        fields: forms.fields,
      })
      .from(forms)
      .where(eq(forms.tenantId, tenant.id))
      .orderBy(asc(forms.createdAt)),
    db
      .select({
        id: offices.id,
        name: offices.name,
        assignedTo: offices.assignedTo,
        assignedName: users.name,
        isActive: offices.isActive,
        sortOrder: offices.sortOrder,
      })
      .from(offices)
      .leftJoin(users, eq(offices.assignedTo, users.id))
      .where(eq(offices.tenantId, tenant.id))
      .orderBy(asc(offices.sortOrder), asc(offices.name)),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: tenantMembers.role,
      })
      .from(tenantMembers)
      .innerJoin(users, eq(tenantMembers.userId, users.id))
      .where(and(
        eq(tenantMembers.tenantId, tenant.id),
        isNull(tenantMembers.deletedAt),
      )),
  ])

  return (
    <FormsManagementClient
      initialForms={formRows}
      initialOffices={officeRows}
      members={members}
      officeAutoAssignEnabled={FORM_OFFICE_AUTOASSIGN_ENABLED}
    />
  )
}
