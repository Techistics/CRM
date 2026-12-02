/**
 * Central route definitions for the pro app shell.
 * UI labels and icons live in `components/pro/nav-config.tsx`.
 */
export const PRO_ROUTES = {
  overview: '/pro/overview',
  leads: '/pro/leads',
  qrLeads: '/pro/qr-leads',
  kanban: '/pro/kanban',
  reassignedLeads: '/pro/reassigned-leads',
  settings: '/pro/settings',
  analytics: '/pro/analytics',
  import: '/pro/import',
  templates: '/pro/templates',
  team: '/pro/team',
  permissions: '/pro/permissions',
  diary: '/pro/diary',
  finance: '/pro/finance',
} as const
