# Collab Editor (Java / Spring Boot)

Real-time collaborative editor: Spring Boot + WebSocket + Postgres + Redis.

## Structure

```
collab-editor/
├── pom.xml               # Parent POM (versions + modules)
├── backend/              # Spring Boot app
│   └── src/main/java/com/collab/
├── frontend/             # Baad mein
├── docker-compose.yml    # Postgres + Redis
└── .github/workflows/    # CI
```

## Quick start

```bash
./setup.sh
mvn -pl backend spring-boot:run
```

## Commands

| Command                          | Kaam                              |
| -------------------------------- | --------------------------------- |
| `docker compose up -d`           | Postgres + Redis start            |
| `docker compose down`            | Band (data bachta hai)            |
| `docker compose down -v`         | Band + data delete                |
| `mvn -pl backend spring-boot:run`| Server chalao                     |
| `mvn verify`                     | Compile + tests + format check    |
| `mvn spotless:apply`             | Code auto-format                  |
