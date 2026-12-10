# Global Chat

Aplicación de mensajería en tiempo real: frontend en HTML5, CSS3 y JavaScript puro; backend en Node.js, Express y Socket.IO; datos en MongoDB Atlas. Dos personas en redes y países distintos se comunican a través del servidor público, sin compartir red ni IP.

## Qué incluye

- Cuentas: registro, inicio y cierre de sesión, cierre en todos los dispositivos, recuperación de contraseña por correo (token de un solo uso, 30 min, guardado como hash), cambio de contraseña, perfil con foto, nombre y estado.
- Mensajería: chats individuales y grupales, persistencia en MongoDB, historial paginado, respuestas a un mensaje, eliminación de mensajes propios, indicadores de enviando / enviado / entregado / leído, contador de no leídos, “escribiendo…”, presencia en línea y última conexión, notificaciones del navegador.
- Conectividad: reconexión automática, cola de envío que reintenta al volver la conexión, deduplicación en el servidor por `clientId`, resincronización de mensajes tras reconectar.
- Grupos: crear, renombrar, añadir y quitar participantes, salir; permisos de administrador validados en el backend.
- Seguridad: bcrypt (12 rondas, implementación `bcryptjs`), JWT con revocación por `tokenVersion`, rutas protegidas, validación en frontend y backend, límites de peticiones, Helmet con CSP, CORS restringido, HTTPS forzado en producción, secretos en variables de entorno, búsqueda que nunca expone correos.

## Estructura

```
global-chat/
├── backend/
│   ├── server.js                 Express + Socket.IO + estáticos
│   ├── config/   env.js, db.js
│   ├── models/   User, Conversation, Message
│   ├── controllers/  auth, user, conversation
│   ├── routes/   /api/auth, /api/users, /api/conversations
│   ├── services/ lógica de mensajes y conversaciones (compartida por REST y sockets)
│   ├── sockets/  autenticación, eventos y presencia
│   ├── middleware/ auth, errorHandler
│   └── utils/    validación, tokens, correo, CORS, formato
├── frontend/
│   ├── index.html, login.html, register.html, forgot.html, reset.html
│   ├── css/  styles.css, auth.css, responsive.css
│   ├── js/   config.js, api.js, socket.js, state.js, ui.js, auth.js, app.js, chat.js, contacts.js
│   └── assets/logo.svg
├── .env.example, render.yaml, package.json
```

## 1. Configurar MongoDB Atlas

1. Crea una cuenta en https://www.mongodb.com/cloud/atlas y un clúster gratuito (M0).
2. **Database Access** → añade un usuario con contraseña (rol *Read and write to any database*).
3. **Network Access** → añade `0.0.0.0/0`. Los servicios gratuitos como Render no tienen IP de salida fija, así que es necesario; la protección la da el usuario y la contraseña.
4. **Connect → Drivers** → copia la cadena `mongodb+srv://...`, sustituye `<password>` y añade el nombre de la base antes de `?`, por ejemplo `.../globalchat?retryWrites=true&w=majority`.

Las colecciones e índices (usuarios únicos, historial por conversación, deduplicación) se crean solos al arrancar.

## 2. Ejecutar en local

Requisitos: Node.js 18.18 o superior.

```bash
npm install
cp .env.example .env      # edita MONGODB_URI y JWT_SECRET
npm run dev               # o: npm start
```

Abre http://localhost:4000. El backend sirve también el frontend. Sin SMTP configurado, el enlace de recuperación de contraseña se imprime en la consola del servidor.

Para probar con otro dispositivo de tu misma red usa `http://IP-de-tu-PC:4000`, pero recuerda que eso **no** demuestra el funcionamiento global; para eso hay que desplegar.

## 3. Desplegar en Internet

### Opción recomendada: un solo servicio en Render (API + Socket.IO + frontend)

1. Sube el proyecto a GitHub (el `.gitignore` ya excluye `.env`).
2. En https://render.com → **New → Web Service** → conecta el repositorio.
   - Runtime: Node · Build: `npm install` · Start: `npm start` · Plan: Free · Health check: `/api/health`.
   - O usa **New → Blueprint** con el `render.yaml` incluido.
