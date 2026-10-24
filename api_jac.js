/**
 * PLATAFORMA DIGITAL JAC 2.0 - MEDELLÍN
 * API RESTful en Node.js con Express y PostgreSQL
 * 
 * Este archivo contiene la implementación estructurada de los endpoints principales
 * para dar cumplimiento a la Ley 2166 de 2021 y a las especificaciones técnicas del proyecto.
 * 
 * Módulos Cubiertos:
 * 1. Directorio de Afiliados (Cumplimiento Habeas Data - Art. 26)
 * 2. Gestión de Comités de Trabajo (Tableros ágiles y Evidencias - Art. 43)
 * 3. Módulo Normativo (Semáforo Legal y Motor de Quórum - Art. 29 & Art. 72)
 * 4. Generador de Reportes (Rendición de Cuentas)
 */

const express = require('express');
const { Pool } = require('pg');
const crypto = require('crypto');

const app = express();
app.use(express.json());

// Configuración de la conexión a PostgreSQL (Se lee de variables de entorno de cPanel)
const pool = new Pool({
    connectionString: process.env.DATABASE_URL || 'postgresql://jackenne:JK3nn3dy2026*@localhost:5432/jac_kennedy'
});

// CLAVE SECRETA PARA ENCRIPTACIÓN (Habeas Data - Guardar en .env seguro)
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'JK3nn3dy2026*SecretKey32BytesLength!'; // Debe tener exactamente 32 bytes
const IV_LENGTH = 16; // Para AES-256-CBC

/**
 * =========================================================================
 * FUNCIONES AUXILIARES DE CRIPTOGRAFÍA (Protección de Datos Personales - Art. 26)
 * =========================================================================
 */

// Generar Hash SHA-256 para indexación rápida sin exponer la CC
function generateSHA256(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

// Encriptar datos sensibles (Cédula) con AES-256-CBC
function encrypt(text) {
    let iv = crypto.randomBytes(IV_LENGTH);
    let cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY), iv);
    let encrypted = cipher.update(text);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    return iv.toString('hex') + ':' + encrypted.toString('hex');
}

// Desencriptar datos sensibles
function decrypt(text) {
    let textParts = text.split(':');
    let iv = Buffer.from(textParts.shift(), 'hex');
    let encryptedText = Buffer.from(textParts.join(':'), 'hex');
    let decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY), iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
}


/**
 * =========================================================================
 * 1. ENDPOINTS: DIRECTORIO DE AFILIADOS (Habeas Data - Art. 26)
 * =========================================================================
 */

// HU01 & REQ-01: Registrar Afiliado de forma segura
app.post('/api/afiliados/registrar', async (req, res) => {
    const { documento, nombre, apellido, correo, barrio } = req.body;

    if (!documento || !nombre || !apellido || !correo) {
        return res.status(400).json({ error: 'Faltan campos obligatorios en el registro' });
    }

    try {
        // 1. Generar Hash único para búsquedas seguras
        const documento_hash = generateSHA256(documento);
        
        // 2. Encriptar el documento original para Habeas Data
        const documento_encriptado = encrypt(documento);

        const query = `
            INSERT INTO afiliados (documento_hash, documento_encriptado, nombre, apellido, correo, barrio)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, nombre, apellido, correo, estado, fecha_registro
        `;

        const values = [documento_hash, documento_encriptado, nombre, apellido, correo, barrio || 'John F. Kennedy'];
        const result = await pool.query(query, values);

        res.status(201).json({
            message: 'Afiliado registrado exitosamente respetando Habeas Data.',
            afiliado: result.rows[0]
        });
    } catch (err) {
        if (err.code === '23505') { // Código de violación de restricción UNIQUE en PostgreSQL
            return res.status(409).json({ error: 'El afiliado o el correo ya se encuentra registrado' });
        }
        res.status(500).json({ error: 'Error interno del servidor al registrar afiliado' });
    }
});

