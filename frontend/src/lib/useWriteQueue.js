import { useEffect, useRef, useState } from 'react'

// Signed in, every change is shown right away and then saved to the account
// in the background. The saves run one at a time, in the order they were made,
// so "+ then +" can never reach the backend as "+" after a later "−".
//
// A change stays in the queue, which is also kept in this browser (per
// account), until the account has it:
//   - no answer, or the server is having trouble: the queue stops there, says
//     it's `stuck`, and sends the same changes again with retry(), when the
//     device is back online, and every RETRY_EVERY. (Every change can be sent
//     twice without harm: adds carry their meal's id.)
//   - the account refuses a change: it's dropped (onRefused), and the page
//     loads what the account has.
//   - signed out meanwhile (401): kept, and sent after signing in again.
//
// An entry is plain data ({ id, kind, ... }, see lib/plan.js changeMeals).
// `held`: not sent until release(id), so it can still be taken back (cancel).

const RETRY_EVERY = 20_000

const worthRetrying = ({ status }) => status === 0 || status === 408 || status === 429 || status >= 500

function read(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key))
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function write(key, list) {
  try {
    if (list.length) localStorage.setItem(key, JSON.stringify(list))
    else localStorage.removeItem(key)
  } catch {
    // Storage blocked: the queue lasts for this visit.
  }
}

const without = (id) => (list) => list.filter((entry) => entry.id !== id)
const letGo = (entry) => ({ ...entry, held: false })

class WriteQueue {
  entries = []
  stuck = false
  finished = 0 // how many changes have left the queue
  #key
  #on = null
  #running = false
  #timer = 0

  constructor(userId) {
    this.#key = `ht2-unsent:${userId}`
  }

  start(on) {
    this.#on = on
    this.entries = read(this.#key).map(letGo)
    on.changed()
    window.addEventListener('online', this.run)
    this.run()
  }

  stop() {
    this.#on = null
    clearTimeout(this.#timer)
    window.removeEventListener('online', this.run)
  }

  // Storage gets the same change, not a copy of this list: another tab may
  // have changes of its own there.
  #update(change) {
    this.entries = change(this.entries)
    write(this.#key, change(read(this.#key)))
    this.#on?.changed()
  }

  add(entry) {
    this.#update((list) => [...list, entry])
    this.run()
  }

  release(id) {
    this.#update((list) => list.map((entry) => (entry.id === id ? letGo(entry) : entry)))
    this.run()
  }

  cancel(id) {
    this.#update(without(id))
  }

  retry() {
    this.stuck = false
    this.#on?.changed()
    this.run()
  }

  run = async () => {
    if (this.#running || !this.#on) return
    clearTimeout(this.#timer)
    this.#running = true
    let entry
    let worked = false
    while (this.#on && (entry = this.entries.find((e) => !e.held))) {
      let result
      let refused = null
      try {
        result = await this.#on.send(entry)
      } catch (error) {
        if (error.status === 401 || worthRetrying(error)) {
          this.#running = false
          if (!this.#on) return
          if (error.status === 401) return this.#on.signedOut()
          const news = !this.stuck
          this.stuck = true
          this.#timer = setTimeout(this.run, RETRY_EVERY)
          this.#on.changed()
          if (news) this.#on.stuck()
          return
        }
        refused = error
      }
      worked = true
      this.finished++
      this.stuck = false
      if (refused) this.#on?.refused(entry, refused)
      else this.#on?.sent(entry, result)
      this.#update(without(entry.id))
    }
    this.#running = false
    if (worked) this.#on?.idle()
  }
}

// { queue, entries, stuck }. on: { send(entry), sent(entry, result),
// refused(entry, error), stuck(), signedOut(), idle() }.
export function useWriteQueue(userId, on) {
  const [state, setState] = useState(null)
  const latest = useRef(on)
  useEffect(() => {
    latest.current = on
  })

  useEffect(() => {
    if (!userId) return undefined
    const queue = new WriteQueue(userId)
    const call = (name) => (...args) => latest.current[name](...args)
    queue.start({
      changed: () => setState({ queue, entries: queue.entries, stuck: queue.stuck }),
      ...Object.fromEntries(['send', 'sent', 'refused', 'stuck', 'signedOut', 'idle'].map((name) => [name, call(name)])),
    })
    return () => {
      queue.stop()
      setState(null)
    }
  }, [userId])

  return state ?? NONE
}

const NONE = { queue: null, entries: [], stuck: false }
