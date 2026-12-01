import QRCode from 'qrcode'

import { getRootOrigin } from '@/lib/public-url'

export async function generateFormQr(slug: string): Promise<{
  publicUrl: string
  svg: string
  pngDataUrl: string
}> {
  const publicUrl = `${getRootOrigin()}/f/${encodeURIComponent(slug)}`
  const [svg, pngDataUrl] = await Promise.all([
    QRCode.toString(publicUrl, { type: 'svg', errorCorrectionLevel: 'H' }),
    QRCode.toDataURL(publicUrl, { errorCorrectionLevel: 'H' }),
  ])
  return { publicUrl, svg, pngDataUrl }
}
