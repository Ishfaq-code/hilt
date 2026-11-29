const assert = require('node:assert/strict')
const { Readable } = require('node:stream')
const test = require('node:test')
const User = require('../models/User')
const storage = require('../services/s3Service')
const { startApi, testMongoUri } = require('../test-support/api')
const {
  clubApplicationForm,
  imageUpload,
} = require('../test-support/clubApplicationForm')

function mockStorage(t) {
  const files = new Map()
  t.mock.method(storage, 'putFile', async (key, file) => files.set(key, file))
  t.mock.method(storage, 'deleteFile', async (key) => files.delete(key))
  t.mock.method(storage, 'getFile', async (key) => {
    const file = files.get(key)
    return file
      ? {
          Body: Readable.from([file.buffer]),
          ContentLength: file.buffer.length,
          ContentType: file.contentType,
        }
      : null
  })
}

async function json(response, status = 200) {
  assert.equal(response.status, status)
  return response.json()
}

test(
  'club creation, membership administration, media, and deletion',
  { skip: !testMongoUri },
  async (t) => {
    const request = await startApi(t)
    mockStorage(t)
    const [admin, officer, member] = await User.create([
      {
        firstName: 'Site',
        lastName: 'Admin',
        email: 'club-admin@example.edu',
        appRole: 'admin',
      },
      {
        firstName: 'Club',
        lastName: 'Officer',
        email: 'club-officer@example.edu',
      },
      {
        firstName: 'Club',
        lastName: 'Member',
        email: 'club-member@example.edu',
      },
    ])

    let clubUrl, iconUrl, membershipUrl, eventUrl, bannerUrl

    await t.test('a site admin creates a club with a public icon', async () => {
      const details = {
        name: 'Media club',
        initialMemberUserId: officer.id,
        membershipFee: 20,
      }
      const club = await json(
        await request('POST', '/api/organizations', {
          user: admin,
          body: clubApplicationForm(details),
        }),
        201,
      )
      assert.equal(club.name, details.name)
      clubUrl = '/api/organizations/' + club._id
      iconUrl = club.assets.find((asset) => asset.type === 'icon').link
      const image = await request('GET', iconUrl)
      assert.equal(image.status, 200)
      assert.equal(image.headers.get('content-type'), 'image/png')
      assert.deepEqual(
        await image.arrayBuffer(),
        await imageUpload().arrayBuffer(),
      )
    })

    await t.test(
      'membership lists, individual records, and dues updates respect their permissions',
      async () => {
        const membership = await json(
          await request('POST', '/api/memberships', {
            user: member,
            body: { organizationId: clubUrl.split('/').at(-1) },
          }),
          201,
        )
        membershipUrl = '/api/memberships/' + membership._id

        assert.equal(
          (await request('GET', '/api/memberships', { user: member })).status,
          403,
        )
        const all = await json(
          await request('GET', '/api/memberships', { user: admin }),
        )
        assert.equal(all.length, 2)
        const organizationMemberships =
          '/api/memberships/organization/' + membership.organizationId
        assert.equal(
          (await request('GET', organizationMemberships, { user: member }))
            .status,
          403,
        )
        const memberships = await json(
          await request('GET', organizationMemberships, { user: officer }),
        )
        assert(memberships.some((item) => item._id === membership._id))

        assert.equal(
          (await request('GET', membershipUrl, { user: officer })).status,
          403,
        )
        const own = await json(
          await request('GET', membershipUrl, { user: member }),
        )
        assert.equal(own.userId, member.id)
        assert.equal(own.isPaid, false)

        const body = { isPaid: true }
        assert.equal(
          (await request('PATCH', membershipUrl, { user: member, body }))
            .status,
          403,
        )
        const paid = await json(
          await request('PATCH', membershipUrl, { user: officer, body }),
        )
        assert.equal(paid.isPaid, true)
      },
    )

    await t.test(
      'officers create roles, and club statistics are restricted to site admins',
      async () => {
        const membersUrl = clubUrl + '/members'
        assert.equal(
          (await request('GET', membersUrl, { user: member })).status,
          403,
        )
        const members = await json(
          await request('GET', membersUrl, { user: officer }),
        )
        const record = members.find((item) => item.userId._id === member.id)
        assert.equal(record.userId.email, member.email)
        const roles = clubUrl + '/roles'
        const role = await json(
          await request('POST', roles, {
            user: officer,
            body: {
              name: 'Events team',
              permissions: ['events'],
              maxMembers: 1,
              memberIds: [record._id],
            },
          }),
          201,
        )
        const updatedMembers = await json(
          await request('GET', membersUrl, { user: officer }),
        )
        assert(
          updatedMembers
            .find((item) => item._id === record._id)
            .roles.some((item) => item._id === role._id),
        )

        const statistics = clubUrl + '/statistics'
        assert.equal(
          (await request('GET', statistics, { user: officer })).status,
          403,
        )
        const summary = await json(
          await request('GET', statistics, { user: admin }),
        )
        assert.equal(summary.totalMembers, 2)
        assert.equal(summary.paidMembers, 1)
      },
    )

    await t.test(
      'event banners follow event visibility and disappear after deletion',
      async () => {
        const form = new FormData()
        form.set(
          'details',
          JSON.stringify({
            name: 'Private workshop',
            description: 'A workshop for members',
            place: 'Campus',
            private: true,
            startDatetime: '2026-12-03T19:00:00Z',
            endDatetime: '2026-12-03T20:00:00Z',
          }),
        )
        form.set('banner', imageUpload(), 'banner.png')
        const event = await json(
          await request('POST', clubUrl + '/events', {
            user: officer,
            body: form,
          }),
          201,
        )
        eventUrl = clubUrl + '/events/' + event._id
        bannerUrl = event.banner
        assert.equal((await request('GET', bannerUrl)).status, 404)
        const image = await request('GET', bannerUrl, { user: member })
        assert.equal(image.status, 200)
        assert.deepEqual(
          await image.arrayBuffer(),
          await imageUpload().arrayBuffer(),
        )
        assert.equal(
          (await request('DELETE', eventUrl, { user: officer })).status,
          204,
        )
        assert.equal(
          (await request('GET', eventUrl, { user: member })).status,
          404,
        )
        assert.equal(
          (await request('GET', bannerUrl, { user: member })).status,
          404,
        )
      },
    )

    await t.test(
      'only a site admin can delete the club and its memberships',
      async () => {
        assert.equal(
          (await request('DELETE', clubUrl, { user: officer })).status,
          403,
        )
        assert.equal(
          (await request('DELETE', clubUrl, { user: admin })).status,
          204,
        )
        assert.equal((await request('GET', clubUrl)).status, 404)
        assert.equal((await request('GET', iconUrl)).status, 404)
        assert.equal(
          (await request('GET', membershipUrl, { user: member })).status,
          404,
        )
      },
    )
  },
)

