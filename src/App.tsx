import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import Splash from './components/Splash'
import Dashboard from './pages/Dashboard'
import IncidentsPage from './pages/Incidents'
import Monitors from './pages/Monitors'

export default function App() {
  return (
    <div className="layout">
      <Splash />
      <Sidebar />
      <main className="content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/monitors" element={<Monitors />} />
          <Route path="/monitors/:id" element={<LegacyHistoryRedirect />} />
          <Route path="/incidents" element={<IncidentsPage key="offline" kind="offline" />} />
          <Route path="/instability" element={<IncidentsPage key="degraded" kind="degraded" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

function LegacyHistoryRedirect() {
  const { id = '' } = useParams()
  return <Navigate to={`/monitors?historico=${encodeURIComponent(id)}`} replace />
}
