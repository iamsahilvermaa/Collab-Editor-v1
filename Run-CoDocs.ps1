$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
# Load saved Windows-user variables into this terminal without exposing credentials.
$names = @('DATABASE_URL','DATABASE_USER','DATABASE_PASSWORD','CLUSTER_ENABLED','MANAGEMENT_HEALTH_REDIS_ENABLED','SPRING_MAIL_HOST','SPRING_MAIL_PORT','SPRING_MAIL_USERNAME','SPRING_MAIL_PASSWORD','APP_BASE_URL','APP_JWT_SECRET','APP_WS_ALLOWED_ORIGINS','APP_VOICE_TURN_URL','APP_VOICE_TURN_SECRET','APP_VOICE_STUN_URL')
foreach ($name in $names) {
    $value = [Environment]::GetEnvironmentVariable($name,'User')
    if (-not [string]::IsNullOrWhiteSpace($value)) { [Environment]::SetEnvironmentVariable($name,$value,'Process') }
}
foreach ($name in @('DATABASE_URL','DATABASE_USER','DATABASE_PASSWORD')) {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name,'Process'))) { throw "$name is missing. Set it once in your Windows user environment." }
}
if ($env:DATABASE_URL -notlike 'jdbc:postgresql://*') { throw 'DATABASE_URL must be a JDBC PostgreSQL URL.' }
Push-Location frontend
try {
    if (-not (Test-Path node_modules)) { npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' } }
    npm test; if ($LASTEXITCODE -ne 0) { throw 'Frontend tests failed' }
    npm run build; if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
} finally { Pop-Location }
mvn -pl backend clean test
if ($LASTEXITCODE -ne 0) { throw 'Backend tests failed; do not start a new migration until resolved.' }
mvn -pl backend spring-boot:run
