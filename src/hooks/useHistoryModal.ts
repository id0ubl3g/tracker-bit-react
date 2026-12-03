import { useCallback } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

const PARAM = 'historico'

export function useHistoryModal() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const openedInApp = (location.state as { historyModal?: boolean } | null)?.historyModal === true

  const open = useCallback(
    (id: string) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.set(PARAM, id)
          return next
        },
        { state: { historyModal: true } },
      ),
    [setParams],
  )

  const close = useCallback(() => {
    if (openedInApp) {
      navigate(-1)
      return
    }
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete(PARAM)
        return next
      },
      { replace: true },
    )
  }, [openedInApp, navigate, setParams])

  return { historyId: params.get(PARAM), open, close }
}
