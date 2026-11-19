-- Esquema PostgreSQL para la plataforma de la JAC Kennedy.
-- Ejecutar este archivo al inicializar una base nueva o para aplicar las columnas faltantes.

CREATE TABLE IF NOT EXISTS public.afiliados (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo_documento VARCHAR(20) NOT NULL,
    documento_hash VARCHAR(128) NOT NULL UNIQUE,
    documento_encriptado TEXT NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL,
    apellido VARCHAR(100) NOT NULL,
    telefono VARCHAR(30),
    correo VARCHAR(150) NOT NULL UNIQUE,
    direccion VARCHAR(200),
    barrio VARCHAR(120) NOT NULL DEFAULT 'John F. Kennedy',
    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    estado VARCHAR(20) NOT NULL DEFAULT 'Activo'
        CHECK (estado IN ('Activo', 'Inactivo', 'Retirado')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.afiliados ADD COLUMN IF NOT EXISTS tipo_documento VARCHAR(20);
ALTER TABLE public.afiliados ADD COLUMN IF NOT EXISTS telefono VARCHAR(30);
ALTER TABLE public.afiliados ADD COLUMN IF NOT EXISTS direccion VARCHAR(200);
ALTER TABLE public.afiliados ADD COLUMN IF NOT EXISTS barrio VARCHAR(120) NOT NULL DEFAULT 'John F. Kennedy';
ALTER TABLE public.afiliados ADD COLUMN IF NOT EXISTS fecha_registro TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE public.afiliados ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE public.afiliados ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS idx_afiliados_estado ON public.afiliados(estado);
CREATE INDEX IF NOT EXISTS idx_afiliados_correo ON public.afiliados(correo);

CREATE TABLE IF NOT EXISTS public.comites (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    tipo_comite VARCHAR(60) NOT NULL DEFAULT 'General',
    estado VARCHAR(30) NOT NULL DEFAULT 'Activo'
        CHECK (estado IN ('Activo', 'Inactivo', 'Suspendido')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.comites ADD COLUMN IF NOT EXISTS descripcion TEXT;
ALTER TABLE public.comites ADD COLUMN IF NOT EXISTS tipo_comite VARCHAR(60) NOT NULL DEFAULT 'General';
ALTER TABLE public.comites ADD COLUMN IF NOT EXISTS estado VARCHAR(30) NOT NULL DEFAULT 'Activo';
ALTER TABLE public.comites ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE public.comites ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX IF NOT EXISTS idx_comites_nombre_unique ON public.comites (lower(nombre));

CREATE TABLE IF NOT EXISTS public.miembros_comite (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    comite_id BIGINT NOT NULL REFERENCES public.comites(id) ON DELETE CASCADE,
    afiliado_id BIGINT NOT NULL REFERENCES public.afiliados(id) ON DELETE CASCADE,
    rol_comite VARCHAR(50) NOT NULL DEFAULT 'Miembro',
    fecha_asignacion TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (comite_id, afiliado_id)
);

CREATE TABLE IF NOT EXISTS public.planes_trabajo (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    comite_id BIGINT NOT NULL REFERENCES public.comites(id) ON DELETE CASCADE,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT,
    periodo_semestre VARCHAR(20) NOT NULL,
    presupuesto_estimado NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (presupuesto_estimado >= 0),
    estado VARCHAR(30) NOT NULL DEFAULT 'Borrador'
        CHECK (estado IN ('Borrador', 'Aprobado', 'En ejecucion', 'Finalizado')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.tareas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    plan_id BIGINT NOT NULL REFERENCES public.planes_trabajo(id) ON DELETE CASCADE,
    afiliado_id BIGINT REFERENCES public.afiliados(id) ON DELETE SET NULL,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT,
    fecha_limite DATE NOT NULL,
    estado VARCHAR(30) NOT NULL DEFAULT 'Pendiente'
        CHECK (estado IN ('Pendiente', 'En progreso', 'Completada', 'Atrasada')),
    fecha_completada TIMESTAMPTZ,
    prioridad VARCHAR(20) NOT NULL DEFAULT 'Media'
        CHECK (prioridad IN ('Baja', 'Media', 'Alta')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.evidencias (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    comite_id BIGINT NOT NULL REFERENCES public.comites(id) ON DELETE CASCADE,
    tarea_id BIGINT REFERENCES public.tareas(id) ON DELETE SET NULL,
    subido_por BIGINT,
    tipo VARCHAR(40) NOT NULL,
    url_almacenamiento TEXT NOT NULL,
    descripcion TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.evidencias ADD COLUMN IF NOT EXISTS tarea_id BIGINT REFERENCES public.tareas(id) ON DELETE SET NULL;
ALTER TABLE public.evidencias ADD COLUMN IF NOT EXISTS subido_por BIGINT;

CREATE TABLE IF NOT EXISTS public.vigencia_ruc (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha_vencimiento DATE NOT NULL,
    resolucion_personeria VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.asistencias_asambleas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha_asamblea DATE NOT NULL,
    tipo_asamblea VARCHAR(60) NOT NULL,
    afiliados_activos_total INTEGER NOT NULL CHECK (afiliados_activos_total >= 0),
    afiliados_presentes INTEGER NOT NULL CHECK (
        afiliados_presentes >= 0 AND afiliados_presentes <= afiliados_activos_total
    ),
    es_valido BOOLEAN GENERATED ALWAYS AS (
        afiliados_presentes >= ((afiliados_activos_total / 2) + 1)
    ) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.roles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    descripcion TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.usuarios (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    afiliado_id BIGINT UNIQUE REFERENCES public.afiliados(id) ON DELETE SET NULL,
    username VARCHAR(80) NOT NULL UNIQUE,
    correo VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'Activo'
        CHECK (estado IN ('Activo', 'Inactivo', 'Bloqueado')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS correo VARCHAR(150);
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE public.usuarios SET correo = username WHERE correo IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_correo_unique ON public.usuarios (lower(correo));

CREATE TABLE IF NOT EXISTS public.usuario_roles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    rol_id BIGINT NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    UNIQUE (usuario_id, rol_id)
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_evidencias_subido_por'
          AND conrelid = 'public.evidencias'::regclass
    ) THEN
        ALTER TABLE public.evidencias
            ADD CONSTRAINT fk_evidencias_subido_por
            FOREIGN KEY (subido_por) REFERENCES public.usuarios(id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.solicitudes_dignatarios (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    afiliado_id BIGINT NOT NULL REFERENCES public.afiliados(id) ON DELETE CASCADE,
    cargo VARCHAR(100) NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'Pendiente'
        CHECK (estado IN ('Pendiente', 'Aprobada', 'Rechazada')),
    revisada_por BIGINT REFERENCES public.usuarios(id) ON DELETE SET NULL,
    revisada_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.solicitudes_dignatarios ADD COLUMN IF NOT EXISTS revisada_por BIGINT REFERENCES public.usuarios(id) ON DELETE SET NULL;
ALTER TABLE public.solicitudes_dignatarios ADD COLUMN IF NOT EXISTS revisada_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.seguimiento_obligaciones (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT NOT NULL,
    responsable_tipo VARCHAR(20) NOT NULL
        CHECK (responsable_tipo IN ('Comite', 'Dignatario')),
    comite_id BIGINT REFERENCES public.comites(id) ON DELETE SET NULL,
    responsable_cargo VARCHAR(100),
    responsable_nombre VARCHAR(150),
    referencia_normativa VARCHAR(250) NOT NULL,
    fecha_limite DATE NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'Pendiente'
        CHECK (estado IN ('Pendiente', 'En progreso', 'Cumplida')),
    porcentaje_avance SMALLINT NOT NULL DEFAULT 0
        CHECK (porcentaje_avance BETWEEN 0 AND 100),
    observaciones TEXT,
    evidencia_url TEXT,
    creado_por BIGINT REFERENCES public.usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_obligacion_responsable
        CHECK (
            (responsable_tipo = 'Comite' AND comite_id IS NOT NULL)
            OR (responsable_tipo = 'Dignatario' AND responsable_cargo IS NOT NULL)
        ),
    CONSTRAINT chk_obligacion_cumplida
        CHECK (estado <> 'Cumplida' OR porcentaje_avance = 100)
);

CREATE TABLE IF NOT EXISTS public.actas_comite (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    comite_id BIGINT NOT NULL REFERENCES public.comites(id) ON DELETE CASCADE,
    numero_acta VARCHAR(50) NOT NULL,
    fecha_reunion DATE NOT NULL,
    lugar VARCHAR(200) NOT NULL,
    asunto VARCHAR(250) NOT NULL,
    asistentes TEXT NOT NULL,
    orden_dia TEXT NOT NULL,
    desarrollo TEXT NOT NULL,
    compromisos TEXT NOT NULL,
    responsable_compromisos VARCHAR(200),
    proxima_reunion DATE,
    elaborada_por BIGINT REFERENCES public.usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (comite_id, numero_acta)
);

CREATE TABLE IF NOT EXISTS public.contenido_publico (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    categoria VARCHAR(40) NOT NULL
        CHECK (categoria IN ('Publicidad', 'Eventos del barrio', 'Eventos institucionales')),
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT,
    tipo_archivo VARCHAR(20) NOT NULL
        CHECK (tipo_archivo IN ('Imagen', 'Video', 'Documento')),
    url_archivo TEXT NOT NULL,
    fecha_evento TIMESTAMPTZ,
    visible BOOLEAN NOT NULL DEFAULT TRUE,
    creado_por BIGINT REFERENCES public.usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_afiliados_updated_at ON public.afiliados;
CREATE TRIGGER trg_afiliados_updated_at
BEFORE UPDATE ON public.afiliados
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_comites_updated_at ON public.comites;
CREATE TRIGGER trg_comites_updated_at
BEFORE UPDATE ON public.comites
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_planes_trabajo_updated_at ON public.planes_trabajo;
CREATE TRIGGER trg_planes_trabajo_updated_at
BEFORE UPDATE ON public.planes_trabajo
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_tareas_updated_at ON public.tareas;
CREATE TRIGGER trg_tareas_updated_at
BEFORE UPDATE ON public.tareas
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_vigencia_ruc_updated_at ON public.vigencia_ruc;
CREATE TRIGGER trg_vigencia_ruc_updated_at
BEFORE UPDATE ON public.vigencia_ruc
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_usuarios_updated_at ON public.usuarios;
CREATE TRIGGER trg_usuarios_updated_at
BEFORE UPDATE ON public.usuarios
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_seguimiento_obligaciones_updated_at ON public.seguimiento_obligaciones;
CREATE TRIGGER trg_seguimiento_obligaciones_updated_at
BEFORE UPDATE ON public.seguimiento_obligaciones
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_miembros_comite_comite_id ON public.miembros_comite(comite_id);
CREATE INDEX IF NOT EXISTS idx_miembros_comite_afiliado_id ON public.miembros_comite(afiliado_id);
CREATE INDEX IF NOT EXISTS idx_planes_trabajo_comite_id ON public.planes_trabajo(comite_id);
CREATE INDEX IF NOT EXISTS idx_tareas_plan_id ON public.tareas(plan_id);
CREATE INDEX IF NOT EXISTS idx_tareas_afiliado_id ON public.tareas(afiliado_id);
CREATE INDEX IF NOT EXISTS idx_evidencias_comite_id ON public.evidencias(comite_id);
CREATE INDEX IF NOT EXISTS idx_evidencias_tarea_id ON public.evidencias(tarea_id);
CREATE INDEX IF NOT EXISTS idx_asistencias_asambleas_fecha ON public.asistencias_asambleas(fecha_asamblea);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_usuario ON public.password_reset_tokens(usuario_id);
CREATE INDEX IF NOT EXISTS idx_seguimiento_obligaciones_comite ON public.seguimiento_obligaciones(comite_id);
CREATE INDEX IF NOT EXISTS idx_seguimiento_obligaciones_vencimiento ON public.seguimiento_obligaciones(fecha_limite);
CREATE INDEX IF NOT EXISTS idx_actas_comite_fecha ON public.actas_comite(comite_id, fecha_reunion DESC);
CREATE INDEX IF NOT EXISTS idx_contenido_publico_categoria ON public.contenido_publico(categoria, visible, created_at DESC);

INSERT INTO public.roles (nombre, descripcion)
VALUES
    ('Afiliado', 'Participa en los procesos de la Junta de Acción Comunal'),
    ('Dignatario', 'Dignatario cuya calidad debe ser validada por la JAC'),
    ('Administrador', 'Administra la plataforma'),
    ('Presidente', 'Coordina la Junta de Acción Comunal'),
    ('Fiscal', 'Realiza vigilancia fiscal de la Junta de Acción Comunal'),
    ('Secretario', 'Gestiona actas y registros'),
    ('Coordinador', 'Coordina los comités y sus planes')
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO public.comites (nombre, descripcion, tipo_comite)
VALUES
    ('Comité de Salud', 'Gestión de salud comunitaria y bienestar social.', 'Salud'),
    ('Comité de Obras', 'Acompañamiento a obras y mantenimiento del barrio.', 'Obras'),
    ('Comité de Educación', 'Promoción de actividades educativas y culturales.', 'Educación'),
    ('Comité de Participación', 'Fortalecimiento de la participación comunitaria.', 'Participación')
ON CONFLICT DO NOTHING;

SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
