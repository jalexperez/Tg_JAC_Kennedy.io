import { useState } from 'react';
import '../css/normalize.css';
import '../css/estilos.css';

const navLinks = ['Inicio', 'Acerca de', 'Contacto', 'Blog'];

const features = [
  {
    icon: './images/shapes.svg',
    title: 'Comisiones',
    text: 'Equipo de personas encargadas de cada una de las siete líneas estratégicas.',
  },
  {
    icon: './images/paint.svg',
    title: 'Directivos',
    text: 'Personas oficiales para llevar a cabo los actos administrativos de la organización.',
  },
  {
    icon: './images/code.svg',
    title: 'Proyectos, Planes y Programas',
    text: 'Iniciativa específica con objetivos concretos y un plazo determinado; plan comunitario es un conjunto de estrategias y acciones a largo plazo para el desarrollo integral de la comunidad; y programa comunitario es un conjunto continuo de actividades coordinadas para alcanzar objetivos específicos en un área particular.',
  },
];

const initiatives = [
  { label: 'Proyectos', title: 'Deportivos', items: ['Culturales', 'Ambientales', 'Poblacionales'] },
  { label: 'Programas', title: 'Tertuliando', items: ['Mi barrio en marcha', 'Kennedy saludable', 'Kennedy presente'] },
  { label: 'Actividades', title: 'Vacunación', items: ['Asesorías', 'Planificación', 'Recreando'] },
];

const testimonials = [
  {
    name: 'Antonela Pérez',
    role: 'estudiante de la Institución Universitaria Grancolombiano.',
    quote: 'La JAC Kennedy es una organización importante para el buen desarrollo del barrio.',
    image: './images/face.jpg',
  },
  {
    name: 'Mi nombre es ######',
    role: 'estudiante de Obra civil.',
    quote: 'El trabajo comunitario fortalece la participación ciudadana y mejora la calidad de vida de la comunidad.',
    image: './images/face2.jpg',
  },
  {
    name: 'Mi nombre es Karla Zamora',
    role: 'estudiante de Auxiliar de enfermería.',
    quote: 'Una institución que promueve la unión, el bienestar y la solución de necesidades del barrio.',
    image: './images/face3.jpg',
  },
  {
    name: 'Mi nombre es #####',
    role: 'adulto mayor.',
    quote: 'La JAC Kennedy aporta esperanza, organización y apoyo real para la comunidad.',
    image: './images/face4.jpg',
  },
];

