/**
 * Central route definitions for the admin app shell.
 * UI labels and icons live in `components/admin/nav-config.tsx`.
 */
export const ADMIN_ROUTES = {
  overview: '/admin/overview',
  team: '/admin/team',
  forms: '/admin/forms',
  qrLeads: '/admin/qr-leads',
  leads: '/admin/leads',
  metaLeads: '/admin/meta-leads',
  kanban: '/admin/kanban',
  templates: '/admin/templates',
  requests: '/admin/requests',
  import: '/admin/import',
  settings: '/admin/settings/general',
  pipeline: '/admin/settings/pipeline',
  analytics: '/admin/analytics',
  myLeads: '/admin/my-leads',
  permissions: '/admin/permissions', 
  diary: '/admin/diary',
  finance: '/admin/finance',
} as const
