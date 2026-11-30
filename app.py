"""
Calculadora de riesgo de deterioro financiero (SIIS - Supersociedades).

Servidor sin dependencias de framework: stdlib + el modelo en joblib.
    python calculadora/app.py        ->  http://localhost:8000

La app no reimplementa variables: llama a features.py, que es el mismo código del
notebook 03. Así la probabilidad que ve el usuario sale del modelo entrenado.
"""

from __future__ import annotations

import json
import os
import pathlib
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import joblib
import numpy as np
import pandas as pd

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import features as F  # noqa: E402

BASE = pathlib.Path(__file__).resolve().parent
PUERTO = int(os.environ.get('PORT', 8000))

PAQUETE = joblib.load(BASE / 'modelo' / 'modelo_calculadora.joblib')
MODELO = PAQUETE['modelo']
CALIBRADOR = PAQUETE['calibrador']
UMBRAL = float(PAQUETE['umbral'])
REF = PAQUETE['referencia']
ESCALAS = PAQUETE['escalas']
METRICAS = PAQUETE['metricas']

MED_SECTOR = REF['mediana_sector'].set_index(['ciiu_2d', 'anio'])
MED_GLOBAL = pd.Series(REF['mediana_global'])
CUANTILES = np.asarray(REF['cuantiles_pd'], dtype=float)
TERCILES = REF['terciles']
MED_RATIOS = REF['mediana_ratios']

# La unidad del panel se detectó al entrenar (miles de pesos).
FACTOR_UNIDAD = {'miles': 1.0, 'pesos': 0.001, 'millones': 1000.0}

# La sección de la calculadora puede vivir dentro de otra página servida desde otro
# puerto (Live Server, Vite, etc.), así que la API acepta peticiones cruzadas.
CABECERAS_CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
}

TIPOS_ESTATICOS = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
}

# Carpetas de web/ que se publican tal cual: /seccion/... y /sitio/...
CARPETAS_ESTATICAS = ('seccion', 'sitio')

DIVISIONES = {
    '01': 'Agricultura y ganadería', '02': 'Silvicultura', '03': 'Pesca y acuicultura',
    '05': 'Extracción de carbón', '06': 'Extracción de petróleo y gas', '07': 'Minerales metálicos',
    '08': 'Otras minerías', '09': 'Apoyo a la minería',
    '10': 'Alimentos', '11': 'Bebidas', '12': 'Tabaco', '13': 'Textiles', '14': 'Prendas de vestir',
    '15': 'Curtido y calzado', '16': 'Madera y corcho', '17': 'Papel y cartón', '18': 'Artes gráficas',
    '19': 'Coquización y refinación', '20': 'Sustancias químicas', '21': 'Farmacéuticos',
    '22': 'Caucho y plástico', '23': 'Minerales no metálicos', '24': 'Metalurgia',
    '25': 'Productos metálicos', '26': 'Electrónicos', '27': 'Equipos eléctricos',
    '28': 'Maquinaria', '29': 'Vehículos', '30': 'Otro equipo de transporte', '31': 'Muebles',
    '32': 'Otras manufacturas', '33': 'Mantenimiento e instalación',
    '35': 'Energía eléctrica', '36': 'Captación de agua', '37': 'Alcantarillado',
    '38': 'Recolección de desechos', '39': 'Recuperación de materiales',
    '41': 'Construcción de edificios', '42': 'Obras civiles', '43': 'Actividades especializadas',
    '45': 'Comercio de vehículos', '46': 'Comercio al por mayor', '47': 'Comercio al por menor',
    '49': 'Transporte terrestre', '50': 'Transporte acuático', '51': 'Transporte aéreo',
    '52': 'Almacenamiento y apoyo', '53': 'Correo',
    '55': 'Alojamiento', '56': 'Comida y bebida',
    '58': 'Edición', '59': 'Producción audiovisual', '60': 'Programación y radiodifusión',
    '61': 'Telecomunicaciones', '62': 'Informática', '63': 'Información y otros servicios',
    '64': 'Servicios financieros', '65': 'Seguros', '66': 'Auxiliares financieros',
    '68': 'Actividades inmobiliarias',
    '69': 'Jurídicas y contables', '70': 'Sedes administrativas', '71': 'Arquitectura e ingeniería',
    '72': 'Investigación científica', '73': 'Publicidad', '74': 'Otros profesionales',
    '75': 'Veterinarias',
    '77': 'Alquiler y arrendamiento', '78': 'Empleo', '79': 'Agencias de viaje',
    '80': 'Seguridad e investigación', '81': 'Servicios a edificios', '82': 'Administrativas',
    '84': 'Administración pública', '85': 'Educación', '86': 'Salud humana',
    '87': 'Atención residencial', '88': 'Asistencia social',
    '90': 'Actividades creativas', '91': 'Bibliotecas y museos', '92': 'Juegos de azar',
    '93': 'Deportes y recreación', '94': 'Organizaciones', '95': 'Reparación de computadores',
    '96': 'Otros servicios personales', '97': 'Hogares con empleados',
}


