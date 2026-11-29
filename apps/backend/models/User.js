const mongoose = require('mongoose')

const userSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phoneNumber: {
      type: String,
      default: null,
      trim: true,
    },
    appRole: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
      required: true,
    },
    mobileSessionVersion: { type: Number, default: 0 },
    calendarSubscriptionId: {
      type: String,
      unique: true,
      sparse: true,
      select: false,
    },
    passwordHash: {
      type: String,
      select: false,
    },
  },
  { timestamps: true },
)

module.exports = mongoose.model('User', userSchema)
