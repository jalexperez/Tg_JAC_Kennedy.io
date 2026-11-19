import { useCallback, useEffect, useMemo, useState } from 'react';
import escudoUrl from '../images/Escudo.png';
import '../css/normalize.css';
import '../css/estilos.css';

const API_URL = import.meta.env.VITE_API_URL || '/api';
const menuItems = [
  { id: 'resumen', label: 'Resumen', icon: '⌂' },
  { id: 'afiliados', label: 'Afiliados', icon: '♙' },
  { id: 'comites', label: 'Comités', icon: '◈' },
  { id: 'planes', label: 'Planes de trabajo', icon: '▤' },
  { id: 'asambleas', label: 'Asambleas', icon: '◎' },
  { id: 'actividades', label: 'Actividades', icon: '✓' },
  { id: 'evidencias', label: 'Evidencias', icon: '↥' },
  { id: 'actas', label: 'Actas de comité', icon: '▧' },
  { id: 'directivo', label: 'Panel directivo', icon: '◉', leadershipOnly: true },
  { id: 'obligaciones', label: 'Alertas de cumplimiento', icon: '⚑', leadershipOnly: true },
  { id: 'reportes', label: 'Reportes institucionales', icon: '▥', leadershipOnly: true },
  { id: 'contenido', label: 'Contenido público', icon: '▣', adminOnly: true },
];
const committeeTypes = ['Salud', 'Obras', 'Educación', 'Participación', 'Deporte', 'Cultura', 'Ambiental', 'Otro'];
const publicationCategories = ['Publicidad', 'Eventos del barrio', 'Eventos institucionales'];

async function request(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'No fue posible completar la solicitud.');
  return result;
}