def contexto() -> dict:
    sectores = []
    for r in REF['divisiones'].itertuples():
        div = str(r.division).zfill(2)
        sectores.append({'codigo': str(r.codigo), 'division': div, 'empresas': int(r.empresas),
                         'etiqueta': f'{div} · {DIVISIONES.get(div, "Actividad " + div)}'})
    sectores.sort(key=lambda s: (s['etiqueta'][:2], s['etiqueta']))
    return {
        'umbral': UMBRAL,
        'umbral_pct': round(UMBRAL * 100, 1),
        'unidad_panel': ESCALAS['unidad'],
        'activos_mediana': ESCALAS['activos_mediana'],
        'sectores': sectores,
        'metricas': METRICAS,
        'nombre_modelo': PAQUETE['nombre_modelo'],
        'mediana_ratios': MED_RATIOS,
        'ejemplos': _cargar_ejemplos(),
    }


def _cargar_ejemplos() -> list:
    ruta = BASE / 'web' / 'ejemplo.json'
    if not ruta.exists():
        return []
    return json.loads(ruta.read_text(encoding='utf-8'))


# ---------------------------------------------------------------------------
# Predicción
# ---------------------------------------------------------------------------

CAMPOS = ['activos', 'activos_corr', 'pasivos', 'pasivos_corr', 'patrimonio', 'ingresos',
          'utilidad_neta', 'utilidad_op', 'dya', 'cfo', 'capex_ppe', 'capex_int']


def _panel_desde_datos(anios: list, factor: float, ciiu: str) -> pd.DataFrame:
    filas = []
    for f in anios:
        codigo = str(f.get('ciiu_2d') or ciiu)
        fila = {'NIT': 999999999, 'anio': int(f['anio']), 'ciiu_2d': codigo.zfill(2)}
        for campo in CAMPOS:
            v = f.get(campo)
            fila[F.MAPA_CONTABLES[campo]] = np.nan if v in (None, '') else float(v) * factor
        filas.append(fila)
    df = pd.DataFrame(filas).sort_values('anio').reset_index(drop=True)

    # Patrimonio: si no lo digitaron, se deriva de la identidad contable.
    col_pat = F.MAPA_CONTABLES['patrimonio']
    col_act, col_pas = F.MAPA_CONTABLES['activos'], F.MAPA_CONTABLES['pasivos']
    df[col_pat] = df[col_pat].fillna(df[col_act] - df[col_pas])
    return df


def _predecir(df: pd.DataFrame, anio_t: int) -> tuple:
    contable = F.derivar_contables(df, TERCILES, MED_SECTOR, MED_GLOBAL)
    q, X = F.matriz_features(contable)
    fila = q.loc[q['anio'] == anio_t]
    if fila.empty:
        raise ValueError('No hay datos para el año de referencia.')
    Xf = X.loc[fila.index]
    p_cruda = MODELO.predict_proba(Xf)[:, 1]
    p = float(np.clip(CALIBRADOR.predict(p_cruda)[0], 0.0, 1.0))
    return p, fila.iloc[-1]


def _nivel(p: float) -> str:
    if p >= UMBRAL:
        return 'Alto'
    if p >= UMBRAL * 0.55:
        return 'Medio'
    return 'Bajo'


def _percentil(p: float) -> float:
    return float(np.searchsorted(CUANTILES, p, side='right') - 1) / 100


def _semaforo(fila) -> str:
    negativos = int(fila['ebitda_neg']) + int(fila['fcl_neg'])
    return ['Sano', 'Alerta', 'Riesgo alto'][negativos]


