import { jsPDF } from 'jspdf';

const MARGIN = 25.4;
const CONTENT_WIDTH = 159.2;
const LINE_HEIGHT = 8.5;

function formattedDate(value = new Date()) {
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

function newDocument() {
  return new jsPDF({ format: 'letter', unit: 'mm', orientation: 'portrait' });
}

function addPageNumber(document, number) {
  document.setFont('times', 'normal');
  document.setFontSize(10);
  document.text(String(number), 190.6, 18, { align: 'right' });
}

function ensureSpace(document, y, height, pageNumber) {
  if (y + height > 254) {
    document.addPage();
    addPageNumber(document, pageNumber.value + 1);
    pageNumber.value += 1;
    return 32;
  }
  return y;
}

function addParagraph(document, text, y, pageNumber, { indent = 12.7, bold = false } = {}) {
  const lines = document.splitTextToSize(String(text || 'Sin información registrada.'), CONTENT_WIDTH - indent);
  y = ensureSpace(document, y, lines.length * LINE_HEIGHT, pageNumber);
  document.setFont('times', bold ? 'bold' : 'normal');
  document.setFontSize(12);
  document.text(lines, MARGIN + indent, y, { lineHeightFactor: 2 });
  return y + lines.length * LINE_HEIGHT + 3;
}

function addHeading(document, text, y, pageNumber, { centered = false } = {}) {
  y = ensureSpace(document, y, 15, pageNumber);
  document.setFont('times', 'bold');
  document.setFontSize(12);
  document.text(text, centered ? 105.8 : MARGIN, y, { align: centered ? 'center' : 'left' });
  return y + 11;
}

function addTable(document, title, headers, rows, y, pageNumber) {
  y = addHeading(document, title, y, pageNumber);
  const columnWidth = CONTENT_WIDTH / headers.length;
  const cells = [headers, ...rows];
  document.setFontSize(9);

  cells.forEach((row, rowIndex) => {
    const wrapped = row.map((cell) => document.splitTextToSize(String(cell ?? '—'), columnWidth - 5));
    const rowHeight = Math.max(9, ...wrapped.map((lines) => lines.length * 4.2 + 4));
    y = ensureSpace(document, y, rowHeight, pageNumber);
    if (y === 32 && rowIndex > 0) {
      document.setFont('times', 'bold');
      document.setFontSize(9);
      let headerX = MARGIN;
      headers.forEach((heading) => {
        document.text(document.splitTextToSize(heading, columnWidth - 5), headerX + 2, y + 4);
        headerX += columnWidth;
      });
      y += 10;
    }

    document.setDrawColor(120, 120, 120);
    document.setLineWidth(rowIndex === 0 || rowIndex === cells.length - 1 ? 0.4 : 0.15);
    document.line(MARGIN, y, MARGIN + CONTENT_WIDTH, y);
    document.setFont('times', rowIndex === 0 ? 'bold' : 'normal');
    let x = MARGIN;
    wrapped.forEach((lines) => {
      document.text(lines, x + 2, y + 5, { lineHeightFactor: 1.15 });
      x += columnWidth;
    });
    y += rowHeight;
  });
  document.setDrawColor(120, 120, 120);
  document.setLineWidth(0.4);
  document.line(MARGIN, y, MARGIN + CONTENT_WIDTH, y);
  return y + 7;
}

function addProgressChart(document, committees, y, pageNumber) {
  y = addHeading(document, 'Avance de actividades por comité', y, pageNumber);
  if (committees.length === 0) {
    return addParagraph(document, 'No hay comités registrados en el período consultado.', y, pageNumber);
  }

  document.setFont('times', 'normal');
  document.setFontSize(10);
  committees.forEach((committee) => {
    y = ensureSpace(document, y, 14, pageNumber);
    const label = `${committee.nombre}: ${committee.porcentaje_avance}% (${committee.tareas_completadas}/${committee.total_tareas} actividades completas)`;
    document.text(document.splitTextToSize(label, CONTENT_WIDTH), MARGIN, y);
    y += 5.5;
    const barX = MARGIN;
    const barWidth = CONTENT_WIDTH;
    document.setFillColor(232, 237, 228);
    document.roundedRect(barX, y, barWidth, 3.5, 1.5, 1.5, 'F');
    const percentage = Math.min(100, Math.max(0, Number(committee.porcentaje_avance) || 0));
    if (percentage) {
      document.setFillColor(48, 113, 76);
      document.roundedRect(barX, y, Math.max(2, barWidth * percentage / 100), 3.5, 1.5, 1.5, 'F');
    }
    y += 10;
  });
  return y + 2;
}

function addReportTitlePage(document, title, generatedAt) {
  addPageNumber(document, 1);
  document.setFont('times', 'bold');
  document.setFontSize(18);
  document.text(document.splitTextToSize(title, 145), 105.8, 72, { align: 'center', lineHeightFactor: 1.5 });
  document.setFont('times', 'normal');
  document.setFontSize(12);
  document.text('Junta de Acción Comunal John F. Kennedy', 105.8, 116, { align: 'center' });
  document.text('Medellín, Colombia', 105.8, 124, { align: 'center' });
  document.text('Informe institucional de seguimiento', 105.8, 132, { align: 'center' });
  document.text(formattedDate(generatedAt), 105.8, 140, { align: 'center' });
  document.setFontSize(10);
  document.text('Datos generados a partir de los registros disponibles en la plataforma.', 105.8, 171, { align: 'center' });
}

export function downloadApaManagementReport(report) {
  const document = newDocument();
  const generatedAt = report.generado_en || new Date().toISOString();
  addReportTitlePage(document, 'Informe de avances de comités y seguimiento de compromisos', generatedAt);

  document.addPage();
  const pageNumber = { value: 2 };
  addPageNumber(document, pageNumber.value);
  let y = 33;
  y = addHeading(document, 'Resumen', y, pageNumber, { centered: true });
  y = addParagraph(
    document,
    `Este informe presenta una instantánea del avance registrado en ${report.comites?.length || 0} comités y el estado de los compromisos de gestión ingresados en la plataforma. Los porcentajes de avance corresponden a actividades marcadas como completadas sobre el total de actividades registradas para cada comité. Un comité sin actividades se informa como sin datos de avance y no se interpreta como cumplimiento.`,
    y,
    pageNumber,
  );
  y = addParagraph(document, report.referencia_alcance, y, pageNumber);
  y = addHeading(document, 'Resultados', y, pageNumber, { centered: true });

  const summary = report.resumen || {};
  y = addTable(
    document,
    'Tabla 1',
    ['Indicador', 'Registros'],
    [
      ['Afiliados', summary.afiliados ?? 0],
      ['Comités', summary.comites ?? 0],
      ['Planes de trabajo', summary.planes ?? 0],
      ['Actividades', summary.tareas ?? 0],
      ['Actas', summary.actas ?? 0],
      ['Obligaciones vencidas', summary.obligaciones_vencidas ?? 0],
      ['Obligaciones por vencer (30 días)', summary.obligaciones_por_vencer ?? 0],
    ],
    y,
    pageNumber,
  );

  y = addProgressChart(document, report.comites || [], y, pageNumber);
  y = addTable(
    document,
    'Tabla 2',
    ['Comité', 'Plan(es)', 'Actividades', 'Completas', 'Evidencias', 'Actas', 'Avance'],
    (report.comites || []).map((committee) => [
      committee.nombre,
      committee.total_planes,
      committee.total_tareas,
      committee.tareas_completadas,
      committee.total_evidencias,
      committee.total_actas,
      committee.total_tareas ? `${committee.porcentaje_avance}%` : 'Sin tareas',
    ]),
    y,
    pageNumber,
  );

  y = addHeading(document, 'Seguimiento de compromisos', y, pageNumber, { centered: true });
  if (!report.obligaciones?.length) {
    y = addParagraph(document, 'No se han ingresado compromisos en el período consultado.', y, pageNumber);
  } else {
    for (const [index, item] of report.obligaciones.entries()) {
      y = addParagraph(
        document,
        `${index + 1}. ${item.titulo} — Estado: ${item.estado_alerta}; avance registrado: ${item.porcentaje_avance}%; fecha límite: ${formattedDate(item.fecha_limite)}. Responsable: ${item.responsable_tipo === 'Comite' ? item.comite_nombre : `${item.responsable_cargo}${item.responsable_nombre ? ` (${item.responsable_nombre})` : ''}`}. Referencia consignada: ${item.referencia_normativa}.`,
        y,
        pageNumber,
      );
    }
  }

  y = addHeading(document, 'Conclusiones y alcance', y, pageNumber, { centered: true });
  y = addParagraph(
    document,
    'Las alertas, fechas, avances y referencias normativas de este informe reflejan la información registrada por los usuarios autorizados. Este reporte es un instrumento administrativo de seguimiento; no constituye una certificación de cumplimiento legal ni sustituye la revisión jurídica de la JAC o de la entidad competente.',
    y,
    pageNumber,
  );

  y = addHeading(document, 'Referencias', y, pageNumber, { centered: true });
  addParagraph(
    document,
    'Congreso de Colombia. (2021, 18 de diciembre). Ley 2166 de 2021, por la cual se deroga la Ley 743 de 2002, se desarrolla el artículo 38 de la Constitución Política de Colombia en lo referente a los organismos de acción comunal y se establecen lineamientos para la formulación e implementación de la política pública de los organismos de acción comunal. Diario Oficial.',
    y,
    pageNumber,
    { indent: 12.7 },
  );
  document.save(`informe-gestion-jac-kennedy-${generatedAt.slice(0, 10)}.pdf`);
}

export function downloadCommitteeMinutes(minutes) {
  const document = newDocument();
  const generatedAt = new Date();
  addReportTitlePage(
    document,
    `Acta ${minutes.numero_acta} · ${minutes.comite_nombre || 'Comité de trabajo'}`,
    generatedAt,
  );

  document.addPage();
  const pageNumber = { value: 2 };
  addPageNumber(document, pageNumber.value);
  let y = 33;
  y = addHeading(document, `Acta ${minutes.numero_acta}: ${minutes.asunto}`, y, pageNumber, { centered: true });
  y = addParagraph(document, `Comité: ${minutes.comite_nombre || 'No especificado'}. Fecha: ${formattedDate(minutes.fecha_reunion)}. Lugar: ${minutes.lugar}.`, y, pageNumber);
  y = addHeading(document, 'Asistentes', y, pageNumber);
  y = addParagraph(document, minutes.asistentes, y, pageNumber);
  y = addHeading(document, 'Orden del día', y, pageNumber);
  y = addParagraph(document, minutes.orden_dia, y, pageNumber);
  y = addHeading(document, 'Desarrollo de la reunión', y, pageNumber);
  y = addParagraph(document, minutes.desarrollo, y, pageNumber);
  y = addHeading(document, 'Compromisos y acuerdos', y, pageNumber);
  y = addParagraph(document, minutes.compromisos, y, pageNumber);
  if (minutes.responsable_compromisos) {
    y = addParagraph(document, `Responsable del seguimiento: ${minutes.responsable_compromisos}.`, y, pageNumber);
  }
  if (minutes.proxima_reunion) {
    y = addParagraph(document, `Próxima reunión: ${formattedDate(minutes.proxima_reunion)}.`, y, pageNumber);
  }
  y = ensureSpace(document, y, 45, pageNumber);
  y = addHeading(document, 'Aprobación y firmas', y, pageNumber);
  document.setDrawColor(90, 90, 90);
  document.line(MARGIN, y + 18, MARGIN + 63, y + 18);
  document.line(MARGIN + 96, y + 18, MARGIN + CONTENT_WIDTH, y + 18);
  document.setFont('times', 'normal');
  document.setFontSize(10);
  document.text('Presidencia del comité', MARGIN, y + 24);
  document.text('Secretaría del comité', MARGIN + 96, y + 24);
  document.save(`acta-${String(minutes.numero_acta).replace(/[^a-zA-Z0-9-]/g, '-')}-jac-kennedy.pdf`);
}

export function downloadApaOperationalReport(report) {
  const document = newDocument();
  const generatedAt = report.metadata?.fecha_generacion || new Date().toISOString();
  addReportTitlePage(document, 'Informe institucional de afiliados, comités y seguimiento', generatedAt);
  document.addPage();
  const pageNumber = { value: 2 };
  addPageNumber(document, pageNumber.value);
  let y = 33;
  y = addHeading(document, 'Resumen ejecutivo', y, pageNumber, { centered: true });
  y = addParagraph(
    document,
    `Este informe consolida el censo de afiliados, la gestión de comités, la asistencia registrada en asambleas, las actividades, las evidencias disponibles y el seguimiento normativo ingresado por la JAC. Se genera con los datos existentes al ${formattedDate(generatedAt)}.`,
    y,
    pageNumber,
  );
  y = addParagraph(
    document,
    'Los registros y las alertas son herramientas administrativas de organización y control interno. No constituyen certificación de cumplimiento legal; las referencias y obligaciones deben ser verificadas por la Junta y la autoridad competente.',
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 1',
    ['Indicador del censo', 'Cantidad'],
    [
      ['Afiliados registrados', report.estadisticas_censo?.total_afiliados_registrados ?? 0],
      ['Afiliados activos', report.estadisticas_censo?.total_afiliados_activos ?? 0],
      ['Afiliados inactivos', report.estadisticas_censo?.total_afiliados_inactivos ?? 0],
      ['Afiliados retirados', report.estadisticas_censo?.total_afiliados_retirados ?? 0],
    ],
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 2',
    ['Comité', 'Planes', 'Actividades', 'Completadas', 'Evidencias'],
    (report.gestion_comites || []).map((item) => [
      item.nombre,
      item.total_planes,
      item.total_tareas,
      item.tareas_completadas,
      item.total_evidencias,
    ]),
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 3. Asistencia a asambleas',
    ['Fecha', 'Tipo', 'Censo', 'Asistentes', 'Quórum'],
    (report.asistencia_asambleas || []).map((item) => [
      formattedDate(item.fecha_asamblea),
      item.tipo_asamblea,
      item.afiliados_activos_total,
      item.afiliados_presentes,
      item.es_valido ? 'Válido' : 'Insuficiente',
    ]),
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 4. Actividades y tareas',
    ['Comité', 'Actividad', 'Estado', 'Prioridad', 'Límite', 'Responsable'],
    (report.actividades_y_tareas || []).map((item) => [
      item.comite,
      item.titulo,
      item.estado,
      item.prioridad,
      formattedDate(item.fecha_limite),
      item.responsable || 'Sin asignar',
    ]),
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 5. Repositorio de evidencias',
    ['Comité', 'Actividad', 'Tipo', 'Descripción', 'Fecha'],
    (report.repositorio_evidencias || []).map((item) => [
      item.comite,
      item.actividad || 'General del comité',
      item.tipo,
      item.descripcion || 'Sin descripción',
      formattedDate(item.created_at),
    ]),
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 6. Seguimiento normativo',
    ['Compromiso', 'Responsable', 'Estado', 'Avance', 'Fecha límite'],
    (report.seguimiento_normativo || []).map((item) => [
      item.titulo,
      item.responsable_tipo === 'Comite'
        ? item.comite || 'Comité sin asignar'
        : `${item.responsable_cargo}${item.responsable_nombre ? ` · ${item.responsable_nombre}` : ''}`,
      item.estado,
      `${item.porcentaje_avance}%`,
      formattedDate(item.fecha_limite),
    ]),
    y,
    pageNumber,
  );
  y = addHeading(document, 'Referencias', y, pageNumber, { centered: true });
  addParagraph(
    document,
    'Congreso de Colombia. (2021, 18 de diciembre). Ley 2166 de 2021. Diario Oficial.',
    y,
    pageNumber,
  );
  document.save(`informe-institucional-jac-kennedy-${generatedAt.slice(0, 10)}.pdf`);
}

export function downloadAffiliateDirectoryReport(affiliates) {
  const document = newDocument();
  const generatedAt = new Date().toISOString();
  addReportTitlePage(document, 'Registro institucional de afiliados', generatedAt);
  document.addPage();
  const pageNumber = { value: 2 };
  addPageNumber(document, pageNumber.value);
  let y = 33;
  y = addHeading(document, 'Censo consultado', y, pageNumber, { centered: true });
  y = addParagraph(
    document,
    `El presente anexo contiene ${affiliates.length} registros visibles para el perfil autorizado al ${formattedDate(generatedAt)}. Se omiten números de identificación y datos de contacto.`,
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 1',
    ['Afiliado', 'Estado', 'Comités'],
    affiliates.map((item) => [
      `${item.nombre} ${item.apellido}`,
      item.estado,
      (item.comites || []).map((committee) => committee.nombre).join(', ') || 'Sin asignación',
    ]),
    y,
    pageNumber,
  );
  addParagraph(
    document,
    'Este documento es de uso institucional y contiene información personal. Debe conservarse y compartirse únicamente con personas autorizadas.',
    y,
    pageNumber,
  );
  document.save(`censo-afiliados-jac-kennedy-${generatedAt.slice(0, 10)}.pdf`);
}

export function downloadCommitteeActivityReport(report) {
  const document = newDocument();
  const generatedAt = report.generado_en || new Date().toISOString();
  const committee = report.comite || {};
  addReportTitlePage(document, `Informe de gestión · ${committee.nombre || 'Comité'}`, generatedAt);
  document.addPage();
  const pageNumber = { value: 2 };
  addPageNumber(document, pageNumber.value);
  let y = 33;
  y = addHeading(document, 'Resumen del comité', y, pageNumber, { centered: true });
  y = addTable(
    document,
    'Tabla 1',
    ['Indicador', 'Resultado'],
    [
      ['Área', committee.tipo_comite],
      ['Estado', committee.estado],
      ['Planes de trabajo', committee.total_planes],
      ['Actividades registradas', committee.total_tareas],
      ['Actividades completadas', committee.tareas_completadas],
    ],
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 2. Actividades y responsables',
    ['Actividad', 'Estado', 'Prioridad', 'Fecha límite', 'Responsable'],
    (report.actividades || []).map((item) => [
      item.titulo,
      item.estado,
      item.prioridad,
      formattedDate(item.fecha_limite),
      item.responsable || 'Sin asignar',
    ]),
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 3. Evidencias registradas',
    ['Actividad', 'Tipo', 'Descripción', 'Fecha'],
    (report.evidencias || []).map((item) => [
      item.actividad || 'General del comité',
      item.tipo,
      item.descripcion || 'Sin descripción',
      formattedDate(item.created_at),
    ]),
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 4. Actas de reunión',
    ['Acta', 'Fecha', 'Asunto', 'Responsable de compromisos'],
    (report.actas || []).map((item) => [
      item.numero_acta,
      formattedDate(item.fecha_reunion),
      item.asunto,
      item.responsable_compromisos || 'Sin asignar',
    ]),
    y,
    pageNumber,
  );
  y = addTable(
    document,
    'Tabla 5. Compromisos del comité',
    ['Compromiso', 'Fecha límite', 'Estado', 'Avance'],
    (report.compromisos || []).map((item) => [
      item.titulo,
      formattedDate(item.fecha_limite),
      item.estado,
      `${item.porcentaje_avance}%`,
    ]),
    y,
    pageNumber,
  );
  y = addHeading(document, 'Alcance del informe', y, pageNumber, { centered: true });
  addParagraph(
    document,
    'El avance refleja los estados reportados en la plataforma y no constituye una certificación de cumplimiento legal ni una auditoría de la JAC.',
    y,
    pageNumber,
  );
  document.save(`informe-comite-${String(committee.nombre || 'jac-kennedy').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedAt.slice(0, 10)}.pdf`);
}
