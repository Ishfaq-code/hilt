const Membership = require('../models/Membership')
const Rsvp = require('../models/EventRsvp')
const Organization = require('../models/Organization')

function dateTime(value) {
  return value.toISOString().replace(/[-:]|\.\d{3}/g, '')
}

function text(value) {
  return value
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\n|\r/g, '\\n')
    .replace(/[;,]/g, '\\$&')
}

function foldLine(line) {
  const chunks = []
  let chunk = ''
  let bytes = 0
  for (const character of line) {
    const size = Buffer.byteLength(character)
    if (bytes + size > 75) {
      chunks.push(chunk)
      chunk = ' '
      bytes = 1
    }
    chunk += character
    bytes += size
  }
  return [...chunks, chunk].join('\r\n')
}

function eventLines(event, modifiedAt) {
  return [
    'BEGIN:VEVENT',
    'UID:' + event._id + '@hilt',
    'DTSTAMP:' + dateTime(modifiedAt),
    'LAST-MODIFIED:' + dateTime(modifiedAt),
    'DTSTART:' + dateTime(event.startDatetime),
    'DTEND:' + dateTime(event.endDatetime),
    'SUMMARY:' + text(event.name),
    ...(event.description ? ['DESCRIPTION:' + text(event.description)] : []),
    ...(event.place ? ['LOCATION:' + text(event.place)] : []),
    'END:VEVENT',
  ]
}

async function calendarFeed(userId) {
  const rsvps = await Rsvp.find({ userId }, 'organizationId eventId').lean()
  const organizationIds = rsvps.map(({ organizationId }) => organizationId)
  const saved = new Set(
    rsvps.map(({ organizationId, eventId }) => organizationId + ':' + eventId),
  )
  const [organizations, memberships] = await Promise.all([
    Organization.find(
      { _id: { $in: organizationIds } },
      'events updatedAt',
    ).lean(),
    Membership.find(
      { userId, organizationId: { $in: organizationIds } },
      'organizationId',
    ).lean(),
  ])
  const joined = new Set(
    memberships.map(({ organizationId }) => String(organizationId)),
  )
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hilt//Events//EN',
    'X-WR-CALNAME:Hilt RSVPs',
  ]

  for (const club of organizations) {
    for (const event of club.events ?? []) {
      if (
        !saved.has(club._id + ':' + event._id) ||
        event.status === 'draft' ||
        (event.private && !joined.has(String(club._id))) ||
        !event.name ||
        !(event.startDatetime instanceof Date) ||
        !(event.endDatetime instanceof Date) ||
        !(event.endDatetime > event.startDatetime)
      )
        continue
      lines.push(
        ...eventLines(event, club.updatedAt ?? event._id.getTimestamp()),
      )
    }
  }
  lines.push('END:VCALENDAR', '')
  return lines.map(foldLine).join('\r\n')
}

module.exports = { calendarFeed }
