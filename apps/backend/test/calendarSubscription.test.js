const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const test = require('node:test')
const jwt = require('jsonwebtoken')
const mongoose = require('mongoose')
const Membership = require('../models/Membership')
const Organization = require('../models/Organization')
const Rsvp = require('../models/EventRsvp')
const User = require('../models/User')
const app = require('../server')

const mongoUri = process.env.HILT_TEST_MONGODB_URI

test(
  'a revocable calendar subscription follows visible RSVPs',
  { skip: !mongoUri },
  async (t) => {
    process.env.JWT_SECRET = randomUUID()
    await mongoose.connect(mongoUri, {
      dbName: 'hilt_calendar_test_' + randomUUID(),
    })
    t.after(async () => {
      await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    })
    await User.init()

    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => new Promise((resolve) => server.close(resolve)))
    const origin = 'http://127.0.0.1:' + server.address().port
    const subscription = '/api/calendar/subscription'

    function request(path, user, method = 'GET') {
      const headers = user
        ? {
            Authorization:
              'Bearer ' + jwt.sign({ sub: user.id }, process.env.JWT_SECRET),
          }
        : {}
      return fetch(origin + path, { method, headers })
    }

    const [member, other] = await User.create([
      {
        firstName: 'Calendar',
        lastName: 'Member',
        email: 'calendar@example.edu',
      },
      { firstName: 'Another', lastName: 'Member', email: 'other@example.edu' },
    ])
    const start = new Date('2026-12-08T23:00:00Z')
    const end = new Date('2026-12-09T01:00:00Z')
    const description = 'RSVP, then join; details below.\n' + '🗓'.repeat(25)
    const club = await Organization.create({
      name: 'Calendar club',
      events: [
        {
          name: 'Workshop',
          description,
          startDatetime: start,
          endDatetime: end,
        },
        {
          name: 'Private workshop',
          private: true,
          startDatetime: start,
          endDatetime: end,
        },
        {
          name: 'Draft workshop',
          status: 'draft',
          startDatetime: start,
          endDatetime: end,
        },
        { name: 'Another RSVP', startDatetime: start, endDatetime: end },
        { name: 'Unscheduled' },
      ],
    })
    const [workshop, privateEvent, draft, anotherEvent, unscheduled] =
      club.events
    const membership = await Membership.create({
      userId: member._id,
      organizationId: club._id,
    })
    await Rsvp.create([
      ...[workshop, privateEvent, draft, unscheduled].map((event) => ({
        userId: member._id,
        organizationId: club._id,
        eventId: event._id,
      })),
      {
        userId: other._id,
        organizationId: club._id,
        eventId: anotherEvent._id,
      },
    ])

    assert.equal((await request(subscription)).status, 401)
    assert.equal(
      (await request(subscription, member).then((res) => res.json())).path,
      null,
    )
    const links = await Promise.all(
      Array.from({ length: 2 }, () =>
        request(subscription, member, 'POST').then((res) => res.json()),
      ),
    )
    const { path } = links[0]
    assert.match(path, /^\/api\/calendar\/feed\/.+\.ics$/)
    assert.equal(links[1].path, path)
    assert.equal(
      (await request(subscription, member).then((res) => res.json())).path,
      path,
    )
    assert.equal(
      (await request(subscription, other).then((res) => res.json())).path,
      null,
    )
    assert.equal(
      (
        await request(
          path.replace(/[\w-](?=\.ics$)/, (ch) => (ch === 'H' ? 'J' : 'H')),
        )
      ).status,
      404,
    )

    const response = await request(path)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /^text\/calendar/)
    assert.match(response.headers.get('cache-control'), /no-store/)
    const feed = await response.text()
    assert(feed.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
    const unfolded = feed.replace(/\r\n /g, '')
    assert.match(unfolded, /DTSTART:20261208T230000Z/)
    assert(
      unfolded.includes(
        'DESCRIPTION:RSVP\\, then join\\; details below.\\n' + '🗓'.repeat(25),
      ),
    )
    assert.match(unfolded, /SUMMARY:Private workshop/)
    assert.doesNotMatch(unfolded, /Draft workshop|Another RSVP|Unscheduled/)

    await Membership.deleteOne({ _id: membership._id })
    workshop.startDatetime = new Date('2026-12-10T23:00:00Z')
    workshop.endDatetime = new Date('2026-12-11T01:00:00Z')
    await club.save()
    const updated = await request(path).then((res) => res.text())
    assert.match(updated, /DTSTART:20261210T230000Z/)
    assert(updated.includes('UID:' + workshop.id + '@hilt'))
    assert.doesNotMatch(updated, /Private workshop/)

    await Rsvp.deleteOne({ userId: member._id, eventId: workshop._id })
    assert.doesNotMatch(
      await request(path).then((res) => res.text()),
      /BEGIN:VEVENT/,
    )
    assert.equal((await request(subscription, member, 'DELETE')).status, 204)
    assert.equal((await request(path)).status, 404)
    const replacement = await request(subscription, member, 'POST').then(
      (res) => res.json(),
    )
    assert.notEqual(replacement.path, path)
    assert.equal((await request(replacement.path)).status, 200)
  },
)
