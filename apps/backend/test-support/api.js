const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const jwt = require('jsonwebtoken')
const mongoose = require('mongoose')
const app = require('../server')

const testMongoUri = process.env.HILT_TEST_MONGODB_URI

async function startApi(t) {
  process.env.JWT_SECRET = randomUUID()
  await mongoose.connect(testMongoUri, {
    dbName: 'hilt_api_test_' + randomUUID(),
  })
  t.after(async () => {
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const origin = 'http://127.0.0.1:' + server.address().port

  return (method, path, { user, token, body } = {}) => {
    const headers = {}
    const bearer =
      token ?? (user && jwt.sign({ sub: user.id }, process.env.JWT_SECRET))
    if (bearer) headers.Authorization = 'Bearer ' + bearer
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(body)
    }
    return fetch(origin + path, { method, headers, body })
  }
}

module.exports = { testMongoUri, startApi }
