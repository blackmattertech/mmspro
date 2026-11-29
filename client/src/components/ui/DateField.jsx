import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatDisplayDate } from '../../lib/displayDate'
import { formatLocalDateTimeValue, isBeforeMinDate } from '../../lib/dateConstraints'
import './DateField.css'

const TimeField = lazy(() => import('./TimeField'))

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const MONTH_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const POPOVER_WIDTH = 264
const POPOVER_GAP = 6

const pad = (n) => String(n).padStart(2, '0')

function formatClock(time) {
  if (!time) return ''
  const [hourPart, minutePart] = String(time).split(':')
  const hour24 = Number(hourPart)
  const minute = Number(minutePart)
  if (Number.isNaN(hour24) || Number.isNaN(minute)) return ''
  const period = hour24 >= 12 ? 'PM' : 'AM'
  let hour12 = hour24 % 12
  if (hour12 === 0) hour12 = 12
  return `${pad(hour12)}:${pad(minute)} ${period}`
}

function parseValue(value) {
  if (!value) return null
  const text = String(value).trim()
  // Stored timestamps are UTC. Show the viewer's local date and time.
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(text)) {
    const date = new Date(text)
    if (Number.isNaN(date.getTime())) return null
    return {
      y: date.getFullYear(),
      m: date.getMonth(),
      d: date.getDate(),
      time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    }
  }
  const [datePart, timePart] = text.split('T')
  const [y, m, d] = datePart.split('-').map(Number)
  if (!y || !m || !d) return null
  return { y, m: m - 1, d, time: timePart ? timePart.slice(0, 5) : '' }
}

