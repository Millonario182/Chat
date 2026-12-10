const mongoose = require('mongoose');

module.exports = async function connectDB(uri) {
  mongoose.set('strictQuery', true);
  mongoose.connection.on('disconnected', () => console.warn('[db] MongoDB desconectado'));
  mongoose.connection.on('reconnected', () => console.log('[db] MongoDB reconectado'));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log('[db] Conectado a MongoDB');
};
