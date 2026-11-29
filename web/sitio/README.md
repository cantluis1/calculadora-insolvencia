# Diseño glassmorphism — riesgo de insolvencia empresarial

Interfaz visual HTML/CSS/JavaScript para un seminario sobre riesgo de insolvencia empresarial y Flujo de Caja Libre en Colombia. El paquete incluye `index.html`, `static/styles.css`, `static/ui.js`, `static/logo.svg`, este README y `SOURCES.md`. No incluye Flask, modelo, backend ni el código de calculadora existentes.

## Abrir la interfaz

Abre `index.html` directamente o sirve la carpeta con `python -m http.server 3000` y visita `http://localhost:3000`.

## Diseño e interacciones

El fondo ambiental se mueve lentamente detrás de paneles translúcidos con desenfoque, reflejos y bordes iluminados, adaptando el acabado del CSS de referencia al sistema azul marino/menta. La esfera azul marino decorativa detrás de la tarjeta también flota muy lentamente, con un desplazamiento sutil; el movimiento se desactiva para quienes prefieren movimiento reducido. El logo gira mientras el puntero se mantiene sobre él y, al salir, anima una vuelta suave hasta su posición original. El titular cambia cada 15 segundos con un desvanecimiento suave, sin agitación: «Una mirada clara al riesgo de insolvencia» / «¿Y si pudieras ver la crisis antes de que llegue?». La palabra «crisis» se subraya al aparecer la segunda variante. El botón glassmórfico inmediatamente debajo del título alterna «Acerca del proyecto» (enlace a `#about`) y «Descúbrelo aquí» (enlace a `#calculadora`). El enlace «Calculadora» del menú desplaza directamente hasta «Tus cifras. Una lectura más clara», con desplazamiento suave y sin animación si se prefiere movimiento reducido. En móvil, Home, Calculadora, About y Contact permanecen visibles y se compactan para caber en la barra. El botón «Calcular riesgo» conserva su acción y utiliza el mismo acabado glassmórfico claro del CTA «Descúbrelo aquí». La cita de About dice «No solo cuánto gana una empresa, sino cuánto efectivo puede generar». La tarjeta «Lo que revela el efectivo» se eleva al pasar el cursor y, al hacer clic o activarla con Enter/Espacio, la propia tarjeta se acerca y crece suavemente en el sitio, mediante `transform: scale`; no se crea un diálogo, una imagen ni un fondo superpuesto. Al repetir el clic o pulsar Escape, vuelve a su tamaño original. Conserva el mismo contenido y se respeta `prefers-reduced-motion`. No ejecuta cálculos ni predice insolvencia. La tarjeta SIIS enlaza al sitio oficial en otra pestaña y responde al hover y al foco de teclado con una pequeña elevación. El menú sigue la sección visible al desplazarse en ambas direcciones.

Los campos, estados y formularios son elementos visuales: no calculan, no predicen ni envían información.

## Integración

Conserva tus funciones actuales y conecta los eventos de formulario/calculadora. Sustituye campos por tus variables y adapta la actualización visual al panel `result-panel` y sus identificadores. El diseño no prescribe rutas API ni formatos. `app.py` solo sirve Preview y no forma parte del ZIP.
