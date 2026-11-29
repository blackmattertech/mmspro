import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import ErrorAlertModal from './ErrorAlertModal'
import { playErrorSound } from '../../lib/playErrorSound'
import { collectPageErrors, presentErrorText, shouldReportError } from '../../lib/appErrorDialog'

export default function AppErrorDialog({ children }) {
  const [alert, setAlert] = useState(null)

  const show = useCallback((text) => {
    if (!shouldReportError(text)) return
    setAlert(presentErrorText(text))
    playErrorSound()
  }, [])

  useEffect(() => {
    let frame = 0
    const scan = () => {
      frame = 0
      const found = collectPageErrors(document)
      if (!found.length) return
      found.forEach(({ node, text }) => {
        node.dataset.appErrorText = text
      })
      show(found.map((item) => item.text).join('\n'))
    }
    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(scan)
    }
    schedule()
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    return () => {
      observer.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [show])

  useEffect(() => {
    if (!alert) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setAlert(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [alert])

  return (
    <>
      {children}
      {alert
        ? createPortal(
          <ErrorAlertModal
            open
            title={alert.title}
            message={alert.message}
            details={alert.details}
            onClose={() => setAlert(null)}
          />,
          document.body,
        )
        : null}
    </>
  )
}
