FROM python:3.12-slim

WORKDIR /code

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt .
# Keš ostaje na računaru između izgradnji (ne ulazi u image)
RUN --mount=type=cache,target=/root/.cache/pip pip install --timeout 30 --retries 10 -r requirements.txt

COPY app ./app

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