test(
  'applications and documents are private to applicants and reviewers',
  { skip: !testMongoUri },
  async (t) => {
    const request = await startApi(t)
    mockStorage(t)
    const [applicant, stranger, admin] = await User.create([
      {
        firstName: 'Club',
        lastName: 'Applicant',
        email: 'applicant@example.edu',
      },
      {
        firstName: 'Other',
        lastName: 'Student',
        email: 'stranger@example.edu',
      },
      {
        firstName: 'Site',
        lastName: 'Admin',
        email: 'reviewer@example.edu',
        appRole: 'admin',
      },
    ])

    const root = '/api/applications'
    const pdf = '%PDF-1.4\n%%EOF\n'
    const form = clubApplicationForm({
      organizationName: 'Private application',
    })
    form.set(
      'document',
      new Blob([pdf], { type: 'application/pdf' }),
      'application.pdf',
    )
    const created = await json(
      await request('POST', root, { user: applicant, body: form }),
      201,
    )
    const path = root + '/' + created._id
    const byUser = root + '/user/' + applicant.id
    const document = created.additionalDocuments[0].link

    await t.test('lists and details are scoped to the caller', async () => {
      assert.equal(
        (await request('GET', root, { user: applicant })).status,
        403,
      )
      const reviewQueue = await json(
        await request('GET', root, { user: admin }),
      )
      assert.equal(reviewQueue[0].userId._id, applicant.id)
      const own = await json(
        await request('GET', root + '/mine', { user: applicant }),
      )
      assert.deepEqual(
        own.map((application) => application._id),
        [created._id],
      )
      assert.deepEqual(
        await json(await request('GET', root + '/mine', { user: stranger })),
        [],
      )
      assert.equal(
        (await request('GET', byUser, { user: stranger })).status,
        403,
      )
      assert.equal(
        (await json(await request('GET', byUser, { user: admin })))[0]._id,
        created._id,
      )
      assert.equal((await request('GET', path, { user: stranger })).status, 403)
      assert.equal(
        (await json(await request('GET', path, { user: applicant }))).status,
        'pending',
      )
    })

    await t.test(
      'only applicants and reviewers can download a supporting document',
      async () => {
        assert.equal((await request('GET', document)).status, 404)
        assert.equal(
          (await request('GET', document, { user: stranger })).status,
          404,
        )
        const file = await request('GET', document, { user: applicant })
        assert.equal(file.status, 200)
        assert.equal(file.headers.get('content-type'), 'application/pdf')
        assert.equal(file.headers.get('content-disposition'), 'attachment')
        assert.equal(await file.text(), pdf)
        assert.equal(
          (await request('GET', document, { user: admin })).status,
          200,
        )
      },
    )

    await t.test('only a reviewer can delete the application', async () => {
      assert.equal(
        (await request('DELETE', path, { user: applicant })).status,
        403,
      )
      assert.equal((await request('DELETE', path, { user: admin })).status, 204)
      assert.equal(
        (await request('GET', path, { user: applicant })).status,
        404,
      )
      assert.equal(
        (await request('GET', document, { user: admin })).status,
        404,
      )
    })
  },
)
