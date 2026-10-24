
CREATE TABLE public.afiliados (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    tipo_documento VARCHAR(20) NOT NULL,
    numero_documento VARCHAR(30) NOT NULL UNIQUE,

    nombres VARCHAR(100) NOT NULL,
    apellidos VARCHAR(100) NOT NULL,

    telefono VARCHAR(30),
    correo VARCHAR(150),
    direccion VARCHAR(200),

    fecha_afiliacion DATE NOT NULL DEFAULT CURRENT_DATE,

    estado VARCHAR(20) NOT NULL DEFAULT 'ACTIVO'
        CHECK (estado IN ('ACTIVO', 'INACTIVO', 'RETIRADO')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.afiliados (
    tipo_documento,
    numero_documento,
    nombres,
    apellidos,
    telefono,
    correo,
    direccion
)
VALUES (
    'CC',
    'TEST-0001',
    'Afiliado',
    'De Prueba',
    '3000000000',
    'prueba@example.com',
    'Dirección de prueba'
);

SELECT
    id,
    tipo_documento,
    numero_documento,
    nombres,
    apellidos,
    telefono,
    correo,
    fecha_afiliacion,
    estado
FROM public.afiliados
ORDER BY id;
