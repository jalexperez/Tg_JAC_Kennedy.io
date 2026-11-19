import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import nodemailer from 'nodemailer';
import pg from 'pg';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 3000);
const databaseUrl = process.env.DATABASE_URL;
const appBaseUrl = process.env.APP_BASE_URL || 'http://localhost:5173';
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || 'uploads');
const tokenSecret = process.env.AUTH_SECRET;
const encryptionSecret = process.env.ENCRYPTION_KEY;
const committeeTypes = ['Salud', 'Obras', 'Educación', 'Participación', 'Deporte', 'Cultura', 'Ambiental', 'Otro'];

if (!databaseUrl) throw new Error('DATABASE_URL must be configured before starting the API.');
if (!tokenSecret || Buffer.byteLength(tokenSecret) < 32) {
  throw new Error('AUTH_SECRET must contain at least 32 bytes.');
}
if (!encryptionSecret || Buffer.byteLength(encryptionSecret) < 16) {
  throw new Error('ENCRYPTION_KEY must contain at least 16 bytes.');
}

const encryptionKey = crypto.createHash('sha256').update(encryptionSecret).digest();
const pool = new Pool({ connectionString: databaseUrl });

fs.mkdirSync(uploadDirectory, { recursive: true });
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => {
    const extensionByMime = {
      'application/pdf': '.pdf',
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'application/msword': '.doc',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    };
    callback(null, `${crypto.randomUUID()}${extensionByMime[file.mimetype]}`);
  },
});
const mediaUpload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const allowed = new Set([
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'video/mp4',
      'video/webm',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]);
    callback(allowed.has(file.mimetype) ? null : new Error('Formato de publicación no permitido.'), allowed.has(file.mimetype));
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const allowed = new Set([
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]);
    callback(allowed.has(file.mimetype) ? null : new Error('Formato de archivo no permitido.'), allowed.has(file.mimetype));
  },
});

function isNonEmptyString(value, maxLength = 200) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function hashDocument(tipoDocumento, document) {
  return crypto.createHash('sha256').update(`${tipoDocumento}:${document.trim().toUpperCase()}`).digest('hex');
}

function encryptDocument(document) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(document, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join('.');
}

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(`${salt.toString('base64url')}:${derivedKey.toString('base64url')}`);
    });
  });
}

function verifyPassword(password, storedHash) {
  const [saltValue, hashValue] = storedHash.split(':');
  if (!saltValue || !hashValue) return Promise.resolve(false);
  const salt = Buffer.from(saltValue, 'base64url');
  const expected = Buffer.from(hashValue, 'base64url');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(derivedKey.length === expected.length && crypto.timingSafeEqual(derivedKey, expected));
    });
  });
}

function createToken(user) {
  const payload = Buffer.from(JSON.stringify({
    sub: String(user.id),
    correo: user.correo,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8,
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', tokenSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function authenticate(req, res, next) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Inicia sesión para continuar.' });
  }
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return res.status(401).json({ error: 'La sesión no es válida.' });

  const expected = crypto.createHmac('sha256', tokenSecret).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(signature, 'base64url');
  } catch {
    return res.status(401).json({ error: 'La sesión no es válida.' });
  }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return res.status(401).json({ error: 'La sesión no es válida.' });
  }
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!claims.sub || !Number.isInteger(claims.exp) || claims.exp <= Date.now() / 1000) {
      return res.status(401).json({ error: 'La sesión venció. Inicia sesión nuevamente.' });
    }
    req.userId = claims.sub;
    return next();
  } catch {
    return res.status(401).json({ error: 'La sesión no es válida.' });
  }
}

