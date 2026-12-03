import { Link, NavLink } from 'react-router-dom'
import { Activity, Gauge, LayoutDashboard, Settings, Siren, type LucideIcon } from 'lucide-react'
import packageInfo from '../../package.json'
import logo from '../assets/logo.png'
import { useIncidents } from '../hooks/useIncidents'

const OPEN_INCIDENTS_PERIOD = { kind: 'range', range: '1h' } as const

interface NavItem {
  label: string
  icon: LucideIcon
  to?: string
  badge?: 'offline' | 'degraded'
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '/' },
  { label: 'Monitores', icon: Activity, to: '/monitors' },
  { label: 'Incidentes', icon: Siren, to: '/incidents', badge: 'offline' },
  { label: 'Instabilidade', icon: Gauge, to: '/instability', badge: 'degraded' },
  { label: 'Configurações', icon: Settings },
]

export default function Sidebar() {
  const { list } = useIncidents(OPEN_INCIDENTS_PERIOD, 'open')
  const openCount = (status: 'offline' | 'degraded') => list?.incidents.filter((i) => i.status === status).length ?? 0
  return (
    <aside className="sidebar">
      <Link to="/" className="brand" title="Ir para o Dashboard">
        <img src={logo} alt="" className="brand-mark" width={30} height={30} />
        <span>TrackerBit</span>
      </Link>

      <nav className="nav">
        {NAV_ITEMS.map(({ label, icon: Icon, to, badge }) =>
          to ? (
            <NavLink key={label} to={to} end={to === '/'} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Icon size={16} />
              <span>{label}</span>
              {badge && openCount(badge) > 0 && (
                <span
                  className={`nav-badge${badge === 'degraded' ? ' degraded' : ''}`}
                  title={badge === 'offline' ? `${openCount(badge)} fora do ar agora` : `${openCount(badge)} instável agora`}
                >
                  {openCount(badge)}
                </span>
              )}
            </NavLink>
          ) : (
            <span key={label} className="nav-item disabled" aria-disabled="true" title="Disponível em breve">
              <Icon size={16} />
              <span>{label}</span>
              <small className="soon">Em breve</small>
            </span>
          ),
        )}
      </nav>

      <span className="version">v{packageInfo.version}</span>
    </aside>
  )
}
