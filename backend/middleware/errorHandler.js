module.exports = function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err.status) return res.status(err.status).json({ error: err.message, field: err.field });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'La solicitud es demasiado grande' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  if (err.name === 'ValidationError') return res.status(400).json({ error: 'Datos inválidos' });
  if (err.name === 'CastError') return res.status(400).json({ error: 'Identificador inválido' });
  console.error('[error]', err);
  res.status(500).json({ error: 'Error interno del servidor' });
};
