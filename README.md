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

## Production

App ko `SPRING_PROFILES_ACTIVE=prod` ke saath chalao. Is profile mein app tab tak start nahi hoti
jab tak ye settings theek na hon (galat hone par log mein saari wajah ek saath dikhti hai):

| Environment variable       | Zaroorat                                                          |
| -------------------------- | ----------------------------------------------------------------- |
| `APP_JWT_SECRET`           | Apna lamba random secret (32+ characters). Dev wala default nahi chalega |
| `APP_WS_ALLOWED_ORIGINS`   | Tumhari site ka origin, jaise `https://collab.example.com`. `*` nahi chalega |
| `DATABASE_URL`, `DATABASE_USER`, `DATABASE_PASSWORD` | Asli database (dev wala `collab/collab` mat rakho) |

Secret banane ke liye: `openssl rand -base64 48`