def escenarios(df: pd.DataFrame, anio_t: int, ciiu: str) -> list:
    """Sensibilidad: ¿qué pasa con la probabilidad si un indicador estuviera en un valor sano?"""
    base, _ = _predecir(df, anio_t)
    ult = df.index[df['anio'] == anio_t][0]
    col = F.MAPA_CONTABLES

    clave = (str(ciiu).zfill(2), anio_t)
    med_margen = float(MED_SECTOR.loc[clave, 'ebitda_margen']) if clave in MED_SECTOR.index else MED_GLOBAL['ebitda_margen']
    med_apal = float(MED_SECTOR.loc[clave, 'apalancamiento']) if clave in MED_SECTOR.index else MED_GLOBAL['apalancamiento']

    def valor(i, campo, defecto=0.0):
        v = df.at[i, col[campo]]
        return defecto if pd.isna(v) else float(v)

    activos = valor(ult, 'activos')
    ingresos = valor(ult, 'ingresos')
    dya = valor(ult, 'dya')
    capex = abs(valor(ult, 'capex_ppe')) + abs(valor(ult, 'capex_int'))

    def poner(d, i, campo, valor):
        d.at[i, col[campo]] = valor

    cambios = [
        ('Margen EBITDA en la mediana de su sector',
         lambda d, i=ult: poner(d, i, 'utilidad_op', med_margen / 100 * ingresos - dya)),
        ('Apalancamiento en la mediana de su sector (pasivos/activos)',
         lambda d, i=ult: poner(d, i, 'pasivos', med_apal / 100 * activos)),
        ('Flujo de caja libre en cero (la caja cubre la inversión)',
         lambda d, i=ult: poner(d, i, 'cfo', capex)),
        ('Razón corriente de 2,0 (liquidez holgada)',
         lambda d, i=ult: poner(d, i, 'activos_corr', 2.0 * d.at[i, col['pasivos_corr']])),
        ('Utilidad neta en cero (no pierde ni gana)',
         lambda d, i=ult: poner(d, i, 'utilidad_neta', 0.0)),
    ]

    salida = []
    for nombre, aplicar in cambios:
        d = df.copy()
        aplicar(d)
        try:
            p_alt, _ = _predecir(d, anio_t)
        except Exception:
            continue
        salida.append({'nombre': nombre, 'pd_alt': round(p_alt * 100, 1),
                       'delta': round((p_alt - base) * 100, 1)})
    salida.sort(key=lambda x: x['delta'])
    return salida[:3]


def predecir(payload: dict) -> dict:
    anios = payload.get('anios') or []
    if len(anios) != 3:
        raise ValueError('Se necesitan los tres años consecutivos de estados financieros.')
    factor = FACTOR_UNIDAD.get(payload.get('unidad', 'miles'), 1.0)
    df = _panel_desde_datos(anios, factor, payload.get('ciiu', ''))
    anio_t = int(payload['anio_t'])
    if anio_t != int(df['anio'].max()):
        raise ValueError('El año de referencia debe ser el más reciente de los tres.')
    faltan = df[df['anio'] == anio_t][[F.MAPA_CONTABLES[c] for c in ['activos', 'ingresos']]]
    if faltan.isna().all(axis=1).any():
        raise ValueError('Faltan activos o ingresos del año de referencia.')

    p, fila = _predecir(df, anio_t)
    drivers = escenarios(df, anio_t, payload.get('ciiu', ''))
    return {
        'pd': round(p * 100, 1),
        'nivel': _nivel(p),
        'umbral': round(UMBRAL * 100, 1),
        'percentil': round(_percentil(p) * 100, 0),
        'semaforo': _semaforo(fila),
        'drivers': drivers,
        'indicadores': {
            'margen_ebitda': None if pd.isna(fila['ebitda_margen']) else round(float(fila['ebitda_margen']), 1),
            'roa': None if pd.isna(fila['roa']) else round(float(fila['roa']), 1),
            'apalancamiento': None if pd.isna(fila['apalancamiento']) else round(float(fila['apalancamiento']), 1),
            'razon_corriente': None if pd.isna(fila['razon_corriente']) else round(float(fila['razon_corriente']), 2),
            'fcl_activos': None if pd.isna(fila['fcl_activos']) else round(float(fila['fcl_activos']), 1),
            'anios_ebitda_neg': int(fila['n_eb_neg3']),
            'anios_fcl_neg': int(fila['n_fcl_neg3']),
            'tamano': str(fila['tamano']),
        },
        'metricas': METRICAS,
    }