const faqs = [
  {
    question: '¿Para qué sirve la JAC Kennedy?',
    answer:
      'La JAC Kennedy impulsa el bienestar social y colectivo de la comunidad, organiza procesos de participación y apoya la gestión de proyectos comunitarios.',
  },
  {
    question: '¿Qué me puede ayudar la JAC Kennedy?',
    answer:
      'Puede orientar y acompañar a la comunidad en temas de organización, participación, gestión de proyectos, apoyo vecinal y fortalecimiento del tejido social.',
  },
  {
    question: '¿Qué es la JAC Kennedy?',
    answer:
      'Es una organización de acción comunal sin ánimo de lucro que trabaja por el desarrollo de la comunidad, la participación ciudadana y la ejecución de planes y programas locales.',
  },
];

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [openFaq, setOpenFaq] = useState(0);

  const nextSlide = () => {
    setActiveSlide((current) => (current + 1) % testimonials.length);
  };

  const prevSlide = () => {
    setActiveSlide((current) => (current - 1 + testimonials.length) % testimonials.length);
  };

  const toggleFaq = (index) => {
    setOpenFaq((current) => (current === index ? -1 : index));
  };

  return (
    <>
      <header className="hero">
        <nav className="nav container">
          <div className="nav__logo">
            <h2 className="nav__title">JAC KENNEDY</h2>
          </div>

          <ul className={`nav__link nav__link--menu ${menuOpen ? 'nav__link--show' : ''}`}>
            {navLinks.map((link) => (
              <li className="nav__items" key={link}>
                <a href="#" className="nav__links">
                  {link}
                </a>
              </li>
            ))}
            <img src="./images/close.svg" className="nav__close" onClick={() => setMenuOpen(false)} alt="Cerrar menú" />
          </ul>

          <div className="nav__menu" onClick={() => setMenuOpen(true)}>
            <img src="./images/menu.svg" className="nav__img" alt="Abrir menú" />
          </div>
        </nav>

        <section className="hero__container container">
          <h1 className="hero__title">Junta de Acción Comunal</h1>
          <h1>John F. KENNEDY.</h1>
          <p className="hero__paragraph">
            Somos una organización sin ánimo de lucro que vela por el bienestar de la Comunidad.
          </p>
          <a href="#" className="cta">Hagamos historia</a>
        </section>
      </header>

      <main>
        <section className="container about">
          <h2 className="subtitle">¿Qué encontraremos en esta organización?</h2>
          <p className="about__paragraph">
            Acompañamiento y asesoramiento en procesos comunitarios entre la población y la administración municipal.
          </p>

          <div className="about__main">
            {features.map((feature) => (
              <article className="about__icons" key={feature.title}>
                <img src={feature.icon} className="about__icon" alt={feature.title} />
                <h3 className="about__title">{feature.title}</h3>
                <p className="about__paragrah">{feature.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="knowledge">
          <div className="knowledge__container container">
            <div className="knowledege__texts">
              <h2 className="subtitle">
                Compartimos el conocimiento articulado con los diversos escenarios comunales, municipal...
              </h2>
              <p className="knowledge__paragraph">
                Organización social-comunitaria apoyada por el estado colombiano.
              </p>
              <a href="#" className="cta">Participa de tu barrio</a>
            </div>

            <figure className="knowledge__picture">
              <img src="./images/Escudo.png" className="knowledge__img" alt="Escudo de la JAC Kennedy" />
            </figure>
          </div>
        </section>

        <section className="price container">
          <h2 className="subtitle">Entérate y participa de las actividades de tu barrio</h2>

          <div className="price__table">
            {initiatives.map((initiative) => (
              <div className={`price__element ${initiative.title === 'Tertuliando' ? 'price__element--best' : ''}`} key={initiative.title}>
                <p className="price__name">{initiative.label}</p>
                <h3 className="price__price">{initiative.title}</h3>

                <div className="price__items">
                  {initiative.items.map((item) => (
                    <p className="price__features" key={item}>{item}</p>
                  ))}
                </div>

                <a href="#" className="price__cta">Participa</a>
              </div>
            ))}
          </div>
        </section>

        <section className="testimony">
          <div className="testimony__container container">
            <img src="./images/leftarrow.svg" className="testimony__arrow" id="before" onClick={prevSlide} alt="Anterior" />

            {testimonials.map((person, index) => (
              <section
                key={person.name}
                className={`testimony__body ${index === activeSlide ? 'testimony__body--show' : ''}`}
                data-id={index + 1}
              >
                <div className="testimony__texts">
                  <h2 className="subtitle">
                    {person.name},
                    <span className="testimony__course">{person.role}</span>
                  </h2>
                  <p className="testimony__review">{person.quote}</p>
                </div>

                <figure className="testimony__picture">
                  <img src={person.image} className="testimony__img" alt={person.name} />
                </figure>
              </section>
            ))}

            <img src="./images/rightarrow.svg" className="testimony__arrow" id="next" onClick={nextSlide} alt="Siguiente" />
          </div>
        </section>

        <section className="questions container">
          <h2 className="subtitle">Preguntas frecuentes</h2>
          <p className="questions__paragraph">
            La comunidad debe conocer su misión, objetivos y cómo participar activamente en la iniciativa.
          </p>

          <section className="questions__container">
            {faqs.map((faq, index) => (
              <article className={`questions__padding ${openFaq === index ? 'questions__padding--add' : ''}`} key={faq.question}>
                <div className="questions__answer">
                  <h3 className="questions__title" onClick={() => toggleFaq(index)}>
                    {faq.question}
                    <span className={`questions__arrow ${openFaq === index ? 'questions__arrow--rotate' : ''}`}>
                      <img src="./images/arrow.svg" className="questions__img" alt="Abrir respuesta" />
                    </span>
                  </h3>

                  <p className="questions__show" style={{ height: openFaq === index ? 'auto' : '0px' }}>
                    {faq.answer}
                  </p>
                </div>
              </article>
            ))}
          </section>

          <section className="questions__offer">
            <h2 className="subtitle">¿Hacemos de nuestro barrio un territorio mejor?</h2>
            <p className="questions__copy">
              La participación activa de la comunidad es clave para fortalecer la cooperación, mejorar la calidad de vida y generar soluciones sostenibles.
            </p>
            <a href="#" className="cta">Aprende ahora</a>
          </section>
        </section>
      </main>

      <footer className="footer">
        <section className="footer__container container">
          <nav className="nav nav--footer">
            <h2 className="footer__title">JAC Kennedy.</h2>

            <ul className="nav__link nav__link--footer">
              {navLinks.map((link) => (
                <li className="nav__items" key={link}>
                  <a href="#" className="nav__links">
                    {link}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <form className="footer__form" action="https://miserviciosjapa.github.io/JAC_Kennedy/" method="POST">
            <h2 className="footer__newsletter">Suscríbete a la JAC Kennedy</h2>
            <div className="footer__inputs">
              <input type="email" placeholder="Email:" className="footer__input" name="_replyto" />
              <input type="submit" value="Regístrate" className="footer__submit" />
            </div>
          </form>
        </section>

        <section className="footer__copy container">
          <div className="footer__social">
            <a href="#" className="footer__icons"><img src="./images/facebook.svg" className="footer__img" alt="Facebook" /></a>
            <a href="#" className="footer__icons"><img src="./images/twitter.svg" className="footer__img" alt="Twitter" /></a>
            <a href="#" className="footer__icons"><img src="./images/youtube.svg" className="footer__img" alt="YouTube" /></a>
          </div>

          <h3 className="footer__copyright">Derechos reservados © Alexander Pérez</h3>
        </section>
      </footer>
    </>
  );
}

export default App;
