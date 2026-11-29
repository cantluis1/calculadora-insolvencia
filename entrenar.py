"""
Entrena el artefacto que usa la calculadora.

Motivo: el paquete `exports/modelo_v2/modelo_riesgo_insolvencia_v2.joblib` del
notebook 03 no está en el repositorio (solo quedó la corrida del notebook 02 en
`exports/modelo/`, y esas cifras no son las de la tesis). Este script reproduce
la receta del notebook 03 —mismas variables, mismo Random Forest, calibración
isotónica y umbral por costo— sobre el panel, mide el desempeño en el mismo test
(2023) y guarda el paquete con todo lo que la app necesita.

Uso:  python calculadora/entrenar.py
Salida: calculadora/modelo/modelo_calculadora.joblib  (+ metricas.json)
"""

from __future__ import annotations

import json
import pathlib
import sys
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import IsotonicRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import average_precision_score, brier_score_loss, confusion_matrix, roc_auc_score
from sklearn.pipeline import Pipeline

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import features as F  # noqa: E402

SEED = 42
ANIOS_DESARROLLO = [2019, 2020, 2021, 2022]
ANIO_TEST = 2023
COSTO_FN_FP = 5
N_EST_RF = 300
# Receta base del notebook 03 (celda 30). El RF de Optuna del notebook tenía
# hiperparámetros más finos; con esta receta se reentrena el mismo modelo.
RF_BASE = dict(n_estimators=N_EST_RF, min_samples_leaf=5, max_features='sqrt',
               class_weight='balanced_subsample', n_jobs=-1, random_state=SEED)

RAIZ = pathlib.Path(__file__).resolve().parent.parent
RUTA_PANEL = RAIZ / 'repo' / 'exports' / 'panel_siis_2017_2024.csv'
RUTA_SALIDA = pathlib.Path(__file__).resolve().parent / 'modelo'


def construir_pipeline() -> Pipeline:
    return Pipeline([
        ('prep', F.construir_preprocesador(escalar=False)),
        ('rf', RandomForestClassifier(**RF_BASE)),
    ])