3. Variables de entorno:
   - `NODE_ENV=production`
   - `MONGODB_URI=` tu cadena de Atlas
   - `JWT_SECRET=` 32+ caracteres aleatorios (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
   - `APP_URL=https://tu-servicio.onrender.com`
   - `SERVE_FRONTEND=true`
   - `SMTP_*` y `MAIL_FROM` para la recuperación de contraseña
4. Abre `https://tu-servicio.onrender.com`. Render termina HTTPS y Socket.IO usa `wss://` automáticamente.

### Opción alternativa: frontend en Netlify o Cloudflare Pages

1. Despliega el backend en Render como arriba, con `SERVE_FRONTEND=false` si quieres.
2. En `frontend/js/config.js` pon `const BACKEND_URL = 'https://tu-servicio.onrender.com';`
3. Publica la carpeta `frontend/` (Netlify: *Add new site → Deploy manually* arrastrando la carpeta, o desde Git con *publish directory* `frontend`; Cloudflare Pages: *Build output directory* `frontend`, sin comando de build).
4. En Render añade `CLIENT_ORIGIN=https://tu-sitio.netlify.app` (varios orígenes separados por comas) y `APP_URL=https://tu-sitio.netlify.app`.

### Correo para recuperar contraseñas

Configura un proveedor SMTP (Brevo, Mailgun, SendGrid, Gmail con contraseña de aplicación…). Sin SMTP en producción la solicitud responde igual por seguridad, pero el correo no se envía y el error queda en el log del servidor. Algunos proveedores de hosting restringen los puertos SMTP en planes gratuitos; si los correos no salen, revisa el log y la documentación de tu plataforma, y usa el puerto 2525 o 465 si tu proveedor de correo lo ofrece.

### Limitaciones de los planes gratuitos (verifica las condiciones actuales en cada proveedor)

- **Render Free**: el servicio se suspende tras unos minutos sin tráfico y el primer acceso posterior puede tardar alrededor de un minuto. Mientras duerme nadie puede chatear; al despertar, los clientes se reconectan solos y sincronizan. Hay un cupo mensual de horas de instancia. No hay disponibilidad garantizada.
- **MongoDB Atlas M0**: almacenamiento limitado (del orden de 512 MB) y recursos compartidos; suficiente para pruebas y grupos pequeños.
- **Netlify / Cloudflare Pages**: sirven archivos estáticos; no pueden alojar el servidor Socket.IO.

Para uso continuo considera un plan de pago sin suspensión por inactividad.

## 4. Validación real (sección 12 del encargo)

Con la app desplegada:

1. Crea la cuenta A en un computador conectado a tu Wi‑Fi.
2. Crea la cuenta B en un teléfono **con datos móviles** (Wi‑Fi apagado) o pide a alguien en otra ciudad/país que se registre.
3. Desde A, “Nueva conversación” → busca `@usuarioB` → envía un mensaje.
4. Comprueba que llega al instante a B, que A ve “entregado” (dos marcas grises) y luego “leído” (dos marcas cian) cuando B abre el chat.
5. Responde desde B, usa “Responder” sobre un mensaje y elimina uno propio.
6. Activa modo avión en B, envía desde A, quita el modo avión: el mensaje aparece y A pasa a “entregado”.
7. Cierra sesión en ambos, vuelve a entrar (incluso desde otro navegador): el historial sigue ahí.
8. Crea una cuenta C y verifica que no ve los chats de A y B.

## 5. API

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | /api/auth/register | Crear cuenta |
| POST | /api/auth/login | Iniciar sesión (correo o usuario) |
| GET | /api/auth/me | Usuario actual |
| POST | /api/auth/logout-all | Cerrar sesión en todos los dispositivos |
| POST | /api/auth/forgot-password | Enviar enlace de recuperación |
| POST | /api/auth/reset-password | Guardar contraseña nueva |
| GET | /api/users/search?q= | Buscar por usuario o nombre |
| PATCH | /api/users/me | Editar perfil |
| POST | /api/users/me/password | Cambiar contraseña |
| GET | /api/conversations | Conversaciones con no leídos |
| POST | /api/conversations/direct | Abrir chat individual |
| POST | /api/conversations/group | Crear grupo |
| PATCH | /api/conversations/:id | Renombrar grupo (admin) |
| POST | /api/conversations/:id/members | Añadir participantes (admin) |
| DELETE | /api/conversations/:id/members/:userId | Quitar participante (admin) o salir |
| GET | /api/conversations/:id/messages?before=&after=&limit= | Historial paginado |
| POST | /api/conversations/:id/messages | Enviar (alternativa REST) |
| POST | /api/conversations/:id/read | Marcar como leído |
| DELETE | /api/conversations/messages/:messageId | Eliminar mensaje propio |

Eventos Socket.IO (cliente → servidor, con confirmación): `message:send`, `messages:read`, `message:delete`, `typing`.
Servidor → cliente: `message:new`, `message:deleted`, `messages:read`, `messages:delivered`, `typing`, `presence`, `conversation:new`, `conversation:updated`, `conversation:removed`, `user:updated`.

## 6. Límites conocidos y siguientes pasos

- **Una sola instancia**: la presencia se guarda en memoria. Para varias instancias añade `@socket.io/redis-adapter` y guarda la presencia en Redis.
- **Sesión en `localStorage`**: el JWT se guarda en el navegador para permitir frontend y backend en dominios distintos. Todo el contenido de usuario se escapa y la CSP bloquea scripts externos, pero si tu frontend y backend comparten dominio puedes migrar a cookies `HttpOnly`.
- **Cola de envío en memoria**: si cierras la pestaña mientras un mensaje aún está “enviando” (sin conexión), ese mensaje se pierde; los confirmados ya están en MongoDB.
- **Sin cifrado de extremo a extremo**: los mensajes viajan cifrados (HTTPS/WSS) y se guardan en texto en la base de datos.
- **Fotos de perfil** redimensionadas a 192 px y guardadas en MongoDB; no hay envío de archivos ni imágenes en los chats.
- **Notificaciones** solo con la pestaña abierta (no hay Web Push con service worker).
- La búsqueda usa expresiones regulares; para muchos miles de usuarios conviene un índice de texto o Atlas Search.
