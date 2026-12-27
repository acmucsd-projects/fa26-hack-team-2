import { get } from './client'

// [{ id, name, type, area, hours, isOpenNow, stationCount, itemCount }]
export const getLocations = (signal) => get('/api/locations', {}, signal)

// [{ id, name, itemCount }]
export const getStations = (locationId, signal) => get(`/api/locations/${locationId}/stations`, {}, signal)

// { items, total, limit, offset }. See backend/README.md for the parameters.
export const searchMenus = (params, signal) => get('/api/menus/search', params, signal)

// For the old Add food popup, until it's replaced.
export const fetchMenuItems = (location, { exclude = [], diet, sort, signal } = {}) =>
  get('/api/menus', { location, exclude: exclude.join(','), diet, sort }, signal)