# ---------------------------------------------------------------------------
# Servidor
# ---------------------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    server_version = 'CalculadoraSIIS/1.0'

    def _enviar(self, codigo: int, cuerpo: bytes, tipo: str) -> None:
        self.send_response(codigo)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        self.send_header('Cache-Control', 'no-store')
        for clave, valor in CABECERAS_CORS.items():
            self.send_header(clave, valor)
        self.end_headers()
        self.wfile.write(cuerpo)

    def _estatico(self, ruta: str) -> None:
        """Archivos de /seccion/ y /sitio/ -> web/<carpeta>/<archivo>."""
        partes = ruta.strip('/').split('/', 1)
        carpeta = partes[0]
        relativo = partes[1] if len(partes) > 1 else ''
        raiz = (BASE / 'web' / carpeta).resolve()
        if carpeta not in CARPETAS_ESTATICAS or not raiz.is_dir():
            self._json(404, {'error': 'No encontrado'})
            return
        destino = (raiz / (relativo or 'index.html')).resolve()
        if raiz not in destino.parents or not destino.is_file():
            self._json(404, {'error': 'No encontrado'})
            return
        tipo = TIPOS_ESTATICOS.get(destino.suffix.lower(), 'application/octet-stream')
        self._enviar(200, destino.read_bytes(), tipo)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        for clave, valor in CABECERAS_CORS.items():
            self.send_header(clave, valor)
        self.send_header('Content-Length', '0')
        self.end_headers()

    def _json(self, codigo: int, datos) -> None:
        self._enviar(codigo, json.dumps(datos, ensure_ascii=False).encode('utf-8'),
                     'application/json; charset=utf-8')

    def _redirigir(self, destino: str) -> None:
        self.send_response(302)
        self.send_header('Location', destino)
        self.send_header('Content-Length', '0')
        for clave, valor in CABECERAS_CORS.items():
            self.send_header(clave, valor)
        self.end_headers()

    def do_GET(self) -> None:
        ruta = self.path.split('?')[0]
        if ruta in ('/', '/index.html'):
            # La raíz muestra el sitio con la calculadora nueva (web/sitio).
            self._redirigir('/sitio/')
        elif ruta in ('/sitio', '/seccion'):
            # Sin la barra final las rutas relativas del HTML (static/...) se
            # resolverian contra la raiz del dominio y el sitio saldria sin CSS.
            self._redirigir(ruta + '/')
        elif ruta == '/api/contexto':
            self._json(200, contexto())
        elif ruta.startswith('/seccion') or ruta.startswith('/sitio'):
            self._estatico(ruta)
        else:
            self._json(404, {'error': 'No encontrado'})

    def _leer_cuerpo(self) -> bytes:
        """Cuerpo de la petición. Los proxies del navegador envían chunked, sin Content-Length."""
        if 'chunked' in self.headers.get('Transfer-Encoding', '').lower():
            datos = b''
            while True:
                linea = self.rfile.readline().strip()
                if not linea:
                    break
                tam = int(linea.split(b';')[0], 16)
                if tam == 0:
                    self.rfile.readline()
                    break
                datos += self.rfile.read(tam)
                self.rfile.readline()
            return datos
        largo = int(self.headers.get('Content-Length', 0) or 0)
        return self.rfile.read(largo) if largo > 0 else b''

    def do_POST(self) -> None:
        if self.path.split('?')[0] != '/api/predecir':
            self._json(404, {'error': 'No encontrado'})
            return
        try:
            payload = json.loads(self._leer_cuerpo() or b'{}')
            self._json(200, predecir(payload))
        except ValueError as exc:
            self._json(400, {'error': str(exc)})
        except Exception as exc:  # noqa: BLE001
            self._json(500, {'error': f'No se pudo calcular: {exc}'})

    def log_message(self, formato: str, *args) -> None:
        sys.stderr.write('%s - %s\n' % (self.address_string(), formato % args))


def main() -> None:
    servidor = ThreadingHTTPServer(('0.0.0.0', PUERTO), Handler)
    print(f'Calculadora lista en http://localhost:{PUERTO}  (umbral {UMBRAL:.3f})')
    servidor.serve_forever()


if __name__ == '__main__':
    main()
