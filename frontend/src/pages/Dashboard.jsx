import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import ProfileBar from '../components/ProfileBar/ProfileBar'
import LunchBox from '../components/LunchBox/LunchBox'
import Button from '../components/Button/Button'
import Receipt from '../components/Receipt/Receipt'
import WeekStrip from '../components/WeekStrip/WeekStrip'
import AddFoodPopup from '../components/AddFoodPopup/AddFoodPopup'
import { addFoodLog } from '../api/foodLogs'
import { logout } from '../api/auth'
import useHomeData from '../hooks/useHomeData'
import './Dashboard.css'

// The line under the date, like "840 cal and $1.80 left today".
function daySummary(day, goals) {
  const when = day.state === 'today' ? 'today' : 'that day'
  const parts = []

  if (goals.calories) {
    const left = Math.round(goals.calories - day.totals.calories)
    parts.push({ text: `${Math.abs(left).toLocaleString()} cal`, isOver: left < 0 })
  }
  if (goals.budgetCents) {
    const left = goals.budgetCents - day.totals.spentCents
    parts.push({ text: `$${(Math.abs(left) / 100).toFixed(2)}`, isOver: left < 0 })
  }

  if (parts.length === 0) return ''
  if (parts.every((part) => !part.isOver)) {
    return `${parts.map((part) => part.text).join(' and ')} left ${when}`
  }
  return `${parts.map((part) => `${part.text} ${part.isOver ? 'over' : 'left'}`).join(' and ')} ${when}`
}

function Dashboard({ extraSections = [] }) {
  const navigate = useNavigate()
  const { data, error, isLoading, reload, prevWeek, nextWeek } = useHomeData()
  const [isAddFoodOpen, setIsAddFoodOpen] = useState(false)
  const [selectedDate, setSelectedDate] = useState(null)

  if (error?.status === 401) return <Navigate to="/login" replace />
  if (isLoading) return <p className="dashboard-status dark-mode-ok">Loading…</p>
  if (error) {
    return (
      <div className="dashboard-status dark-mode-ok">
        <p>{error.message}</p>
        <button type="button" onClick={reload}>Try again</button>
      </div>
    )
  }

  const { user, goals, week } = data
  const activeDay =
    week.days.find((day) => day.date === selectedDate) ??
    week.days.find((day) => day.state === 'today') ??
    week.days[0]

  async function handleAddFood(entry) {
    try {
      await addFoodLog(entry)
      await reload()
    } catch (err) {
      alert(err.message)
      throw err
    }
  }

  async function handleSignOut() {
    try {
      await logout()
    } finally {
      navigate('/login')
    }
  }

  // Config-driven section registry for easy reordering or extending.
  // Order matters: the grid lays sections out in this order
  // (lunch box left, Add food + receipt right, week strip full-width underneath).
  const sections = [
    {
      id: 'lunch-box',
      Component: LunchBox,
      props: { stats: activeDay.totals, goals },
    },
    {
      id: 'actions',
      Component: DayActions,
      props: {
        day: activeDay,
        goals,
        onAddFood: () => setIsAddFoodOpen(true),
      },
    },
    {
      id: 'week-strip',
      Component: WeekStrip,
      props: {
        title: week.title,
        rangeLabel: week.rangeLabel,
        days: week.days,
        goals,
        selectedDate,
        onPrevWeek: prevWeek,
        onNextWeek: nextWeek,
        onDayClick: (day) => setSelectedDate(day.date),
      },
    },
    ...extraSections,
  ]

  return (
    <div className="dashboard dark-mode-ok">
      <header className="dashboard-header">
        <div className="dashboard-heading">
          <h1 className="dashboard-title">{activeDay.longLabel}</h1>
          <p className="dashboard-subtitle">{daySummary(activeDay, goals)}</p>
        </div>
        <ProfileBar
          name={user.name}
          initials={user.initials}
          onSettings={() => navigate('/settings')}
          onSignOut={handleSignOut}
        />
      </header>

      <main className="dashboard-content">
        {sections.map(({ id, Component, props }) => (
          <section key={id} className={`dashboard-section dashboard-section-${id}`}>
            <Component {...props} />
          </section>
        ))}
      </main>

      {isAddFoodOpen && (
        <AddFoodPopup
          dayLabel={activeDay.label}
          date={activeDay.date}
          onClose={() => setIsAddFoodOpen(false)}
          onSubmit={handleAddFood}
        />
      )}
    </div>
  )
}

// Right column: the Add food button with the day's receipt under it.
function DayActions({ day, goals, onAddFood }) {
  return (
    <div className="dashboard-actions">
      <Button onClick={onAddFood}>+&nbsp;&nbsp;Add food</Button>
      <Receipt
        dateLabel={day.receiptLabel}
        isToday={day.state === 'today'}
        meals={day.meals}
        totalCalories={day.totals.calories}
        spentCents={day.totals.spentCents}
        budgetCents={goals.budgetCents}
      />
    </div>
  )
}

export default Dashboard
