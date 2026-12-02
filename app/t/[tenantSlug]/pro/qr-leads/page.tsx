import QRLeadsInbox from '@/components/forms/QRLeadsInbox'
import { can } from '@/lib/authz'
import { requireTenantSession } from '@/lib/tenant-server'

export default async function ProQRLeadsPage() {
  const { permissions } = await requireTenantSession()
  return <QRLeadsInbox canAssign={can(permissions, 'leads.assign')} />
}
