# Stage 1: build the React front end
FROM node:22-slim AS web
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY scripts/ /app/scripts/
COPY frontend/ ./
RUN npm run build

# Stage 2: compile the shared C core
FROM gcc:14 AS core
COPY core/ /core/
RUN cc -std=c99 -O2 -shared -fPIC /core/catch.c -o /_core.so

# Stage 3: Python API serving the built front end
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.5 /uv /usr/local/bin/uv
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/ ./
COPY --from=core /_core.so /app/_core.so
RUN uv sync --frozen --no-dev
COPY --from=web /app/frontend/dist /app/frontend/dist
ENV CATCHSIGHT_CORE=/app/_core.so CATCHSIGHT_FRONTEND_DIST=/app/frontend/dist PATH="/app/backend/.venv/bin:$PATH"
EXPOSE 8521
HEALTHCHECK CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8521/catchsight/api/health')"
CMD ["uvicorn", "catchsight.api:app", "--host", "0.0.0.0", "--port", "8521"]