const toDateValue = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`

function toLocalDate(y, m, d, time = '00:00') {
  const [hh, mm] = String(time || '00:00').split(':').map(Number)
  return new Date(y, m, d, Number.isNaN(hh) ? 0 : hh, Number.isNaN(mm) ? 0 : mm, 0, 0)
}

function isDayAfterToday(cell, now) {
  const day = new Date(cell.y, cell.m, cell.d)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return day.getTime() > today.getTime()
}

function isSameCalendarDay(a, b) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate()
}

function buildCalendarCells(viewYear, viewMonth) {
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay()
  const cells = []
  const start = new Date(viewYear, viewMonth, 1 - firstWeekday)
  for (let i = 0; i < 42; i += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    cells.push({
      y: date.getFullYear(),
      m: date.getMonth(),
      d: date.getDate(),
      inMonth: date.getMonth() === viewMonth,
    })
  }
  return cells
}

/**
 * Custom date (and optional time) picker with brand-red styling.
 * Stored value is `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`. The field shows `DD-MMM-YYYY`.
 * Popover is portaled to document.body so overflow:hidden parents cannot clip it.
 */
export default function DateField({
  id,
  value,
  onChange,
  disabled = false,
  withTime = false,
  /** When true, days after today cannot be selected; times on today clamp to now. */
  disableFuture = false,
  /** `YYYY-MM-DD`: earlier days are shown disabled and cannot be selected. */
  minDate = '',
  className = 'company-form__input',
  placeholder,
}) {
  const parsed = parseValue(value)
  const now = new Date()
  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(parsed ? parsed.y : now.getFullYear())
  const [viewMonth, setViewMonth] = useState(parsed ? parsed.m : now.getMonth())
  const [coords, setCoords] = useState({ top: 0, left: 0 })
  const wrapRef = useRef(null)
  const popoverRef = useRef(null)
  const canGoNextMonth = !disableFuture || (
    viewYear < now.getFullYear()
    || (viewYear === now.getFullYear() && viewMonth < now.getMonth())
  )
  const minMonth = String(minDate || '').slice(0, 7)
  const canGoPrevMonth = !minMonth || `${viewYear}-${pad(viewMonth + 1)}` > minMonth

  const isDayBlocked = (cell) => (
    (disableFuture && isDayAfterToday(cell, new Date()))
    || isBeforeMinDate(toDateValue(cell.y, cell.m, cell.d), minDate)
  )

  const updatePosition = () => {
    const anchor = wrapRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const popoverHeight = popoverRef.current?.offsetHeight || (withTime ? 340 : 300)
    const spaceBelow = window.innerHeight - rect.bottom
    const openAbove = spaceBelow < popoverHeight + POPOVER_GAP && rect.top > spaceBelow

    let left = rect.left
    if (left + POPOVER_WIDTH > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - POPOVER_WIDTH - 8)
    }
    left = Math.max(8, left)

    const top = openAbove
      ? Math.max(8, rect.top - popoverHeight - POPOVER_GAP)
      : rect.bottom + POPOVER_GAP

    setCoords({ top, left })
  }

  useLayoutEffect(() => {
    if (!open) return undefined
    updatePosition()
    // Re-measure after paint once popover height is known
    const frame = requestAnimationFrame(updatePosition)
    return () => cancelAnimationFrame(frame)
  }, [open, withTime, viewMonth, viewYear])

  useEffect(() => {
    if (!open) return undefined
    const handleClick = (event) => {
      const inTrigger = wrapRef.current?.contains(event.target)
      const inPopover = popoverRef.current?.contains(event.target)
      const inTimePopover = event.target?.closest?.('.time-field__popover')
      if (!inTrigger && !inPopover && !inTimePopover) setOpen(false)
    }
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const handleReposition = () => updatePosition()
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [open])

  const cells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth])

  const togglePopover = () => {
    if (disabled) return
    if (!open) {
      const current = parseValue(value)
      setViewYear(current ? current.y : now.getFullYear())
      setViewMonth(current ? current.m : now.getMonth())
    }
    setOpen((prev) => !prev)
  }

  const emit = (y, m, d, time) => {
    if (isDayBlocked({ y, m, d })) return

    if (withTime) {
      let nextTime = time || '00:00'
      if (disableFuture) {
        const candidate = toLocalDate(y, m, d, nextTime)
        const current = new Date()
        if (candidate.getTime() > current.getTime()) {
          onChange(formatLocalDateTimeValue(current))
          return
        }
      }
      onChange(`${toDateValue(y, m, d)}T${nextTime}`)
      return
    }

    onChange(toDateValue(y, m, d))
  }

  const selectDay = (cell) => {
    if (isDayBlocked(cell)) return
    let nextTime = parsed?.time
    if (withTime && disableFuture) {
      const current = new Date()
      if (isSameCalendarDay(toLocalDate(cell.y, cell.m, cell.d), current)) {
        const candidate = toLocalDate(cell.y, cell.m, cell.d, nextTime || '00:00')
        if (!nextTime || candidate.getTime() > current.getTime()) {
          nextTime = `${pad(current.getHours())}:${pad(current.getMinutes())}`
        }
      }
    }
    emit(cell.y, cell.m, cell.d, nextTime)
    if (cell.m !== viewMonth || cell.y !== viewYear) {
      setViewYear(cell.y)
      setViewMonth(cell.m)
    }
    if (!withTime) setOpen(false)
  }

  const selectToday = () => {
    const t = new Date()
    if (isDayBlocked({ y: t.getFullYear(), m: t.getMonth(), d: t.getDate() })) return
    const time = withTime ? `${pad(t.getHours())}:${pad(t.getMinutes())}` : undefined
    emit(t.getFullYear(), t.getMonth(), t.getDate(), time)
    setViewYear(t.getFullYear())
    setViewMonth(t.getMonth())
    if (!withTime) setOpen(false)
  }

  const clearValue = () => {
    onChange('')
    setOpen(false)
  }

  const moveMonth = (delta) => {
    if (delta > 0 && !canGoNextMonth) return
    if (delta < 0 && !canGoPrevMonth) return
    const next = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
  }

  const label = parsed
    ? `${formatDisplayDate(`${parsed.y}-${pad(parsed.m + 1)}-${pad(parsed.d)}`)}${withTime && parsed.time ? ` ${formatClock(parsed.time)}` : ''}`
    : ''

  const isToday = (cell) => (
    cell.y === now.getFullYear() && cell.m === now.getMonth() && cell.d === now.getDate()
  )
  const isSelected = (cell) => (
    parsed && cell.y === parsed.y && cell.m === parsed.m && cell.d === parsed.d
  )

  const popover = open
    ? createPortal(
      <div
        ref={popoverRef}
        className="date-field__popover"
        role="dialog"
        aria-label="Choose date"
        data-fixed-popover=""
        style={{ top: coords.top, left: coords.left }}
      >
        <div className="date-field__head">
          <span className="date-field__month-label">
            {MONTH_LABELS[viewMonth]} {viewYear}
          </span>
          <div className="date-field__nav">
            <button
              type="button"
              className="date-field__nav-btn"
              onClick={() => moveMonth(-1)}
              aria-label="Previous month"
              disabled={!canGoPrevMonth}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M9 2.5L4.5 7L9 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              className="date-field__nav-btn"
              onClick={() => moveMonth(1)}
              aria-label="Next month"
              disabled={!canGoNextMonth}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M5 2.5L9.5 7L5 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="date-field__weekdays">
          {WEEKDAY_LABELS.map((day, i) => (
            <span key={`${day}-${i}`}>{day}</span>
          ))}
        </div>

        <div className="date-field__grid">
          {cells.map((cell) => {
            const dayDisabled = isDayBlocked(cell)
            return (
              <button
                key={`${cell.y}-${cell.m}-${cell.d}`}
                type="button"
                className={[
                  'date-field__day',
                  cell.inMonth ? '' : 'date-field__day--muted',
                  dayDisabled ? 'date-field__day--disabled' : '',
                  isToday(cell) ? 'date-field__day--today' : '',
                  isSelected(cell) ? 'date-field__day--selected' : '',
                ].filter(Boolean).join(' ')}
                onClick={() => selectDay(cell)}
                disabled={dayDisabled}
                aria-disabled={dayDisabled || undefined}
              >
                {cell.d}
              </button>
            )
          })}
        </div>

        {withTime && (
          <div className="date-field__time">
            <span className="date-field__time-label">Time</span>
            <Suspense fallback={null}>
              <TimeField
                value={parsed?.time || ''}
                onChange={(time) => {
                  const base = parsed || {
                    y: now.getFullYear(), m: now.getMonth(), d: now.getDate(),
                  }
                  emit(base.y, base.m, base.d, time)
                }}
              />
            </Suspense>
          </div>
        )}

        <div className="date-field__footer">
          <button type="button" className="date-field__action" onClick={clearValue}>Clear</button>
          <button type="button" className="date-field__action" onClick={selectToday}>Today</button>
        </div>
      </div>,
      document.body,
    )
    : null

  return (
    <div className="date-field" ref={wrapRef}>
      <input
        id={id}
        type="text"
        readOnly
        className={`${className} date-field__input`}
        value={label}
        placeholder={placeholder || (withTime ? 'DD-MMM-YYYY --:--' : 'DD-MMM-YYYY')}
        onClick={togglePopover}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            togglePopover()
          }
        }}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
      />
      <span className="date-field__icon" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" />
          <path d="M2 6.5H14" stroke="currentColor" strokeWidth="1.3" />
          <path d="M5.5 1.5V4M10.5 1.5V4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </span>
      {popover}
    </div>
  )
}