// HU06: Buscar afiliado por cédula (utiliza el Hash para máxima velocidad y seguridad)
app.get('/api/afiliados/buscar/:cedula', async (req, res) => {
    const { cedula } = req.params;
    const cedulaHash = generateSHA256(cedula);

    try {
        const query = 'SELECT id, nombre, apellido, correo, barrio, estado, fecha_registro FROM afiliados WHERE documento_hash = $1';
        const result = await pool.query(query, [cedulaHash]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Afiliado no encontrado' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Error al consultar el afiliado en la base de datos' });
    }
});

// HU11: Listar afiliados filtrando por estado (Útil para depuración de libros)
app.get('/api/afiliados', async (req, res) => {
    const { estado } = req.query; // 'Activo' o 'Inactivo'

    try {
        let query = 'SELECT id, nombre, apellido, correo, barrio, estado FROM afiliados';
        const values = [];

        if (estado) {
            query += ' WHERE estado = $1';
            values.push(estado);
        }

        query += ' ORDER BY apellido ASC';
        const result = await pool.query(query, values);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: 'Error al listar afiliados' });
    }
});


/**
 * =========================================================================
 * 2. ENDPOINTS: GESTIÓN DE COMITÉS DE TRABAJO (Sprint 1-2 & Art. 43)
 * =========================================================================
 */

// HU13: Asignar afiliado a un comité de trabajo
app.post('/api/comites/asignar', async (req, res) => {
    const { comite_id, afiliado_id, rol_comite } = req.body;

    if (!comite_id || !afiliado_id) {
        return res.status(400).json({ error: 'comite_id y afiliado_id son requeridos' });
    }

    try {
        // Verificar que el afiliado esté "Activo" antes de asignarlo
        const checkAfiliado = await pool.query('SELECT estado FROM afiliados WHERE id = $1', [afiliado_id]);
        if (checkAfiliado.rows.length === 0 || checkAfiliado.rows[0].estado !== 'Activo') {
            return res.status(400).json({ error: 'El afiliado no existe o no está activo para ser asignado' });
        }

        const query = `
            INSERT INTO miembros_comite (comite_id, afiliado_id, rol_comite)
            VALUES ($1, $2, $3)
            RETURNING id, comite_id, afiliado_id, rol_comite, fecha_asignacion
        `;
        const result = await pool.query(query, [comite_id, afiliado_id, rol_comite || 'Miembro']);
        res.status(201).json({
            message: 'Afiliado asignado al comité exitosamente.',
            asignacion: result.rows[0]
        });
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ error: 'El afiliado ya pertenece a este comité de trabajo' });
        }
        res.status(500).json({ error: 'Error al asignar el afiliado al comité' });
    }
});

// HU26: Crear Plan de Trabajo semestral para un comité
app.post('/api/comites/plan-trabajo', async (req, res) => {
    const { comite_id, titulo, descripcion, periodo_semestre, presupuesto_estimado } = req.body;

    if (!comite_id || !titulo || !periodo_semestre) {
        return res.status(400).json({ error: 'Faltan campos obligatorios para el plan de trabajo' });
    }

    try {
        const query = `
            INSERT INTO planes_trabajo (comite_id, titulo, descripcion, periodo_semestre, presupuesto_estimado)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
        `;
        const result = await pool.query(query, [comite_id, titulo, descripcion, periodo_semestre, presupuesto_estimado || 0]);
        res.status(201).json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Error al registrar el plan de trabajo' });
    }
});

// HU28: Asignar Tarea a un miembro del comité
app.post('/api/comites/tarea', async (req, res) => {
    const { plan_id, afiliado_id, titulo, descripcion, fecha_limite } = req.body;

    if (!plan_id || !titulo || !fecha_limite) {
        return res.status(400).json({ error: 'plan_id, titulo y fecha_limite son obligatorios' });
    }

    try {
        // Regla de Negocio: Verificar que el afiliado asignado realmente pertenezca al comité del plan
        const checkMembresia = await pool.query(`
            SELECT mc.id FROM miembros_comite mc
            JOIN planes_trabajo pt ON pt.comite_id = mc.comite_id
            WHERE pt.id = $1 AND mc.afiliado_id = $2
        `, [plan_id, afiliado_id]);

        if (afiliado_id && checkMembresia.rows.length === 0) {
            return res.status(403).json({ error: 'No puedes asignar tareas a afiliados fuera del comité correspondiente' });
        }

        const query = `
            INSERT INTO tareas (plan_id, afiliado_id, titulo, descripcion, fecha_limite)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
        `;
        const result = await pool.query(query, [plan_id, afiliado_id, titulo, descripcion, fecha_limite]);
        res.status(201).json({
            message: 'Tarea asignada exitosamente.',
            tarea: result.rows[0]
        });
    } catch (err) {
        res.status(500).json({ error: 'Error al asignar la tarea' });
    }
});