function requireRoles(...allowedRoles) {
  return async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT r.nombre
         FROM usuario_roles ur
         JOIN roles r ON r.id = ur.rol_id
         JOIN usuarios u ON u.id = ur.usuario_id
         WHERE ur.usuario_id = $1 AND u.estado = 'Activo'`,
        [req.userId],
      );
      req.userRoles = result.rows.map(({ nombre }) => nombre);
      if (!req.userRoles.some((role) => allowedRoles.includes(role))) {
        return res.status(403).json({ error: 'Tu perfil no tiene permisos para realizar esta operación.' });
      }
      return next();
    } catch (error) {
      return res.status(500).json({ error: errorMessage(error, 'No se pudieron validar los permisos.') });
    }
  };
}

const requireLeadership = requireRoles('Presidente', 'Fiscal', 'Administrador');
const requireAdministrator = requireRoles('Administrador');
const requireDirectoryReader = requireRoles('Presidente', 'Fiscal', 'Administrador', 'Secretario');
const requireDirectoryManager = requireRoles('Presidente', 'Administrador');
const requireCommitteeManager = requireRoles('Presidente', 'Administrador', 'Coordinador');
const requireMinutesManager = requireRoles('Presidente', 'Administrador', 'Coordinador', 'Secretario');

async function hasCommitteeAccess(userId, committeeId) {
  const result = await pool.query(
    `SELECT
       EXISTS (
         SELECT 1 FROM usuario_roles ur
         JOIN roles r ON r.id = ur.rol_id
         JOIN usuarios u ON u.id = ur.usuario_id
         WHERE ur.usuario_id = $1 AND u.estado = 'Activo'
           AND r.nombre IN ('Presidente', 'Fiscal', 'Administrador', 'Coordinador')
       )
       OR EXISTS (
         SELECT 1 FROM miembros_comite mc
         JOIN usuarios u ON u.afiliado_id = mc.afiliado_id
         WHERE u.id = $1 AND u.estado = 'Activo' AND mc.comite_id = $2
       )
       OR EXISTS (
         SELECT 1 FROM tareas t
         JOIN planes_trabajo p ON p.id = t.plan_id
         JOIN usuarios u ON u.afiliado_id = t.afiliado_id
         WHERE u.id = $1 AND u.estado = 'Activo' AND p.comite_id = $2
       ) AS permitido`,
    [userId, committeeId],
  );
  return result.rows[0].permitido;
}

async function isCommitteeManager(userId) {
  const result = await pool.query(
    `SELECT EXISTS (
       SELECT 1 FROM usuario_roles ur
       JOIN roles r ON r.id = ur.rol_id
       JOIN usuarios u ON u.id = ur.usuario_id
       WHERE ur.usuario_id = $1 AND u.estado = 'Activo'
         AND r.nombre IN ('Presidente', 'Administrador', 'Coordinador')
     ) AS permitido`,
    [userId],
  );
  return result.rows[0].permitido;
}

function errorMessage(error, fallback) {
  console.error(fallback, { name: error?.name, code: error?.code, constraint: error?.constraint });
  return fallback;
}

function sendDatabaseError(res, error, fallback) {
  if (error.code === '23505') return res.status(409).json({ error: 'Ya existe un registro con esos datos.' });
  if (error.code === '23503') return res.status(400).json({ error: 'Selecciona un registro relacionado válido.' });
  return res.status(500).json({ error: errorMessage(error, fallback) });
}

function getMailer() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) return null;
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    secure: Number(SMTP_PORT || 587) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    res.status(503).json({ error: errorMessage(error, 'No se pudo conectar con la base de datos.') });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const {
    tipo_documento: documentType, documento: document, nombre, apellido, telefono,
    correo, direccion, barrio, password, tipo_cuenta: accountType, cargo,
  } = req.body;
  const normalizedEmail = typeof correo === 'string' ? correo.trim().toLowerCase() : '';
  if (
    !['CC', 'TI', 'CE', 'PP'].includes(documentType)
    || !isNonEmptyString(document, 40)
    || !isNonEmptyString(nombre, 100)
    || !isNonEmptyString(apellido, 100)
    || normalizedEmail.length > 80
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    || typeof password !== 'string'
    || password.length < 10
    || !['Afiliado', 'Dignatario'].includes(accountType)
    || (accountType === 'Dignatario' && !isNonEmptyString(cargo, 100))
  ) {
    return res.status(400).json({ error: 'Revisa los campos obligatorios. La contraseña debe tener al menos 10 caracteres.' });
  }

  const client = await pool.connect();
  let transactionCommitted = false;
  try {
    const passwordHash = await hashPassword(password);
    await client.query('BEGIN');
    const affiliateResult = await client.query(
      `INSERT INTO afiliados
        (tipo_documento, documento_hash, documento_encriptado, nombre, apellido, telefono, correo, direccion, barrio, estado)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Activo')
       RETURNING id`,
      [
        documentType,
        hashDocument(documentType, document),
        encryptDocument(document),
        nombre.trim(),
        apellido.trim(),
        isNonEmptyString(telefono, 30) ? telefono.trim() : null,
        normalizedEmail,
        isNonEmptyString(direccion, 200) ? direccion.trim() : null,
        isNonEmptyString(barrio, 120) ? barrio.trim() : 'John F. Kennedy',
      ],
    );
    const affiliateId = affiliateResult.rows[0].id;
    const userResult = await client.query(
      `INSERT INTO usuarios (afiliado_id, username, correo, password_hash, estado)
       VALUES ($1, $2, $2, $3, 'Activo')
       RETURNING id`,
      [affiliateId, normalizedEmail, passwordHash],
    );
    const roleResult = await client.query("SELECT id FROM roles WHERE nombre = 'Afiliado'");
    if (roleResult.rowCount !== 1) throw new Error('Required Afiliado role is missing from the database.');
    await client.query('INSERT INTO usuario_roles (usuario_id, rol_id) VALUES ($1, $2)', [userResult.rows[0].id, roleResult.rows[0].id]);

    if (accountType === 'Dignatario') {
      await client.query(
        `INSERT INTO solicitudes_dignatarios (afiliado_id, cargo, estado)
         VALUES ($1, $2, 'Pendiente')`,
        [affiliateId, cargo.trim()],
      );
    }
    await client.query('COMMIT');
    return res.status(201).json({ message: 'Registro creado. Inicia sesión para continuar.' });
  } catch (error) {
    await client.query('ROLLBACK');
    return sendDatabaseError(res, error, 'No se pudo crear el registro.');
  } finally {
    client.release();
  }
});

app.post('/api/auth/login', async (req, res) => {
  const correo = typeof req.body.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const password = req.body.password;
  const requestedScope = req.body.scope;
  const executiveScope = requestedScope === 'directivo';
  const administratorScope = requestedScope === 'administrador';
  if (!correo || typeof password !== 'string') return res.status(400).json({ error: 'Ingresa correo y contraseña.' });
  try {
    const result = await pool.query(
      `SELECT u.id, u.correo, u.password_hash, a.nombre, a.apellido,
              COALESCE(array_agg(DISTINCT r.nombre) FILTER (WHERE r.nombre IS NOT NULL), ARRAY['Afiliado']) AS roles
       FROM usuarios u
       LEFT JOIN afiliados a ON a.id = u.afiliado_id
       LEFT JOIN usuario_roles ur ON ur.usuario_id = u.id
       LEFT JOIN roles r ON r.id = ur.rol_id
       WHERE (lower(u.correo) = $1 OR lower(u.username) = $1) AND u.estado = 'Activo'
       GROUP BY u.id, a.nombre, a.apellido`,
      [correo],
    );
    if (result.rowCount !== 1 || !(await verifyPassword(password, result.rows[0].password_hash))) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }
    const user = result.rows[0];
    if (executiveScope && !user.roles.some((role) => ['Presidente', 'Fiscal', 'Administrador'].includes(role))) {
      return res.status(403).json({ error: 'Esta cuenta no tiene acceso al panel directivo.' });
    }
    if (administratorScope && !user.roles.includes('Administrador')) {
      return res.status(403).json({ error: 'Esta cuenta no tiene permisos de administración de contenido.' });
    }
    const { password_hash: _passwordHash, ...safeUser } = user;
    safeUser.rol = safeUser.roles.join(', ');
    delete safeUser.roles;
    return res.json({ token: createToken(safeUser), usuario: safeUser });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No fue posible iniciar sesión.') });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const correo = typeof req.body.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
  const mailer = getMailer();
  if (!mailer) return res.status(503).json({ error: 'La recuperación por correo no está configurada. Contacta al administrador de la JAC.' });

  const client = await pool.connect();
  let transactionCommitted = false;
  try {
    await client.query('BEGIN');
    const userResult = await client.query("SELECT id FROM usuarios WHERE lower(correo) = $1 AND estado = 'Activo'", [correo]);
    if (userResult.rowCount === 1) {
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      await client.query(
        `INSERT INTO password_reset_tokens (usuario_id, token_hash, expires_at)
         VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '30 minutes')`,
        [userResult.rows[0].id, tokenHash],
      );
      await client.query('COMMIT');
      transactionCommitted = true;
      const resetUrl = new URL('/', appBaseUrl);
      resetUrl.searchParams.set('resetToken', rawToken);
      try {
        await mailer.sendMail({
          from: process.env.SMTP_FROM,
          to: correo,
          subject: 'Recupera tu contraseña | JAC Kennedy',
          text: `Abre este enlace para crear una contraseña nueva. El enlace vence en 30 minutos: ${resetUrl.toString()}`,
          html: `<p>Usa el siguiente enlace para crear una contraseña nueva. Vence en 30 minutos.</p><p><a href="${resetUrl.toString()}">Recuperar contraseña</a></p>`,
        });
      } catch (error) {
        console.error('Password reset email delivery failed:', { code: error?.code, name: error?.name });
        return res.status(502).json({ error: 'No se pudo enviar el correo. Intenta de nuevo más tarde.' });
      }
    } else {
      await client.query('COMMIT');
      transactionCommitted = true;
    }
    return res.json({ message: 'Si el correo está registrado, recibirás instrucciones para recuperar la contraseña.' });
  } catch (error) {
    if (!transactionCommitted) await client.query('ROLLBACK');
    return res.status(500).json({ error: errorMessage(error, 'No se pudo procesar la solicitud de recuperación.') });
  } finally {
    client.release();
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  const { token, password } = req.body;
  if (!isNonEmptyString(token, 200) || typeof password !== 'string' || password.length < 10) {
    return res.status(400).json({ error: 'El enlace no es válido o la contraseña tiene menos de 10 caracteres.' });
  }
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const client = await pool.connect();
  try {
    const passwordHash = await hashPassword(password);
    await client.query('BEGIN');
    const tokenResult = await client.query(
      `SELECT id, usuario_id FROM password_reset_tokens
       WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP
       FOR UPDATE`,
      [tokenHash],
    );
    if (tokenResult.rowCount !== 1) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El enlace de recuperación venció o ya fue usado. Solicita uno nuevo.' });
    }
    await client.query("UPDATE usuarios SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [passwordHash, tokenResult.rows[0].usuario_id]);
    await client.query('UPDATE password_reset_tokens SET consumed_at = CURRENT_TIMESTAMP WHERE usuario_id = $1 AND consumed_at IS NULL', [tokenResult.rows[0].usuario_id]);
    await client.query('COMMIT');
    return res.json({ message: 'Contraseña actualizada.' });
  } catch (error) {
    await client.query('ROLLBACK');
    return res.status(500).json({ error: errorMessage(error, 'No se pudo actualizar la contraseña.') });
  } finally {
    client.release();
  }
});

app.get('/api/resumen', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM afiliados) AS afiliados,
         (SELECT COUNT(*)::int FROM comites WHERE estado = 'Activo') AS comites,
         (SELECT COUNT(*)::int FROM planes_trabajo) AS planes,
         (SELECT COUNT(*)::int FROM asistencias_asambleas) AS asambleas,
         (SELECT COUNT(*)::int FROM evidencias) AS evidencias,
         (SELECT json_build_object('correo', u.correo, 'nombre', a.nombre, 'apellido', a.apellido,
                                   'rol', COALESCE(string_agg(r.nombre, ', '), 'Afiliado'))
          FROM usuarios u
          LEFT JOIN afiliados a ON a.id = u.afiliado_id
          LEFT JOIN usuario_roles ur ON ur.usuario_id = u.id
          LEFT JOIN roles r ON r.id = ur.rol_id
          WHERE u.id = $1
          GROUP BY u.id, a.nombre, a.apellido) AS usuario`,
      [req.userId],
    );
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo cargar el resumen.') });
  }
});

