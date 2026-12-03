import { Cloud } from 'lucide-react'
import type { Monitor } from '../types'

type ProviderFields = Pick<Monitor, 'detected_provider' | 'dns_provider'>

// Where the site is, as the checks found it, and who answers the DNS of its
// domain: both always, even when they are the same.
export function providerInfo(monitor: ProviderFields): { name: string; dns: string } | null {
  const name = monitor.detected_provider?.trim() ?? ''
  const dns = monitor.dns_provider?.trim() ?? ''
  return name || dns ? { name, dns } : null
}

export default function ProviderTag({ monitor }: { monitor: ProviderFields }) {
  const info = providerInfo(monitor)
  if (!info) return null
  const lines: string[] = []
  if (info.name) lines.push(`Respondido por ${info.name}, identificado pela resposta do site`)
  if (monitor.dns_provider) {
    lines.push(`O DNS do domínio é respondido por ${monitor.dns_provider}: se ele cair, o site sai do ar mesmo com a hospedagem funcionando.`)
  }
  return (
    <span className="provider-tag" title={lines.join('\n')}>
      <Cloud size={11} />
      {info.name}
      {info.dns && <span className="provider-dns">{info.name ? '· ' : ''}DNS {info.dns}</span>}
    </span>
  )
}
