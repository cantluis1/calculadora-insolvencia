# Calculadora de riesgo de deterioro financiero

Servidor Python que sirve el sitio del proyecto y la API de predicción sobre el
panel SIIS – Supersociedades. El modelo entrenado (`modelo/modelo_calculadora.joblib`,
12 MB) se carga al arrancar y la app escucha en el puerto de la variable `PORT`:
`8000` si no está definida, y `10000` en el contenedor y en Render, que la
inyectan.

## Rutas

- `GET /` redirige a `/sitio/` (la página con la calculadora).
- `POST /api/predecir` recibe los tres años de estados financieros y devuelve la probabilidad.
- `GET /api/contexto` devuelve sectores, umbral y métricas del modelo.

## Local

```bash
pip install -r requirements.txt
python app.py            # http://localhost:8000

PORT=10000 python app.py # http://localhost:10000 (igual que en Render)
```

## Despliegue en Render

El repo trae `Dockerfile` y `render.yaml`, así que el servicio se crea solo:

1. Subir este proyecto a un repositorio de GitHub.
2. En el dashboard de Render: **New → Blueprint**, elegir el repo y aplicar.
3. Render construye la imagen y publica el servicio en `https://<nombre>.onrender.com`.

También sirve **New → Web Service → Docker** sin el blueprint; en ese caso hay que
elegir el plan **Free** y dejar el puerto en `10000`.

Límites del plan free: 0.1 CPU / 512 MB de RAM, 750 horas de instancia al mes, y el
servicio se duerme a los 15 minutos sin tráfico (despierta en ~1 minuto con la
siguiente visita). La app usa unos 210 MB en reposo, así que entra con margen.
