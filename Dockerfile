# syntax=docker/dockerfile:1
# Build context = project root:  docker build -t collab-editor .

# 1) React frontend -> static files (vite writes into backend/src/main/resources/static/app)
FROM node:22-alpine AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2) Spring Boot jar (tests run in CI, not here)
FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /app
COPY pom.xml ./
COPY backend/pom.xml backend/
COPY backend/ backend/
COPY --from=web /app/backend/src/main/resources/static/app backend/src/main/resources/static/app
RUN mvn -B -q -pl backend -am package -DskipTests

# 3) Small runtime image
FROM eclipse-temurin:25-jre
RUN useradd --system --uid 1001 app
WORKDIR /app
COPY --from=build /app/backend/target/backend-*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]
