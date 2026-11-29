const assert = require('node:assert/strict')
const test = require('node:test')
const User = require('../models/User')
const emailService = require('../services/emailService')
const { startApi, testMongoUri } = require('../test-support/api')

test(
  'signup verification and forgotten password use emailed codes',
  { skip: !testMongoUri },
  async (t) => {
    const request = await startApi(t)
    const auth = (route, body) =>
      request('POST', '/api/auth/' + route, { body })
    const verification = t.mock.method(
      emailService,
      'sendVerificationCode',
      async () => {},
    )
    const recovery = t.mock.method(
      emailService,
      'sendPasswordResetCode',
      async () => {},
    )
    const email = 'recovery@example.edu'
    const oldPassword = 'Original2!'
    const newPassword = 'Replacement3!'
    let webSession, mobileSession

    await t.test(
      'registration sends a code and resend supplies a usable code',
      async () => {
        const signup = await auth('register', {
          email,
          password: oldPassword,
          firstName: 'Hilt',
          lastName: 'Member',
        })
        assert.equal(signup.status, 202)
        assert.equal(verification.mock.calls.length, 1)
        assert.equal(
          (await auth('login', { email, password: oldPassword })).status,
          401,
        )

        assert.equal((await auth('resend-verification', { email })).status, 202)
        assert.equal(verification.mock.calls.length, 2)
        const [recipient, code] = verification.mock.calls[1].arguments
        assert.equal(recipient, email)
        assert.match(code, /^\d{6}$/)
        const verified = await auth('verify-email', { email, code })
        assert.equal(verified.status, 201)
        webSession = await verified.json()
        const mobileLogin = await auth('login', {
          email,
          password: oldPassword,
          mobile: true,
        })
        assert.equal(mobileLogin.status, 200)
        mobileSession = await mobileLogin.json()
      },
    )

    await t.test(
      'recovery accepts the same request for known and unknown emails',
      async () => {
        const known = await auth('forgot-password', {
          email: ' ' + email.toUpperCase() + ' ',
        })
        const unknown = await auth('forgot-password', {
          email: 'no-account@example.edu',
        })
        assert.equal(known.status, 202)
        assert.equal(unknown.status, 202)
        assert.deepEqual(await known.json(), await unknown.json())
        assert.equal((await auth('forgot-password', { email })).status, 202)
        assert.equal(recovery.mock.calls.length, 1)
        const [recipient, code] = recovery.mock.calls[0].arguments
        assert.equal(recipient, email)
        assert.match(code, /^\d{8}$/)
      },
    )

    await t.test(
      'a valid reset can be redeemed once and revokes existing sessions',
      async () => {
        const [, code] = recovery.mock.calls[0].arguments
        const wrongCode = code === '11111111' ? '22222222' : '11111111'
        assert.equal(
          (
            await auth('reset-password', {
              email,
              code: wrongCode,
              password: newPassword,
            })
          ).status,
          400,
        )
        assert.equal(
          (await auth('reset-password', { email, code, password: 'short' }))
            .status,
          400,
        )
        const attempts = await Promise.all(
          Array.from({ length: 2 }, () =>
            auth('reset-password', { email, code, password: newPassword }),
          ),
        )
        assert.deepEqual(attempts.map((res) => res.status).sort(), [204, 400])
        assert.equal(
          (await request('GET', '/api/users/me', { token: webSession.token }))
            .status,
          401,
        )
        assert.equal(
          (
            await request('GET', '/api/users/me', {
              token: mobileSession.token,
            })
          ).status,
          401,
        )
        assert.equal(
          (
            await auth('mobile/refresh', {
              refreshToken: mobileSession.refreshToken,
            })
          ).status,
          401,
        )
        assert.equal(
          (await auth('login', { email, password: oldPassword })).status,
          401,
        )
        const signedIn = await auth('login', { email, password: newPassword })
        assert.equal(signedIn.status, 200)
        const { token } = await signedIn.json()
        assert.equal(
          (await request('GET', '/api/users/me', { token })).status,
          200,
        )
      },
    )

    await t.test(
      'expired codes and codes with exhausted attempts cannot change the password',
      async () => {
        assert.equal((await auth('forgot-password', { email })).status, 202)
        const [, code] = recovery.mock.calls.at(-1).arguments
        const wrongCode = code === '11111111' ? '22222222' : '11111111'
        for (let attempt = 0; attempt < 5; attempt++) {
          assert.equal(
            (
              await auth('reset-password', {
                email,
                code: wrongCode,
                password: oldPassword,
              })
            ).status,
            400,
          )
        }
        assert.equal(
          (await auth('reset-password', { email, code, password: oldPassword }))
            .status,
          400,
        )

        await User.updateOne(
          { email },
          { $set: { 'passwordReset.requestedAt': new Date(0) } },
        )
        assert.equal((await auth('forgot-password', { email })).status, 202)
        const [, expiredCode] = recovery.mock.calls.at(-1).arguments
        await User.updateOne(
          { email },
          { $set: { 'passwordReset.expiresAt': new Date(0) } },
        )
        assert.equal(
          (
            await auth('reset-password', {
              email,
              code: expiredCode,
              password: oldPassword,
            })
          ).status,
          400,
        )
      },
    )
  },
)
