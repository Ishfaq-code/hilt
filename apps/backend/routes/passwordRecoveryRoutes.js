const { createHmac, randomInt } = require('node:crypto')
const express = require('express')
const { rateLimit } = require('express-rate-limit')
const User = require('../models/User')
const emailService = require('../services/emailService')
const { hashPassword } = require('../services/passwordService')
const { isValid } = require('../services/passwordValidationService')

const router = express.Router()
const lifetime = 10 * 60 * 1000
const resendDelay = 60 * 1000
const maxAttempts = 5

const limitOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Try again later.' },
}
const requestLimit = rateLimit({ ...limitOptions, limit: 10 })
const redemptionLimit = rateLimit({ ...limitOptions, limit: 30 })

const accepted =
  'If an account exists for that email, a reset code will be sent.'
const invalidCode = 'The reset code is invalid or expired. Request a new code.'

function readEmail(value) {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null
}

function digest(email, code) {
  return createHmac('sha256', process.env.JWT_SECRET)
    .update('hilt-password-reset:' + email + ':' + code)
    .digest('hex')
}

router.post('/forgot-password', requestLimit, async (req, res) => {
  const email = readEmail(req.body?.email)
  if (!email)
    return res.status(400).json({ error: 'Enter a valid email address.' })
  if (!process.env.JWT_SECRET)
    return res.status(503).json({ error: 'Password recovery is unavailable.' })

  const now = new Date()
  const code = String(randomInt(100_000_000)).padStart(8, '0')
  const codeHash = digest(email, code)
  const user = await User.findOneAndUpdate(
    {
      email,
      $or: [
        { passwordReset: { $exists: false } },
        { 'passwordReset.requestedAt': { $lte: new Date(+now - resendDelay) } },
      ],
    },
    {
      $set: {
        passwordReset: {
          codeHash,
          requestedAt: now,
          expiresAt: new Date(+now + lifetime),
          attempts: 0,
        },
      },
    },
  )
    .select('_id')
    .lean()

  res.set('Cache-Control', 'no-store').status(202).json({ message: accepted })
  if (!user) return

  try {
    await emailService.sendPasswordResetCode(email, code)
  } catch (error) {
    console.error('Password reset email failed:', error.name)
    await User.updateOne(
      { _id: user._id, 'passwordReset.codeHash': codeHash },
      { $unset: { passwordReset: '' } },
    )
  }
})

router.post('/reset-password', redemptionLimit, async (req, res) => {
  const { code, password } = req.body ?? {}
  const email = readEmail(req.body?.email)
  if (!email || typeof code !== 'string' || !/^\d{8}$/.test(code))
    return res
      .status(400)
      .json({ error: 'Enter your email and eight-digit reset code.' })
  if (!isValid(password))
    return res
      .status(400)
      .json({
        error: 'Use at least 8 characters, including a number and a symbol.',
      })
  if (Buffer.byteLength(password) > 72)
    return res.status(400).json({ error: 'The password is too long.' })
  if (!process.env.JWT_SECRET)
    return res.status(503).json({ error: 'Password recovery is unavailable.' })

  const codeHash = digest(email, code)
  const active = {
    email,
    'passwordReset.expiresAt': { $gt: new Date() },
    'passwordReset.attempts': { $lt: maxAttempts },
  }
  const matches = { ...active, 'passwordReset.codeHash': codeHash }
  const user = await User.findOne(matches, '_id').lean()
  if (!user) {
    await User.updateOne(
      { ...active, 'passwordReset.codeHash': { $ne: codeHash } },
      { $inc: { 'passwordReset.attempts': 1 } },
    )
    return res.status(400).json({ error: invalidCode })
  }

  const passwordHash = await hashPassword(password)
  const updated = await User.updateOne(
    {
      ...matches,
      _id: user._id,
      'passwordReset.expiresAt': { $gt: new Date() },
    },
    {
      $set: { passwordHash },
      $inc: { sessionVersion: 1, mobileSessionVersion: 1 },
      $unset: { passwordReset: '' },
    },
  )
  if (!updated.matchedCount) return res.status(400).json({ error: invalidCode })
  res.set('Cache-Control', 'no-store').status(204).end()
})

module.exports = router