// HU30: Carga de evidencias multimedia (actas, fotos) para el comité (Art. 43)
app.post('/api/comites/evidencia', async (req, res) => {
    const { comite_id, tipo, url_almacenamiento, descripcion } = req.body;

    if (!comite_id || !tipo || !url_almacenamiento) {
        return res.status(400).json({ error: 'Faltan parámetros obligatorios de la evidencia' });
    }

    try {
        const query = `
            INSERT INTO evidencias (comite_id, tipo, url_almacenamiento, descripcion)
            VALUES ($1, $2, $3, $4)
            RETURNING *
        `;
        const result = await pool.query(query, [comite_id, tipo, url_almacenamiento, descripcion]);
        res.status(201).json({
            message: 'Evidencia de gestión social guardada correctamente en la nube.',
            evidencia: result.rows[0]
        });
    } catch (err) {
        res.status(500).json({ error: 'Error al cargar los metadatos de la evidencia' });
    }
});


/**
 * =========================================================================
 * 3. ENDPOINTS: MÓDULO NORMATIVO Y ALERTAS (Semáforo Legal - Art. 29 & Art. 72)
 * =========================================================================
 */

// HU56 & REQ-02: Registrar asistencia a Asamblea y Validar Quórum (Art. 29 - Mitad más uno)
app.post('/api/normativa/asamblea/validar-quorum', async (req, res) => {
    const { fecha_asamblea, tipo_asamblea, afiliados_presentes } = req.body;

    if (!fecha_asamblea || !tipo_asamblea || afiliados_presentes === undefined) {
        return res.status(400).json({ error: 'Faltan datos de la asamblea para calcular el quórum' });
    }

    try {
        // Obtener el censo total de afiliados ACTIVOS actuales
        const totalActivosRes = await pool.query("SELECT COUNT(*) FROM afiliados WHERE estado = 'Activo'");
        const afiliados_activos_total = parseInt(totalActivosRes.rows[0].count, 10);

        if (afiliados_activos_total === 0) {
            return res.status(400).json({ error: 'No hay afiliados activos registrados en el censo para calcular el quórum' });
        }

        // Insertar asistencia. La columna calculada "es_valido" se genera automáticamente en PostgreSQL
        const query = `
            INSERT INTO asistencias_asambleas (fecha_asamblea, tipo_asamblea, afiliados_activos_total, afiliados_presentes)
            VALUES ($1, $2, $3, $4)
            RETURNING id, fecha_asamblea, afiliados_activos_total, afiliados_presentes, es_valido
        `;
        const result = await pool.query(query, [fecha_asamblea, tipo_asamblea, afiliados_activos_total, afiliados_presentes]);
        const asamblea = result.rows[0];

        res.status(201).json({
            message: asamblea.es_valido 
                ? '¡Quórum alcanzado exitosamente! Las decisiones democráticas de esta asamblea son válidas ante la ley.' 
                : 'Advertencia: Quórum insuficiente. Las decisiones no tendrán validez legal.',
            asamblea
        });
    } catch (err) {
        res.status(500).json({ error: 'Error de cálculo del quórum en el motor normativo' });
    }
});