function App() {
  const initialToken = localStorage.getItem('jac-token') || '';
  const resetToken = new URLSearchParams(window.location.search).get('resetToken') || '';
  const [token, setToken] = useState(initialToken);
  const [view, setView] = useState(resetToken ? 'reset' : initialToken ? 'workspace' : 'home');
  const [activeModule, setActiveModule] = useState('resumen');
  const [accountType, setAccountType] = useState('Afiliado');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState({ afiliados: 0, comites: 0, planes: 0, asambleas: 0, evidencias: 0 });
  const [committees, setCommittees] = useState([]);
  const [affiliates, setAffiliates] = useState([]);
  const [plans, setPlans] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [minutes, setMinutes] = useState([]);
  const [committeeMembers, setCommitteeMembers] = useState([]);
  const [evidenceRecords, setEvidenceRecords] = useState([]);
  const [dignitaryRequests, setDignitaryRequests] = useState([]);
  const [managementData, setManagementData] = useState(null);
  const [publications, setPublications] = useState([]);
  const [adminPublications, setAdminPublications] = useState([]);
  const [homeCategory, setHomeCategory] = useState('Todas');
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const [affiliateSearch, setAffiliateSearch] = useState('');
  const [affiliateDocumentType, setAffiliateDocumentType] = useState('CC');
  const [affiliateStateFilter, setAffiliateStateFilter] = useState('');
  const [selectedAffiliate, setSelectedAffiliate] = useState(null);

  const [registration, setRegistration] = useState({
    tipo_documento: 'CC', documento: '', nombre: '', apellido: '', telefono: '',
    correo: '', direccion: '', barrio: 'John F. Kennedy', cargo: '', password: '', confirmPassword: '',
  });
  const [login, setLogin] = useState({ correo: '', password: '' });
  const [recovery, setRecovery] = useState({ correo: '', resetToken: resetToken, password: '', confirmPassword: '' });
  const [affiliateForm, setAffiliateForm] = useState({
    tipo_documento: 'CC', documento: '', nombre: '', apellido: '', telefono: '',
    correo: '', direccion: '', barrio: 'John F. Kennedy',
  });
  const [roleForm, setRoleForm] = useState({ afiliado_id: '', rol: 'Dignatario' });
  const [membershipForm, setMembershipForm] = useState({ comite_id: '', afiliado_id: '', rol_comite: 'Miembro' });
  const [committeeForm, setCommitteeForm] = useState({ nombre: '', tipo_comite: 'Salud', descripcion: '' });
  const [planForm, setPlanForm] = useState({
    comite_id: '', titulo: '', periodo_semestre: `${new Date().getFullYear()}-II`, descripcion: '', presupuesto_estimado: '0',
  });
  const [assemblyForm, setAssemblyForm] = useState({ fecha_asamblea: '', tipo_asamblea: 'Ordinaria', afiliados_presentes: '' });
  const [evidenceForm, setEvidenceForm] = useState({ comite_id: '', tarea_id: '', tipo: 'Acta', descripcion: '', archivo: null });
  const [taskForm, setTaskForm] = useState({
    plan_id: '', afiliado_id: '', titulo: '', descripcion: '', fecha_limite: '', prioridad: 'Media',
  });
  const [minutesForm, setMinutesForm] = useState({
    comite_id: '', numero_acta: '', fecha_reunion: '', lugar: '', asunto: '',
    asistentes: '', orden_dia: '', desarrollo: '', compromisos: '',
    responsable_compromisos: '', proxima_reunion: '',
  });
  const [obligationForm, setObligationForm] = useState({
    titulo: '', descripcion: '', responsable_tipo: 'Comite', comite_id: '',
    responsable_cargo: 'Presidente', responsable_nombre: '', referencia_normativa: '',
    fecha_limite: '',
  });
  const [publicationForm, setPublicationForm] = useState({
    categoria: 'Publicidad', titulo: '', descripcion: '', fecha_evento: '', archivo: null,
  });

  const currentTitle = useMemo(
    () => menuItems.find((item) => item.id === activeModule)?.label || 'Resumen',
    [activeModule],
  );

  const loadWorkspace = useCallback(async (currentToken = token) => {
    if (!currentToken) return;
    try {
      const [summary, committeeResult] = await Promise.all([
        request('/resumen', { token: currentToken }),
        request('/comites', { token: currentToken }),
      ]);
      const roles = (summary.usuario?.rol || '').split(', ');
      const canReadDirectory = roles.some((role) => ['Presidente', 'Fiscal', 'Administrador', 'Secretario', 'Coordinador'].includes(role));
      const canManageCommittees = roles.some((role) => ['Presidente', 'Administrador', 'Coordinador'].includes(role));
      const canManageDirectory = roles.some((role) => ['Presidente', 'Administrador'].includes(role));
      const [affiliateResult, planResult, taskResult, minutesResult, evidenceResult, memberResult, requestResult] = await Promise.all([
        canReadDirectory ? request('/afiliados', { token: currentToken }) : Promise.resolve({ afiliados: [] }),
        request('/comites/planes', { token: currentToken }),
        request('/comites/tareas', { token: currentToken }),
        request('/actas/comite', { token: currentToken }),
        request('/comites/evidencias', { token: currentToken }),
        canManageCommittees ? request('/comites/miembros', { token: currentToken }) : Promise.resolve({ miembros: [] }),
        canManageDirectory ? request('/afiliados/solicitudes-dignatario', { token: currentToken }) : Promise.resolve({ solicitudes: [] }),
      ]);
      setDashboard(summary);
      setCommittees(committeeResult.comites || []);
      setAffiliates(affiliateResult.afiliados || []);
      setPlans(planResult.planes || []);
      setTasks(taskResult.tareas || []);
      setMinutes(minutesResult.actas || []);
      setEvidenceRecords(evidenceResult.evidencias || []);
      setCommitteeMembers(memberResult.miembros || []);
      setDignitaryRequests(requestResult.solicitudes || []);
      if (summary.usuario) setUser(summary.usuario);
    } catch (error) {
      if (/token|sesión|sesion/i.test(error.message)) signOut();
      else setMessage({ type: 'error', text: error.message });
    }
  }, [token]);

  useEffect(() => {
    if (view === 'workspace' && token) loadWorkspace(token);
  }, [view, token, loadWorkspace]);

  const userRoles = (user?.rol || '').split(', ').filter(Boolean);
  const canOpenLeadership = userRoles.some(
    (role) => ['Presidente', 'Fiscal', 'Administrador'].includes(role),
  );
  const canReadDirectory = userRoles.some((role) => ['Presidente', 'Fiscal', 'Administrador', 'Secretario', 'Coordinador'].includes(role));
  const canViewAffiliateDetails = userRoles.some((role) => ['Presidente', 'Fiscal', 'Administrador', 'Secretario'].includes(role));
  const canManageDirectory = userRoles.some((role) => ['Presidente', 'Administrador'].includes(role));
  const canManageCommittees = userRoles.some((role) => ['Presidente', 'Administrador', 'Coordinador'].includes(role));
  const canManageMinutes = userRoles.some((role) => ['Presidente', 'Administrador', 'Coordinador', 'Secretario'].includes(role));
  const canManageAssembly = userRoles.some((role) => ['Presidente', 'Administrador', 'Secretario'].includes(role));

  const loadManagementData = useCallback(async () => {
    try {
      const result = await request('/direccion/dashboard', { token });
      setManagementData(result);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
      if (error.message.includes('reservada')) {
        setActiveModule('resumen');
      }
    }
  }, [token]);

  const loadAdminPublications = useCallback(async () => {
    try {
      const result = await request('/administracion/contenido', { token });
      setAdminPublications(result.publicaciones || []);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
      if (error.message.includes('reservada')) setActiveModule('resumen');
    }
  }, [token]);

  useEffect(() => {
    if (view === 'workspace' && canOpenLeadership && ['directivo', 'obligaciones', 'reportes'].includes(activeModule)) {
      loadManagementData();
    }
  }, [view, canOpenLeadership, activeModule, loadManagementData]);

  const canManageContent = userRoles.includes('Administrador');
  const visiblePublications = useMemo(
    () => publications.filter((item) => homeCategory === 'Todas' || item.categoria === homeCategory),
    [publications, homeCategory],
  );
  const currentPublication = visiblePublications.length
    ? visiblePublications[carouselIndex % visiblePublications.length]
    : null;

  useEffect(() => {
    request('/publico/contenido')
      .then((result) => setPublications(result.publicaciones || []))
      .catch((error) => setMessage({ type: 'error', text: error.message }));
  }, []);

  useEffect(() => {
    setCarouselIndex(0);
  }, [homeCategory]);

  useEffect(() => {
    if (visiblePublications.length < 2) return undefined;
    const timer = window.setInterval(
      () => setCarouselIndex((index) => (index + 1) % visiblePublications.length),
      7000,
    );
    return () => window.clearInterval(timer);
  }, [visiblePublications.length, homeCategory]);

  useEffect(() => {
    if (view === 'workspace' && canManageContent && activeModule === 'contenido') loadAdminPublications();
  }, [view, canManageContent, activeModule, loadAdminPublications]);

  function navigate(nextView) {
    setMessage(null);
    setView(nextView);
    if (nextView === 'reset') {
      const reset = new URLSearchParams(window.location.search).get('resetToken') || '';
      setRecovery((current) => ({ ...current, resetToken: reset }));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function signOut() {
    localStorage.removeItem('jac-token');
    setToken('');
    setUser(null);
    setView('home');
  }

  function updateForm(setter) {
    return (event) => {
      const { name, value, files } = event.target;
      setter((current) => ({ ...current, [name]: files ? files[0] : value }));
    };
  }

  async function submit(event, action, successText) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (successText) setMessage({ type: 'success', text: successText(result) });
      await loadWorkspace();
      if (canOpenLeadership && ['directivo', 'obligaciones'].includes(activeModule)) await loadManagementData();
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitRegistration(event) {
    event.preventDefault();
    if (registration.password !== registration.confirmPassword) {
      setMessage({ type: 'error', text: 'Las contraseñas no coinciden.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await request('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ ...registration, tipo_cuenta: accountType }),
      });
      setMessage({
        type: 'success',
        text: accountType === 'Dignatario'
          ? 'Solicitud de cuenta enviada. La calidad de dignatario queda pendiente de validación por la JAC.'
          : 'Registro creado. Ya puedes iniciar sesión.',
      });
      setLogin((current) => ({ ...current, correo: registration.correo }));
      setView('login');
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitLogin(event) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const executiveScope = view === 'executive-login' || view === 'admin-login';
      const result = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          ...login,
          ...(view === 'executive-login' ? { scope: 'directivo' } : {}),
          ...(view === 'admin-login' ? { scope: 'administrador' } : {}),
        }),
      });
      localStorage.setItem('jac-token', result.token);
      setToken(result.token);
      setUser(result.usuario);
      setView('workspace');
      setActiveModule(view === 'admin-login' ? 'contenido' : view === 'executive-login' ? 'directivo' : 'resumen');
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitRecovery(event) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (view === 'reset') {
        if (recovery.password !== recovery.confirmPassword) throw new Error('Las contraseñas no coinciden.');
        await request('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: recovery.resetToken, password: recovery.password }),
        });
        setMessage({ type: 'success', text: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
        setView('login');
      } else {
        const result = await request('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ correo: recovery.correo }),
        });
        setMessage({ type: 'success', text: result.message });
      }
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitAffiliation(event) {
    await submit(event, () => request('/afiliados', {
      method: 'POST',
      token,
      body: JSON.stringify(affiliateForm),
    }), () => {
      setAffiliateForm({
        tipo_documento: 'CC', documento: '', nombre: '', apellido: '', telefono: '',
        correo: '', direccion: '', barrio: 'John F. Kennedy',
      });
      return 'Afiliado guardado en la base de datos.';
    });
  }

  async function searchAffiliates(event) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const params = new URLSearchParams();
      if (affiliateStateFilter) params.set('estado', affiliateStateFilter);
      const query = affiliateSearch.trim();
      if (/^\d{5,40}$/.test(query)) {
        if (!canViewAffiliateDetails) throw new Error('La búsqueda por identificación está reservada a los perfiles directivos y Secretaría.');
        params.set('identificacion', query);
        params.set('tipo_documento', affiliateDocumentType);
      } else if (query) {
        params.set('q', query);
      }
      const result = await request(`/afiliados${params.size ? `?${params}` : ''}`, { token });
      setAffiliates(result.afiliados || []);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function updateAffiliate(id, event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(null);
    try {
      const result = await request(`/afiliados/${id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(Object.fromEntries(formData.entries())),
      });
      setMessage({ type: 'success', text: result.message });
      await showAffiliateDetails(id);
      await searchAffiliates({ preventDefault() {} });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function showAffiliateDetails(id) {
    try {
      const result = await request(`/afiliados/ficha/${id}`, { token });
      setSelectedAffiliate(result.afiliado);
      setRoleForm((current) => ({ ...current, afiliado_id: String(result.afiliado.id) }));
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    }
  }

  async function downloadAffiliateReport() {
    try {
      const { downloadAffiliateDirectoryReport } = await import('./pdfReports');
      downloadAffiliateDirectoryReport(affiliates);
      setMessage({ type: 'success', text: 'Soporte PDF del directorio generado. Comparte el archivo solo con perfiles autorizados.' });
    } catch (error) {
      setMessage({ type: 'error', text: `No se pudo generar el soporte: ${error.message}` });
    }
  }

  async function reviewDignitaryRequest(id, estado) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await request(`/afiliados/solicitudes-dignatario/${id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ estado }),
      });
      setMessage({ type: 'success', text: result.message });
      await loadWorkspace();
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function removeAffiliateRole(role) {
    if (!selectedAffiliate) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await request(`/afiliados/${selectedAffiliate.id}/roles/${encodeURIComponent(role)}`, {
        method: 'DELETE',
        token,
      });
      setMessage({ type: 'success', text: result.message });
      await showAffiliateDetails(selectedAffiliate.id);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitRoleAssignment(event) {
    await submit(event, () => request(`/afiliados/${roleForm.afiliado_id}/roles`, {
      method: 'POST',
      token,
      body: JSON.stringify({ rol: roleForm.rol }),
    }), (result) => result.message);
  }

  async function submitMembership(event) {
    await submit(event, () => request(`/comites/${membershipForm.comite_id}/miembros`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        afiliado_id: Number(membershipForm.afiliado_id),
        rol_comite: membershipForm.rol_comite,
      }),
    }), (result) => result.message);
  }

  async function removeCommitteeMember(member) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await request(`/comites/${member.comite_id}/miembros/${member.afiliado_id}`, {
        method: 'DELETE',
        token,
      });
      setMessage({ type: 'success', text: result.message });
      await loadWorkspace();
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitCommittee(event) {
    await submit(event, () => request('/comites', {
      method: 'POST', token, body: JSON.stringify(committeeForm),
    }), (result) => {
      setCommitteeForm({ nombre: '', tipo_comite: 'Salud', descripcion: '' });
      return result.message || 'Comité guardado en la base de datos.';
    });
  }

  async function submitPlan(event) {
    await submit(event, () => request('/comites/plan-trabajo', {
      method: 'POST', token, body: JSON.stringify(planForm),
    }), (result) => {
      setPlanForm((current) => ({ ...current, titulo: '', descripcion: '', presupuesto_estimado: '0' }));
      return result.message || 'Plan de trabajo guardado en la base de datos.';
    });
  }

  async function submitAssembly(event) {
    await submit(event, () => request('/normativa/asamblea/validar-quorum', {
      method: 'POST', token, body: JSON.stringify(assemblyForm),
    }), (result) => {
      setAssemblyForm({ fecha_asamblea: '', tipo_asamblea: 'Ordinaria', afiliados_presentes: '' });
      return `${result.message} Total de afiliados activos verificado desde el censo.`;
    });
  }

  async function submitEvidence(event) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set('comite_id', evidenceForm.comite_id);
      if (evidenceForm.tarea_id) body.set('tarea_id', evidenceForm.tarea_id);
      body.set('tipo', evidenceForm.tipo);
      body.set('descripcion', evidenceForm.descripcion);
      if (evidenceForm.archivo) body.set('archivo', evidenceForm.archivo);
      await request('/comites/evidencia', { method: 'POST', token, body });
      setEvidenceForm({ comite_id: '', tarea_id: '', tipo: 'Acta', descripcion: '', archivo: null });
      setMessage({ type: 'success', text: 'Evidencia guardada en la base de datos.' });
      await loadWorkspace();
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitTask(event) {
    await submit(event, () => request('/comites/tarea', {
      method: 'POST',
      token,
      body: JSON.stringify({
        ...taskForm,
        afiliado_id: taskForm.afiliado_id || null,
      }),
    }), (result) => {
      setTaskForm({ plan_id: '', afiliado_id: '', titulo: '', descripcion: '', fecha_limite: '', prioridad: 'Media' });
      return result.message || 'Actividad registrada.';
    });
  }

  async function submitTaskStatus(taskId, event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(null);
    try {
      const result = await request(`/comites/tarea/${taskId}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ estado: formData.get('estado') }),
      });
      setMessage({ type: 'success', text: result.message });
      await loadWorkspace();
      if (canOpenLeadership) await loadManagementData();
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitMinutes(event) {
    await submit(event, () => request('/actas/comite', {
      method: 'POST', token, body: JSON.stringify(minutesForm),
    }), (result) => {
      setMinutesForm({
        comite_id: '', numero_acta: '', fecha_reunion: '', lugar: '', asunto: '',
        asistentes: '', orden_dia: '', desarrollo: '', compromisos: '',
        responsable_compromisos: '', proxima_reunion: '',
      });
      return result.message || 'Acta de reunión registrada.';
    });
  }

  async function submitObligation(event) {
    await submit(event, () => request('/direccion/obligaciones', {
      method: 'POST', token, body: JSON.stringify(obligationForm),
    }), (result) => {
      setObligationForm({
        titulo: '', descripcion: '', responsable_tipo: 'Comite', comite_id: '',
        responsable_cargo: 'Presidente', responsable_nombre: '', referencia_normativa: '',
        fecha_limite: '',
      });
      return result.message || 'Compromiso agregado al seguimiento.';
    });
  }

  async function submitObligationUpdate(obligationId, event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(null);
    try {
      const result = await request(`/direccion/obligaciones/${obligationId}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          estado: formData.get('estado'),
          porcentaje_avance: Number(formData.get('porcentaje_avance')),
          observaciones: formData.get('observaciones'),
          evidencia_url: formData.get('evidencia_url'),
        }),
      });
      setMessage({ type: 'success', text: result.message });
      await loadManagementData();
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function submitPublication(event) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set('categoria', publicationForm.categoria);
      body.set('titulo', publicationForm.titulo);
      body.set('descripcion', publicationForm.descripcion);
      if (publicationForm.fecha_evento) body.set('fecha_evento', publicationForm.fecha_evento);
      if (publicationForm.archivo) body.set('archivo', publicationForm.archivo);
      const result = await request('/administracion/contenido', { method: 'POST', token, body });
      setPublicationForm({ categoria: 'Publicidad', titulo: '', descripcion: '', fecha_evento: '', archivo: null });
      setMessage({ type: 'success', text: result.message });
      await Promise.all([
        loadAdminPublications(),
        request('/publico/contenido').then((content) => setPublications(content.publicaciones || [])),
      ]);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function setPublicationVisibility(publication, visible) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await request(`/administracion/contenido/${publication.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ visible }),
      });
      setMessage({ type: 'success', text: result.message });
      await Promise.all([
        loadAdminPublications(),
        request('/publico/contenido').then((content) => setPublications(content.publicaciones || [])),
      ]);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function downloadManagementReport() {
    setBusy(true);
    setMessage(null);
    try {
      const report = await request('/direccion/dashboard', { token });
      const { downloadApaManagementReport } = await import('./pdfReports');
      downloadApaManagementReport(report);
      setMessage({ type: 'success', text: 'Informe APA 7 descargado.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function downloadOperationalReport() {
    setBusy(true);
    setMessage(null);
    try {
      const report = await request('/reportes/gestion-consolidador', { token });
      const { downloadApaOperationalReport } = await import('./pdfReports');
      downloadApaOperationalReport(report);
      setMessage({ type: 'success', text: 'Informe institucional generado y descargado en PDF.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function downloadCommitteeReport(committee) {
    setBusy(true);
    setMessage(null);
    try {
      const report = await request(`/comites/${committee.id}/reporte`, { token });
      const { downloadCommitteeActivityReport } = await import('./pdfReports');
      downloadCommitteeActivityReport(report);
      setMessage({ type: 'success', text: `Informe de ${committee.nombre} descargado en PDF.` });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function downloadMinutes(minutesRecord) {
    try {
      const { downloadCommitteeMinutes } = await import('./pdfReports');
      downloadCommitteeMinutes(minutesRecord);
    } catch (error) {
      setMessage({ type: 'error', text: `No se pudo crear el PDF: ${error.message}` });
    }
  }

  async function openEvidence(evidence) {
    try {
      const apiOrigin = API_URL.replace(/\/api\/?$/, '');
      const url = `${apiOrigin}${evidence.url_almacenamiento}`;
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'No se pudo abrir la evidencia.');
      }
      const fileUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = fileUrl;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 60_000);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    }
  }

  function openModule(module) {
    if (['directivo', 'obligaciones', 'reportes'].includes(module) && !canOpenLeadership) {
      navigate('executive-login');
      return;
    }
    if (module === 'contenido' && !canManageContent) {
      navigate('admin-login');
      return;
    }
    if (module === 'afiliados' && !canReadDirectory) {
      setMessage({ type: 'error', text: 'El directorio completo está reservado a Presidencia, Fiscal, Administración y Secretaría.' });
      return;
    }
    if (module === 'reportes' && !canOpenLeadership) {
      setMessage({ type: 'error', text: 'Los reportes institucionales están reservados a los perfiles directivos.' });
      return;
    }
    if (module === 'asambleas' && !canManageAssembly) {
      setMessage({ type: 'error', text: 'Solo Presidencia, Secretaría o Administración pueden registrar asambleas.' });
      return;
    }
    setActiveModule(module);
    setMessage(null);
  }

  function renderHome() {
    return (
      <main className="portal-hero">
        <div className="portal-hero__glow portal-hero__glow--one" />
        <div className="portal-hero__glow portal-hero__glow--two" />
        <nav className="portal-nav">
          <a className="brand" href="#" onClick={(event) => { event.preventDefault(); navigate('home'); }}>
            <img src={escudoUrl} alt="Escudo de la JAC Kennedy" />
            <span>JAC <strong>KENNEDY</strong><small>MEDELLÍN · COMUNIDAD</small></span>
          </a>
          <div className="portal-nav__actions">
            <div className="home-menu-wrap">
              <button className="button button--ghost" aria-expanded={homeMenuOpen} onClick={() => setHomeMenuOpen((open) => !open)}>Inicio <span>⌄</span></button>
              {homeMenuOpen && <div className="home-dropdown">{['Todas', ...publicationCategories].map((category) => <button key={category} onClick={() => { setHomeCategory(category); setHomeMenuOpen(false); document.getElementById('publicaciones')?.scrollIntoView({ behavior: 'smooth' }); }}>{category}</button>)}<span className="home-dropdown__divider" /><button className="home-dropdown__admin" onClick={() => { setHomeMenuOpen(false); navigate('admin-login'); }}>Administrador <span>↗</span></button></div>}
            </div>
            <button className="button button--ghost" onClick={() => navigate('executive-login')}>Acceso directivo</button>
            <button className="button button--ghost" onClick={() => navigate('login')}>Inicio de sesión</button>
            <button className="button button--primary" onClick={() => navigate('register')}>Regístrate <span>↗</span></button>
          </div>
        </nav>
        <section className="hero-content">
          <div className="hero-content__copy">
            <p className="eyebrow"><span className="pulse-dot" /> PLATAFORMA COMUNAL DIGITAL</p>
            <h1>Una comunidad<br />que avanza <em>unida.</em></h1>
            <p className="hero-content__description">
              Participa, organiza y fortalece la gestión de la Junta de Acción Comunal John F. Kennedy.
              Un espacio para las personas que transforman su barrio.
            </p>
            <div className="hero-content__actions">
              <button className="button button--primary button--large" onClick={() => navigate('register')}>Crear mi cuenta <span>→</span></button>
              <button className="button button--text" onClick={() => navigate('login')}>Ya tengo una cuenta <span>↗</span></button>
            </div>
            <div className="hero-proof"><span className="proof-avatars">J<span>A</span><i>+</i></span><span>Un barrio más organizado<br /><strong>empieza contigo</strong></span></div>
          </div>
          <div className="hero-visual" aria-label="Panel de gestión comunal">
            <div className="visual-orbit visual-orbit--outer" />
            <div className="visual-orbit visual-orbit--inner" />
            <div className="visual-card visual-card--main">
              <div className="visual-card__top"><span className="visual-mark">JK</span><span className="live-tag"><i /> EN COMUNIDAD</span></div>
              <p className="visual-label">JUNTA DE ACCIÓN COMUNAL</p>
              <h2>John F.<br />Kennedy</h2>
              <div className="visual-card__line" />
              <div className="visual-card__footer"><span>MEDELLÍN, COLOMBIA</span><span>✦ 2026</span></div>
            </div>
            <div className="float-chip float-chip--top"><span>✦</span> Participación activa</div>
            <div className="float-chip float-chip--bottom"><span className="float-chip__check">✓</span> Gestión comunitaria</div>
            <div className="hero-visual__spark">✳</div>
          </div>
        </section>
        <div className="hero-bottom">
          <span>PARTICIPACIÓN · ORGANIZACIÓN · DESARROLLO</span>
          <button onClick={() => document.getElementById('portal-info')?.scrollIntoView({ behavior: 'smooth' })}>Descubre la plataforma <span>↓</span></button>
        </div>
        <section id="publicaciones" className="public-carousel">
          <div className="public-carousel__heading">
            <div><p className="eyebrow">LO QUE PASA EN NUESTRO BARRIO</p><h2>Noticias y <em>eventos</em></h2></div>
            <div className="category-pills">{['Todas', ...publicationCategories].map((category) => <button key={category} className={homeCategory === category ? 'category-pill category-pill--active' : 'category-pill'} onClick={() => setHomeCategory(category)}>{category}</button>)}</div>
          </div>
          {currentPublication ? <article className="public-slide">
            <div className="public-slide__media">
              {currentPublication.tipo_archivo === 'Imagen'
                ? <img src={currentPublication.url_archivo} alt={currentPublication.titulo} />
                : currentPublication.tipo_archivo === 'Video'
                  ? <video src={currentPublication.url_archivo} controls playsInline preload="metadata" />
                  : <a className="public-slide__document" href={currentPublication.url_archivo} target="_blank" rel="noreferrer"><span>▤</span><strong>Ver documento</strong><small>PDF o archivo informativo</small></a>}
            </div>
            <div className="public-slide__copy"><p className="eyebrow">{currentPublication.categoria}{currentPublication.fecha_evento ? ` · ${new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' }).format(new Date(currentPublication.fecha_evento))}` : ''}</p><h3>{currentPublication.titulo}</h3><p>{currentPublication.descripcion || 'Información publicada por la JAC Kennedy.'}</p><div className="public-slide__controls"><span>{String(carouselIndex + 1).padStart(2, '0')} / {String(visiblePublications.length).padStart(2, '0')}</span><button aria-label="Publicación anterior" onClick={() => setCarouselIndex((index) => (index - 1 + visiblePublications.length) % visiblePublications.length)}>←</button><button aria-label="Publicación siguiente" onClick={() => setCarouselIndex((index) => (index + 1) % visiblePublications.length)}>→</button></div></div>
          </article> : <div className="public-carousel__empty"><span>✦</span><h3>{homeCategory === 'Todas' ? 'Muy pronto habrá novedades' : `Aún no hay publicaciones en “${homeCategory}”`}</h3><p>La información que publique la administración de la JAC aparecerá aquí.</p></div>}
        </section>
        <section id="portal-info" className="portal-info">
          <p className="eyebrow">HERRAMIENTAS PARA NUESTRA COMUNIDAD</p>
          <h2>Todo lo que la JAC necesita,<br /><em>en un mismo lugar.</em></h2>
          <div className="portal-info__grid">
            {[
              ['01', 'Afiliados', 'Directorio comunal seguro y actualizado.'],
              ['02', 'Comités', 'Organiza equipos y fortalece su trabajo.'],
              ['03', 'Planes', 'Planea actividades, metas y presupuesto.'],
              ['04', 'Asambleas', 'Registra asistencia y valida el quórum.'],
              ['05', 'Evidencias', 'Conserva archivos de la gestión comunal.'],
            ].map(([number, title, copy]) => (
              <article className="info-card" key={number}><span>{number}</span><h3>{title}</h3><p>{copy}</p></article>
            ))}
          </div>
          <button className="button button--primary" onClick={() => navigate('register')}>Regístrate para participar <span>→</span></button>
        </section>
        <footer className="portal-footer"><span>JAC KENNEDY · MEDELLÍN</span><span>Construimos barrio, construimos comunidad.</span></footer>
      </main>
    );
  }

  function renderAuth() {
    return (
      <main className="auth-page">
        <div className="auth-decoration auth-decoration--one" /><div className="auth-decoration auth-decoration--two" />
        <button className="back-home" onClick={() => navigate('home')}>← Volver al inicio</button>
        <section className="auth-layout">
          <aside className="auth-aside">
            <a className="brand brand--dark" href="#" onClick={(event) => { event.preventDefault(); navigate('home'); }}>
              <img src={escudoUrl} alt="Escudo de la JAC Kennedy" />
              <span>JAC <strong>KENNEDY</strong><small>MEDELLÍN · COMUNIDAD</small></span>
            </a>
            <p className="eyebrow">COMUNIDAD QUE PARTICIPA</p>
            <h1>{view === 'register' ? <>Tu barrio también<br />se construye <em>contigo.</em></> : view === 'login' ? <>Qué bueno<br />tenerte <em>de vuelta.</em></> : view === 'executive-login' ? <>Gestión clara,<br />comunidad <em>fuerte.</em></> : view === 'admin-login' ? <>Publicar para<br />nuestra <em>comunidad.</em></> : <>Cuidemos juntos<br />tu <em>cuenta.</em></>}</h1>
            <p>Un espacio digital para conectar a las personas y fortalecer la acción comunal.</p>
            <div className="auth-aside__footer">JOHN F. KENNEDY <span>·</span> MEDELLÍN</div>
          </aside>
          <section className="auth-card">
            {view === 'register' && (
              <>
                <p className="eyebrow">ÚNETE A LA JAC</p>
                <h2>Crear una cuenta</h2>
                <p className="auth-card__hint">Elige cómo quieres participar en la comunidad.</p>
                <div className="role-carousel" aria-label="Tipo de registro">
                  <button type="button" className="role-carousel__arrow" onClick={() => setAccountType((current) => current === 'Afiliado' ? 'Dignatario' : 'Afiliado')} aria-label="Opción anterior">‹</button>
                  {['Afiliado', 'Dignatario'].map((role) => (
                    <button type="button" key={role} className={`role-option ${accountType === role ? 'role-option--active' : ''}`} onClick={() => setAccountType(role)}>
                      <span className="role-option__icon">{role === 'Afiliado' ? '♙' : '✦'}</span><strong>{role}</strong>
                      <small>{role === 'Afiliado' ? 'Participa y mantente al día' : 'Solicita acceso como dignatario'}</small>
                      {accountType === role && <i>✓</i>}
                    </button>
                  ))}
                  <button type="button" className="role-carousel__arrow" onClick={() => setAccountType((current) => current === 'Afiliado' ? 'Dignatario' : 'Afiliado')} aria-label="Siguiente opción">›</button>
                </div>
                <form className="portal-form" onSubmit={submitRegistration}>
                  <div className="form-row">
                    <label>Tipo de documento<select name="tipo_documento" value={registration.tipo_documento} onChange={updateForm(setRegistration)}><option>CC</option><option>TI</option><option>CE</option><option>PP</option></select></label>
                    <label>Número de documento<input name="documento" value={registration.documento} onChange={updateForm(setRegistration)} required minLength="5" autoComplete="off" /></label>
                  </div>
                  <div className="form-row">
                    <label>Nombres<input name="nombre" value={registration.nombre} onChange={updateForm(setRegistration)} required autoComplete="given-name" /></label>
                    <label>Apellidos<input name="apellido" value={registration.apellido} onChange={updateForm(setRegistration)} required autoComplete="family-name" /></label>
                  </div>
                  <label>Correo electrónico<input type="email" name="correo" value={registration.correo} onChange={updateForm(setRegistration)} required autoComplete="email" /></label>
                  <div className="form-row">
                    <label>Teléfono<input type="tel" name="telefono" value={registration.telefono} onChange={updateForm(setRegistration)} /></label>
                    <label>Barrio<input name="barrio" value={registration.barrio} onChange={updateForm(setRegistration)} required /></label>
                  </div>
                  <label>Dirección<input name="direccion" value={registration.direccion} onChange={updateForm(setRegistration)} /></label>
                  {accountType === 'Dignatario' && <label>Cargo en la JAC<input name="cargo" value={registration.cargo} onChange={updateForm(setRegistration)} placeholder="Ej. Secretario/a" required /></label>}
                  <div className="form-row">
                    <label>Contraseña<input type="password" name="password" value={registration.password} onChange={updateForm(setRegistration)} minLength="10" autoComplete="new-password" required /></label>
                    <label>Confirmar contraseña<input type="password" name="confirmPassword" value={registration.confirmPassword} onChange={updateForm(setRegistration)} minLength="10" autoComplete="new-password" required /></label>
                  </div>
                  <p className="privacy-note">Tu información personal se utiliza para la gestión comunal y se protege conforme a la normativa de datos personales.</p>
                  <button className="button button--primary button--full" disabled={busy}>{busy ? 'Creando cuenta…' : 'Crear mi cuenta'} <span>→</span></button>
                </form>
                <p className="auth-switch">¿Ya tienes una cuenta? <button onClick={() => navigate('login')}>Inicia sesión</button></p>
              </>
            )}
            {(view === 'login' || view === 'executive-login' || view === 'admin-login') && (
              <>
                <p className="eyebrow">{view !== 'login' ? 'ACCESO RESTRINGIDO' : 'PORTAL DE LA JAC'}</p><h2>{view === 'executive-login' ? 'Acceso directivo' : view === 'admin-login' ? 'Acceso de administración' : 'Iniciar sesión'}</h2>
                <p className="auth-card__hint">{view === 'executive-login' ? 'Área exclusiva para Presidente, Fiscal y Administrador. Se verifican tus permisos antes de abrir el panel.' : view === 'admin-login' ? 'Ingresa con la cuenta del Administrador para publicar y administrar contenido visible en el inicio.' : 'Ingresa para gestionar la información de tu comunidad.'}</p>
                <form className="portal-form portal-form--spaced" onSubmit={submitLogin}>
                  <label>Usuario o correo electrónico<input type="text" name="correo" value={login.correo} onChange={updateForm(setLogin)} autoComplete="username" required /></label>
                  <label>Contraseña<input type="password" name="password" value={login.password} onChange={updateForm(setLogin)} autoComplete="current-password" required /></label>
                  <button type="button" className="forgot-link" onClick={() => navigate('forgot')}>¿Olvidaste tu contraseña?</button>
                  <button className="button button--primary button--full" disabled={busy}>{busy ? 'Verificando…' : view === 'admin-login' ? 'Ingresar a administración' : view === 'executive-login' ? 'Ingresar al panel directivo' : 'Ingresar al portal'} <span>→</span></button>
                </form>
                {view === 'login' ? <p className="auth-switch">¿Aún no tienes cuenta? <button onClick={() => navigate('register')}>Regístrate</button></p> : <p className="auth-switch"><button onClick={() => navigate('home')}>← Volver al inicio</button></p>}
              </>
            )}
            {view === 'forgot' && (
              <>
                <p className="eyebrow">RECUPERACIÓN SEGURA</p><h2>Recuperar contraseña</h2>
                <p className="auth-card__hint">Te enviaremos un enlace de recuperación al correo asociado a tu cuenta.</p>
                <form className="portal-form portal-form--spaced" onSubmit={submitRecovery}>
                  <label>Correo electrónico<input type="email" name="correo" value={recovery.correo} onChange={updateForm(setRecovery)} autoComplete="email" required /></label>
                  <button className="button button--primary button--full" disabled={busy}>{busy ? 'Enviando…' : 'Enviar enlace de recuperación'} <span>→</span></button>
                </form>
                <p className="auth-switch"><button onClick={() => navigate('login')}>← Volver al inicio de sesión</button></p>
              </>
            )}
            {view === 'reset' && (
              <>
                <p className="eyebrow">RECUPERACIÓN SEGURA</p><h2>Crear contraseña nueva</h2>
                <p className="auth-card__hint">Elige una contraseña segura de al menos 10 caracteres.</p>
                <form className="portal-form portal-form--spaced" onSubmit={submitRecovery}>
                  <label>Nueva contraseña<input type="password" name="password" value={recovery.password} onChange={updateForm(setRecovery)} minLength="10" autoComplete="new-password" required /></label>
                  <label>Confirmar contraseña<input type="password" name="confirmPassword" value={recovery.confirmPassword} onChange={updateForm(setRecovery)} minLength="10" autoComplete="new-password" required /></label>
                  <button className="button button--primary button--full" disabled={busy}>{busy ? 'Actualizando…' : 'Actualizar contraseña'} <span>→</span></button>
                </form>
              </>
            )}
            {message && <Message message={message} />}
          </section>
        </section>
      </main>
    );
  }

  function renderWorkspace() {
    const visibleMenuItems = menuItems.filter(
      (item) => (!item.leadershipOnly || canOpenLeadership)
        && (!item.adminOnly || canManageContent)
        && (item.id !== 'afiliados' || canReadDirectory)
        && (item.id !== 'comites' || canManageCommittees)
        && (item.id !== 'asambleas' || canManageAssembly)
        && (item.id !== 'actas' || canManageMinutes || minutes.length > 0),
    );
    return (
      <main className="workspace">
        <aside className="workspace-sidebar">
          <a className="brand brand--dark" href="#" onClick={(event) => { event.preventDefault(); openModule('resumen'); }}>
            <img src={escudoUrl} alt="Escudo de la JAC Kennedy" />
            <span>JAC <strong>KENNEDY</strong><small>PORTAL COMUNAL</small></span>
          </a>
          <p className="sidebar-label">GESTIÓN COMUNAL</p>
          <nav className="workspace-menu">
            {visibleMenuItems.map((item) => <button key={item.id} className={activeModule === item.id ? 'workspace-menu__item workspace-menu__item--active' : 'workspace-menu__item'} onClick={() => openModule(item.id)}><span>{item.icon}</span>{item.label}{activeModule === item.id && <i />}</button>)}
          </nav>
          <div className="sidebar-community"><span className="sidebar-community__mark">JK</span><span>Junta de Acción<br /><strong>Comunal Kennedy</strong></span></div>
          <div className="sidebar-user"><span className="user-avatar">{(user?.nombre || user?.correo || 'U').charAt(0).toUpperCase()}</span><span className="user-info"><strong>{user?.nombre || user?.correo || 'Usuario'}</strong><small>{user?.rol || 'Afiliado'}</small></span><button aria-label="Cerrar sesión" title="Cerrar sesión" onClick={signOut}>↪</button></div>
        </aside>
        <section className="workspace-main">
          <header className="workspace-header">
            <div><p className="eyebrow">JAC KENNEDY <span>/</span> GESTIÓN</p><h1>{currentTitle}</h1></div>
            <button className="button button--ghost button--logout" onClick={signOut}>Cerrar sesión <span>↗</span></button>
          </header>
          {message && <Message message={message} />}
          {activeModule === 'resumen' && (
            <section className="dashboard-content">
              <div className="welcome-banner"><div><p className="eyebrow">ESPACIO DE GESTIÓN</p><h2>Hola{user?.nombre ? `, ${user.nombre}` : ''}.<br />Sigamos construyendo comunidad.</h2><p>Administra desde aquí la información de la JAC Kennedy.</p></div><div className="welcome-banner__icon">✦</div></div>
              <div className="stats-grid">
                {[['Afiliados', dashboard.afiliados, '♙'], ['Comités activos', dashboard.comites, '◈'], ['Planes de trabajo', dashboard.planes, '▤'], ['Asambleas', dashboard.asambleas, '◎'], ['Evidencias', dashboard.evidencias, '↥']].map(([label, amount, icon]) => <article className="stat-card" key={label}><span className="stat-card__icon">{icon}</span><span className="stat-card__label">{label}</span><strong>{amount}</strong><small>Registros guardados</small></article>)}
              </div>
              <div className="section-heading"><div><p className="eyebrow">ACCESOS DIRECTOS</p><h2>¿Qué necesitas gestionar?</h2></div></div>
              <div className="quick-grid">{visibleMenuItems.filter((item) => item.id !== 'resumen').map((item) => <button key={item.id} className="quick-card" onClick={() => openModule(item.id)}><span className="quick-card__icon">{item.icon}</span><strong>{item.label}</strong><span>Ir al módulo <i>→</i></span></button>)}</div>
            </section>
          )}
          {activeModule === 'afiliados' && <section className="module-content">
            <ModuleHeading eyebrow="DIRECTORIO COMUNAL" title="Módulo de afiliados" description="Consulta el censo, filtra por identificación o estado, actualiza el registro y revisa comités y perfiles." />
            {canViewAffiliateDetails && <button type="button" className="button button--primary" onClick={downloadAffiliateReport}>Descargar soporte del censo en PDF <span>↓</span></button>}
            {canManageDirectory && <form className="module-card portal-form" onSubmit={submitAffiliation}>
              <h3>Registrar afiliado</h3>
              <div className="form-row"><label>Tipo de documento<select name="tipo_documento" value={affiliateForm.tipo_documento} onChange={updateForm(setAffiliateForm)}><option>CC</option><option>TI</option><option>CE</option><option>PP</option></select></label><label>Número de documento<input name="documento" value={affiliateForm.documento} onChange={updateForm(setAffiliateForm)} minLength="5" required /></label></div>
              <div className="form-row"><label>Nombres<input name="nombre" value={affiliateForm.nombre} onChange={updateForm(setAffiliateForm)} required /></label><label>Apellidos<input name="apellido" value={affiliateForm.apellido} onChange={updateForm(setAffiliateForm)} required /></label></div>
              <div className="form-row"><label>Correo<input type="email" name="correo" value={affiliateForm.correo} onChange={updateForm(setAffiliateForm)} required /></label><label>Teléfono<input type="tel" name="telefono" value={affiliateForm.telefono} onChange={updateForm(setAffiliateForm)} /></label></div>
              <div className="form-row"><label>Dirección<input name="direccion" value={affiliateForm.direccion} onChange={updateForm(setAffiliateForm)} /></label><label>Barrio<input name="barrio" value={affiliateForm.barrio} onChange={updateForm(setAffiliateForm)} required /></label></div>
              <FormActions busy={busy} label="Guardar afiliado" />
            </form>}
            <form className="module-card portal-form" onSubmit={searchAffiliates}>
              <h3>Buscar y filtrar</h3>
              <div className="form-row"><label>Nombre, correo o número de identificación<input value={affiliateSearch} onChange={(event) => setAffiliateSearch(event.target.value)} placeholder="Busca un afiliado" /></label><label>Tipo de documento<select value={affiliateDocumentType} onChange={(event) => setAffiliateDocumentType(event.target.value)}><option>CC</option><option>TI</option><option>CE</option><option>PP</option></select></label></div>
              <div className="form-row"><label>Estado<select value={affiliateStateFilter} onChange={(event) => setAffiliateStateFilter(event.target.value)}><option value="">Todos los estados</option><option>Activo</option><option>Inactivo</option><option>Retirado</option></select></label><FormActions busy={busy} label="Aplicar filtros" /></div>
            </form>
            <section className="records-card"><h3>Afiliados registrados</h3>{affiliates.length === 0 ? <p className="records-empty">No se encontraron afiliados con los filtros seleccionados.</p> : <div className="records-table-wrap"><table className="records-table"><thead><tr><th>Afiliado</th><th>Estado</th><th>Comités</th>{canViewAffiliateDetails && <th>Acciones</th>}</tr></thead><tbody>{affiliates.map((item) => <tr key={item.id}><td><strong>{item.nombre} {item.apellido}</strong><small>{item.correo || 'Datos de contacto restringidos'}</small></td><td>{item.estado}</td><td>{(item.comites || []).map((committee) => committee.nombre).join(', ') || 'Sin asignación'}</td>{canViewAffiliateDetails && <td><button className="button button--ghost button--logout" type="button" onClick={() => showAffiliateDetails(item.id)}>Ver ficha</button></td>}</tr>)}</tbody></table></div>}</section>
            {canManageDirectory && <section className="records-card"><h3>Solicitudes de dignatario pendientes</h3>{dignitaryRequests.length === 0 ? <p className="records-empty">No hay solicitudes pendientes de revisión.</p> : <div className="task-list">{dignitaryRequests.map((item) => <article className="task-row" key={`dignitary-${item.id}`}><div className="task-row__info"><strong>{item.nombre} {item.apellido}</strong><small>{item.cargo} · {item.correo} · recibida {new Date(item.created_at).toLocaleDateString('es-CO')}</small></div><div className="task-list"><button type="button" className="button button--primary" disabled={busy} onClick={() => reviewDignitaryRequest(item.id, 'Aprobada')}>Aprobar dignatario</button><button type="button" className="button button--ghost button--logout" disabled={busy} onClick={() => reviewDignitaryRequest(item.id, 'Rechazada')}>Rechazar</button></div></article>)}</div>}</section>}
            {selectedAffiliate && <section className="records-card"><h3>Ficha de afiliado · {selectedAffiliate.nombre} {selectedAffiliate.apellido}</h3>
              {canManageDirectory && <form className="portal-form" onSubmit={(event) => updateAffiliate(selectedAffiliate.id, event)}>
                <div className="form-row"><label>Nombres<input name="nombre" defaultValue={selectedAffiliate.nombre} required /></label><label>Apellidos<input name="apellido" defaultValue={selectedAffiliate.apellido} required /></label></div>
                <div className="form-row"><label>Teléfono<input name="telefono" defaultValue={selectedAffiliate.telefono || ''} /></label><label>Barrio<input name="barrio" defaultValue={selectedAffiliate.barrio || ''} required /></label></div>
                <label>Dirección<input name="direccion" defaultValue={selectedAffiliate.direccion || ''} /></label>
                <label>Estado<select name="estado" defaultValue={selectedAffiliate.estado}><option>Activo</option><option>Inactivo</option><option>Retirado</option></select></label>
                <button className="button button--primary" disabled={busy}>Actualizar afiliado <span>→</span></button>
              </form>}
              <p><strong>Correo:</strong> {selectedAffiliate.correo || 'No disponible'}</p>
              <p><strong>Roles:</strong> {(selectedAffiliate.roles || []).join(', ') || 'Afiliado'}</p>
              {canManageDirectory && <div className="task-list">{(selectedAffiliate.roles || []).filter((role) => (role !== 'Afiliado' || userRoles.includes('Administrador')) && (userRoles.includes('Administrador') || ['Dignatario', 'Secretario', 'Coordinador'].includes(role))).map((role) => <button key={role} type="button" className="button button--ghost button--logout" disabled={busy} onClick={() => removeAffiliateRole(role)}>Retirar rol {role}</button>)}</div>}
              <p><strong>Comités:</strong> {(selectedAffiliate.comites || []).map((committee) => `${committee.nombre} (${committee.rol})`).join(', ') || 'Sin asignación'}</p>
              {canManageDirectory && <form className="portal-form" onSubmit={submitRoleAssignment}><input type="hidden" name="afiliado_id" value={roleForm.afiliado_id} /><label>Asignar rol<select name="rol" value={roleForm.rol} onChange={updateForm(setRoleForm)}><option>Dignatario</option><option>Secretario</option><option>Coordinador</option>{userRoles.includes('Administrador') && <><option>Presidente</option><option>Fiscal</option><option>Administrador</option></>}</select></label><button className="button button--primary" disabled={busy || !roleForm.afiliado_id}>Asignar rol <span>→</span></button></form>}
              <button className="button button--ghost button--logout" type="button" onClick={() => setSelectedAffiliate(null)}>Cerrar ficha</button>
            </section>}
          </section>}
          {activeModule === 'comites' && <section className="module-content">
            <ModuleHeading eyebrow="EQUIPOS DE TRABAJO" title="Módulo de comités" description="Organiza equipos, responsables e integrantes de cada comité." />
            {canManageCommittees && <form className="module-card portal-form" onSubmit={submitCommittee}>
              <h3>Crear comité</h3><label>Nombre del comité<input name="nombre" value={committeeForm.nombre} onChange={updateForm(setCommitteeForm)} placeholder="Ej. Comité de Salud" required /></label>
              <div className="form-row"><label>Área de trabajo<select name="tipo_comite" value={committeeForm.tipo_comite} onChange={updateForm(setCommitteeForm)}>{committeeTypes.map((type) => <option key={type}>{type}</option>)}</select></label><label>Descripción<input name="descripcion" value={committeeForm.descripcion} onChange={updateForm(setCommitteeForm)} placeholder="Objetivo del comité" /></label></div>
              <FormActions busy={busy} label="Guardar comité" />
            </form>}
            <RecordsTable title="Comités disponibles" columns={['Nombre', 'Área', 'Estado']} rows={committees.map((item) => [item.nombre, item.tipo_comite, item.estado])} />
            {canManageCommittees && <section className="records-card"><h3>Consolidar resultados por comité</h3><div className="task-list">{committees.map((committee) => <article className="task-row" key={`report-${committee.id}`}><div className="task-row__info"><strong>{committee.nombre}</strong><small>{committee.tipo_comite} · {committee.estado}</small></div><button type="button" className="button button--ghost button--logout" disabled={busy} onClick={() => downloadCommitteeReport(committee)}>Preparar informe PDF</button></article>)}</div></section>}
            {canManageCommittees && <form className="module-card portal-form" onSubmit={submitMembership}>
              <h3>Asignar integrante</h3>
              <div className="form-row"><label>Comité<select name="comite_id" value={membershipForm.comite_id} onChange={updateForm(setMembershipForm)} required><option value="">Selecciona un comité</option>{committees.map((item) => <option value={item.id} key={item.id}>{item.nombre}</option>)}</select></label><label>Afiliado activo<select name="afiliado_id" value={membershipForm.afiliado_id} onChange={updateForm(setMembershipForm)} required><option value="">Selecciona un afiliado</option>{affiliates.filter((item) => item.estado === 'Activo').map((item) => <option value={item.id} key={item.id}>{item.nombre} {item.apellido}</option>)}</select></label></div>
              <label>Responsabilidad en el comité<input name="rol_comite" value={membershipForm.rol_comite} onChange={updateForm(setMembershipForm)} maxLength="50" required /></label>
              <FormActions busy={busy} label="Asignar al comité" />
            </form>}
            <section className="records-card"><h3>Integrantes asignados</h3>{committeeMembers.length === 0 ? <p className="records-empty">Aún no hay integrantes asignados.</p> : <div className="records-table-wrap"><table className="records-table"><thead><tr><th>Comité</th><th>Integrante</th><th>Responsabilidad</th>{canManageCommittees && <th>Acción</th>}</tr></thead><tbody>{committeeMembers.map((member) => <tr key={member.id}><td>{member.comite_nombre}</td><td>{member.nombre} {member.apellido}</td><td>{member.rol_comite}</td>{canManageCommittees && <td><button className="button button--ghost button--logout" type="button" disabled={busy} onClick={() => removeCommitteeMember(member)}>Retirar</button></td>}</tr>)}</tbody></table></div>}</section>
          </section>}
          {activeModule === 'planes' && <section className="module-content">
            <ModuleHeading eyebrow="PLANEACIÓN COMUNITARIA" title="Planes de trabajo" description="Consulta planes y objetivos. Coordinación, Presidencia y Administración pueden registrar planes." />
            {canManageCommittees && <form className="module-card portal-form" onSubmit={submitPlan}>
              <label>Comité<select name="comite_id" value={planForm.comite_id} onChange={updateForm(setPlanForm)} required><option value="">Selecciona un comité</option>{committees.map((item) => <option value={item.id} key={item.id}>{item.nombre}</option>)}</select></label>
              <label>Título del plan<input name="titulo" value={planForm.titulo} onChange={updateForm(setPlanForm)} required /></label>
              <div className="form-row"><label>Período semestral<input name="periodo_semestre" value={planForm.periodo_semestre} onChange={updateForm(setPlanForm)} pattern="[0-9]{4}-(I|II)" placeholder="2026-II" required /></label><label>Presupuesto estimado (COP)<input type="number" min="0" step="1000" name="presupuesto_estimado" value={planForm.presupuesto_estimado} onChange={updateForm(setPlanForm)} /></label></div>
              <label>Descripción<textarea name="descripcion" value={planForm.descripcion} onChange={updateForm(setPlanForm)} rows="4" /></label><FormActions busy={busy} label="Guardar plan" />
            </form>}
            <RecordsTable title="Planes visibles para tu perfil" columns={['Comité', 'Plan', 'Período', 'Estado']} rows={plans.map((item) => [item.comite_nombre, item.titulo, item.periodo_semestre, item.estado])} />
          </section>}
          {activeModule === 'asambleas' && <section className="module-content"><ModuleHeading eyebrow="PARTICIPACIÓN Y QUÓRUM" title="Registrar asamblea" description="El quórum se valida con el número actual de afiliados activos en la base de datos." /><form className="module-card portal-form" onSubmit={submitAssembly}><div className="form-row"><label>Fecha de asamblea<input type="date" name="fecha_asamblea" value={assemblyForm.fecha_asamblea} onChange={updateForm(setAssemblyForm)} required /></label><label>Tipo de asamblea<select name="tipo_asamblea" value={assemblyForm.tipo_asamblea} onChange={updateForm(setAssemblyForm)}><option>Ordinaria</option><option>Extraordinaria</option><option>Electiva</option></select></label></div><label>Afiliados presentes<input type="number" name="afiliados_presentes" value={assemblyForm.afiliados_presentes} onChange={updateForm(setAssemblyForm)} min="0" required /></label><p className="privacy-note">El total del censo no se ingresa manualmente; se calcula en el servidor para evitar inconsistencias.</p><FormActions busy={busy} label="Validar y guardar asamblea" /></form></section>}
          {activeModule === 'actividades' && <section className="module-content">
            <ModuleHeading eyebrow="AVANCE DE LOS COMITÉS" title="Actividades y tareas" description="Las personas asignadas o integrantes de cada comité pueden reportar avances; las tareas completadas alimentan el indicador de gestión." />
            {canManageCommittees && <form className="module-card portal-form" onSubmit={submitTask}>
              <h3>Registrar actividad</h3>
              <label>Plan de trabajo<select name="plan_id" value={taskForm.plan_id} onChange={updateForm(setTaskForm)} required><option value="">Selecciona un plan</option>{plans.map((item) => <option value={item.id} key={item.id}>{item.comite_nombre} · {item.titulo}</option>)}</select></label>
              <label>Actividad<input name="titulo" value={taskForm.titulo} onChange={updateForm(setTaskForm)} required /></label>
              <div className="form-row"><label>Responsable afiliado<select name="afiliado_id" value={taskForm.afiliado_id} onChange={updateForm(setTaskForm)}><option value="">Sin asignar</option>{affiliates.filter((item) => item.estado === 'Activo').map((item) => <option value={item.id} key={item.id}>{item.nombre} {item.apellido}</option>)}</select></label><label>Fecha límite<input type="date" name="fecha_limite" value={taskForm.fecha_limite} onChange={updateForm(setTaskForm)} required /></label></div>
              <div className="form-row"><label>Prioridad<select name="prioridad" value={taskForm.prioridad} onChange={updateForm(setTaskForm)}><option>Baja</option><option>Media</option><option>Alta</option></select></label><label>Descripción<textarea name="descripcion" value={taskForm.descripcion} onChange={updateForm(setTaskForm)} rows="3" /></label></div>
              <FormActions busy={busy} label="Guardar actividad" />
            </form>}
            <TaskRecords tasks={tasks} busy={busy} onSubmit={submitTaskStatus} />
          </section>}
          {activeModule === 'evidencias' && <section className="module-content">
            <ModuleHeading eyebrow="REPOSITORIO COMUNAL" title="Repositorio de evidencias" description="Organiza fotografías, actas y documentos por comité y actividad." />
            <form className="module-card portal-form" onSubmit={submitEvidence}>
              <div className="form-row"><label>Comité<select name="comite_id" value={evidenceForm.comite_id} onChange={updateForm(setEvidenceForm)} required><option value="">Selecciona un comité</option>{committees.map((item) => <option value={item.id} key={item.id}>{item.nombre}</option>)}</select></label><label>Actividad relacionada (opcional)<select name="tarea_id" value={evidenceForm.tarea_id} onChange={updateForm(setEvidenceForm)}><option value="">Evidencia general del comité</option>{tasks.filter((task) => String(task.comite_id) === String(evidenceForm.comite_id)).map((task) => <option value={task.id} key={task.id}>{task.titulo}</option>)}</select></label></div>
              <div className="form-row"><label>Tipo de evidencia<select name="tipo" value={evidenceForm.tipo} onChange={updateForm(setEvidenceForm)}><option>Acta</option><option>Fotografía</option><option>Video</option><option>Reporte</option><option>Otro</option></select></label><label>Archivo (PDF, imagen o documento)<input type="file" name="archivo" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onChange={updateForm(setEvidenceForm)} required /></label></div>
              <label>Descripción<textarea name="descripcion" value={evidenceForm.descripcion} onChange={updateForm(setEvidenceForm)} rows="4" /></label><FormActions busy={busy} label="Guardar evidencia" />
            </form>
            <section className="records-card"><h3>Evidencias disponibles para tu perfil</h3>{evidenceRecords.length === 0 ? <p className="records-empty">No hay archivos asociados a tus comités.</p> : <div className="task-list">{evidenceRecords.map((item) => <article className="task-row" key={item.id}><div className="task-row__info"><span className="publication-tag">{item.comite_nombre}</span><strong>{item.tipo}{item.tarea_titulo ? ` · ${item.tarea_titulo}` : ''}</strong><small>{item.descripcion || 'Sin descripción'} · {new Date(item.created_at).toLocaleDateString('es-CO')}</small></div><button className="button button--ghost button--logout" type="button" onClick={() => openEvidence(item)}>Abrir archivo ↗</button></article>)}</div>}</section>
          </section>}
          {activeModule === 'actas' && <section className="module-content">
            <ModuleHeading eyebrow="MEMORIA DE LOS COMITÉS" title="Actas de reunión" description="Consulta actas de tus comités. Secretaría, Coordinación, Presidencia y Administración pueden registrar actas." />
            <form className="module-card portal-form minutes-form" onSubmit={submitMinutes}>
              {!canManageMinutes && <p className="privacy-note">Tu perfil puede consultar las actas de los comités a los que pertenece, pero no crear nuevas.</p>}
              <fieldset disabled={!canManageMinutes}>
                <div className="form-row"><label>Comité<select name="comite_id" value={minutesForm.comite_id} onChange={updateForm(setMinutesForm)} required><option value="">Selecciona un comité</option>{committees.map((item) => <option value={item.id} key={item.id}>{item.nombre}</option>)}</select></label><label>Número de acta<input name="numero_acta" value={minutesForm.numero_acta} onChange={updateForm(setMinutesForm)} placeholder="Ej. 01-2026" required /></label></div>
                <div className="form-row"><label>Fecha de reunión<input type="date" name="fecha_reunion" value={minutesForm.fecha_reunion} onChange={updateForm(setMinutesForm)} required /></label><label>Lugar<input name="lugar" value={minutesForm.lugar} onChange={updateForm(setMinutesForm)} required /></label></div>
                <label>Asunto<input name="asunto" value={minutesForm.asunto} onChange={updateForm(setMinutesForm)} required /></label>
                <label>Asistentes<textarea name="asistentes" value={minutesForm.asistentes} onChange={updateForm(setMinutesForm)} rows="3" placeholder="Nombres y roles de las personas asistentes" required /></label>
                <label>Orden del día<textarea name="orden_dia" value={minutesForm.orden_dia} onChange={updateForm(setMinutesForm)} rows="3" required /></label>
                <label>Desarrollo de la reunión<textarea name="desarrollo" value={minutesForm.desarrollo} onChange={updateForm(setMinutesForm)} rows="5" required /></label>
                <label>Compromisos y acuerdos<textarea name="compromisos" value={minutesForm.compromisos} onChange={updateForm(setMinutesForm)} rows="4" required /></label>
                <div className="form-row"><label>Responsable del seguimiento<input name="responsable_compromisos" value={minutesForm.responsable_compromisos} onChange={updateForm(setMinutesForm)} /></label><label>Próxima reunión<input type="date" name="proxima_reunion" value={minutesForm.proxima_reunion} onChange={updateForm(setMinutesForm)} /></label></div>
                <FormActions busy={busy} label="Guardar acta" />
              </fieldset>
            </form>
            <section className="records-card"><h3>Actas disponibles</h3>{minutes.length === 0 ? <p className="records-empty">Aún no hay actas disponibles para tu perfil.</p> : <div className="minutes-list">{minutes.map((item) => <article className="minute-row" key={item.id}><span className="minute-row__icon">▧</span><span className="minute-row__info"><strong>{item.comite_nombre} · Acta {item.numero_acta}</strong><small>{item.asunto} · {item.fecha_reunion}</small></span><button className="button button--ghost button--logout" onClick={() => downloadMinutes(item)}>Descargar PDF ↓</button></article>)}</div>}</section>
          </section>}
          {activeModule === 'contenido' && canManageContent && <section className="module-content"><ModuleHeading eyebrow="SOLO ADMINISTRADOR" title="Administrar publicaciones" description="Carga imágenes, videos y documentos que se mostrarán en el inicio para la categoría seleccionada." /><form className="module-card portal-form publication-form" onSubmit={submitPublication}><div className="form-row"><label>Sección<select name="categoria" value={publicationForm.categoria} onChange={updateForm(setPublicationForm)}>{publicationCategories.map((category) => <option key={category}>{category}</option>)}</select></label><label>Título<input name="titulo" value={publicationForm.titulo} onChange={updateForm(setPublicationForm)} required /></label></div><label>Descripción<textarea name="descripcion" value={publicationForm.descripcion} onChange={updateForm(setPublicationForm)} rows="3" /></label><div className="form-row"><label>Fecha del evento (opcional)<input type="datetime-local" name="fecha_evento" value={publicationForm.fecha_evento} onChange={updateForm(setPublicationForm)} /></label><label>Fotografía, video o documento<input type="file" name="archivo" accept=".jpg,.jpeg,.png,.webp,.mp4,.webm,.pdf,.doc,.docx,image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf" onChange={updateForm(setPublicationForm)} required /><small className="upload-hint">Imágenes y documentos: hasta 10 MB. Videos: hasta 50 MB. Formatos MP4 y WebM para video.</small></label></div><FormActions busy={busy} label="Publicar en el inicio" /></form><section className="records-card"><h3>Contenido cargado</h3>{adminPublications.length === 0 ? <p className="records-empty">Aún no hay publicaciones cargadas.</p> : <div className="admin-publications">{adminPublications.map((item) => <article className="admin-publication" key={item.id}><div><span className="publication-tag">{item.categoria}</span><strong>{item.titulo}</strong><small>{item.tipo_archivo}{item.fecha_evento ? ` · ${item.fecha_evento}` : ''}</small></div><div className="admin-publication__actions"><span className={item.visible ? 'visibility-tag visibility-tag--on' : 'visibility-tag'}>{item.visible ? 'Visible' : 'Oculta'}</span><button type="button" className="text-action" disabled={busy} onClick={() => setPublicationVisibility(item, !item.visible)}>{item.visible ? 'Ocultar' : 'Publicar'}</button></div></article>)}</div>}</section></section>}
          {activeModule === 'directivo' && canOpenLeadership && <section className="module-content leadership-content"><div className="leadership-header"><ModuleHeading eyebrow="PANEL RESTRINGIDO · PRESIDENTE · FISCAL · ADMINISTRADOR" title="Avance de la gestión comunal" description="Indicadores consolidados de planes, actividades, evidencias, actas y compromisos registrados." /><button className="button button--primary leadership-download" onClick={downloadManagementReport} disabled={busy}>{busy ? 'Generando…' : 'Descargar informe APA 7'} <span>↓</span></button></div>{managementData ? <><div className="leadership-stats">{[['Afiliados', managementData.resumen.afiliados], ['Comités', managementData.resumen.comites], ['Planes', managementData.resumen.planes], ['Actividades', managementData.resumen.tareas], ['Actas', managementData.resumen.actas], ['Vencidas', managementData.resumen.obligaciones_vencidas], ['Por vencer', managementData.resumen.obligaciones_por_vencer]].map(([label, amount]) => <article className="lead-stat" key={label}><span>{label}</span><strong>{amount}</strong></article>)}</div><div className="section-heading leadership-section-heading"><div><p className="eyebrow">INDICADORES POR EQUIPO</p><h2>Avance de cada comité</h2></div></div><div className="committee-progress-grid">{managementData.comites.map((committee) => <CommitteeProgressCard committee={committee} key={committee.id} />)}</div><div className="section-heading leadership-section-heading"><div><p className="eyebrow">SITUACIÓN DE OBLIGACIONES</p><h2>Alertas de seguimiento</h2></div><button className="text-action" onClick={() => openModule('obligaciones')}>Gestionar compromisos →</button></div><AlertSummary obligations={managementData.obligaciones} /></> : <p className="records-empty">Cargando datos directivos…</p>}</section>}
          {activeModule === 'reportes' && canOpenLeadership && <section className="module-content leadership-content">
            <ModuleHeading eyebrow="ACCESO DIRECTIVO" title="Generador de reportes institucionales" description="Consolida el censo, la asistencia, las actividades, las evidencias y el seguimiento normativo registrado." />
            <section className="records-card"><h3>Informe de gestión completo</h3><p>El PDF incluye resúmenes de afiliados por estado, resultados por comité, asistencia a asambleas, actividades y responsables, soportes relacionados y compromisos normativos. Omite números de identificación y datos de contacto.</p><p className="privacy-note">Las alertas son herramientas de prevención y control interno; no constituyen certificaciones automáticas de cumplimiento legal.</p><button className="button button--primary" type="button" onClick={downloadOperationalReport} disabled={busy}>{busy ? 'Generando informe…' : 'Generar y descargar PDF' } <span>↓</span></button></section>
          </section>}
          {activeModule === 'obligaciones' && canOpenLeadership && <section className="module-content leadership-content"><ModuleHeading eyebrow="ACCESO RESTRINGIDO · PRESIDENTE · FISCAL · ADMINISTRADOR" title="Deberes y compromisos" description="Registra el responsable, la fecha y la fuente normativa que la JAC haya verificado. Las alertas indican vencimientos del seguimiento, no certifican el cumplimiento legal." /><form className="module-card portal-form obligation-form" onSubmit={submitObligation}><h3>Agregar compromiso</h3><label>Compromiso u obligación<input name="titulo" value={obligationForm.titulo} onChange={updateForm(setObligationForm)} required /></label><label>Descripción<textarea name="descripcion" value={obligationForm.descripcion} onChange={updateForm(setObligationForm)} rows="3" required /></label><div className="form-row"><label>Responsable<select name="responsable_tipo" value={obligationForm.responsable_tipo} onChange={updateForm(setObligationForm)}><option value="Comite">Comité</option><option value="Dignatario">Dignatario</option></select></label>{obligationForm.responsable_tipo === 'Comite' ? <label>Comité<select name="comite_id" value={obligationForm.comite_id} onChange={updateForm(setObligationForm)} required><option value="">Selecciona un comité</option>{committees.map((item) => <option value={item.id} key={item.id}>{item.nombre}</option>)}</select></label> : <label>Cargo del dignatario<input name="responsable_cargo" value={obligationForm.responsable_cargo} onChange={updateForm(setObligationForm)} required /></label>}</div>{obligationForm.responsable_tipo === 'Dignatario' && <label>Nombre del responsable (opcional)<input name="responsable_nombre" value={obligationForm.responsable_nombre} onChange={updateForm(setObligationForm)} /></label>}<div className="form-row"><label>Fecha límite<input type="date" name="fecha_limite" value={obligationForm.fecha_limite} onChange={updateForm(setObligationForm)} required /></label><label>Referencia normativa verificada<input name="referencia_normativa" value={obligationForm.referencia_normativa} onChange={updateForm(setObligationForm)} placeholder="Ej. Ley 2166 de 2021, art. …" required /></label></div><p className="privacy-note">Registra la referencia después de contrastarla con el texto vigente de la norma o la orientación de la entidad competente.</p><FormActions busy={busy} label="Guardar compromiso" /></form>{managementData ? <ObligationList obligations={managementData.obligaciones} busy={busy} onSubmit={submitObligationUpdate} /> : <p className="records-empty">Cargando obligaciones…</p>}</section>}
        </section>
      </main>
    );
  }

  if (view === 'home') return renderHome();
  if (view === 'workspace') return renderWorkspace();
  return renderAuth();
}

