"use strict";

// Solo interacciones de diseño. No calcula FCL ni riesgo y no llama a la API;
// el formulario de contacto abre el correo del visitante hacia el proyecto.
const toast = document.getElementById("toast");
let toastTimer;

// Flechas en SVG: en iOS los caracteres de flecha se dibujan como emojis de
// color y cambian el aspecto de los botones.
const ICONO_FLECHA_DERECHA =
  '<svg class="icon-arrow" viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6" /></svg>';
const ICONO_FLECHA_NE =
  '<svg class="icon-arrow" viewBox="0 0 24 24"><path d="M7 17 17 7M10 7h7v7" /></svg>';

function showNotice(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 5000);
}

// El indicador acompaña clics y selecciona la sección bajo una línea de lectura.
const navLinks = Array.from(document.querySelectorAll(".nav-links a"));
const navIndicator = document.querySelector(".nav-indicator");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// Acercamiento de la tarjeta original: sin modal, copia ni cambio de contenido.
const overviewCard = document.querySelector(".overview-card[role='button']");

function setOverviewExpanded(expanded) {
  if (!overviewCard) return;
  overviewCard.classList.toggle("is-expanded", expanded);
  overviewCard.setAttribute("aria-expanded", String(expanded));
}

if (overviewCard) {
  overviewCard.addEventListener("click", () => {
    setOverviewExpanded(overviewCard.getAttribute("aria-expanded") !== "true");
  });
  overviewCard.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setOverviewExpanded(overviewCard.getAttribute("aria-expanded") !== "true");
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overviewCard.getAttribute("aria-expanded") === "true") {
      setOverviewExpanded(false);
      overviewCard.focus();
    }
  });
}

// Giro continuo mientras el logo está señalado; al salir, vuelve gradualmente a cero.
const logoLink = document.querySelector(".nav-wrap .project-identity");
const logoMark = logoLink?.querySelector(".project-mark");
let logoSpin;
let logoReturn;

function startLogoSpin() {
  if (!logoMark || reducedMotion.matches) return;
  logoReturn?.cancel();
  logoReturn = null;
  if (!logoSpin) {
    logoSpin = logoMark.animate(
      [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
      { duration: 2400, iterations: Infinity, easing: "linear" },
    );
  }
  logoSpin.play();
}

function returnLogoToRest() {
  if (!logoMark || !logoSpin || logoLink.matches(":hover") || logoLink === document.activeElement) return;
  const currentTransform = getComputedStyle(logoMark).transform;
  logoSpin.cancel();
  logoSpin = null;
  logoReturn?.cancel();
  logoReturn = logoMark.animate(
    [{ transform: currentTransform }, { transform: "rotate(0deg)" }],
    { duration: 1250, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

if (logoLink && logoMark) {
  logoLink.addEventListener("pointerenter", startLogoSpin);
  logoLink.addEventListener("pointerleave", returnLogoToRest);
  logoLink.addEventListener("focus", startLogoSpin);
  logoLink.addEventListener("blur", returnLogoToRest);
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) {
      logoSpin?.cancel();
      logoReturn?.cancel();
      logoSpin = null;
      logoReturn = null;
      logoMark.style.transform = "rotate(0deg)";
    }
  });
}

function setActiveNavLink(activeLink) {
  if (!activeLink) return;

  for (const link of navLinks) {
    const isActive = link === activeLink;
    link.classList.toggle("active", isActive);
    if (isActive) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }

  if (navIndicator) {
    const center = activeLink.offsetLeft + activeLink.offsetWidth / 2;
    navIndicator.style.transform = `translate3d(${center - navIndicator.offsetWidth / 2}px, 0, 0)`;
  }
}

// Un mismo desplazamiento para el menú y para el enlace del hero: lleva el
// titular de la calculadora justo bajo la barra fija. La posición se calcula a
// mano porque el salto nativo del navegador se quedaba a medio camino en móvil.
function irACalculadora() {
  const calculatorHeading = document.querySelector(
    "#calculadora .section-heading h2",
  );
  if (!calculatorHeading) return;

  if (window.location.hash !== "#calculadora") {
    window.history.pushState(null, "", "#calculadora");
  }

  const margen = parseFloat(
    getComputedStyle(document.documentElement).scrollPaddingTop,
  ) || 0;
  const destino = Math.max(
    calculatorHeading.getBoundingClientRect().top + window.scrollY - margen,
    0,
  );
  const inicio = window.scrollY;
  const suave = !reducedMotion.matches;

  window.scrollTo({ top: destino, behavior: suave ? "smooth" : "instant" });

  // Si el navegador ignora el desplazamiento suave, se baja del todo sin animar.
  if (suave) {
    setTimeout(() => {
      if (Math.abs(window.scrollY - inicio) < 8) {
        window.scrollTo({ top: destino, behavior: "instant" });
      }
    }, 350);
  }
}

for (const link of navLinks) {
  link.addEventListener("click", (event) => {
    setActiveNavLink(link);
    if (link.getAttribute("href") !== "#calculadora") return;

    event.preventDefault();
    irACalculadora();
  });
}

const initialNavLink =
  navLinks.find((link) => link.getAttribute("href") === window.location.hash) ||
  navLinks.find((link) => link.classList.contains("active")) ||
  navLinks[0];
setActiveNavLink(initialNavLink);

if ("ResizeObserver" in window && navIndicator) {
  new ResizeObserver(() => {
    const current = navLinks.find((link) => link.classList.contains("active"));
    setActiveNavLink(current);
  }).observe(document.querySelector(".nav-links"));
} else {
  window.addEventListener("resize", () => {
    const current = navLinks.find((link) => link.classList.contains("active"));
    setActiveNavLink(current);
  });
}

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    const current = navLinks.find((link) => link.classList.contains("active"));
    setActiveNavLink(current);
  });
}