app.get('/api/afiliados', authenticate, requireRoles('Presidente', 'Fiscal', 'Administrador', 'Secretario', 'Coordinador'), async (req, res) => {
  const { q, estado: state, comite_id: committeeValue, identificacion: documentValue, tipo_documento: documentType } = req.query;
  const committeeId = committeeValue ? Number(committeeValue) : null;
  const identifier = typeof documentValue === 'string' ? documentValue.trim() : '';
  if (
    (state && !['Activo', 'Inactivo', 'Retirado'].includes(state))
    || (committeeValue && (!Number.isInteger(committeeId) || committeeId <= 0))
    || (documentType && !['CC', 'TI', 'CE', 'PP'].includes(documentType))
    || (identifier && !isNonEmptyString(identifier, 40))
  ) return res.status(400).json({ error: 'Revisa los filtros del directorio de afiliados.' });
  try {
    const canReadFullDirectory = req.userRoles.some((role) => ['Presidente', 'Fiscal', 'Administrador', 'Secretario'].includes(role));
    if (identifier && !canReadFullDirectory) return res.status(403).json({ error: 'La búsqueda por documento está reservada a los perfiles autorizados del directorio.' });
    const documentHashes = identifier
      ? (documentType ? [hashDocument(documentType, identifier)] : ['CC', 'TI', 'CE', 'PP'].map((type) => hashDocument(type, identifier)))
      : null;
    const result = await pool.query(
      `SELECT a.id, a.nombre, a.apellido,
              CASE WHEN $5::boolean THEN a.correo END AS correo,
              CASE WHEN $5::boolean THEN a.telefono END AS telefono,
              CASE WHEN $5::boolean THEN a.barrio END AS barrio,
              a.estado, a.fecha_registro,
              COALESCE(
                json_agg(DISTINCT jsonb_build_object('id', c.id, 'nombre', c.nombre, 'rol', mc.rol_comite))
                FILTER (WHERE c.id IS NOT NULL),
                '[]'::json
              ) AS comites
       FROM afiliados a
       LEFT JOIN miembros_comite mc ON mc.afiliado_id = a.id
       LEFT JOIN comites c ON c.id = mc.comite_id
       WHERE ($1::text IS NULL OR a.estado = $1)
         AND ($2::text IS NULL OR concat_ws(' ', a.nombre, a.apellido, CASE WHEN $5 THEN a.correo ELSE NULL END) ILIKE '%' || $2 || '%')
         AND ($3::bigint IS NULL OR mc.comite_id = $3)
         AND ($4::text[] IS NULL OR a.documento_hash = ANY($4::text[]))
       GROUP BY a.id
       ORDER BY a.apellido, a.nombre
       LIMIT 500`,
      [state || null, typeof q === 'string' && q.trim() ? q.trim().slice(0, 100) : null, committeeId, documentHashes, canReadFullDirectory],
    );
    return res.json({ afiliados: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar los afiliados.') });
  }
});

app.get('/api/afiliados/ficha/:id', authenticate, requireDirectoryReader, async (req, res) => {
  const affiliateId = Number(req.params.id);
  if (!Number.isInteger(affiliateId) || affiliateId <= 0) return res.status(400).json({ error: 'El identificador del afiliado no es válido.' });
  try {
    const result = await pool.query(
      `SELECT a.id, a.tipo_documento, a.nombre, a.apellido, a.telefono, a.correo,
              a.direccion, a.barrio, a.estado, a.fecha_registro,
              COALESCE(
                json_agg(DISTINCT jsonb_build_object('id', c.id, 'nombre', c.nombre, 'rol', mc.rol_comite))
                FILTER (WHERE c.id IS NOT NULL),
                '[]'::json
              ) AS comites,
              COALESCE(
                array_agg(DISTINCT r.nombre) FILTER (WHERE r.nombre IS NOT NULL),
                ARRAY['Afiliado']
              ) AS roles
       FROM afiliados a
       LEFT JOIN miembros_comite mc ON mc.afiliado_id = a.id
       LEFT JOIN comites c ON c.id = mc.comite_id
       LEFT JOIN usuarios u ON u.afiliado_id = a.id
       LEFT JOIN usuario_roles ur ON ur.usuario_id = u.id
       LEFT JOIN roles r ON r.id = ur.rol_id
       WHERE a.id = $1
       GROUP BY a.id`,
      [affiliateId],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'No se encontró el afiliado.' });
    return res.json({ afiliado: result.rows[0] });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo consultar el afiliado.') });
  }
});

app.post('/api/afiliados', authenticate, requireDirectoryManager, async (req, res) => {
  const { tipo_documento: documentType, documento: document, nombre, apellido, telefono, correo, direccion, barrio } = req.body;
  const normalizedEmail = typeof correo === 'string' ? correo.trim().toLowerCase() : '';
  if (
    !['CC', 'TI', 'CE', 'PP'].includes(documentType)
    || !isNonEmptyString(document, 40)
    || !isNonEmptyString(nombre, 100)
    || !isNonEmptyString(apellido, 100)
    || normalizedEmail.length > 80
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) return res.status(400).json({ error: 'Completa los datos obligatorios del afiliado.' });

  try {
    const result = await pool.query(
      `INSERT INTO afiliados
         (tipo_documento, documento_hash, documento_encriptado, nombre, apellido, telefono, correo, direccion, barrio, estado)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Activo')
       RETURNING id, nombre, apellido, correo, barrio, estado`,
      [
        documentType, hashDocument(documentType, document), encryptDocument(document), nombre.trim(), apellido.trim(),
        isNonEmptyString(telefono, 30) ? telefono.trim() : null, normalizedEmail,
        isNonEmptyString(direccion, 200) ? direccion.trim() : null,
        isNonEmptyString(barrio, 120) ? barrio.trim() : 'John F. Kennedy',
      ],
    );
    return res.status(201).json({ afiliado: result.rows[0], message: 'Afiliado registrado.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo registrar el afiliado.');
  }
});

app.patch('/api/afiliados/:id', authenticate, requireDirectoryManager, async (req, res) => {
  const affiliateId = Number(req.params.id);
  const { nombre, apellido, telefono, direccion, barrio, estado } = req.body;
  if (
    !Number.isInteger(affiliateId) || affiliateId <= 0
    || !isNonEmptyString(nombre, 100) || !isNonEmptyString(apellido, 100)
    || (telefono && !isNonEmptyString(telefono, 30))
    || (direccion && !isNonEmptyString(direccion, 200))
    || !isNonEmptyString(barrio, 120)
    || !['Activo', 'Inactivo', 'Retirado'].includes(estado)
  ) return res.status(400).json({ error: 'Verifica los datos y el estado del afiliado.' });
  try {
    const result = await pool.query(
      `UPDATE afiliados
       SET nombre = $1, apellido = $2, telefono = $3, direccion = $4, barrio = $5, estado = $6
       WHERE id = $7
       RETURNING id, nombre, apellido, correo, telefono, direccion, barrio, estado, fecha_registro`,
      [
        nombre.trim(), apellido.trim(),
        isNonEmptyString(telefono, 30) ? telefono.trim() : null,
        isNonEmptyString(direccion, 200) ? direccion.trim() : null,
        barrio.trim(), estado, affiliateId,
      ],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'No se encontró el afiliado.' });
    return res.json({ afiliado: result.rows[0], message: 'Registro de afiliado actualizado.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo actualizar el afiliado.');
  }
});

app.post('/api/afiliados/:id/roles', authenticate, requireDirectoryManager, async (req, res) => {
  const affiliateId = Number(req.params.id);
  const roleName = req.body.rol;
  if (!Number.isInteger(affiliateId) || affiliateId <= 0 || !isNonEmptyString(roleName, 50)) {
    return res.status(400).json({ error: 'Selecciona un afiliado y un rol válido.' });
  }
  if (req.userRoles.includes('Presidente') && !req.userRoles.includes('Administrador') && !['Dignatario', 'Secretario', 'Coordinador'].includes(roleName)) {
    return res.status(403).json({ error: 'El perfil Presidente puede asignar únicamente Dignatario, Secretario o Coordinador.' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO usuario_roles (usuario_id, rol_id)
       SELECT u.id, r.id
       FROM usuarios u
       JOIN roles r ON r.nombre = $2
       WHERE u.afiliado_id = $1 AND u.estado = 'Activo'
       ON CONFLICT (usuario_id, rol_id) DO NOTHING
       RETURNING usuario_id`,
      [affiliateId, roleName],
    );
    if (result.rowCount !== 1) {
      const account = await pool.query('SELECT 1 FROM usuarios WHERE afiliado_id = $1 AND estado = $2', [affiliateId, 'Activo']);
      if (account.rowCount !== 1) return res.status(409).json({ error: 'El afiliado no tiene una cuenta activa para asignar roles.' });
      const role = await pool.query('SELECT 1 FROM roles WHERE nombre = $1', [roleName]);
      if (role.rowCount !== 1) return res.status(400).json({ error: 'El rol solicitado no existe.' });
      return res.status(409).json({ error: 'La cuenta ya tiene asignado ese rol.' });
    }
    return res.status(201).json({ message: `Rol ${roleName} asignado al afiliado.` });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo asignar el rol.');
  }
});

app.delete('/api/afiliados/:id/roles/:role', authenticate, requireDirectoryManager, async (req, res) => {
  const affiliateId = Number(req.params.id);
  const roleName = req.params.role;
  if (!Number.isInteger(affiliateId) || affiliateId <= 0 || !isNonEmptyString(roleName, 50)) {
    return res.status(400).json({ error: 'El afiliado o el rol no son válidos.' });
  }
  if (req.userRoles.includes('Presidente') && !req.userRoles.includes('Administrador') && !['Dignatario', 'Secretario', 'Coordinador'].includes(roleName)) {
    return res.status(403).json({ error: 'El perfil Presidente no puede retirar este rol.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('jac-kennedy-admin-role'))");
    const target = await client.query(
      `SELECT u.id, r.id AS rol_id
       FROM usuarios u JOIN usuario_roles ur ON ur.usuario_id = u.id
       JOIN roles r ON r.id = ur.rol_id
       WHERE u.afiliado_id = $1 AND u.estado = 'Activo' AND r.nombre = $2`,
      [affiliateId, roleName],
    );
    if (target.rowCount !== 1) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No se encontró la cuenta o el rol asignado.' });
    }
    if (roleName === 'Administrador') {
      const administrators = await client.query(
        `SELECT COUNT(*)::int AS total FROM usuario_roles ur
         JOIN roles r ON r.id = ur.rol_id JOIN usuarios u ON u.id = ur.usuario_id
         WHERE r.nombre = 'Administrador' AND u.estado = 'Activo'`,
      );
      if (administrators.rows[0].total <= 1) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'No se puede retirar el único rol Administrador activo.' });
      }
    }
    await client.query('DELETE FROM usuario_roles WHERE usuario_id = $1 AND rol_id = $2', [target.rows[0].id, target.rows[0].rol_id]);
    await client.query('COMMIT');
    return res.json({ message: `Rol ${roleName} retirado del afiliado.` });
  } catch (error) {
    await client.query('ROLLBACK');
    return sendDatabaseError(res, error, 'No se pudo retirar el rol.');
  } finally {
    client.release();
  }
});

app.get('/api/afiliados/solicitudes-dignatario', authenticate, requireDirectoryManager, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT s.id, s.afiliado_id, a.nombre, a.apellido, a.correo,
              s.cargo, s.estado, s.created_at
       FROM solicitudes_dignatarios s
       JOIN afiliados a ON a.id = s.afiliado_id
       WHERE s.estado = 'Pendiente'
       ORDER BY s.created_at, s.id
       LIMIT 200`,
    );
    return res.json({ solicitudes: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar las solicitudes de dignatario.') });
  }
});

app.patch('/api/afiliados/solicitudes-dignatario/:id', authenticate, requireDirectoryManager, async (req, res) => {
  const requestId = Number(req.params.id);
  const { estado } = req.body;
  if (!Number.isInteger(requestId) || requestId <= 0 || !['Aprobada', 'Rechazada'].includes(estado)) {
    return res.status(400).json({ error: 'Selecciona una solicitud y una decisión válida.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const request = await client.query(
      `SELECT s.id, s.afiliado_id, s.estado, u.id AS usuario_id
       FROM solicitudes_dignatarios s
       JOIN usuarios u ON u.afiliado_id = s.afiliado_id AND u.estado = 'Activo'
       WHERE s.id = $1 AND s.estado = 'Pendiente'
       FOR UPDATE OF s`,
      [requestId],
    );
    if (request.rowCount !== 1) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'La solicitud no existe, ya fue revisada o no tiene una cuenta activa.' });
    }
    if (estado === 'Aprobada') {
      const dignitaryRole = await client.query("SELECT id FROM roles WHERE nombre = 'Dignatario'");
      if (dignitaryRole.rowCount !== 1) throw new Error('Required Dignatario role is missing from the database.');
      await client.query(
        'INSERT INTO usuario_roles (usuario_id, rol_id) VALUES ($1, $2) ON CONFLICT (usuario_id, rol_id) DO NOTHING',
        [request.rows[0].usuario_id, dignitaryRole.rows[0].id],
      );
    }
    const updated = await client.query(
      `UPDATE solicitudes_dignatarios
       SET estado = $1, revisada_por = $2, revisada_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, afiliado_id, cargo, estado, revisada_at`,
      [estado, req.userId, requestId],
    );
    await client.query('COMMIT');
    return res.json({ solicitud: updated.rows[0], message: estado === 'Aprobada' ? 'Solicitud aprobada y rol Dignatario asignado.' : 'Solicitud de dignatario rechazada.' });
  } catch (error) {
    await client.query('ROLLBACK');
    return sendDatabaseError(res, error, 'No se pudo revisar la solicitud.');
  } finally {
    client.release();
  }
});

app.get('/api/comites', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.nombre, c.tipo_comite, c.descripcion, c.estado
       FROM comites c
       WHERE EXISTS (
         SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
         JOIN usuarios active_user ON active_user.id = ur.usuario_id
         WHERE ur.usuario_id = $1 AND active_user.estado = 'Activo'
           AND r.nombre IN ('Presidente', 'Fiscal', 'Administrador', 'Coordinador')
       ) OR EXISTS (
         SELECT 1 FROM miembros_comite mc
         JOIN usuarios member_user ON member_user.afiliado_id = mc.afiliado_id
         WHERE member_user.id = $1 AND member_user.estado = 'Activo'
           AND mc.comite_id = c.id
       ) OR EXISTS (
         SELECT 1 FROM tareas t
         JOIN usuarios assignee ON assignee.afiliado_id = t.afiliado_id
         JOIN planes_trabajo p ON p.id = t.plan_id
         WHERE assignee.id = $1 AND assignee.estado = 'Activo'
           AND p.comite_id = c.id
       )
       ORDER BY c.nombre`,
      [req.userId],
    );
    return res.json({ comites: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar los comités.') });
  }
});

app.get('/api/comites/miembros', authenticate, requireCommitteeManager, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT mc.id, mc.comite_id, c.nombre AS comite_nombre, mc.afiliado_id,
              a.nombre, a.apellido, mc.rol_comite, mc.fecha_asignacion
       FROM miembros_comite mc
       JOIN comites c ON c.id = mc.comite_id
       JOIN afiliados a ON a.id = mc.afiliado_id
       ORDER BY c.nombre, a.apellido, a.nombre`,
    );
    return res.json({ miembros: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar los integrantes de comités.') });
  }
});

app.post('/api/comites/:id/miembros', authenticate, requireCommitteeManager, async (req, res) => {
  const committeeId = Number(req.params.id);
  const affiliateId = Number(req.body.afiliado_id);
  const committeeRole = req.body.rol_comite || 'Miembro';
  if (
    !Number.isInteger(committeeId) || committeeId <= 0
    || !Number.isInteger(affiliateId) || affiliateId <= 0
    || !isNonEmptyString(committeeRole, 50)
  ) return res.status(400).json({ error: 'Selecciona un comité, un afiliado y un rol de comité válidos.' });
  try {
    const result = await pool.query(
      `INSERT INTO miembros_comite (comite_id, afiliado_id, rol_comite)
       SELECT $1, a.id, $3 FROM afiliados a
       JOIN comites c ON c.id = $1 AND c.estado = 'Activo'
       WHERE a.id = $2 AND a.estado = 'Activo'
       RETURNING id, comite_id, afiliado_id, rol_comite, fecha_asignacion`,
      [committeeId, affiliateId, committeeRole.trim()],
    );
    if (result.rowCount !== 1) {
      const exists = await pool.query('SELECT 1 FROM miembros_comite WHERE comite_id = $1 AND afiliado_id = $2', [committeeId, affiliateId]);
      if (exists.rowCount) return res.status(409).json({ error: 'El afiliado ya pertenece a este comité.' });
      return res.status(400).json({ error: 'El comité no existe, está inactivo o el afiliado no está activo.' });
    }
    return res.status(201).json({ miembro: result.rows[0], message: 'Integrante asignado al comité.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo asignar el integrante al comité.');
  }
});

app.delete('/api/comites/:id/miembros/:affiliateId', authenticate, requireCommitteeManager, async (req, res) => {
  const committeeId = Number(req.params.id);
  const affiliateId = Number(req.params.affiliateId);
  if (!Number.isInteger(committeeId) || committeeId <= 0 || !Number.isInteger(affiliateId) || affiliateId <= 0) {
    return res.status(400).json({ error: 'El comité o el afiliado no son válidos.' });
  }
  try {
    const result = await pool.query(
      'DELETE FROM miembros_comite WHERE comite_id = $1 AND afiliado_id = $2 RETURNING id',
      [committeeId, affiliateId],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'No se encontró la asignación del integrante.' });
    return res.json({ message: 'Integrante retirado del comité.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo retirar el integrante del comité.');
  }
});

app.get('/api/comites/planes', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.id, p.comite_id, c.nombre AS comite_nombre, p.titulo,
              p.periodo_semestre, p.estado
       FROM planes_trabajo p
       JOIN comites c ON c.id = p.comite_id
       WHERE EXISTS (
         SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
         JOIN usuarios u ON u.id = ur.usuario_id
         WHERE ur.usuario_id = $1 AND u.estado = 'Activo'
           AND r.nombre IN ('Presidente', 'Fiscal', 'Administrador', 'Coordinador')
       ) OR EXISTS (
         SELECT 1 FROM miembros_comite mc JOIN usuarios u ON u.afiliado_id = mc.afiliado_id
         WHERE u.id = $1 AND u.estado = 'Activo' AND mc.comite_id = p.comite_id
       ) OR EXISTS (
         SELECT 1 FROM tareas t JOIN usuarios u ON u.afiliado_id = t.afiliado_id
         WHERE u.id = $1 AND u.estado = 'Activo' AND t.plan_id = p.id
       )
       ORDER BY p.periodo_semestre DESC, c.nombre, p.titulo`,
      [req.userId],
    );
    return res.json({ planes: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar los planes.') });
  }
});

app.get('/api/comites/tareas', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT t.id, t.plan_id, p.comite_id, t.afiliado_id,
              concat_ws(' ', a.nombre, a.apellido) AS responsable,
              c.nombre AS comite_nombre,
              p.titulo AS plan_titulo, t.titulo, t.descripcion,
              t.fecha_limite, t.estado, t.prioridad
       FROM tareas t
       JOIN planes_trabajo p ON p.id = t.plan_id
       JOIN comites c ON c.id = p.comite_id
       LEFT JOIN afiliados a ON a.id = t.afiliado_id
       WHERE EXISTS (
         SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
         JOIN usuarios u ON u.id = ur.usuario_id
         WHERE ur.usuario_id = $1 AND u.estado = 'Activo'
           AND r.nombre IN ('Presidente', 'Fiscal', 'Administrador', 'Coordinador')
       ) OR EXISTS (
         SELECT 1 FROM miembros_comite mc JOIN usuarios u ON u.afiliado_id = mc.afiliado_id
         WHERE u.id = $1 AND u.estado = 'Activo' AND mc.comite_id = c.id
       ) OR EXISTS (
         SELECT 1 FROM usuarios u
         WHERE u.id = $1 AND u.estado = 'Activo' AND u.afiliado_id = t.afiliado_id
       )
       ORDER BY t.fecha_limite, t.id DESC`,
      [req.userId],
    );
    return res.json({ tareas: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar las actividades.') });
  }
});

app.post('/api/comites/tarea', authenticate, async (req, res) => {
  const { plan_id: planId, afiliado_id: assignedAffiliateId, titulo, descripcion, fecha_limite: dueDate, prioridad = 'Media' } = req.body;
  if (
    !Number.isInteger(Number(planId)) || Number(planId) <= 0
    || !isNonEmptyString(titulo, 200)
    || !isNonEmptyString(dueDate, 10)
    || !['Baja', 'Media', 'Alta'].includes(prioridad)
  ) return res.status(400).json({ error: 'Verifica el plan, título, fecha límite y prioridad.' });
  try {
    if (!(await isCommitteeManager(req.userId))) return res.status(403).json({ error: 'Solo la coordinación, Presidencia o Administración puede crear actividades.' });
    if (assignedAffiliateId && (!Number.isInteger(Number(assignedAffiliateId)) || Number(assignedAffiliateId) <= 0)) {
      return res.status(400).json({ error: 'El afiliado asignado no es válido.' });
    }
    const result = await pool.query(
      `INSERT INTO tareas (plan_id, afiliado_id, titulo, descripcion, fecha_limite, prioridad)
       SELECT p.id, a.id, $3, $4, $5::date, $6
       FROM planes_trabajo p
       LEFT JOIN afiliados a ON a.id = $2 AND a.estado = 'Activo'
       LEFT JOIN miembros_comite mc ON mc.comite_id = p.comite_id AND mc.afiliado_id = a.id
       WHERE p.id = $1 AND ($2::bigint IS NULL OR (a.id IS NOT NULL AND mc.id IS NOT NULL))
       RETURNING id, plan_id, afiliado_id, titulo, fecha_limite, estado, prioridad`,
      [
        Number(planId), assignedAffiliateId ? Number(assignedAffiliateId) : null,
        titulo.trim(), isNonEmptyString(descripcion, 3000) ? descripcion.trim() : null, dueDate, prioridad,
      ],
    );
    if (result.rowCount !== 1) return res.status(400).json({ error: 'El plan o el afiliado asignado no existe o no está activo.' });
    return res.status(201).json({ tarea: result.rows[0], message: 'Actividad registrada.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo registrar la actividad.');
  }
});

app.patch('/api/comites/tarea/:id', authenticate, async (req, res) => {
  const taskId = Number(req.params.id);
  const { estado } = req.body;
  if (!Number.isInteger(taskId) || taskId <= 0 || !['Pendiente', 'En progreso', 'Completada', 'Atrasada'].includes(estado)) {
    return res.status(400).json({ error: 'Selecciona un estado válido para la actividad.' });
  }
  try {
    const task = await pool.query(
      `SELECT p.comite_id FROM tareas t JOIN planes_trabajo p ON p.id = t.plan_id WHERE t.id = $1`,
      [taskId],
    );
    if (task.rowCount !== 1) return res.status(404).json({ error: 'No se encontró la actividad.' });
    if (!(await hasCommitteeAccess(req.userId, task.rows[0].comite_id))) {
      return res.status(403).json({ error: 'Solo integrantes asignados y perfiles autorizados pueden reportar avances en este comité.' });
    }
    const result = await pool.query(
      `UPDATE tareas
       SET estado = $1::varchar,
           fecha_completada = CASE WHEN $1::text = 'Completada' THEN CURRENT_TIMESTAMP ELSE NULL END
       WHERE id = $2
       RETURNING id, estado`,
      [estado, taskId],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'No se encontró la actividad.' });
    return res.json({ tarea: result.rows[0], message: 'Estado de actividad actualizado.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo actualizar la actividad.');
  }
});

app.post('/api/comites', authenticate, async (req, res) => {
  const { nombre, tipo_comite: type, descripcion } = req.body;
  if (!isNonEmptyString(nombre, 150) || !committeeTypes.includes(type)) {
    return res.status(400).json({ error: 'Ingresa un nombre y un área válida para el comité.' });
  }
  try {
    if (!(await isCommitteeManager(req.userId))) return res.status(403).json({ error: 'Solo la coordinación, Presidencia o Administración puede crear comités.' });
    const result = await pool.query(
      `INSERT INTO comites (nombre, tipo_comite, descripcion, estado)
       VALUES ($1, $2, $3, 'Activo')
       RETURNING id, nombre, tipo_comite, estado`,
      [nombre.trim(), type, isNonEmptyString(descripcion, 2000) ? descripcion.trim() : null],
    );
    return res.status(201).json({ comite: result.rows[0], message: 'Comité registrado.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo registrar el comité.');
  }
});

app.post('/api/comites/plan-trabajo', authenticate, async (req, res) => {
  const { comite_id: committeeId, titulo, descripcion, periodo_semestre: period, presupuesto_estimado: budget } = req.body;
  const numericBudget = Number(budget);
  if (
    !Number.isInteger(Number(committeeId)) || Number(committeeId) <= 0
    || !isNonEmptyString(titulo, 200)
    || !/^\d{4}-(I|II)$/.test(period || '')
    || !Number.isFinite(numericBudget) || numericBudget < 0
  ) return res.status(400).json({ error: 'Verifica el comité, título, período y presupuesto.' });
  try {
    if (!(await isCommitteeManager(req.userId))) return res.status(403).json({ error: 'Solo la coordinación, Presidencia o Administración puede gestionar planes.' });
    const result = await pool.query(
      `INSERT INTO planes_trabajo (comite_id, titulo, descripcion, periodo_semestre, presupuesto_estimado)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, comite_id, titulo, periodo_semestre, presupuesto_estimado, estado`,
      [Number(committeeId), titulo.trim(), isNonEmptyString(descripcion, 5000) ? descripcion.trim() : null, period, numericBudget],
    );
    return res.status(201).json({ plan: result.rows[0], message: 'Plan de trabajo registrado.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo registrar el plan de trabajo.');
  }
});

app.get('/api/comites/evidencias', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT e.id, e.comite_id, c.nombre AS comite_nombre, e.tarea_id,
              t.titulo AS tarea_titulo, e.tipo, e.url_almacenamiento,
              e.descripcion, e.created_at, u.correo AS cargada_por
       FROM evidencias e
       JOIN comites c ON c.id = e.comite_id
       LEFT JOIN tareas t ON t.id = e.tarea_id
       LEFT JOIN usuarios u ON u.id = e.subido_por
       WHERE EXISTS (
         SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
         JOIN usuarios active_user ON active_user.id = ur.usuario_id
         WHERE ur.usuario_id = $1 AND active_user.estado = 'Activo'
           AND r.nombre IN ('Presidente', 'Fiscal', 'Administrador', 'Coordinador')
       ) OR EXISTS (
         SELECT 1 FROM miembros_comite mc
         JOIN usuarios member_user ON member_user.afiliado_id = mc.afiliado_id
         WHERE member_user.id = $1 AND member_user.estado = 'Activo'
           AND mc.comite_id = e.comite_id
       ) OR EXISTS (
         SELECT 1 FROM tareas assigned_task
         JOIN usuarios assignee ON assignee.afiliado_id = assigned_task.afiliado_id
         JOIN planes_trabajo assigned_plan ON assigned_plan.id = assigned_task.plan_id
         WHERE assignee.id = $1 AND assignee.estado = 'Activo'
           AND assigned_plan.comite_id = e.comite_id
       )
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT 500`,
      [req.userId],
    );
    return res.json({ evidencias: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar las evidencias.') });
  }
});

app.get('/api/comites/:id/reporte', authenticate, async (req, res) => {
  const committeeId = Number(req.params.id);
  if (!Number.isInteger(committeeId) || committeeId <= 0) return res.status(400).json({ error: 'El comité solicitado no es válido.' });
  try {
    if (!(await hasCommitteeAccess(req.userId, committeeId))) {
      return res.status(403).json({ error: 'Solo integrantes del comité y perfiles autorizados pueden consultar su informe.' });
    }
    const [committee, tasks, evidence, minutes, obligations] = await Promise.all([
      pool.query(
        `SELECT c.id, c.nombre, c.tipo_comite, c.estado,
                COUNT(DISTINCT p.id)::int AS total_planes,
                COUNT(DISTINCT t.id)::int AS total_tareas,
                COUNT(DISTINCT t.id) FILTER (WHERE t.estado = 'Completada')::int AS tareas_completadas
         FROM comites c
         LEFT JOIN planes_trabajo p ON p.comite_id = c.id
         LEFT JOIN tareas t ON t.plan_id = p.id
         WHERE c.id = $1
         GROUP BY c.id`,
        [committeeId],
      ),
      pool.query(
        `SELECT t.titulo, t.estado, t.prioridad, t.fecha_limite,
                t.fecha_completada, concat_ws(' ', a.nombre, a.apellido) AS responsable
         FROM tareas t
         JOIN planes_trabajo p ON p.id = t.plan_id
         LEFT JOIN afiliados a ON a.id = t.afiliado_id
         WHERE p.comite_id = $1
         ORDER BY t.fecha_limite, t.id`,
        [committeeId],
      ),
      pool.query(
        `SELECT e.tipo, e.descripcion, e.url_almacenamiento, e.created_at,
                t.titulo AS actividad, u.correo AS cargada_por
         FROM evidencias e
         LEFT JOIN tareas t ON t.id = e.tarea_id
         LEFT JOIN usuarios u ON u.id = e.subido_por
         WHERE e.comite_id = $1
         ORDER BY e.created_at DESC`,
        [committeeId],
      ),
      pool.query(
        `SELECT numero_acta, fecha_reunion, asunto, compromisos,
                responsable_compromisos, proxima_reunion
         FROM actas_comite WHERE comite_id = $1
         ORDER BY fecha_reunion DESC, id DESC`,
        [committeeId],
      ),
      pool.query(
        `SELECT titulo, fecha_limite, estado, porcentaje_avance,
                referencia_normativa, observaciones
         FROM seguimiento_obligaciones WHERE comite_id = $1
         ORDER BY fecha_limite, id DESC`,
        [committeeId],
      ),
    ]);
    if (committee.rowCount !== 1) return res.status(404).json({ error: 'No se encontró el comité.' });
    return res.json({
      generado_en: new Date().toISOString(),
      comite: committee.rows[0],
      actividades: tasks.rows,
      evidencias: evidence.rows,
      actas: minutes.rows,
      compromisos: obligations.rows,
    });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo generar el informe del comité.') });
  }
});

app.post('/api/comites/evidencia', authenticate, upload.single('archivo'), async (req, res) => {
  const committeeId = Number(req.body.comite_id);
  const taskId = req.body.tarea_id ? Number(req.body.tarea_id) : null;
  const { tipo, descripcion } = req.body;
  if (
    !Number.isInteger(committeeId) || committeeId <= 0
    || (taskId !== null && (!Number.isInteger(taskId) || taskId <= 0))
    || !isNonEmptyString(tipo, 40) || !req.file
  ) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    return res.status(400).json({ error: 'Selecciona un comité, un tipo y un archivo de evidencia válido.' });
  }
  try {
    if (!(await hasCommitteeAccess(req.userId, committeeId))) {
      fs.rmSync(req.file.path, { force: true });
      return res.status(403).json({ error: 'Solo integrantes del comité y perfiles autorizados pueden cargar evidencias.' });
    }
    if (taskId) {
      const task = await pool.query(
        `SELECT 1 FROM tareas t JOIN planes_trabajo p ON p.id = t.plan_id
         WHERE t.id = $1 AND p.comite_id = $2`,
        [taskId, committeeId],
      );
      if (task.rowCount !== 1) {
        fs.rmSync(req.file.path, { force: true });
        return res.status(400).json({ error: 'La actividad seleccionada no pertenece al comité.' });
      }
    }
    const fileUrl = `/api/evidencias/${encodeURIComponent(req.file.filename)}`;
    const result = await pool.query(
      `INSERT INTO evidencias (comite_id, tarea_id, subido_por, tipo, url_almacenamiento, descripcion)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, comite_id, tarea_id, tipo, url_almacenamiento, descripcion, created_at`,
      [committeeId, taskId, req.userId, tipo.trim(), fileUrl, isNonEmptyString(descripcion, 2000) ? descripcion.trim() : null],
    );
    return res.status(201).json({ evidencia: result.rows[0], message: 'Evidencia guardada.' });
  } catch (error) {
    fs.rmSync(req.file.path, { force: true });
    return sendDatabaseError(res, error, 'No se pudo guardar la evidencia.');
  }
});

app.get('/api/publico/contenido', async (req, res) => {
  const { categoria: category } = req.query;
  const allowedCategories = ['Publicidad', 'Eventos del barrio', 'Eventos institucionales'];
  if (category && !allowedCategories.includes(category)) {
    return res.status(400).json({ error: 'Selecciona una categoría de contenido válida.' });
  }
  try {
    const result = await pool.query(
      `SELECT id, categoria, titulo, descripcion, tipo_archivo,
              url_archivo, fecha_evento, created_at
       FROM contenido_publico
       WHERE visible = TRUE AND ($1::text IS NULL OR categoria = $1)
       ORDER BY fecha_evento ASC NULLS LAST, created_at DESC
       LIMIT 100`,
      [category || null],
    );
    return res.json({ publicaciones: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron cargar las publicaciones.') });
  }
});

app.get('/api/publico/contenido/:filename', async (req, res) => {
  const filename = req.params.filename;
  if (path.basename(filename) !== filename || !/^[0-9a-f-]{36}\.(pdf|jpg|jpeg|png|webp|mp4|webm|doc|docx)$/.test(filename)) {
    return res.status(400).json({ error: 'El archivo solicitado no es válido.' });
  }
  try {
    const result = await pool.query(
      `SELECT tipo_archivo FROM contenido_publico
       WHERE visible = TRUE AND url_archivo = $1
       LIMIT 1`,
      [`/api/publico/contenido/${filename}`],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'El archivo no está publicado.' });
    return res.sendFile(path.join(uploadDirectory, filename), (error) => {
      if (error && !res.headersSent) {
        if (error.status === 404) return res.status(404).json({ error: 'No se encontró el archivo publicado.' });
        console.error('Public media download failed:', { code: error.code, name: error.name });
        return res.status(500).json({ error: 'No se pudo cargar el archivo.' });
      }
    });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo validar el archivo publicado.') });
  }
});

app.get('/api/administracion/contenido', authenticate, requireAdministrator, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, categoria, titulo, descripcion, tipo_archivo, url_archivo,
              fecha_evento, visible, created_at
       FROM contenido_publico
       ORDER BY created_at DESC
       LIMIT 200`,
    );
    return res.json({ publicaciones: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar las publicaciones.') });
  }
});

app.post('/api/administracion/contenido', authenticate, requireAdministrator, mediaUpload.single('archivo'), async (req, res) => {
  const { categoria: category, titulo, descripcion, fecha_evento: eventDate } = req.body;
  const categories = ['Publicidad', 'Eventos del barrio', 'Eventos institucionales'];
  if (!categories.includes(category) || !isNonEmptyString(titulo, 200) || !req.file) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    return res.status(400).json({ error: 'Selecciona categoría, título y archivo para la publicación.' });
  }
  if (eventDate && !/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(eventDate)) {
    fs.rmSync(req.file.path, { force: true });
    return res.status(400).json({ error: 'La fecha del evento no es válida.' });
  }
  const typeByMime = {
    'image/jpeg': 'Imagen',
    'image/png': 'Imagen',
    'image/webp': 'Imagen',
    'video/mp4': 'Video',
    'video/webm': 'Video',
    'application/pdf': 'Documento',
    'application/msword': 'Documento',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Documento',
  };
  try {
    const fileUrl = `/api/publico/contenido/${req.file.filename}`;
    const result = await pool.query(
      `INSERT INTO contenido_publico
         (categoria, titulo, descripcion, tipo_archivo, url_archivo, fecha_evento, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, categoria, titulo, descripcion, tipo_archivo, url_archivo,
                 fecha_evento, visible, created_at`,
      [
        category, titulo.trim(),
        isNonEmptyString(descripcion, 5000) ? descripcion.trim() : null,
        typeByMime[req.file.mimetype],
        fileUrl,
        eventDate || null,
        req.userId,
      ],
    );
    return res.status(201).json({ publicacion: result.rows[0], message: 'Publicación cargada y visible en el inicio.' });
  } catch (error) {
    fs.rmSync(req.file.path, { force: true });
    return sendDatabaseError(res, error, 'No se pudo guardar la publicación.');
  }
});

app.patch('/api/administracion/contenido/:id', authenticate, requireAdministrator, async (req, res) => {
  const id = Number(req.params.id);
  const { visible } = req.body;
  if (!Number.isInteger(id) || id <= 0 || typeof visible !== 'boolean') {
    return res.status(400).json({ error: 'El identificador o el estado de publicación no son válidos.' });
  }
  try {
    const result = await pool.query(
      'UPDATE contenido_publico SET visible = $1 WHERE id = $2 RETURNING id, visible',
      [visible, id],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'No se encontró la publicación.' });
    return res.json({ publicacion: result.rows[0], message: visible ? 'Publicación visible.' : 'Publicación oculta.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo cambiar el estado de la publicación.');
  }
});

app.get('/api/evidencias/:filename', authenticate, async (req, res) => {
  const filename = req.params.filename;
  if (path.basename(filename) !== filename || !/^[0-9a-f-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx)$/.test(filename)) {
    return res.status(400).json({ error: 'El archivo solicitado no es válido.' });
  }
  try {
    const result = await pool.query(
      'SELECT comite_id FROM evidencias WHERE url_almacenamiento = $1 LIMIT 1',
      [`/api/evidencias/${filename}`],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'No se encontró el archivo de evidencia.' });
    if (!(await hasCommitteeAccess(req.userId, result.rows[0].comite_id))) {
      return res.status(403).json({ error: 'No tienes acceso a las evidencias de este comité.' });
    }
    return res.sendFile(path.join(uploadDirectory, filename), (error) => {
      if (error && !res.headersSent) {
        if (error.status === 404) return res.status(404).json({ error: 'No se encontró el archivo de evidencia.' });
        console.error('Evidence download failed:', { code: error.code, name: error.name });
        return res.status(500).json({ error: 'No se pudo descargar la evidencia.' });
      }
    });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo validar el acceso a la evidencia.') });
  }
});

app.get('/api/actas/comite', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT a.id, a.comite_id, c.nombre AS comite_nombre, a.numero_acta,
              a.fecha_reunion, a.lugar, a.asunto, a.asistentes, a.orden_dia,
              a.desarrollo, a.compromisos, a.responsable_compromisos,
              a.proxima_reunion, a.created_at, u.correo AS elaborada_por
       FROM actas_comite a
       JOIN comites c ON c.id = a.comite_id
       LEFT JOIN usuarios u ON u.id = a.elaborada_por
       WHERE EXISTS (
         SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
         JOIN usuarios active_user ON active_user.id = ur.usuario_id
         WHERE ur.usuario_id = $1 AND active_user.estado = 'Activo'
           AND r.nombre IN ('Presidente', 'Fiscal', 'Administrador', 'Coordinador', 'Secretario')
       ) OR EXISTS (
         SELECT 1 FROM miembros_comite mc JOIN usuarios member_user ON member_user.afiliado_id = mc.afiliado_id
         WHERE member_user.id = $1 AND member_user.estado = 'Activo' AND mc.comite_id = a.comite_id
       )
       ORDER BY a.fecha_reunion DESC, a.id DESC
       LIMIT 200`,
      [req.userId],
    );
    return res.json({ actas: result.rows });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudieron consultar las actas.') });
  }
});

app.post('/api/actas/comite', authenticate, requireMinutesManager, async (req, res) => {
  const {
    comite_id: committeeId, numero_acta: number, fecha_reunion: meetingDate,
    lugar, asunto, asistentes, orden_dia: agenda, desarrollo, compromisos,
    responsable_compromisos: commitmentsOwner, proxima_reunion: nextMeeting,
  } = req.body;
  const requiredFields = [
    [number, 50], [meetingDate, 10], [lugar, 200], [asunto, 250],
    [asistentes, 5000], [agenda, 5000], [desarrollo, 15000], [compromisos, 10000],
  ];
  if (
    !Number.isInteger(Number(committeeId)) || Number(committeeId) <= 0
    || requiredFields.some(([value, maxLength]) => !isNonEmptyString(value, maxLength))
    || (commitmentsOwner && !isNonEmptyString(commitmentsOwner, 200))
    || (nextMeeting && !isNonEmptyString(nextMeeting, 10))
  ) return res.status(400).json({ error: 'Completa los campos obligatorios del acta.' });
  try {
    const result = await pool.query(
      `INSERT INTO actas_comite
         (comite_id, numero_acta, fecha_reunion, lugar, asunto, asistentes,
          orden_dia, desarrollo, compromisos, responsable_compromisos,
          proxima_reunion, elaborada_por)
       VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11::date, $12)
       RETURNING id, comite_id, numero_acta, fecha_reunion, lugar, asunto,
                 asistentes, orden_dia, desarrollo, compromisos,
                 responsable_compromisos, proxima_reunion, created_at`,
      [
        Number(committeeId), number.trim(), meetingDate, lugar.trim(), asunto.trim(),
        asistentes.trim(), agenda.trim(), desarrollo.trim(), compromisos.trim(),
        isNonEmptyString(commitmentsOwner, 200) ? commitmentsOwner.trim() : null,
        nextMeeting || null, req.userId,
      ],
    );
    return res.status(201).json({ acta: result.rows[0], message: 'Acta de reunión registrada.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo guardar el acta.');
  }
});

app.post('/api/normativa/asamblea/validar-quorum', authenticate, requireRoles('Presidente', 'Administrador', 'Secretario'), async (req, res) => {
  const { fecha_asamblea: date, tipo_asamblea: type, afiliados_presentes: presentValue } = req.body;
  const present = Number(presentValue);
  if (!isNonEmptyString(date, 10) || !['Ordinaria', 'Extraordinaria', 'Electiva'].includes(type) || !Number.isInteger(present) || present < 0) {
    return res.status(400).json({ error: 'Verifica la fecha, el tipo de asamblea y el número de asistentes.' });
  }
  try {
    const result = await pool.query(
      `WITH census AS (
         SELECT COUNT(*)::int AS total FROM afiliados WHERE estado = 'Activo'
       )
       INSERT INTO asistencias_asambleas
         (fecha_asamblea, tipo_asamblea, afiliados_activos_total, afiliados_presentes)
       SELECT $1::date, $2, census.total, $3
       FROM census
       WHERE census.total > 0 AND $3 <= census.total
       RETURNING id, fecha_asamblea, tipo_asamblea, afiliados_activos_total, afiliados_presentes, es_valido`,
      [date, type, present],
    );
    if (result.rowCount !== 1) {
      const census = await pool.query("SELECT COUNT(*)::int AS total FROM afiliados WHERE estado = 'Activo'");
      if (census.rows[0].total === 0) return res.status(400).json({ error: 'No hay afiliados activos para calcular el quórum.' });
      return res.status(400).json({ error: `El número de asistentes no puede superar el censo activo (${census.rows[0].total}).` });
    }
    const assembly = result.rows[0];
    return res.status(201).json({
      asamblea: assembly,
      message: assembly.es_valido ? 'Quórum válido.' : 'Quórum insuficiente.',
    });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo registrar la asamblea.');
  }
});

app.get('/api/normativa/semaforo', authenticate, requireLeadership, async (_req, res) => {
  try {
    const [ruc, committees] = await Promise.all([
      pool.query('SELECT fecha_vencimiento FROM vigencia_ruc ORDER BY id DESC LIMIT 1'),
      pool.query("SELECT COUNT(DISTINCT comite_id)::int AS total FROM planes_trabajo WHERE estado = 'Aprobado'"),
    ]);
    const alerts = [];
    let status = 'Verde';
    const expiry = ruc.rows[0]?.fecha_vencimiento;
    if (!expiry) {
      status = 'Rojo';
      alerts.push('No hay registro de vigencia del RUC.');
    } else {
      const days = Math.ceil((new Date(expiry).getTime() - Date.now()) / 86400000);
      if (days <= 0) { status = 'Rojo'; alerts.push('El RUC está vencido.'); }
      else if (days <= 60) { status = 'Amarillo'; alerts.push(`El RUC vence en ${days} días.`); }
    }
    if (committees.rows[0].total < 4) {
      if (status !== 'Rojo') status = 'Amarillo';
      alerts.push(`Hay planes aprobados para ${committees.rows[0].total} de 4 comités.`);
    }
    return res.json({ estado_semaforo: status, alertas_detectadas: alerts });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo calcular el semáforo normativo.') });
  }
});

app.get('/api/direccion/dashboard', authenticate, requireLeadership, async (_req, res) => {
  try {
    const [committeeResult, obligationResult, summaryResult] = await Promise.all([
      pool.query(
        `SELECT c.id, c.nombre, c.tipo_comite, c.estado,
                COUNT(DISTINCT p.id)::int AS total_planes,
                COUNT(DISTINCT t.id)::int AS total_tareas,
                COUNT(DISTINCT t.id) FILTER (WHERE t.estado = 'Completada')::int AS tareas_completadas,
                COUNT(DISTINCT e.id)::int AS total_evidencias,
                COUNT(DISTINCT a.id)::int AS total_actas,
                CASE WHEN COUNT(DISTINCT t.id) = 0 THEN 0
                     ELSE ROUND(
                       100.0 * COUNT(DISTINCT t.id) FILTER (WHERE t.estado = 'Completada')
                       / COUNT(DISTINCT t.id)
                     )::int
                END AS porcentaje_avance
         FROM comites c
         LEFT JOIN planes_trabajo p ON p.comite_id = c.id
         LEFT JOIN tareas t ON t.plan_id = p.id
         LEFT JOIN evidencias e ON e.comite_id = c.id
         LEFT JOIN actas_comite a ON a.comite_id = c.id
         GROUP BY c.id, c.nombre, c.tipo_comite, c.estado
         ORDER BY c.nombre`,
      ),
      pool.query(
        `SELECT o.id, o.titulo, o.descripcion, o.responsable_tipo,
                o.comite_id, c.nombre AS comite_nombre, o.responsable_cargo,
                o.responsable_nombre, o.referencia_normativa, o.fecha_limite,
                o.estado, o.porcentaje_avance, o.observaciones, o.evidencia_url,
                CASE
                  WHEN o.estado = 'Cumplida' THEN 'Cumplida'
                  WHEN o.fecha_limite < CURRENT_DATE THEN 'Vencida'
                  WHEN o.fecha_limite <= CURRENT_DATE + 30 THEN 'Por vencer'
                  WHEN o.estado = 'En progreso' THEN 'En progreso'
                  ELSE 'Pendiente'
                END AS estado_alerta,
                CASE
                  WHEN o.estado = 'Cumplida' THEN 'Verde'
                  WHEN o.fecha_limite < CURRENT_DATE THEN 'Rojo'
                  WHEN o.fecha_limite <= CURRENT_DATE + 30 THEN 'Amarillo'
                  ELSE 'Verde'
                END AS nivel_alerta
         FROM seguimiento_obligaciones o
         LEFT JOIN comites c ON c.id = o.comite_id
         ORDER BY
           CASE WHEN o.estado <> 'Cumplida' AND o.fecha_limite < CURRENT_DATE THEN 0
                WHEN o.estado <> 'Cumplida' AND o.fecha_limite <= CURRENT_DATE + 30 THEN 1
                WHEN o.estado <> 'Cumplida' THEN 2 ELSE 3 END,
           o.fecha_limite, o.id DESC`,
      ),
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM afiliados) AS afiliados,
           (SELECT COUNT(*)::int FROM comites) AS comites,
           (SELECT COUNT(*)::int FROM planes_trabajo) AS planes,
           (SELECT COUNT(*)::int FROM tareas) AS tareas,
           (SELECT COUNT(*)::int FROM actas_comite) AS actas,
           (SELECT COUNT(*)::int FROM seguimiento_obligaciones
             WHERE estado <> 'Cumplida' AND fecha_limite < CURRENT_DATE) AS obligaciones_vencidas,
           (SELECT COUNT(*)::int FROM seguimiento_obligaciones
             WHERE estado <> 'Cumplida' AND fecha_limite BETWEEN CURRENT_DATE AND CURRENT_DATE + 30) AS obligaciones_por_vencer`,
      ),
    ]);
    return res.json({
      generado_en: new Date().toISOString(),
      resumen: summaryResult.rows[0],
      comites: committeeResult.rows,
      obligaciones: obligationResult.rows,
      referencia_alcance: 'Seguimiento administrativo basado en los registros de la plataforma; no sustituye la interpretación jurídica ni la verificación por la autoridad competente.',
    });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo cargar el panel directivo.') });
  }
});