function Message({ message }) {
  return <div className={`portal-message portal-message--${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.type === 'error' ? '!' : '✓'} {message.text}</div>;
}

function ModuleHeading({ eyebrow, title, description }) {
  return <div className="module-heading"><p className="eyebrow">{eyebrow}</p><h2>{title}</h2><p>{description}</p></div>;
}

function FormActions({ busy, label }) {
  return <button className="button button--primary" disabled={busy}>{busy ? 'Guardando…' : label} <span>→</span></button>;
}

function RecordsTable({ title, columns, rows }) {
  return <section className="records-card"><h3>{title}</h3>{rows.length === 0 ? <p className="records-empty">Aún no hay registros disponibles.</p> : <div className="records-scroll"><table><thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={`${row[0]}-${index}`}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell || '—'}</td>)}</tr>)}</tbody></table></div>}</section>;
}

function CommitteeProgressCard({ committee }) {
  const percent = Math.min(100, Math.max(0, Number(committee.porcentaje_avance) || 0));
  const circumference = 2 * Math.PI * 31;
  return (
    <article className="committee-progress-card">
      <div className="committee-progress-card__top">
        <div><span className="committee-progress-card__type">{committee.tipo_comite}</span><h3>{committee.nombre}</h3></div>
        <div className="progress-ring" role="img" aria-label={`${percent}% de avance`}>
          <svg viewBox="0 0 76 76" aria-hidden="true">
            <circle className="progress-ring__track" cx="38" cy="38" r="31" />
            <circle className="progress-ring__value" cx="38" cy="38" r="31" style={{ strokeDasharray: circumference, strokeDashoffset: circumference * (1 - percent / 100) }} />
          </svg>
          <strong>{percent}%</strong>
        </div>
      </div>
      <div className="committee-progress-card__stats">
        <span><strong>{committee.total_planes}</strong> planes</span>
        <span><strong>{committee.tareas_completadas}/{committee.total_tareas}</strong> actividades</span>
        <span><strong>{committee.total_evidencias}</strong> evidencias</span>
        <span><strong>{committee.total_actas}</strong> actas</span>
      </div>
      <div className="committee-progress-card__bar"><i style={{ width: `${percent}%` }} /></div>
      {committee.total_tareas === 0 && <small className="no-activities">Sin actividades registradas; el avance se muestra en 0 %.</small>}
    </article>
  );
}

function alertPresentation(level) {
  if (level === 'Rojo') return { className: 'alert-status alert-status--red', label: 'Vencida' };
  if (level === 'Amarillo') return { className: 'alert-status alert-status--yellow', label: 'Por vencer' };
  return { className: 'alert-status alert-status--green', label: 'Al día / cumplida' };
}

function AlertSummary({ obligations }) {
  const alerts = obligations || [];
  if (alerts.length === 0) return <p className="records-empty">No hay compromisos registrados. El panel no presume obligaciones ni fechas no ingresadas.</p>;
  return <div className="alert-summary">{alerts.slice(0, 5).map((item) => {
    const status = alertPresentation(item.nivel_alerta);
    return <article className="alert-summary__item" key={item.id}><span className={status.className} /><div><strong>{item.titulo}</strong><small>{item.responsable_tipo === 'Comite' ? item.comite_nombre : `${item.responsable_cargo}${item.responsable_nombre ? ` · ${item.responsable_nombre}` : ''}`} · límite {item.fecha_limite}</small></div><span className={`${status.className} alert-summary__label`}>{item.estado_alerta}</span></article>;
  })}</div>;
}

function ObligationList({ obligations, busy, onSubmit }) {
  if (!obligations.length) return <section className="records-card"><h3>Compromisos en seguimiento</h3><p className="records-empty">No hay compromisos registrados todavía.</p></section>;
  return <section className="records-card"><h3>Compromisos en seguimiento</h3><div className="obligation-list">{obligations.map((item) => {
    const status = alertPresentation(item.nivel_alerta);
    return <details className="obligation-card" key={item.id}><summary><span className={status.className} /><span className="obligation-card__summary"><strong>{item.titulo}</strong><small>{item.responsable_tipo === 'Comite' ? item.comite_nombre : `${item.responsable_cargo}${item.responsable_nombre ? ` · ${item.responsable_nombre}` : ''}`} · vence {item.fecha_limite}</small></span><span className={`${status.className} obligation-card__status`}>{item.estado_alerta} · {item.porcentaje_avance}%</span></summary><div className="obligation-card__details"><p>{item.descripcion}</p><small>Referencia ingresada: {item.referencia_normativa}</small><form className="portal-form obligation-update" onSubmit={(event) => onSubmit(item.id, event)}><div className="form-row"><label>Estado<select name="estado" defaultValue={item.estado}><option>Pendiente</option><option>En progreso</option><option>Cumplida</option></select></label><label>Avance (%)<input type="number" name="porcentaje_avance" min="0" max="100" defaultValue={item.porcentaje_avance} required /></label></div><label>Observaciones<textarea name="observaciones" rows="2" defaultValue={item.observaciones || ''} /></label><label>Enlace a evidencia (opcional)<input type="url" name="evidencia_url" defaultValue={item.evidencia_url || ''} /></label><button className="button button--primary" disabled={busy}>Actualizar seguimiento <span>→</span></button></form></div></details>;
  })}</div></section>;
}

function TaskRecords({ tasks, busy, onSubmit }) {
  if (tasks.length === 0) return <section className="records-card"><h3>Actividades de los comités</h3><p className="records-empty">No hay actividades registradas. Crea un plan y agrega sus primeras tareas.</p></section>;
  return <section className="records-card"><h3>Actividades de los comités</h3><div className="task-list">{tasks.map((task) => <article className="task-row" key={task.id}><div className="task-row__info"><span className="publication-tag">{task.comite_nombre}</span><strong>{task.titulo}</strong><small>{task.plan_titulo} · Fecha límite: {task.fecha_limite} · Prioridad: {task.prioridad}{task.responsable ? ` · Responsable: ${task.responsable}` : ''}</small></div><form onSubmit={(event) => onSubmit(task.id, event)}><label className="sr-only" htmlFor={`task-state-${task.id}`}>Estado de {task.titulo}</label><select id={`task-state-${task.id}`} name="estado" defaultValue={task.estado}><option>Pendiente</option><option>En progreso</option><option>Completada</option><option>Atrasada</option></select><button className="button button--ghost button--logout" disabled={busy}>Reportar avance</button></form></article>)}</div></section>;
}

export default App;