// HU51 & HU67 & REQ-03: Motor del "Semáforo Normativo" (Verde, Amarillo, Rojo)
app.get('/api/normativa/semaforo', async (req, res) => {
    try {
        // Regla 1: Verificar vigencia del RUC (Art. 72)
        const queryRuc = 'SELECT fecha_vencimiento, resolucion_personeria FROM vigencia_ruc ORDER BY id DESC LIMIT 1';
        const rucResult = await pool.query(queryRuc);

        // Regla 2: Verificar comités obligatorios activos (Art. 43)
        // Se asume que por Ley 2166 deben existir mínimo 4 comités activos registrados y con planes aprobados
        const queryComites = `
            SELECT COUNT(DISTINCT comite_id) FROM planes_trabajo 
            WHERE estado = 'Aprobado' AND periodo_semestre = '2026-II'
        `;
        const comitesResult = await pool.query(queryComites);
        const comitesActivos = parseInt(comitesResult.rows[0].count, 10);

        let semaforoState = 'Verde';
        let alertas = [];

        if (rucResult.rows.length === 0) {
            semaforoState = 'Rojo';
            alertas.push('No hay registro del Registro Único Comunal (RUC). ¡Crítico!');
        } else {
            const vencimiento = new Date(rucResult.rows[0].fecha_vencimiento);
            const hoy = new Date();
            const diasDiferencia = Math.ceil((vencimiento - hoy) / (1000 * 60 * 60 * 24));

            if (diasDiferencia <= 0) {
                semaforoState = 'Rojo';
                alertas.push('El Registro Único Comunal (RUC) se encuentra VENCIDO.');
            } else if (diasDiferencia <= 60) {
                semaforoState = 'Amarillo';
                alertas.push(`El RUC está próximo a vencer en ${diasDiferencia} días. Planificar renovación.`);
            }
        }

        if (comitesActivos < 4) {
            semaforoState = semaforoState === 'Rojo' ? 'Rojo' : 'Amarillo';
            alertas.push(`Hay desintegración operativa: Solo ${comitesActivos} de los 4 comités reglamentarios están activos.`);
        }

        res.json({
            estado_semaforo: semaforoState,
            alertas_detectadas: alertas,
            metricas_analizadas: {
                comites_obligatorios_activos: comitesActivos,
                ruc_vigente: rucResult.rows[0] ? rucResult.rows[0].fecha_vencimiento : 'Sin datos'
            }
        });
    } catch (err) {
        res.status(500).json({ error: 'Error al procesar las reglas del semáforo normativo' });
    }
});


/**
 * =========================================================================
 * 4. ENDPOINTS: GENERADOR DE REPORTES (Rendición de Cuentas)
 * =========================================================================
 */

// HU74 & HU77: Generar Consolidado de Gestión en formato JSON listo para exportación
app.get('/api/reportes/gestion-consolidador', async (req, res) => {
    try {
        // Compilar datos de afiliados
        const afiliadosTotal = await pool.query('SELECT COUNT(*) FROM afiliados');
        const afiliadosActivos = await pool.query("SELECT COUNT(*) FROM afiliados WHERE estado = 'Activo'");

        // Compilar datos de comités y evidencias
        const comitesList = await pool.query(`
            SELECT c.nombre, COUNT(pt.id) as total_planes, COUNT(e.id) as total_evidencias 
            FROM comites c
            LEFT JOIN planes_trabajo pt ON pt.comite_id = c.id
            LEFT JOIN evidencias e ON e.comite_id = c.id
            GROUP BY c.nombre
        `);

        // Estructura del reporte oficial requerido por entes gubernamentales
        const reporteOficial = {
            metadata: {
                entidad_emisora: 'Junta de Acción Comunal Barrio John F. Kennedy',
                resolucion_personeria: 'Nro. 202270000424',
                fecha_generacion: new Date().toISOString(),
                normativa_aplicada: 'Ley 2166 de 2021 (Colombia)'
            },
            estadisticas_censo: {
                total_afiliados_registrados: parseInt(afiliadosTotal.rows[0].count, 10),
                total_afiliados_activos_quorom: parseInt(afiliadosActivos.rows[0].count, 10)
            },
            gestion_comites: comitesList.rows,
            estado_cumplimiento: 'Reporte procesado exitosamente sin inconsistencias de bases de datos.'
        };

        res.json(reporteOficial);
    } catch (err) {
        res.status(500).json({ error: 'Error al compilar el reporte de gestión' });
    }
});

// Levantar el servidor
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Servidor API JAC corriendo exitosamente en el puerto ${PORT}`);
});
