FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir -r requirements.txt

COPY app ./app
RUN useradd -m -u 1000 finchat && mkdir -p /app/vector_store /app/uploads && chown finchat /app/vector_store /app/uploads
USER finchat
ENV UPLOADS_DIR=/app/uploads

# Set default python path to recognize app package
ENV PYTHONPATH=/app

EXPOSE 5000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "5000"]
