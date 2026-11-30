/* ==========================================================================
   Sección: Calculadora de riesgo de deterioro financiero (SIIS – Supersociedades)

   Requiere el servidor Python del modelo (calculadora/app.py).
   Dirección de la API, en este orden de prioridad:
     1. window.CALCULADORA_API = 'http://127.0.0.1:8000'
     2. atributo data-api en la etiqueta <section id="calculadora-riesgo" data-api="...">
     3. mismo origen (cuando la página la sirve app.py)
   ========================================================================== */
(function () {
  'use strict';

  var raiz = document.getElementById('calculadora-riesgo');
  if (!raiz || raiz.dataset.crsListo === '1') return;
  raiz.dataset.crsListo = '1';

  var API = String(window.CALCULADORA_API || raiz.dataset.api || '').replace(/\/+$/, '');

  // Respaldo: si la página no declara data-api y no la sirve el propio app.py
  // (por ejemplo Live Server en :5500), se intenta el puerto por defecto del modelo.
  var API_RESPALDO = 'http://127.0.0.1:8000';

  function api(ruta, opciones) {
    var base = API;
    return fetch(base + ruta, opciones)
      .then(function (resp) {
        // Un 404 en el mismo origen significa que quien sirve la página no es app.py.
        if (!base && resp.status === 404) return reintentar(ruta, opciones);
        return resp;
      })
      .catch(function (err) {
        if (!base) return reintentar(ruta, opciones);
        throw err;
      });
  }

  function reintentar(ruta, opciones) {
    API = API_RESPALDO;
    return fetch(API + ruta, opciones);
  }

  var CAMPOS = [
    ['activos', 'Activos totales'],
    ['activos_corr', 'Activos corrientes'],
    ['pasivos', 'Pasivos totales'],
    ['pasivos_corr', 'Pasivos corrientes'],
    ['patrimonio', 'Patrimonio (opcional)'],
    ['ingresos', 'Ingresos ordinarios'],
    ['utilidad_neta', 'Utilidad neta'],
    ['utilidad_op', 'Utilidad operativa'],
    ['dya', 'Depreciación y amortización'],
    ['cfo', 'Flujo de caja operativo'],
    ['capex_ppe', 'Inversión en PPE'],
    ['capex_int', 'Inversión en intangibles']
  ];

  var ANIOS = [];
  for (var a = 2026; a >= 2019; a--) ANIOS.push(a);
  var ANIO_INICIAL = 2025;

  var ctx = null;

  function $(id) { return document.getElementById(id); }
  function q(sel) { return raiz.querySelector(sel); }
  function qa(sel) { return Array.prototype.slice.call(raiz.querySelectorAll(sel)); }

  function mostrarError(texto) {
    var caja = $('crs-error');
    caja.textContent = texto;
    caja.classList.remove('crs-is-oculto');
  }
  function limpiarError() {
    $('crs-error').classList.add('crs-is-oculto');
  }

  function leerNumero(texto) {
    var limpio = String(texto).replace(/[\s,]/g, '');
    if (limpio === '') return null;
    var n = Number(limpio);
    return isFinite(n) ? n : NaN;
  }

  var fmt = function (v, dec) {
    if (v === null || v === undefined) return '—';
    var d = dec === undefined ? 1 : dec;
    return Number(v).toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  };

  /* ------------------------------------------------------------------ */
  /* Formulario                                                          */
  /* ------------------------------------------------------------------ */

  function valoresPrevios() {
    var previos = [];
    qa('.crs-anio').forEach(function (bloque) {
      var vals = {};
      Array.prototype.forEach.call(bloque.querySelectorAll('input'), function (i) {
        vals[i.dataset.campo] = i.value;
      });
      previos.push(vals);
    });
    return previos;
  }

  function pintarAnios() {
    var t = Number($('crs-anio').value);
    var cont = $('crs-anios');
    var previos = valoresPrevios();
    var etiquetas = ['dos años antes', 'año anterior', 'año de referencia'];

    cont.innerHTML = '';
    [t - 2, t - 1, t].forEach(function (anio, idx) {
      var bloque = document.createElement('div');
      bloque.className = 'crs-anio';

      var titulo = document.createElement('h4');
      titulo.className = 'crs-anio-titulo';
      titulo.innerHTML = 'Año ' + anio + '<span>' + etiquetas[idx] + '</span>';
      bloque.appendChild(titulo);

      var grid = document.createElement('div');
      grid.className = 'crs-campos';

      CAMPOS.forEach(function (par) {
        var campo = par[0], texto = par[1];
        var div = document.createElement('div');
        var id = 'crs-f-' + anio + '-' + campo;
        var previo = previos[idx] ? (previos[idx][campo] || '') : '';

        var label = document.createElement('label');
        label.setAttribute('for', id);
        label.textContent = texto;

        var input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.autocomplete = 'off';
        input.id = id;
        input.placeholder = '0';
        input.dataset.campo = campo;
        input.dataset.anio = String(anio);
        input.value = previo;

        div.appendChild(label);
        div.appendChild(input);
        grid.appendChild(div);
      });

      bloque.appendChild(grid);
      cont.appendChild(bloque);
    });
  }

  function cargarEjemplo(ej) {
    $('crs-anio').value = ej.anio_t;
    var opcion = null;
    Array.prototype.some.call($('crs-sector').options, function (o) {
      var coincide = ej.division ? o.value === ej.division : o.dataset.codigo === ej.ciiu;
      if (coincide) opcion = o;
      return coincide;
    });
    if (opcion) $('crs-sector').value = opcion.value;
    $('crs-unidad').value = ej.unidad || 'miles';
    pintarAnios();

    ej.anios.forEach(function (f) {
      CAMPOS.forEach(function (par) {
        var input = raiz.querySelector(
          'input[data-anio="' + f.anio + '"][data-campo="' + par[0] + '"]'
        );
        if (input) {
          var v = f[par[0]];
          input.value = (v === null || v === undefined) ? '' : v;
        }
      });
    });

    limpiarError();
    $('crs-resultado').innerHTML =
      '<p class="crs-vacio">Ejemplo cargado (' + ej.division + '). Pulse <strong>Calcular riesgo</strong>.</p>';
  }

  function recolectar() {
    var t = Number($('crs-anio').value);
    var ciiu = $('crs-sector').selectedOptions[0].dataset.codigo;
    var anios = [];
    var errores = [];

    [t - 2, t - 1, t].forEach(function (anio) {
      var fila = { anio: anio, ciiu_2d: ciiu };
      CAMPOS.forEach(function (par) {
        var input = raiz.querySelector(
          'input[data-anio="' + anio + '"][data-campo="' + par[0] + '"]'
        );
        var valor = leerNumero(input ? input.value : '');
        if (isNaN(valor)) errores.push(par[1] + ' (' + anio + ') no es un número.');
        fila[par[0]] = valor;
      });
      anios.push(fila);
    });

    return { anio_t: t, ciiu: ciiu, unidad: $('crs-unidad').value, anios: anios, errores: errores };
  }

  /* ------------------------------------------------------------------ */
  /* Resultado                                                           */
  /* ------------------------------------------------------------------ */

  function pintarResultado(r) {
    var t = Number($('crs-anio').value);
    var chip = { Alto: 'crs-chip--alto', Medio: 'crs-chip--medio', Bajo: 'crs-chip--bajo' }[r.nivel]
      || 'crs-chip--bajo';

    var drivers = (r.drivers && r.drivers.length)
      ? '<ul class="crs-drivers">' + r.drivers.map(function (d) {
          var signo = d.delta > 0 ? '+' : '';
          return '<li>'
            + '<div class="crs-drivers-nombre">' + d.nombre + '</div>'
            + '<div class="crs-drivers-valor">Su probabilidad pasaría a <strong>' + fmt(d.pd_alt)
            + ' %</strong> <span class="crs-delta">(' + signo + fmt(d.delta) + ' pp)</span></div>'
            + '</li>';
        }).join('') + '</ul>'
      : '<p class="crs-vacio">No se pudieron calcular escenarios de sensibilidad.</p>';

    var ind = r.indicadores;
    var test = r.metricas.test;
    var ancho = Math.min(100, Math.max(2, r.pd));
    var marca = Math.min(100, r.umbral);

    $('crs-resultado').innerHTML =
      '<div class="crs-pd">' + fmt(r.pd) + '<small> %</small>'
        + '<span class="crs-chip ' + chip + '">Riesgo ' + r.nivel.toLowerCase() + '</span></div>'
      + '<div class="crs-sub">Estimación para ' + (t + 1)
        + ' · semáforo histórico de ' + t + ' (EBITDA o flujo de caja libre negativo): <strong>' + r.semaforo + '</strong>.</div>'

      + '<div class="crs-barra">'
        + '<div class="crs-barra-relleno" style="width:' + ancho + '%"></div>'
        + '<div class="crs-barra-marca" style="left:' + marca + '%"></div>'
      + '</div>'
      + '<div class="crs-escala"><span>0 %</span><span>alerta: ' + fmt(r.umbral) + ' %</span><span>100 %</span></div>'
      + '<div class="crs-sub">Percentil ' + fmt(r.percentil, 0) + ' del panel: '
        + (r.percentil >= 50 ? 'más riesgosa que' : 'menos riesgosa que') + ' el '
        + fmt(r.percentil, 0) + ' % de las empresas observadas.</div>'

      + '<h3 class="crs-h3">Qué mueve el resultado</h3>' + drivers

      + '<h3 class="crs-h3">Indicadores del año ' + t + '</h3>'
      + '<table class="crs-tabla">'
        + '<tr><td>Margen EBITDA</td><td>' + fmt(ind.margen_ebitda) + ' %</td></tr>'
        + '<tr><td>ROA</td><td>' + fmt(ind.roa) + ' %</td></tr>'
        + '<tr><td>Apalancamiento (pasivos/activos)</td><td>' + fmt(ind.apalancamiento) + ' %</td></tr>'
        + '<tr><td>Razón corriente</td><td>' + fmt(ind.razon_corriente, 2) + '</td></tr>'
        + '<tr><td>Flujo de caja libre / activos</td><td>' + fmt(ind.fcl_activos) + ' %</td></tr>'
        + '<tr><td>Años con EBITDA negativo (últimos 3)</td><td>' + ind.anios_ebitda_neg + '</td></tr>'
        + '<tr><td>Años con FCL negativo (últimos 3)</td><td>' + ind.anios_fcl_neg + '</td></tr>'
        + '<tr><td>Tamaño (tercil del panel)</td><td>' + ind.tamano + '</td></tr>'
      + '</table>'

      + '<div class="crs-aviso">Mide <strong>deterioro financiero</strong>, no insolvencia legal: '
        + 'la etiqueta del modelo es “EBITDA y flujo de caja libre negativos en t+1”. Con el umbral '
        + 'de alerta, cerca del ' + fmt(test.precision * 100, 0) + ' % de las empresas marcadas están '
        + 'efectivamente en deterioro al año siguiente.</div>'

      + '<div class="crs-pie">Entrenado con ' + Number(test.n).toLocaleString('es-CO')
        + ' empresas del año de prueba (' + test.positivos + ' con deterioro). Recall '
        + fmt(test.recall * 100) + ' %, precisión ' + fmt(test.precision * 100)
        + ' %. Las sensibilidades de “qué mueve el resultado” se calculan recalculando el modelo con '
        + 'un indicador llevado a un valor de referencia; no son valores SHAP.</div>';
  }

  /* ------------------------------------------------------------------ */
  /* Cálculo                                                             */
  /* ------------------------------------------------------------------ */

  function calcular(evento) {
    if (evento) evento.preventDefault();
    limpiarError();

    var datos = recolectar();
    if (datos.errores.length) {
      mostrarError(datos.errores.slice(0, 3).join(' '));
      return;
    }
    var faltan = datos.anios.some(function (f) { return f.activos === null || f.ingresos === null; });
    if (faltan) {
      mostrarError('Cada año necesita al menos activos totales e ingresos ordinarios.');
      return;
    }

    var boton = $('crs-calcular');
    boton.disabled = true;
    boton.textContent = 'Calculando…';

    api('/api/predecir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos)
    })
      .then(function (resp) {
        return resp.json().then(function (out) {
          if (!resp.ok) throw new Error(out.error || 'Error del servidor');
          return out;
        });
      })
      .then(pintarResultado)
      .catch(function (e) {
        if (e instanceof TypeError) {
          mostrarError('No se pudo conectar con el servidor del modelo. Arranque calculadora/app.py '
            + '(python app.py) y, si la página se sirve desde otro puerto, indique su dirección en '
            + 'data-api="http://127.0.0.1:8000".');
        } else {
          mostrarError(e.message);
        }
      })
      .then(function () {
        boton.disabled = false;
        boton.textContent = 'Calcular riesgo';
      });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                            */
  /* ------------------------------------------------------------------ */

  function cargarContexto() {
    api('/api/contexto')
      .then(function (r) { return r.json(); })
      .then(function (c) {
        ctx = c;

        $('crs-b-modelo').textContent = c.nombre_modelo;
        $('crs-b-umbral').textContent = 'Alerta desde '
          + c.umbral_pct.toFixed(1).replace('.', ',') + ' %';
        $('crs-b-test').textContent = 'ROC-AUC '
          + c.metricas.test.roc_auc.toFixed(3).replace('.', ',') + ' · PR-AUC '
          + c.metricas.test.pr_auc.toFixed(3).replace('.', ',');

        $('crs-anio').innerHTML = ANIOS.map(function (anio) {
          return '<option value="' + anio + '"' + (anio === ANIO_INICIAL ? ' selected' : '') + '>'
            + anio + '</option>';
        }).join('');

        $('crs-sector').innerHTML = c.sectores.map(function (s) {
          return '<option value="' + s.division + '" data-codigo="' + s.codigo + '">'
            + s.etiqueta + ' (' + s.empresas + ' emp.)</option>';
        }).join('');

        pintarAnios();

        if (c.ejemplos && c.ejemplos.length) {
          var b = $('crs-ejemplo');
          b.classList.remove('crs-is-oculto');
          b.addEventListener('click', function () { cargarEjemplo(c.ejemplos[0]); });
        }
      })
      .catch(function () {
        mostrarError('No se pudo cargar la configuración del modelo. Compruebe que el servidor '
          + 'de calculadora/app.py esté corriendo y que data-api apunte a él.');
      });
  }

  var form = $('crs-form');
  if (form) form.addEventListener('submit', calcular);
  $('crs-anio').addEventListener('change', pintarAnios);
  cargarContexto();
})();