app.post('/api/direccion/obligaciones', authenticate, requireLeadership, async (req, res) => {
  const {
    titulo, descripcion, responsable_tipo: responsibleType, comite_id: committeeId,
    responsable_cargo: responsibleRole, responsable_nombre: responsibleName,
    referencia_normativa: legalReference, fecha_limite: dueDate,
  } = req.body;
  if (
    !isNonEmptyString(titulo, 200) || !isNonEmptyString(descripcion, 5000)
    || !['Comite', 'Dignatario'].includes(responsibleType)
    || !isNonEmptyString(legalReference, 250)
    || !isNonEmptyString(dueDate, 10)
    || (responsibleType === 'Comite' && (!Number.isInteger(Number(committeeId)) || Number(committeeId) <= 0))
    || (responsibleType === 'Dignatario' && !isNonEmptyString(responsibleRole, 100))
  ) return res.status(400).json({ error: 'Completa responsable, obligación, referencia y fecha límite.' });
  try {
    const result = await pool.query(
      `INSERT INTO seguimiento_obligaciones
         (titulo, descripcion, responsable_tipo, comite_id, responsable_cargo,
          responsable_nombre, referencia_normativa, fecha_limite, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9)
       RETURNING id, titulo, descripcion, responsable_tipo, comite_id,
                 responsable_cargo, responsable_nombre, referencia_normativa,
                 fecha_limite, estado, porcentaje_avance`,
      [
        titulo.trim(), descripcion.trim(), responsibleType,
        responsibleType === 'Comite' ? Number(committeeId) : null,
        responsibleType === 'Dignatario' ? responsibleRole.trim() : null,
        isNonEmptyString(responsibleName, 150) ? responsibleName.trim() : null,
        legalReference.trim(), dueDate, req.userId,
      ],
    );
    return res.status(201).json({ obligacion: result.rows[0], message: 'Compromiso agregado al seguimiento.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo guardar el compromiso.');
  }
});

app.patch('/api/direccion/obligaciones/:id', authenticate, requireLeadership, async (req, res) => {
  const id = Number(req.params.id);
  const { estado, porcentaje_avance: progressValue, observaciones, evidencia_url: evidenceUrl } = req.body;
  const progress = Number(progressValue);
  if (
    !Number.isInteger(id) || id <= 0
    || !['Pendiente', 'En progreso', 'Cumplida'].includes(estado)
    || !Number.isInteger(progress) || progress < 0 || progress > 100
    || (estado === 'Cumplida' && progress !== 100)
    || (estado !== 'Cumplida' && progress === 100)
    || (observaciones !== undefined && observaciones !== null && typeof observaciones !== 'string')
    || (evidenceUrl !== undefined && evidenceUrl !== null && typeof evidenceUrl !== 'string')
  ) return res.status(400).json({ error: 'Verifica el estado, el porcentaje y los campos de seguimiento.' });
  try {
    const result = await pool.query(
      `UPDATE seguimiento_obligaciones
       SET estado = $1,
           porcentaje_avance = $2,
           observaciones = $3,
           evidencia_url = $4
       WHERE id = $5
       RETURNING id, estado, porcentaje_avance, observaciones, evidencia_url`,
      [
        estado, progress,
        typeof observaciones === 'string' && observaciones.trim() ? observaciones.trim().slice(0, 5000) : null,
        typeof evidenceUrl === 'string' && evidenceUrl.trim() ? evidenceUrl.trim().slice(0, 1000) : null,
        id,
      ],
    );
    if (result.rowCount !== 1) return res.status(404).json({ error: 'No se encontró el compromiso.' });
    return res.json({ obligacion: result.rows[0], message: 'Seguimiento de la obligación actualizado.' });
  } catch (error) {
    return sendDatabaseError(res, error, 'No se pudo actualizar el seguimiento.');
  }
});

app.get('/api/reportes/gestion-consolidador', authenticate, requireLeadership, async (_req, res) => {
  try {
    const [people, committees, assemblies, tasks, evidence, obligations] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE estado = 'Activo')::int AS activos,
                COUNT(*) FILTER (WHERE estado = 'Inactivo')::int AS inactivos,
                COUNT(*) FILTER (WHERE estado = 'Retirado')::int AS retirados
         FROM afiliados`,
      ),
      pool.query(
        `SELECT c.id, c.nombre,
                COUNT(DISTINCT p.id)::int AS total_planes,
                COUNT(DISTINCT t.id)::int AS total_tareas,
                COUNT(DISTINCT t.id) FILTER (WHERE t.estado = 'Completada')::int AS tareas_completadas,
                COUNT(DISTINCT e.id)::int AS total_evidencias
         FROM comites c
         LEFT JOIN planes_trabajo p ON p.comite_id = c.id
         LEFT JOIN tareas t ON t.plan_id = p.id
         LEFT JOIN evidencias e ON e.comite_id = c.id
         GROUP BY c.id, c.nombre
         ORDER BY c.nombre`,
      ),
      pool.query(
        `SELECT fecha_asamblea, tipo_asamblea, afiliados_activos_total,
                afiliados_presentes, es_valido
         FROM asistencias_asambleas ORDER BY fecha_asamblea DESC, id DESC LIMIT 500`,
      ),
      pool.query(
        `SELECT t.titulo, c.nombre AS comite, p.titulo AS plan, t.estado,
                t.prioridad, t.fecha_limite, t.fecha_completada,
                concat_ws(' ', a.nombre, a.apellido) AS responsable
         FROM tareas t
         JOIN planes_trabajo p ON p.id = t.plan_id
         JOIN comites c ON c.id = p.comite_id
         LEFT JOIN afiliados a ON a.id = t.afiliado_id
         ORDER BY c.nombre, t.fecha_limite, t.titulo LIMIT 1000`,
      ),
      pool.query(
        `SELECT c.nombre AS comite, t.titulo AS actividad, e.tipo, e.descripcion,
                e.url_almacenamiento, e.created_at, u.correo AS cargada_por
         FROM evidencias e
         JOIN comites c ON c.id = e.comite_id
         LEFT JOIN tareas t ON t.id = e.tarea_id
         LEFT JOIN usuarios u ON u.id = e.subido_por
         ORDER BY e.created_at DESC LIMIT 1000`,
      ),
      pool.query(
        `SELECT o.titulo, o.responsable_tipo, c.nombre AS comite,
                o.responsable_cargo, o.responsable_nombre,
                o.referencia_normativa, o.fecha_limite, o.estado,
                o.porcentaje_avance, o.observaciones, o.evidencia_url
         FROM seguimiento_obligaciones o
         LEFT JOIN comites c ON c.id = o.comite_id
         ORDER BY o.fecha_limite, o.id DESC LIMIT 1000`,
      ),
    ]);
    return res.json({
      metadata: { entidad_emisora: 'Junta de Acción Comunal Barrio John F. Kennedy', fecha_generacion: new Date().toISOString(), normativa_aplicada: 'Ley 2166 de 2021' },
      estadisticas_censo: {
        total_afiliados_registrados: people.rows[0].total,
        total_afiliados_activos: people.rows[0].activos,
        total_afiliados_inactivos: people.rows[0].inactivos,
        total_afiliados_retirados: people.rows[0].retirados,
      },
      gestion_comites: committees.rows,
      asistencia_asambleas: assemblies.rows,
      actividades_y_tareas: tasks.rows,
      repositorio_evidencias: evidence.rows,
      seguimiento_normativo: obligations.rows,
    });
  } catch (error) {
    return res.status(500).json({ error: errorMessage(error, 'No se pudo generar el reporte.') });
  }
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'El archivo supera el límite de carga permitido.' });
  }
  if (error.message === 'Formato de archivo no permitido.' || error.message === 'Formato de publicación no permitido.') {
    return res.status(415).json({ error: error.message });
  }
  console.error('Unhandled API error:', error);
  return res.status(500).json({ error: 'Error interno del servidor.' });
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`JAC Kennedy API listening on port ${port}.`);
});

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
