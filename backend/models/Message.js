const { Schema, model } = require('mongoose');

const messageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, maxlength: 4000, default: '' },
    replyTo: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
    // Id generado por el cliente: permite reintentar sin duplicar mensajes
    clientId: { type: String, required: true, maxlength: 64 },
    deliveredTo: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    readBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    deleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Historial paginado por conversación
messageSchema.index({ conversation: 1, createdAt: -1 });
// Deduplicación en reintentos y reconexiones
messageSchema.index({ sender: 1, clientId: 1 }, { unique: true });

module.exports = model('Message', messageSchema);