def main() -> None:
    t0 = time.time()
    RUTA_SALIDA.mkdir(parents=True, exist_ok=True)

    panel = pd.read_csv(RUTA_PANEL, parse_dates=['Fecha de Corte'])
    print(f'Panel: {len(panel):,} filas | {panel["NIT"].nunique():,} NIT | años {panel["anio"].min()}-{panel["anio"].max()}')

    # --- control: las fórmulas de features.py reproducen las columnas del CSV ---
    terciles = np.log(panel['Total de activos (Assets)'].clip(lower=1)).quantile([1 / 3, 2 / 3]).to_numpy()
    mediana_sector = panel.groupby(['ciiu_2d', 'anio'], observed=True)[['ebitda_margen', 'apalancamiento']].median()
    mediana_global = panel[['ebitda_margen', 'apalancamiento']].median()
    muestra = panel.sample(4000, random_state=SEED)
    calc = F.derivar_contables(muestra, terciles, mediana_sector, mediana_global)
    for col in ['ebitda', 'fcl', 'capital_trabajo', 'roa', 'apalancamiento', 'razon_corriente',
                'ebitda_margen', 'margen_neto', 'margen_ebitda_rel_sector']:
        a = pd.to_numeric(calc[col], errors='coerce')
        b = pd.to_numeric(muestra[col], errors='coerce')
        ok = np.allclose(a.fillna(-9e9), b.fillna(-9e9), rtol=1e-6, atol=1e-6) if a.notna().any() else True
        if not ok:
            print(f'  AVISO: {col} no coincide exactamente (máx dif {np.nanmax(np.abs(a - b)):.3e})')
    print(f'Derivados verificados sobre {len(muestra):,} filas del panel ({time.time() - t0:.0f} s)')

    # --- variables y etiqueta (misma construcción que el notebook 03) ---
    q, X = F.matriz_features(panel)

    futuro = q[['NIT', 'anio', 'semaforo']].copy()
    futuro['anio'] = futuro['anio'] - 1
    futuro = futuro.rename(columns={'semaforo': 'semaforo_t1'})
    m = q.merge(futuro, on=['NIT', 'anio'], how='left')
    m = m.loc[m['semaforo_t1'].notna()].copy()
    m['y'] = (m['semaforo_t1'] == 'Riesgo alto').astype(int)
    X = X.loc[m.index]
    print(f'Observaciones modelables: {len(m):,} | positivos {int(m["y"].sum()):,} ({m["y"].mean() * 100:.2f}%)')

    # --- folds rolling-origin: OOF para calibrar y elegir el umbral ---
    oof = pd.Series(np.nan, index=m.index, dtype=float)
    for a in ANIOS_DESARROLLO:
        tr, va = m[m['anio'] < a], m[m['anio'] == a]
        if len(va) == 0:
            continue
        pipe = construir_pipeline().fit(X.loc[tr.index], tr['y'])
        oof.loc[va.index] = pipe.predict_proba(X.loc[va.index])[:, 1]
        print(f'  fold {a}: {len(tr):,} train / {len(va):,} validación  ({time.time() - t0:.0f} s)')

    dev = m.loc[oof.notna()]
    p_oof = oof.loc[oof.notna()].to_numpy()
    y_dev = dev['y'].to_numpy()
    iso = IsotonicRegression(out_of_bounds='clip', y_min=0, y_max=1).fit(p_oof, y_dev)
    p_cal = iso.predict(p_oof)

    # --- umbral por costo (política del notebook 03) ---
    mejor = None
    for t in np.linspace(0.02, 0.95, 94):
        yh = (p_cal >= t).astype(int)
        tn, fp, fn, tp = confusion_matrix(y_dev, yh, labels=[0, 1]).ravel()
        costo = COSTO_FN_FP * fn + fp
        if mejor is None or costo < mejor[1]:
            mejor = (float(t), costo)
    umbral = mejor[0]
    yh = (p_cal >= umbral).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_dev, yh, labels=[0, 1]).ravel()

    met_oof = dict(
        roc_auc=float(roc_auc_score(y_dev, p_oof)),
        pr_auc=float(average_precision_score(y_dev, p_oof)),
        brier=float(brier_score_loss(y_dev, p_cal)),
        umbral=umbral,
        recall=float(tp / max(tp + fn, 1)),
        precision=float(tp / max(tp + fp, 1)),
        tp=int(tp), fn=int(fn), fp=int(fp), tn=int(tn),
        cartera=float(yh.mean()),
    )
    print(f'OOF desarrollo: ROC-AUC {met_oof["roc_auc"]:.4f} | PR-AUC {met_oof["pr_auc"]:.4f} | '
          f'umbral {umbral:.3f} -> recall {met_oof["recall"]:.1%}, precisión {met_oof["precision"]:.1%}')

    # --- test intocable (origen 2023 -> desenlace 2024) ---
    tr = m[m['anio'] <= max(ANIOS_DESARROLLO)]
    te = m[m['anio'] == ANIO_TEST]
    pipe_te = construir_pipeline().fit(X.loc[tr.index], tr['y'])
    p_te = pipe_te.predict_proba(X.loc[te.index])[:, 1]
    p_te_cal = iso.predict(p_te)
    yh_te = (p_te_cal >= umbral).astype(int)
    tn_t, fp_t, fn_t, tp_t = confusion_matrix(te['y'], yh_te, labels=[0, 1]).ravel()
    met_test = dict(
        n=int(len(te)), positivos=int(te['y'].sum()),
        roc_auc=float(roc_auc_score(te['y'], p_te)),
        pr_auc=float(average_precision_score(te['y'], p_te)),
        recall=float(tp_t / max(tp_t + fn_t, 1)),
        precision=float(tp_t / max(tp_t + fp_t, 1)),
        tp=int(tp_t), fn=int(fn_t), fp=int(fp_t), tn=int(tn_t),
    )
    print(f'Test {ANIO_TEST}: {met_test["n"]:,} empresas ({met_test["positivos"]} positivos) | '
          f'ROC-AUC {met_test["roc_auc"]:.4f} | PR-AUC {met_test["pr_auc"]:.4f} | '
          f'recall {met_test["recall"]:.1%} | precisión {met_test["precision"]:.1%}')

    # --- modelo de producción: todos los orígenes con desenlace conocido (<= 2023) ---
    pipe_prod = construir_pipeline().fit(X, m['y'])
    p_prod = iso.predict(pipe_prod.predict_proba(m[F.COLUMNAS_FEATURES])[:, 1])

    # --- tablas de referencia que la app necesita ---
    mediana_activos = float(panel['Total de activos (Assets)'].median())
    escalas = {
        'activos_mediana': mediana_activos,
        # El SIIS reporta en miles de pesos: la mediana de activos (4,5e7) es demasiado baja
        # para ser pesos de una sociedad que reporta a Supersociedades.
        'unidad': 'miles de pesos' if mediana_activos < 1e9 else 'pesos',
    }
    # El panel agrupa el sector como letra de sección + primer dígito de la división
    # ('G4669 -> G4'). Se reconstruye desde el código CIIU completo para que la app
    # pueda pedir la división (46) y no el código interno.
    ciiu_txt = panel['CIIU'].astype(str).str.strip()
    division = ciiu_txt.str[1:3]
    codigo_calc = ciiu_txt.str[0] + division.str[0]
    coincide = float((codigo_calc == panel['ciiu_2d'].astype(str)).mean())
    print(f'Código de sector reconstruido desde CIIU: {coincide:.2%} de las filas')
    divisiones = (pd.DataFrame({'codigo': codigo_calc, 'division': division})
                  .groupby(['codigo', 'division'], observed=True).size().rename('empresas').reset_index())

    referencia = dict(
        terciles=[float(terciles[0]), float(terciles[1])],
        mediana_sector=mediana_sector.reset_index(),
        mediana_global={k: float(v) for k, v in mediana_global.items()},
        mediana_ratios={c: float(m[c].median()) for c in
                        ['roa', 'apalancamiento', 'razon_corriente', 'ebitda_margen', 'fcl_activos',
                         'ktrab_activos', 'ebitda_activos']},
        cuantiles_pd=np.quantile(p_prod, np.linspace(0, 1, 101)).tolist(),
        sectores=(panel.groupby('ciiu_2d', observed=True).size().rename('empresas').reset_index()),
        divisiones=divisiones,
    )

    # --- ejemplos anonimizados para el botón "Cargar ejemplo" ---
    campos_ui = list(F.MAPA_CONTABLES.keys())
    inverso = {v: k for k, v in F.MAPA_CONTABLES.items()}
    anios_ej = [ANIO_TEST - 2, ANIO_TEST - 1, ANIO_TEST]
    pd_ult = pd.Series(p_prod, index=m.index)[m['anio'] == ANIO_TEST]
    candidatos = m.loc[m['anio'] == ANIO_TEST, ['NIT', 'ciiu_2d']].assign(pd=pd_ult)

    def armar(nit, ciiu):
        sub = panel[(panel['NIT'] == nit) & (panel['anio'].isin(anios_ej))].sort_values('anio')
        if len(sub) != 3:
            return None
        filas = []
        for _, r in sub.iterrows():
            fila = {'anio': int(r['anio'])}
            for col, campo in inverso.items():
                v = r[col]
                fila[campo] = None if pd.isna(v) else round(float(v), 2)
            if fila.get('activos') is None or fila.get('ingresos') is None:
                return None
            filas.append(fila)
        return {'anio_t': anios_ej[-1], 'ciiu': str(ciiu), 'division': str(sub['CIIU'].iloc[-1]).strip()[1:3],
                'unidad': 'miles', 'anios': filas}

    ejemplos = []
    for objetivo in (0.55, 0.04):
        orden = candidatos.assign(d=(candidatos['pd'] - objetivo).abs()).sort_values('d')
        for nit, ciiu in zip(orden['NIT'], orden['ciiu_2d']):
            ej = armar(nit, ciiu)
            if ej:
                ejemplos.append(ej)
                break
    (pathlib.Path(__file__).resolve().parent / 'web' / 'ejemplo.json').write_text(
        json.dumps(ejemplos, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Ejemplos guardados: {len(ejemplos)} (PD objetivo 55 % y 4 %)')

    paquete = dict(
        modelo=pipe_prod, calibrador=iso, umbral=umbral, costo_fn_fp=COSTO_FN_FP,
        nombre_modelo=f'Random Forest ({N_EST_RF} árboles, receta base notebook 03)',
        variables=F.COLUMNAS_FEATURES, referencia=referencia, escalas=escalas,
        metricas={'oof': met_oof, 'test': met_test},
        nota=('Artefacto reconstruido con la receta del notebook 03. Si aparece '
              'exports/modelo_v2/modelo_riesgo_insolvencia_v2.joblib, se reemplaza el '
              'campo `modelo` por `paquete["modelo"]` de ese archivo y nada más cambia.'),
    )
    joblib.dump(paquete, RUTA_SALIDA / 'modelo_calculadora.joblib', compress=3)
    (RUTA_SALIDA / 'metricas.json').write_text(
        json.dumps({'oof': met_oof, 'test': met_test, 'escalas': escalas}, indent=2, ensure_ascii=False),
        encoding='utf-8')

    print(f'Guardado en {RUTA_SALIDA} ({time.time() - t0:.0f} s)')
    print(f'Unidad detectada en el panel: {escalas["unidad"]} (activos medianos {escalas["activos_mediana"]:,.0f})')


if __name__ == '__main__':
    main()