// Alterna el titular cada quince segundos; el enlace contextual lleva a la calculadora.
const heroTitle = document.getElementById("hero-title");
const heroMessages = Array.from(document.querySelectorAll("[data-hero-message]"));
const heroCta = document.querySelector(".hero-discover-link");
const heroCtaLabel = heroCta.querySelector(".hero-cta-label");
const heroCtaArrow = heroCta.querySelector(".hero-cta-arrow");
let heroCycleTimer;

function setHeroMessage(state) {
  heroTitle.dataset.state = state;
  for (const message of heroMessages) {
    message.setAttribute("aria-hidden", String(message.dataset.heroMessage !== state));
  }

  const isQuestion = state === "question";
  const label = isQuestion ? "Descúbrelo aquí" : "Acerca del proyecto";
  heroCta.href = isQuestion ? "#calculadora" : "#about";
  heroCtaLabel.textContent = label;
  heroCtaArrow.innerHTML = isQuestion ? ICONO_FLECHA_NE : ICONO_FLECHA_DERECHA;
  heroCta.setAttribute("aria-label", label);
  heroCta.removeAttribute("hidden");
  heroCta.classList.add("is-visible");
  heroCta.removeAttribute("aria-hidden");
  heroCta.removeAttribute("tabindex");
}

// «Descúbrelo aquí» baja a la calculadora como el enlace del menú.
heroCta.addEventListener("click", (event) => {
  if (heroCta.getAttribute("href") !== "#calculadora") return;
  event.preventDefault();
  setActiveNavLink(
    navLinks.find((link) => link.getAttribute("href") === "#calculadora"),
  );
  irACalculadora();
});

function stopHeroCycle() {
  clearTimeout(heroCycleTimer);
}

function cycleHeroMessage() {
  if (reducedMotion.matches || document.hidden) return;

  // No ocultar el enlace mientras una persona lo está usando con teclado.
  if (document.activeElement === heroCta) {
    heroCycleTimer = setTimeout(cycleHeroMessage, 800);
    return;
  }

  const currentState = heroTitle.dataset.state || "primary";
  const nextState = currentState === "primary" ? "question" : "primary";
  setHeroMessage(nextState);
  heroCycleTimer = setTimeout(cycleHeroMessage, 15000);
}

function syncHeroCycle() {
  stopHeroCycle();
  if (reducedMotion.matches) {
    setHeroMessage("primary");
    return;
  }
  if (!document.hidden) heroCycleTimer = setTimeout(cycleHeroMessage, 15000);
}

syncHeroCycle();
reducedMotion.addEventListener?.("change", syncHeroCycle);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopHeroCycle();
  else syncHeroCycle();
});

// El sitio no tiene servidor de correo: el formulario arma la consulta y la
// abre en la aplicación de correo del visitante, dirigida al correo del proyecto.
const CORREO_CONTACTO = "cantilloluis@uninorte.edu.co";

document.getElementById("contact-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const datos = new FormData(event.currentTarget);
  const campo = (nombre) => String(datos.get(nombre) || "").trim();

  const nombre = campo("name") || "Sin nombre";
  const empresa = campo("company") || "No indicada";
  const correo = campo("email") || "No indicado";
  const mensaje = campo("message") || "(sin mensaje)";

  const asunto = `Consulta desde la web — ${nombre}`;
  const cuerpo = [
    `Nombre: ${nombre}`,
    `Empresa: ${empresa}`,
    `Correo: ${correo}`,
    "",
    "Consulta:",
    mensaje,
  ].join("\n");

  window.location.href =
    `mailto:${CORREO_CONTACTO}` +
    `?subject=${encodeURIComponent(asunto)}` +
    `&body=${encodeURIComponent(cuerpo)}`;
  showNotice(
    `Se abrió tu correo con la consulta lista para enviar a ${CORREO_CONTACTO}.`,
  );
});

if ("IntersectionObserver" in window) {
  const sections = Array.from(document.querySelectorAll("main > section"));
  let navFrame = 0;

  const updateActiveSection = () => {
    navFrame = 0;
    const activationLine = Math.min(window.innerHeight * 0.38, 300);
    let nearest = null;
    let nearestDistance = Infinity;

    for (const section of sections) {
      const rect = section.getBoundingClientRect();
      const distance = activationLine < rect.top
        ? rect.top - activationLine
        : activationLine > rect.bottom
          ? activationLine - rect.bottom
          : 0;
      if (distance < nearestDistance) {
        nearest = section;
        nearestDistance = distance;
      }
    }

    if (nearest) {
      setActiveNavLink(
        navLinks.find((link) => link.getAttribute("href") === `#${nearest.id}`),
      );
    }
  };

  const scheduleActiveSectionUpdate = () => {
    if (!navFrame) navFrame = window.requestAnimationFrame(updateActiveSection);
  };

  window.addEventListener("scroll", scheduleActiveSectionUpdate, { passive: true });
  window.addEventListener("resize", scheduleActiveSectionUpdate);
  for (const section of sections) {
    new IntersectionObserver(scheduleActiveSectionUpdate).observe(section);
  }
  scheduleActiveSectionUpdate();
}
