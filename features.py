"""
Variables del modelo de riesgo de insolvencia (SIIS - Supersociedades).

Este módulo COPIA sin cambios las funciones que construyen las variables en el
notebook 03 (celdas 8, 10 y 36). Si se reescriben a mano, el modelo recibe datos
distintos de los que vio al entrenar y la probabilidad deja de ser válida.

Lo único que se agrega es `derivar_contables`, que traduce los datos que digita
un usuario (estados financieros de tres años) a las columnas que el panel ya
trae calculadas por el EDA del notebook (celda 13 y 15 del EDA).
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

# ---------------------------------------------------------------------------
# 1. Ratios base y listas de variables (notebook 03, celda 8 y 10)
# ---------------------------------------------------------------------------

RATIOS_BASE = ['ebitda_activos', 'roa', 'apalancamiento', 'fcl_activos', 'razon_corriente', 'ktrab_activos']

NUMERICAS_BASE = ['log_activos', 'roa', 'apalancamiento', 'razon_corriente', 'margen_neto', 'ebitda_margen',
                  'fcl_activos', 'ebitda_activos', 'ktrab_activos',
                  'margen_ebitda_rel_sector', 'apalancamiento_rel_sector',
                  'd_roa', 'd_apalancamiento', 'd_razon_corriente', 'd_fcl_activos', 'racha_fcl_neg']

VARIABLES_EXTRA = ([f'{c}_l1' for c in RATIOS_BASE] + [f'{c}_ma3' for c in RATIOS_BASE]
                   + [f'pct_{c}' for c in RATIOS_BASE]
                   + ['eb_min3', 'eb_std3', 'n_eb_neg3', 'n_fcl_neg3', 'd2_roa', 'd2_apalancamiento',
                      'g_activos', 'g_ingresos', 'fcl_deuda', 'deuda_ebitda', 'ebitda_deuda',
                      'patrimonio_neg', 'eb_menos_kt'])

NUMERICAS = NUMERICAS_BASE + VARIABLES_EXTRA
BINARIAS = ['ebitda_neg', 'capital_trabajo_neg', 'fcl_neg']
CATEGORICAS = ['ciiu_2d', 'tamano', 'periodo']

# Bloque FE2 (notebook 03, celda 36)
NUEVAS_FE2 = ['rotacion_activos', 'fcl_ingresos', 'ktrab_ingresos', 'patrimonio_activos', 'patrimonio_pasivos',
              'conversion_caja', 'z_adaptado', 'caida_ingresos', 'estres_creciente', 'tendencia_ebitda_3a',
              'tendencia_fcl_3a']

FEATS = NUMERICAS + NUEVAS_FE2            # 64 numéricas que entran al modelo
COLUMNAS_FEATURES = FEATS + BINARIAS + CATEGORICAS


# ---------------------------------------------------------------------------
# 2. Construcción de variables (notebook 03, celda 8 — sin cambios)
# ---------------------------------------------------------------------------

def construir_variables(panel):
    """Ratios relativos, trayectoria (rezagos, promedios moviles, cambios) y rachas."""
    p = panel.sort_values(['NIT', 'anio']).reset_index(drop=True).copy()
    activos = p['Total de activos (Assets)'].replace(0, np.nan)

    p['log_activos'] = np.log1p(p['Total de activos (Assets)'].clip(lower=0))
    p['fcl_activos'] = (p['fcl'] / activos * 100).replace([np.inf, -np.inf], np.nan)
    p['ebitda_activos'] = (p['ebitda'] / activos * 100).replace([np.inf, -np.inf], np.nan)
    p['ktrab_activos'] = (p['capital_trabajo'] / activos * 100).replace([np.inf, -np.inf], np.nan)

    for col in ['roa', 'apalancamiento', 'razon_corriente', 'fcl_activos']:
        p[f'd_{col}'] = p.groupby('NIT')[col].diff()

    for col in ['ebitda_neg', 'capital_trabajo_neg', 'fcl_neg']:
        p[col] = p[col].astype(bool).astype(int)

    grupo = p.groupby('NIT')

    for col in RATIOS_BASE:
        p[f'{col}_l1'] = grupo[col].shift(1)
        p[f'{col}_ma3'] = grupo[col].transform(lambda s: s.rolling(3, min_periods=1).mean())
        p[f'pct_{col}'] = grupo[col].pct_change()

    p['eb_min3'] = grupo['ebitda_activos'].transform(lambda s: s.rolling(3, min_periods=1).min())
    p['eb_std3'] = grupo['ebitda_activos'].transform(lambda s: s.rolling(3, min_periods=1).std())
    p['n_eb_neg3'] = grupo['ebitda_neg'].transform(lambda s: s.rolling(3, min_periods=1).sum())
    p['n_fcl_neg3'] = grupo['fcl_neg'].transform(lambda s: s.rolling(3, min_periods=1).sum())

    p['d2_roa'] = p.groupby('NIT')['d_roa'].diff()
    p['d2_apalancamiento'] = p.groupby('NIT')['d_apalancamiento'].diff()

    p['g_activos'] = grupo['Total de activos (Assets)'].pct_change()
    p['g_ingresos'] = grupo['Ingresos de actividades ordinarias (Revenue)'].pct_change()
    pasivos = p['Total pasivos (Liabilities)'].replace(0, np.nan)
    p['fcl_deuda'] = (p['fcl'] / pasivos).replace([np.inf, -np.inf], np.nan)
    p['deuda_ebitda'] = (p['Total pasivos (Liabilities)'] / p['ebitda'].replace(0, np.nan)).replace([np.inf, -np.inf], np.nan)
    p['ebitda_deuda'] = (p['ebitda'] / pasivos).replace([np.inf, -np.inf], np.nan)
    p['patrimonio_neg'] = (p['Patrimonio total (Equity)'] < 0).astype(int)
    p['eb_menos_kt'] = ((p['ebitda'] - p['capital_trabajo']) / activos * 100).replace([np.inf, -np.inf], np.nan)

    columnas_cambio = [c for c in p.columns if c.startswith('pct_')] + ['g_activos', 'g_ingresos']
    for col in columnas_cambio:
        p[col] = p[col].replace([np.inf, -np.inf], np.nan)

    prev_anio = grupo['anio'].shift(1)
    nuevo_bloque = (prev_anio.isna() | (p['anio'] - prev_anio != 1) | (~p['fcl_neg'].astype(bool)))
    p['racha_fcl_neg'] = p.groupby(nuevo_bloque.cumsum())['fcl_neg'].cumsum().astype(int)

    return p


# ---------------------------------------------------------------------------
# 3. Bloque FE2 (notebook 03, celda 36 — sin cambios)
# ---------------------------------------------------------------------------

def agregar_fe2(p):
    p = p.copy()
    def inf(s):
        return s.replace([np.inf, -np.inf], np.nan)
    act = p['Total de activos (Assets)'].replace(0, np.nan)
    ing = p['Ingresos de actividades ordinarias (Revenue)'].replace(0, np.nan)
    pas = p['Total pasivos (Liabilities)'].replace(0, np.nan)
    p['rotacion_activos'] = inf(ing / act)
    p['fcl_ingresos'] = inf(p['fcl'] / ing * 100)
    p['ktrab_ingresos'] = inf(p['capital_trabajo'] / ing * 100)
    p['patrimonio_activos'] = inf(p['Patrimonio total (Equity)'] / act * 100)
    p['patrimonio_pasivos'] = inf(p['Patrimonio total (Equity)'] / pas).clip(-20, 20)
    p['conversion_caja'] = inf(p['fcl'] / p['ebitda'].where(p['ebitda'].abs() > 0)).clip(-10, 10)
    p['z_adaptado'] = (6.56 * p['capital_trabajo'] / act + 6.72 * p['ebitda'] / act + 1.05 * p['patrimonio_pasivos'])
    p['caida_ingresos'] = ((p['g_ingresos'] < 0) & p['g_ingresos'].notna()).astype(int)
    p['estres_creciente'] = ((p['d_roa'] < 0) & (p['d_apalancamiento'] > 0)).astype(int)
    p['tendencia_ebitda_3a'] = p['ebitda_activos'] - p['ebitda_activos_ma3']
    p['tendencia_fcl_3a'] = p['fcl_activos'] - p['fcl_activos_ma3']
    return p


# ---------------------------------------------------------------------------
# 4. Preprocesamiento (notebook 03, celda 10 — sin cambios)
# ---------------------------------------------------------------------------

class Winsorizador(BaseEstimator, TransformerMixin):
    """Recorta cada columna a los percentiles 1-99 aprendidos en train."""

    def __init__(self, lim_inf=0.01, lim_sup=0.99):
        self.lim_inf = lim_inf
        self.lim_sup = lim_sup

    def fit(self, X, y=None):
        X = pd.DataFrame(X).astype(float)
        self.columnas_ = list(X.columns)
        self.limites_ = {c: (X[c].quantile(self.lim_inf), X[c].quantile(self.lim_sup)) for c in self.columnas_}
        return self

    def transform(self, X):
        X = pd.DataFrame(X).astype(float)
        for c in self.columnas_:
            lo, hi = self.limites_[c]
            X[c] = X[c].clip(lo, hi)
        return X.values

    def get_feature_names_out(self, input_features=None):
        nombres = self.columnas_ if input_features is None else input_features
        return np.asarray(nombres, dtype=object)


def construir_preprocesador(escalar=True, numericas=None):
    numericas = FEATS if numericas is None else numericas
    pasos_num = [('winsor', Winsorizador()), ('imputa', SimpleImputer(strategy='median'))]
    if escalar:
        pasos_num.append(('escala', StandardScaler()))
    return ColumnTransformer([
        ('num', Pipeline(pasos_num), numericas + BINARIAS),
        ('cat', Pipeline([
            ('imputa_cat', SimpleImputer(strategy='constant', fill_value='Desconocido')),
            ('onehot', OneHotEncoder(handle_unknown='ignore', min_frequency=0.01)),
        ]), CATEGORICAS),
    ])


# ---------------------------------------------------------------------------
# 5. Traducción de estados financieros digitados -> columnas del panel
# ---------------------------------------------------------------------------

MAPA_CONTABLES = {
    'activos_corr': 'Activos corrientes totales (CurrentAssets)',
    'pasivos_corr': 'Pasivos corrientes totales (CurrentLiabilities)',
    'activos': 'Total de activos (Assets)',
    'pasivos': 'Total pasivos (Liabilities)',
    'patrimonio': 'Patrimonio total (Equity)',
    'utilidad_op': 'Ganancia (pérdida) por actividades de operación (ProfitLossFromOperatingActivities)',
    'ingresos': 'Ingresos de actividades ordinarias (Revenue)',
    'utilidad_neta': 'Ganancia (pérdida) (ProfitLoss)',
    'dya': 'dya',
    'cfo': 'cfo',
    'capex_ppe': 'capex_ppe',
    'capex_int': 'capex_int',
}

ETIQUETAS_PERIODO = ['Pre-pandemia (2017-2019)', 'Pandemia (2020-2021)', 'Post-pandemia (2022-2024)']


def periodo_de(anio: int) -> str:
    if anio <= 2019:
        return ETIQUETAS_PERIODO[0]
    if anio <= 2021:
        return ETIQUETAS_PERIODO[1]
    return ETIQUETAS_PERIODO[2]


def derivar_contables(filas: pd.DataFrame, terciles, mediana_sector: pd.DataFrame,
                      mediana_global: pd.Series) -> pd.DataFrame:
    """Reproduce las columnas derivadas del EDA (celdas 13, 15, 52 y 94).

    `filas` trae las columnas contables del mapa MAPA_CONTABLES, más `NIT`, `anio`
    y `ciiu_2d`. `terciles` son los cortes de `log(activos)` del panel y
    `mediana_sector` la tabla de medianas por (ciiu_2d, anio).
    """
    m = filas.copy()

    m['capital_trabajo'] = (m[MAPA_CONTABLES['activos_corr']] - m[MAPA_CONTABLES['pasivos_corr']])
    m['ebitda'] = (m[MAPA_CONTABLES['utilidad_op']].fillna(0) + m['dya'].fillna(0))
    capex = m['capex_ppe'].fillna(0).abs() + m['capex_int'].fillna(0).abs()
    m['fcl'] = m['cfo'].fillna(0) - capex

    log_act = np.log(m[MAPA_CONTABLES['activos']].clip(lower=1))
    m['tamano'] = pd.cut(log_act, bins=[-np.inf, terciles[0], terciles[1], np.inf],
                         labels=['Pequeña', 'Mediana', 'Grande']).astype(object)

    ingresos = m[MAPA_CONTABLES['ingresos']].replace(0, np.nan)
    activos = m[MAPA_CONTABLES['activos']].replace(0, np.nan)
    pasivos_corr = m[MAPA_CONTABLES['pasivos_corr']].replace(0, np.nan)

    m['ebitda_margen'] = ((m['ebitda'] / ingresos) * 100).replace([np.inf, -np.inf], np.nan)
    m['margen_neto'] = ((m[MAPA_CONTABLES['utilidad_neta']] / ingresos) * 100).replace([np.inf, -np.inf], np.nan)
    m['roa'] = ((m[MAPA_CONTABLES['utilidad_neta']] / activos) * 100).replace([np.inf, -np.inf], np.nan)
    m['apalancamiento'] = ((m[MAPA_CONTABLES['pasivos']] / activos) * 100).replace([np.inf, -np.inf], np.nan)
    m['razon_corriente'] = (m[MAPA_CONTABLES['activos_corr']] / pasivos_corr).replace([np.inf, -np.inf], np.nan)

    m['ebitda_neg'] = (m['ebitda'] < 0).astype(int)
    m['capital_trabajo_neg'] = (m['capital_trabajo'] < 0).astype(int)
    m['fcl_neg'] = (m['fcl'] < 0).astype(int)
    m['periodo'] = m['anio'].apply(periodo_de)

    claves = pd.MultiIndex.from_arrays([m['ciiu_2d'].astype(str), m['anio']])
    med = mediana_sector.reindex(claves)
    med.index = m.index
    med = med.fillna(mediana_global)
    m['margen_ebitda_rel_sector'] = m['ebitda_margen'] - med['ebitda_margen']
    m['apalancamiento_rel_sector'] = m['apalancamiento'] - med['apalancamiento']

    return m


# ---------------------------------------------------------------------------
# 6. De filas del panel a la matriz de features del modelo
# ---------------------------------------------------------------------------

def matriz_features(p: pd.DataFrame) -> pd.DataFrame:
    """Aplica construir_variables + agregar_fe2 y devuelve las columnas del modelo."""
    q = construir_variables(p)
    q = agregar_fe2(q)
    X = q[COLUMNAS_FEATURES].copy()
    X['ciiu_2d'] = X['ciiu_2d'].astype(str)
    X['tamano'] = X['tamano'].astype(object)
    X['periodo'] = X['periodo'].astype(object)
    return q, X
