import { useEffect, useState } from 'react'
import { todayInSanDiego } from './plan'

// Today's date ('YYYY-MM-DD') in San Diego. It moves on at midnight there, also
// when the page was asleep in a background tab.
export function useToday() {
  const [today, setToday] = useState(todayInSanDiego)
  useEffect(() => {
    const check = () => setToday(todayInSanDiego())
    const timer = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}
