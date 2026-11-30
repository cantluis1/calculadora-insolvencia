"use strict";

// Calculadora de riesgo de deterioro financiero (SIIS – Supersociedades).
// Habla con el servidor Python del modelo (calculadora/app.py).
// Dirección de la API, en orden de prioridad:
//   1. window.CALCULADORA_API
//   2. atributo data-api de <section id="calculadora" data-api="...">
//   3. mismo origen (cuando app.py sirve la página)
//   4. respaldo http://127.0.0.1:8000
(function () {
  var seccion = document.getElementById("calculadora");
  if (!seccion || seccion.dataset.listo === "1") return;
  seccion.dataset.listo = "1";

  var API_DECLARADA = String(window.CALCULADORA_API || seccion.dataset.api || "").replace(/\/+$/, "");
  var API_RESPALDO = "http://127.0.0.1:8000";
  var API = API_DECLARADA;

  function pedir(ruta, opciones) {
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

  // Cifras que el modelo necesita de cada año.
  var GRUPOS = [
    {
      titulo: "Generación de efectivo",
      campos: [
        ["ingresos", "Ingresos ordinarios"],
        ["utilidad_op", "Utilidad operativa"],
        ["utilidad_neta", "Utilidad neta"],
        ["dya", "Depreciación y amortización"],
        ["cfo", "Flujo de caja operativo"],
        ["capex_ppe", "Inversión en PPE (CAPEX)"],
        ["capex_int", "Inversión en intangibles"],
      ],
    },
    {
      titulo: "Estructura financiera",
      campos: [
        ["activos", "Activos totales"],
        ["activos_corr", "Activos corrientes"],
        ["pasivos", "Pasivos totales"],
        ["pasivos_corr", "Pasivos corrientes"],
        ["patrimonio", "Patrimonio (opcional)"],
      ],
    },
  ];

  var CAMPOS = GRUPOS.reduce(function (lista, grupo) {
    return lista.concat(grupo.campos);
  }, []);

  var SUFIJOS = { miles: "MIL COP", millones: "M COP", pesos: "COP" };

  var ANIOS_DISPONIBLES = [];
  for (var a = 2026; a >= 2019; a--) ANIOS_DISPONIBLES.push(a);
  var ANIO_INICIAL = 2025;

  var ctx = null;

  function $(id) {
    return document.getElementById(id);
  }
  function dentro(sel, raiz) {
    return (raiz || seccion).querySelector(sel);
  }
  function todos(sel, raiz) {
    return Array.prototype.slice.call((raiz || seccion).querySelectorAll(sel));
  }

  function mostrarError(texto) {
    var caja = $("form-error");
    caja.textContent = texto;
    caja.hidden = false;
  }
  function limpiarError() {
    $("form-error").hidden = true;
  }

  function leerNumero(texto) {
    var limpio = String(texto).replace(/[\s,]/g, "");
    if (limpio === "") return null;
    var n = Number(limpio);
    return isFinite(n) ? n : NaN;
  }

  function fmt(v, dec) {
    if (v === null || v === undefined || (typeof v === "number" && !isFinite(v))) return "—";
    var d = dec === undefined ? 1 : dec;
    return Number(v).toLocaleString("es-CO", {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }

  /* ------------------------------------------------------------------ */
  /* Formulario                                                          */
  /* ------------------------------------------------------------------ */

  function anioActual() {
    return Number($("anio").value);
  }

  function valoresActuales() {
    var guardado = {};
    todos("input[data-anio][data-campo]").forEach(function (input) {
      var anio = input.dataset.anio;
      guardado[anio] = guardado[anio] || {};
      guardado[anio][input.dataset.campo] = input.value;
    });
    return guardado;
  }

  function sufijoUnidad() {
    return SUFIJOS[$("unidad").value] || "COP";
  }

  function pintarSufijos() {
    var texto = sufijoUnidad();
    todos("[data-sufijo]").forEach(function (span) {
      span.textContent = texto.split(" ")[0];
    });
    var fclUnit = $("fcl-unit");
    if (fclUnit) fclUnit.textContent = texto;
    var badge = $("unidad-badge");
    if (badge) {
      badge.textContent =
        ($("unidad").value === "miles" ? "MILES" : $("unidad").value === "millones" ? "MILLONES" : "PESOS") +
        " DE COP";
    }
  }

  function pintarAnios() {
    var t = anioActual();
    var previos = valoresActuales();
    var anios = [t - 2, t - 1, t];
    var etiquetas = ["dos años antes", "año anterior", "año de referencia"];

    $("year-tabs").innerHTML = anios
      .map(function (anio, i) {
        return (
          '<button type="button" role="tab" data-anio="' +
          anio +
          '" id="tab-' +
          anio +
          '" aria-controls="panel-' +
          anio +
          '" aria-selected="' +
          (i === 2) +
          '" tabindex="' +
          (i === 2 ? "0" : "-1") +
          '"><span>' +
          anio +
          "</span><small>" +
          (i === 2 ? "t" : "t-" + (2 - i)) +
          "</small></button>"
        );
      })
      .join("");

    $("year-panels").innerHTML = anios
      .map(function (anio, i) {
        var grupos = GRUPOS.map(function (grupo, gi) {
          var campos = grupo.campos
            .map(function (par) {
              var campo = par[0];
              var id = "f-" + anio + "-" + campo;
              var previo = previos[anio] ? previos[anio][campo] : "";
              return (
                '<div class="field">' +
                '<label for="' +
                id +
                '">' +
                par[1] +
                "</label>" +
                '<div class="input-wrap"><span>$</span>' +
                '<input id="' +
                id +
                '" data-anio="' +
                anio +
                '" data-campo="' +
                campo +
                '" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' +
                String(previo || "").replace(/"/g, "&quot;") +
                '" />' +
                '<span data-sufijo>' +
                sufijoUnidad().split(" ")[0] +
                "</span></div></div>"
              );
            })
            .join("");
          return (
            "<fieldset><legend><span>0" +
            (gi + 2) +
            "</span> " +
            grupo.titulo +
            " · " +
            etiquetas[i] +
            "</legend>" +
            '<div class="field-grid">' +
            campos +
            "</div></fieldset>"
          );
        }).join("");

        return (
          '<div class="year-panel" id="panel-' +
          anio +
          '" role="tabpanel" aria-labelledby="tab-' +
          anio +
          '"' +
          (i === 2 ? "" : " hidden") +
          ">" +
          grupos +
          "</div>"
        );
      })
      .join("");

    $("fcl-year").textContent = "· " + t;
    marcarCompletos();
    actualizarFcl();
  }

  function seleccionarAnio(anio) {
    todos("#year-tabs button").forEach(function (boton) {
      var activo = boton.dataset.anio === String(anio);
      boton.setAttribute("aria-selected", String(activo));
      boton.tabIndex = activo ? 0 : -1;
    });
    todos(".year-panel").forEach(function (panel) {
      panel.hidden = panel.id !== "panel-" + anio;
    });
  }

  function marcarCompletos() {
    todos("#year-tabs button").forEach(function (boton) {
      var anio = boton.dataset.anio;
      var activos = dentro('#panel-' + anio + ' input[data-campo="activos"]');
      var ingresos = dentro('#panel-' + anio + ' input[data-campo="ingresos"]');
      var completo =
        activos && ingresos && activos.value.trim() !== "" && ingresos.value.trim() !== "";
      boton.classList.toggle("is-complete", Boolean(completo));
    });
  }

  function actualizarFcl() {
    var t = anioActual();
    var cfo = dentro('#panel-' + t + ' input[data-campo="cfo"]');
    var ppe = dentro('#panel-' + t + ' input[data-campo="capex_ppe"]');
    var inte = dentro('#panel-' + t + ' input[data-campo="capex_int"]');
    var salida = $("live-fcl");
    var unidad = $("fcl-unit").textContent;

    if (!cfo || cfo.value.trim() === "") {
      salida.innerHTML = '— <small id="fcl-unit">' + unidad + "</small>";
      return;
    }
    var valor = leerNumero(cfo.value);
    var inversion = (leerNumero(ppe ? ppe.value : "") || 0) + (leerNumero(inte ? inte.value : "") || 0);
    if (isNaN(valor) || isNaN(inversion)) {
      salida.innerHTML = '— <small id="fcl-unit">' + unidad + "</small>";
      return;
    }
    salida.innerHTML =
      fmt(valor - inversion) + ' <small id="fcl-unit">' + unidad + "</small>";
    pintarSufijos();
  }

  function pintarEjemplos(lista) {
    var contenedor = $("ejemplos");
    var caja = $("ejemplos-lista");
    if (!contenedor || !caja) return;

    caja.innerHTML = lista
      .map(function (ej, i) {
        var nivel = String(ej.riesgo || "").toLowerCase();
        var pd = typeof ej.pd === "number" ? fmt(ej.pd) + " %" : "";
        var etiqueta = (ej.riesgo || "") + (pd ? " · " + pd : "");
        var real = ej.real === true;
        var origen = real ? "Caso real SIIS" : "Perfil simulado";
        var titulo = real
          ? "Caso real del panel SIIS. " + (ej.descripcion || "")
          : "Perfil simulado: no corresponde a una empresa real. " + (ej.descripcion || "");
        return (
          '<button class="example" type="button" data-indice="' +
          i +
          '" title="' +
          titulo +
          '">' +
          '<span class="example-main">' +
          '<span class="example-name">' +
          (ej.nombre || "Ejemplo " + (i + 1)) +
          "</span>" +
          '<span class="example-origin ' +
          (real ? "is-real" : "is-sim") +
          '">' +
          origen +
          "</span></span>" +
          '<span class="example-risk is-' +
          nivel +
          '">' +
          etiqueta +
          "</span></button>"
        );
      })
      .join("");

    caja.addEventListener("click", function (evento) {
      var boton = evento.target.closest ? evento.target.closest(".example") : null;
      if (!boton) return;
      var ej = lista[Number(boton.dataset.indice)];
      if (!ej) return;
      Array.prototype.forEach.call(caja.querySelectorAll(".example"), function (b) {
        b.classList.remove("is-active");
      });
      boton.classList.add("is-active");
      cargarEjemplo(ej);
      var estado = $("csv-estado");
      if (estado) {
        estado.textContent =
          "Ejemplo cargado" +
          (ej.real === true ? " (caso real SIIS)" : " (perfil simulado)") +
          ": " +
          (ej.nombre || "") +
          (ej.descripcion ? " — " + ej.descripcion : "");
        estado.hidden = false;
      }
    });

    contenedor.hidden = false;
  }

  function cargarEjemplo(ej) {
    $("anio").value = String(ej.anio_t);
    // Los códigos CIIU se comparten entre divisiones, así que manda la división.
    var opcion = null;
    Array.prototype.some.call($("sector").options, function (o) {
      var coincide = ej.division ? o.value === ej.division : o.dataset.codigo === ej.ciiu;
      if (coincide) opcion = o;
      return coincide;
    });
    if (opcion) $("sector").value = opcion.value;
    $("unidad").value = ej.unidad || "miles";
    pintarAnios();

    ej.anios.forEach(function (fila) {
      CAMPOS.forEach(function (par) {
        var input = dentro(
          'input[data-anio="' + fila.anio + '"][data-campo="' + par[0] + '"]'
        );
        if (input) {
          var valor = fila[par[0]];
          input.value = valor === null || valor === undefined ? "" : valor;
        }
      });
    });

    limpiarError();
    marcarCompletos();
    actualizarFcl();
    seleccionarAnio(anioActual());
  }

  /* ------------------------------------------------------------------ */
  /* Importación de CSV                                                  */
  /* ------------------------------------------------------------------ */

  var ALIAS = {
    anio: ["anio", "año", "year", "periodo", "ejercicio"],
    ciiu: ["ciiu", "ciiu2d", "division", "sector", "actividad"],
    unidad: ["unidad", "escala"],
    ingresos: [
      "ingresos",
      "ingresosordinarios",
      "ingresosoperacionales",
      "ventas",
      "ingresosdeactividadesordinarias",
    ],
    utilidad_op: ["utilidadop", "utilidadoperativa", "utilidadoperacional", "ebit"],
    utilidad_neta: ["utilidadneta", "utilidaddelperiodo", "ganancianeta", "resultadodelperiodo"],
    dya: [
      "dya",
      "depreciacion",
      "depreciaciones",
      "depreciacionamortizacion",
      "depreciacionesyamortizaciones",
      "amortizacion",
    ],
    cfo: [
      "cfo",
      "flujodecajaoperativo",
      "flujocajaoperativo",
      "flujodeefectivooperativo",
      "flujodecajadelasactividadesdeoperacion",
    ],
    capex_ppe: [
      "capexppe",
      "capex",
      "inversionenppe",
      "inversionppe",
      "inversionenpropiedadplantayequipo",
    ],
    capex_int: [
      "capexint",
      "capexintangibles",
      "inversionenintangibles",
      "inversionintangibles",
      "intangibles",
    ],
    activos: ["activos", "activostotales", "totalactivos"],
    activos_corr: ["activoscorr", "activoscorrientes", "activocorriente"],
    pasivos: ["pasivos", "pasivostotales", "totalpasivos"],
    pasivos_corr: ["pasivoscorr", "pasivoscorrientes", "pasivocorriente"],
    patrimonio: ["patrimonio", "patrimonioneto", "patrimoniototal"],
  };

  function norm(texto) {
    return String(texto || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }

  // "Ingresos (miles COP)" → "ingresos": se ignoran los sufijos entre paréntesis.
  function normEncabezado(texto) {
    return norm(String(texto || "").replace(/\([^)]*\)/g, " "));
  }

  var ALIAS_INVERSO = {};
  Object.keys(ALIAS).forEach(function (campo) {
    ALIAS[campo].forEach(function (alias) {
      ALIAS_INVERSO[norm(alias)] = campo;
    });
  });
  CAMPOS.forEach(function (par) {
    ALIAS_INVERSO[norm(par[0])] = par[0];
  });

  function parsearCsv(texto) {
    var limpio = String(texto)
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n")
      .trim();
    if (!limpio) throw new Error("El archivo está vacío.");

    // Separador: el que más aparece en la fila de encabezados (empate → ";").
    var primera = limpio.split("\n")[0];
    var veces = function (c) {
      return primera.split(c).length;
    };
    var separador =
      veces("\t") > veces(";") && veces("\t") > veces(",") ? "\t" : veces(",") > veces(";") ? "," : ";";

    var filas = [];
    var fila = [];
    var campo = "";
    var citas = false;

    for (var i = 0; i < limpio.length; i++) {
      var c = limpio[i];
      if (c === '"') {
        if (citas && limpio[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          citas = !citas;
        }
      } else if (!citas && c === separador) {
        fila.push(campo);
        campo = "";
      } else if (!citas && c === "\n") {
        fila.push(campo);
        filas.push(fila);
        fila = [];
        campo = "";
      } else {
        campo += c;
      }
    }
    fila.push(campo);
    filas.push(fila);

    var conDatos = filas.filter(function (f) {
      return f.some(function (valor) {
        return String(valor).trim() !== "";
      });
    });
    if (conDatos.length < 2) {
      throw new Error("El CSV necesita una fila de encabezados y al menos una de datos.");
    }
    return conDatos;
  }

  // Cifras tipo 1.234.567,8 · 1,234,567.8 · 1234567,8 · -45,5 · (1.234)
  function numeroCsv(texto) {
    var bruto = String(texto === null || texto === undefined ? "" : texto).replace(/\u00a0/g, " ");
    // Contabilidad: (1.234) es negativo.
    var negativo = /^\s*\(.*\)\s*$/.test(bruto);
    var s = bruto.replace(/[^0-9.,\-]/g, "");
    if (!/[0-9]/.test(s)) return null;

    var coma = s.lastIndexOf(",");
    var punto = s.lastIndexOf(".");

    if (coma > -1 && punto > -1) {
      s = coma > punto ? s.replace(/\./g, "").replace(/,/g, ".") : s.replace(/,/g, "");
    } else if (coma > -1) {
      var comas = s.split(",");
      var ultimo = comas[comas.length - 1];
      // 1,234,567 y 1,234 son miles; 1234,5 es decimal.
      s = comas.length > 1 && ultimo.length === 3 ? comas.join("") : comas.join(".");
    } else if (punto > -1) {
      var partes = s.split(".");
      if (partes.length > 2 || partes[1].length === 3) s = partes.join("");
    }

    var n = Number(s);
    if (!isFinite(n)) return NaN;
    return negativo ? -Math.abs(n) : n;
  }

  function aplicarUnidad(texto) {
    var t = norm(texto);
    if (t.indexOf("millon") > -1) $("unidad").value = "millones";
    else if (t.indexOf("mil") > -1) $("unidad").value = "miles";
    else if (t.indexOf("peso") > -1) $("unidad").value = "pesos";
    else return false;
    return true;
  }

  function mostrarAviso(texto) {
    var caja = $("csv-estado");
    caja.textContent = texto;
    caja.hidden = false;
  }

  function aplicarCsv(texto, nombreArchivo) {
    var filas = parsearCsv(texto);
    var encabezados = filas[0].map(normEncabezado);
    var columna = {};
    encabezados.forEach(function (nombre, i) {
      var campo = ALIAS_INVERSO[nombre];
      if (campo && columna[campo] === undefined) columna[campo] = i;
    });

    if (columna.activos === undefined || columna.ingresos === undefined) {
      throw new Error(
        "No encontré las columnas de activos e ingresos. Encabezados aceptados: " +
          Object.keys(ALIAS).join(", ") +
          "."
      );
    }

    var registros = filas.slice(1).map(function (fila) {
      var registro = { anio: null, datos: {} };
      if (columna.anio !== undefined) {
        var anio = numeroCsv(fila[columna.anio]);
        registro.anio = anio === null || isNaN(anio) ? null : Math.round(anio);
      }
      CAMPOS.forEach(function (par) {
        if (columna[par[0]] === undefined) return;
        var valor = numeroCsv(fila[columna[par[0]]]);
        registro.datos[par[0]] = isNaN(valor) ? null : valor;
      });
      return registro;
    });

    // Sin columna de año, la última fila es el año de referencia y las anteriores
    // van hacia atrás (las cifras se leen de la más antigua a la más reciente).
    var referencia = anioActual();
    var conAnio = registros.filter(function (registro) {
      return registro.anio !== null;
    });
    if (conAnio.length) {
      referencia = Math.max.apply(
        null,
        conAnio.map(function (registro) {
          return registro.anio;
        })
      );
    } else {
      registros.forEach(function (registro, i) {
        registro.anio = referencia - (registros.length - 1 - i);
      });
      conAnio = registros;
    }

    // Unidad: la columna Unidad manda; si no viene, se lee del sufijo del
    // encabezado, por ejemplo "Ingresos (millones COP)".
    if (columna.unidad !== undefined) {
      aplicarUnidad(filas[1][columna.unidad]);
    } else {
      filas[0].some(function (encabezado) {
        var sufijo = /\(([^)]*)\)/.exec(String(encabezado || ""));
        return sufijo ? aplicarUnidad(sufijo[1]) : false;
      });
    }

    if (columna.ciiu !== undefined) {
      var crudoCiiu = String(filas[1][columna.ciiu] || "").trim();
      var digitos = crudoCiiu.replace(/[^0-9]/g, "");
      var elegido = null;
      Array.prototype.some.call($("sector").options, function (opcion) {
        if (digitos) {
          var division = digitos.slice(0, 2);
          if (division.length === 1) division = "0" + division;
          if (
            opcion.value === division ||
            (opcion.dataset.codigo && opcion.dataset.codigo.slice(0, 2) === division)
          ) {
            elegido = opcion;
          }
        } else if (crudoCiiu && norm(opcion.textContent).indexOf(norm(crudoCiiu)) > -1) {
          elegido = opcion;
        }
        return Boolean(elegido);
      });
      if (elegido) $("sector").value = elegido.value;
    }

    if (ANIOS_DISPONIBLES.indexOf(referencia) === -1) {
      throw new Error(
        "El año de referencia del CSV (" +
          referencia +
          ") debe estar entre " +
          ANIOS_DISPONIBLES[ANIOS_DISPONIBLES.length - 1] +
          " y " +
          ANIOS_DISPONIBLES[0] +
          "."
      );
    }

    $("anio").value = String(referencia);
    pintarAnios();

    var porAnio = {};
    conAnio.forEach(function (registro) {
      porAnio[registro.anio] = registro;
    });

    var cargados = [];
    var faltantes = [];
    [referencia - 2, referencia - 1, referencia].forEach(function (anio) {
      var registro = porAnio[anio];
      if (!registro) {
        faltantes.push(anio);
        return;
      }
      cargados.push(anio);
      CAMPOS.forEach(function (par) {
        var input = dentro('input[data-anio="' + anio + '"][data-campo="' + par[0] + '"]');
        if (input) input.value = registro.datos[par[0]] == null ? "" : registro.datos[par[0]];
      });
    });

    marcarCompletos();
    actualizarFcl();
    seleccionarAnio(cargados.length ? cargados[cargados.length - 1] : referencia);

    var aviso =
      "Importado " + nombreArchivo + ": " + cargados.length + " de 3 años (" + cargados.join(", ") + ").";
    if (faltantes.length) {
      aviso += " El CSV no trae " + faltantes.join(" ni ") + "; complete esas casillas a mano.";
    }
    mostrarAviso(aviso);
  }

  function importarArchivo(archivo) {
    var aviso = $("csv-estado");
    aviso.hidden = true;
    limpiarError();
    if (!archivo) return;
    if (archivo.size > 2 * 1024 * 1024) {
      mostrarError("El CSV supera los 2 MB. Use un archivo con una fila por año.");
      return;
    }
    archivo
      .text()
      .then(function (texto) {
        try {
          aplicarCsv(texto, archivo.name);
        } catch (error) {
          mostrarError(error.message);
        }
      })
      .catch(function () {
        mostrarError("No se pudo leer el archivo. Verifique que sea un CSV en texto plano.");
      });
  }

  function recolectar() {
    var t = anioActual();
    var opcionSector = $("sector").selectedOptions[0];
    var ciiu = opcionSector ? opcionSector.dataset.codigo : "";
    var anios = [];
    var errores = [];

    [t - 2, t - 1, t].forEach(function (anio) {
      var fila = { anio: anio, ciiu_2d: ciiu };
      CAMPOS.forEach(function (par) {
        var input = dentro(
          'input[data-anio="' + anio + '"][data-campo="' + par[0] + '"]'
        );
        var valor = leerNumero(input ? input.value : "");
        if (isNaN(valor)) errores.push(par[1] + " (" + anio + ") no es un número.");
        fila[par[0]] = valor;
      });
      anios.push(fila);
    });

    return { anio_t: t, ciiu: ciiu, unidad: $("unidad").value, anios: anios, errores: errores };
  }

  /* ------------------------------------------------------------------ */
  /* Resultado                                                           */
  /* ------------------------------------------------------------------ */

  var ESTILOS = {
    high: { color: "#C87F89", texto: "Riesgo alto" },
    moderate: { color: "#B69950", texto: "Riesgo moderado" },
    low: { color: "#00A88F", texto: "Riesgo bajo" },
  };
  var ESTADO_NIVEL = { Alto: "high", Medio: "moderate", Bajo: "low" };

  function pintarResultado(r) {
    var t = anioActual();
    var estiloKey = ESTADO_NIVEL[r.nivel] || "low";
    var estilo = ESTILOS[estiloKey];

    $("result-probability").textContent = fmt(r.pd);

    var arco = $("result-arc");
    arco.setAttribute("stroke", estilo.color);
    arco.setAttribute("stroke-dasharray", Math.min(100, Math.max(0, r.pd)) + " 100");

    var chip = $("result-risk");
    chip.textContent = estilo.texto;
    chip.dataset.state = estiloKey;

    // El semáforo mira el año observado; la probabilidad mira el siguiente.
    // Se nombran por separado para que uno no parezca contradecir al otro.
    $("result-caption").textContent =
      "Estimación para " +
      (t + 1) +
      " · semáforo histórico de " +
      t +
      " (EBITDA o flujo de caja libre negativo): " +
      r.semaforo +
      ".";

    $("result-interpretation").innerHTML =
      "Umbral de alerta: <strong>" +
      fmt(r.umbral) +
      " %</strong>. Este resultado está por encima del " +
      fmt(r.percentil, 0) +
      " % de las empresas observadas en el panel.";

    var ind = r.indicadores;
    $("metric-fcl").textContent = fmt(ind.fcl_activos) + " %";
    $("metric-liquidity").textContent = fmt(ind.razon_corriente, 2);
    $("metric-debt").textContent = fmt(ind.apalancamiento) + " %";
    $("metric-margin").textContent = fmt(ind.margen_ebitda) + " %";

    var extra = $("result-extra");
    extra.innerHTML =
      '<span>Años con EBITDA negativo: <strong>' +
      ind.anios_ebitda_neg +
      "</strong></span>" +
      '<span>Años con FCL negativo: <strong>' +
      ind.anios_fcl_neg +
      "</strong></span>" +
      "<span>Tamaño: <strong>" +
      ind.tamano +
      "</strong></span>";
    extra.hidden = false;

    var bloque = $("driver-block");
    var lista = $("driver-list");
    if (r.drivers && r.drivers.length) {
      lista.innerHTML = r.drivers
        .map(function (d) {
          var signo = d.delta > 0 ? "+" : "";
          return (
            "<li><span>" +
            d.nombre +
            "</span> Su probabilidad pasaría a <strong>" +
            fmt(d.pd_alt) +
            " %</strong> (" +
            signo +
            fmt(d.delta) +
            " pp)</li>"
          );
        })
        .join("");
      bloque.hidden = false;
    } else {
      lista.innerHTML = "";
      bloque.hidden = true;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Cálculo                                                             */
  /* ------------------------------------------------------------------ */

  function calcular(evento) {
    if (evento) evento.preventDefault();
    limpiarError();

    var datos = recolectar();
    if (datos.errores.length) {
      mostrarError(datos.errores.slice(0, 3).join(" "));
      return;
    }
    var faltan = datos.anios.some(function (fila) {
      return fila.activos === null || fila.ingresos === null;
    });
    if (faltan) {
      mostrarError("Cada año necesita al menos activos totales e ingresos ordinarios.");
      return;
    }

    var boton = $("calcular");
    boton.disabled = true;
    boton.classList.add("is-loading");
    var textoOriginal = boton.innerHTML;
    boton.textContent = "Calculando…";

    pedir("/api/predecir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(datos),
    })
      .then(function (resp) {
        return resp.json().then(function (out) {
          if (!resp.ok) throw new Error(out.error || "Error del servidor");
          return out;
        });
      })
      .then(pintarResultado)
      .catch(function (e) {
        if (e instanceof TypeError) {
          mostrarError(
            "No se pudo conectar con el servidor del modelo. Arranque calculadora/app.py " +
              "y, si la página se sirve desde otro puerto, indique su dirección en " +
              'data-api="http://127.0.0.1:8000".'
          );
        } else {
          mostrarError(e.message);
        }
      })
      .then(function () {
        boton.disabled = false;
        boton.classList.remove("is-loading");
        boton.innerHTML = textoOriginal;
      });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                            */
  /* ------------------------------------------------------------------ */

  function cargarContexto() {
    pedir("/api/contexto")
      .then(function (r) {
        return r.json();
      })
      .then(function (c) {
        ctx = c;

        $("anio").innerHTML = ANIOS_DISPONIBLES.map(function (anio) {
          return (
            '<option value="' + anio + '"' + (anio === ANIO_INICIAL ? " selected" : "") + ">" + anio + "</option>"
          );
        }).join("");

        $("sector").innerHTML = c.sectores
          .map(function (s) {
            return (
              '<option value="' + s.division + '" data-codigo="' + s.codigo + '">' + s.etiqueta + "</option>"
            );
          })
          .join("");

        $("result-caption").textContent =
          "Umbral de alerta " +
          fmt(c.umbral_pct) +
          " % · ROC-AUC " +
          fmt(c.metricas.test.roc_auc, 3) +
          " · PR-AUC " +
          fmt(c.metricas.test.pr_auc, 3);

        pintarAnios();
        pintarSufijos();

        if (c.ejemplos && c.ejemplos.length) pintarEjemplos(c.ejemplos);
      })
      .catch(function () {
        // Sin servidor el formulario igual se puede llenar.
        $("anio").innerHTML = ANIOS_DISPONIBLES.map(function (anio) {
          return (
            '<option value="' + anio + '"' + (anio === ANIO_INICIAL ? " selected" : "") + ">" + anio + "</option>"
          );
        }).join("");
        $("sector").innerHTML = '<option value="" data-codigo="">Sin clasificar</option>';
        pintarAnios();
        pintarSufijos();
        mostrarError(
          "No se pudo cargar la configuración del modelo. Arranque calculadora/app.py " +
            "y compruebe la dirección de la API."
        );
      });
  }

  var form = $("calculator-form");
  if (form) form.addEventListener("submit", calcular);

  $("anio").addEventListener("change", pintarAnios);
  $("unidad").addEventListener("change", function () {
    pintarSufijos();
    actualizarFcl();
  });

  $("importar").addEventListener("click", function () {
    $("archivo-csv").click();
  });

  $("archivo-csv").addEventListener("change", function (evento) {
    var archivos = evento.target.files;
    importarArchivo(archivos && archivos[0]);
    evento.target.value = "";
  });

  $("year-tabs").addEventListener("click", function (evento) {
    var boton = evento.target.closest("button[data-anio]");
    if (!boton) return;
    seleccionarAnio(boton.dataset.anio);
  });

  $("year-tabs").addEventListener("keydown", function (evento) {
    if (evento.key !== "ArrowLeft" && evento.key !== "ArrowRight") return;
    var botones = todos("#year-tabs button");
    var actual = botones.findIndex(function (b) {
      return b.getAttribute("aria-selected") === "true";
    });
    var siguiente = evento.key === "ArrowRight" ? actual + 1 : actual - 1;
    if (siguiente < 0 || siguiente >= botones.length) return;
    evento.preventDefault();
    seleccionarAnio(botones[siguiente].dataset.anio);
    botones[siguiente].focus();
  });

  form.addEventListener("input", function (evento) {
    if (!evento.target.matches("input[data-campo]")) return;
    marcarCompletos();
    actualizarFcl();
  });

  cargarContexto();
})();
