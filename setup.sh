#!/usr/bin/env bash
set -e

echo "==> Tools check..."
command -v java >/dev/null   || { echo "Java 21 install karo: https://adoptium.net"; exit 1; }
command -v mvn >/dev/null    || { echo "Maven install karo: https://maven.apache.org/install.html"; exit 1; }
command -v docker >/dev/null || { echo "Docker install karo: https://docs.docker.com/get-docker/"; exit 1; }
command -v git >/dev/null    || { echo "Git install karo"; exit 1; }

JAVA_MAJOR=$(java -version 2>&1 | head -1 | sed -E 's/.*"([0-9]+).*/\1/')
if [ "$JAVA_MAJOR" -lt 21 ]; then echo "Java 21+ chahiye, abhi $JAVA_MAJOR hai"; exit 1; fi

echo "==> Git init + hooks..."
[ -d .git ] || git init -b main
git config core.hooksPath .githooks

echo "==> Docker (Postgres + Redis) start..."
docker compose up -d

echo "==> Build + test..."
mvn -B verify

echo ""
echo "Setup complete! Server chalane ke liye:"
echo "  mvn -pl backend spring-boot:run"
echo "Phir browser mein kholo:"
echo "  http://localhost:8080/api/ping"
echo "  http://localhost:8080/actuator/health"
