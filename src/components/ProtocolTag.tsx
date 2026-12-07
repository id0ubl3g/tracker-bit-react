import { Lock, LockOpen } from 'lucide-react'
import type { Monitor } from '../types'

export function usesHTTPS(monitor: Pick<Monitor, 'type' | 'url' | 'has_ssl'>): boolean | null {
  if (monitor.type === 'dns' || monitor.type === 'ping' || monitor.type === 'port') return null
  if (monitor.has_ssl !== undefined) return monitor.has_ssl
  if (monitor.url.startsWith('https://')) return true
  if (monitor.url.startsWith('http://')) return false
  return null
}

export default function ProtocolTag({ monitor }: { monitor: Pick<Monitor, 'type' | 'url' | 'has_ssl'> }) {
  const https = usesHTTPS(monitor)
  if (https === null) return null
  if (!https && monitor.url.startsWith('https://')) {
    return (
      <span className="tag proto warn" title="O site responde por HTTPS, mas o certificado é inválido ou de outro domínio: os navegadores mostram um aviso de segurança">
        <LockOpen size={10} /> HTTPS · Certificado inválido
      </span>
    )
  }
  return https ? (
    <span className="tag proto" title="O site respondeu por HTTPS">
      <Lock size={10} /> HTTPS
    </span>
  ) : (
    <span className="tag proto warn" title="O site respondeu apenas por HTTP, sem SSL">
      <LockOpen size={10} /> HTTP · Sem SSL
    </span>
  )
}
