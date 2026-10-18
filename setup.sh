#!/usr/bin/env bash
set -e

echo "==> Tools check..."
command -v java >/dev/null   || { echo "Install Java 25: https://adoptium.net"; exit 1; }
command -v mvn >/dev/null    || { echo "Install Maven: https://maven.apache.org/install.html"; exit 1; }
command -v docker >/dev/null || { echo "Install Docker: https://docs.docker.com/get-docker/"; exit 1; }
command -v git >/dev/null    || { echo "Install Git"; exit 1; }

JAVA_MAJOR=$(java -version 2>&1 | head -1 | sed -E 's/.*"([0-9]+).*/\1/')
if [ "$JAVA_MAJOR" -lt 25 ]; then echo "Java 25+ is required, currently $JAVA_MAJOR"; exit 1; fi

echo "==> Git init + hooks..."
[ -d .git ] || git init -b main
git config core.hooksPath .githooks

echo "==> Docker (Postgres + Redis) start..."
docker compose up -d

echo "==> Build + test..."
mvn -B verify

echo ""
echo "Setup complete! To run the server:"
echo "  mvn -pl backend spring-boot:run"
echo "Then open in browser:"
echo "  http://localhost:8080/api/ping"
echo "  http://localhost:8080/actuator/health"
