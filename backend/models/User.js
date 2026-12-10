const { Schema, model } = require('mongoose');

const userSchema = new Schema(
  {
    username: {
      type: String, required: true, unique: true, lowercase: true, trim: true,
      minlength: 3, maxlength: 20, match: /^[a-z0-9_.]+$/,
    },
    displayName: { type: String, required: true, trim: true, maxlength: 40 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    password: { type: String, required: true, select: false },
    avatar: { type: String, default: '' }, // imagen pequeña (data URL) redimensionada en el cliente
    about: { type: String, default: 'Disponible', maxlength: 140 },
    lastSeen: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0 }, // al incrementarse invalida todas las sesiones
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

userSchema.index({ displayName: 1 });

userSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id), username: this.username, displayName: this.displayName,
    avatar: this.avatar || '', about: this.about || '', lastSeen: this.lastSeen || null,
  };
};

userSchema.methods.toPrivate = function toPrivate() {
  return { ...this.toPublic(), email: this.email, createdAt: this.createdAt };
};

module.exports = model('User', userSchema);
