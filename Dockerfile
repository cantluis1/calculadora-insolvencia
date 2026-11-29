FROM python:3.12-slim

# Render inyecta PORT en tiempo de ejecución; 10000 es su valor por defecto.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=10000

WORKDIR /app

# Dependencias primero para aprovechar la caché de capas.
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# La app corre como usuario sin privilegios (UID 1000).
RUN useradd -m -u 1000 app && chown -R app:app /app
USER app

EXPOSE 10000

CMD ["python", "app.py"]
