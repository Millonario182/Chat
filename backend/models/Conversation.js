const { Schema, model } = require('mongoose');

const memberSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
    lastReadAt: { type: Date, default: () => new Date(0) },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const conversationSchema = new Schema(
  {
    type: { type: String, enum: ['direct', 'group'], required: true },
    name: { type: String, trim: true, maxlength: 60 },
    // Clave única "idA:idB" (ordenada) que impide duplicar chats individuales
    directKey: { type: String, unique: true, sparse: true },
    members: { type: [memberSchema], validate: (v) => v.length >= 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    lastMessage: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
    lastActivity: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

conversationSchema.index({ 'members.user': 1, lastActivity: -1 });

module.exports = model('Conversation', conversationSchema);
