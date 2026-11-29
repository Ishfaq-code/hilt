const { Resend } = require('resend')

async function sendEmail(email, subject, text) {
  const { RESEND_API_KEY, EMAIL_FROM } = process.env
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    throw new Error('Email delivery is not configured.')
  }

  const resend = new Resend(RESEND_API_KEY)
  const { error } = await resend.emails.send({
    from: EMAIL_FROM,
    to: email,
    subject,
    text,
  })
  if (error) throw new Error(`Resend delivery failed: ${error.message}`)
}

function sendVerificationCode(email, code) {
  return sendEmail(
    email,
    'Your Hilt verification code',
    `Your Hilt verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
  )
}

function sendPasswordResetCode(email, code) {
  return sendEmail(
    email,
    'Reset your Hilt password',
    `Your Hilt password reset code is ${code}. It expires in 10 minutes. If you did not request a password reset, you can ignore this email.`,
  )
}

module.exports = { sendVerificationCode, sendPasswordResetCode }
