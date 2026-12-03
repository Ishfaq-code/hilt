const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto')
const express = require('express')
const requireAuth = require('../middleware/requireAuth')
const User = require('../models/User')
const { calendarFeed } = require('../services/calendarFeed')

const router = express.Router()

function signature(id) {
  return createHmac('sha256', process.env.JWT_SECRET)
    .update('hilt-calendar-subscription:' + id)
    .digest('base64url')
}

function subscriptionPath(user) {
  const id = user?.calendarSubscriptionId
  return id ? '/api/calendar/feed/' + id + '.' + signature(id) + '.ics' : null
}

function currentSubscription(userId) {
  return User.findById(userId).select('calendarSubscriptionId').lean()
}

router.get('/subscription', requireAuth, async (req, res) => {
  const user = await currentSubscription(req.user._id)
  res.set('Cache-Control', 'private, no-store').json({
    path: subscriptionPath(user),
  })
})

router.post('/subscription', requireAuth, async (req, res) => {
  const user = await User.findOneAndUpdate(
    { _id: req.user._id, calendarSubscriptionId: { $exists: false } },
    { $set: { calendarSubscriptionId: randomBytes(16).toString('base64url') } },
    { returnDocument: 'after' },
  )
    .select('calendarSubscriptionId')
    .lean()
  const subscription = user ?? (await currentSubscription(req.user._id))
  res.set('Cache-Control', 'private, no-store').json({
    path: subscriptionPath(subscription),
  })
})

router.delete('/subscription', requireAuth, async (req, res) => {
  await User.updateOne(
    { _id: req.user._id },
    { $unset: { calendarSubscriptionId: '' } },
  )
  res.status(204).end()
})

router.get('/feed/:key.ics', async (req, res) => {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' })

  const match = /^([\w-]{22})\.([\w-]{43})$/.exec(req.params.key)
  if (!match || !process.env.JWT_SECRET) return res.sendStatus(404)
  const [, id, suppliedSignature] = match
  if (
    !timingSafeEqual(Buffer.from(suppliedSignature), Buffer.from(signature(id)))
  )
    return res.sendStatus(404)

  const user = await User.findOne({ calendarSubscriptionId: id }, '_id').lean()
  if (!user) return res.sendStatus(404)

  res.type('text/calendar').send(await calendarFeed(user._id))
})

module.exports = router
