param([switch]$ResetPassword)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath 'backend/pom.xml')) {
    throw 'Place Run-Neon.ps1 in the CoDocs project root, next to the backend folder.'
}
$url = 'jdbc:postgresql://ep-snowy-snow-bigz9oib.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'
$user = 'neondb_owner'
$password = [Environment]::GetEnvironmentVariable('DATABASE_PASSWORD', 'User')
if ($ResetPassword -or [string]::IsNullOrWhiteSpace($password) -or $password -match '^(YOUR_|psql\s|postgres(?:ql)?://)') {
    $secret = Read-Host 'Enter your actual Neon database password' -AsSecureString
    $password = [System.Net.NetworkCredential]::new('', $secret).Password
    if ([string]::IsNullOrWhiteSpace($password)) { throw 'Database password cannot be empty.' }
    [Environment]::SetEnvironmentVariable('DATABASE_PASSWORD', $password, 'User')
}
[Environment]::SetEnvironmentVariable('DATABASE_URL', $url, 'User')
[Environment]::SetEnvironmentVariable('DATABASE_USER', $user, 'User')
# Reload the saved app settings into this process only.
$names = @('SPRING_MAIL_HOST','SPRING_MAIL_PORT','SPRING_MAIL_USERNAME','SPRING_MAIL_PASSWORD','SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH','SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE','APP_BASE_URL','APP_JWT_SECRET','APP_WS_ALLOWED_ORIGINS','APP_VOICE_TURN_URL','APP_VOICE_TURN_SECRET','APP_VOICE_STUN_URL')
foreach ($name in $names) {
    $value = [Environment]::GetEnvironmentVariable($name, 'User')
    if (-not [string]::IsNullOrWhiteSpace($value)) { [Environment]::SetEnvironmentVariable($name, $value, 'Process') }
}
# Explicitly override both application defaults and any inherited Spring datasource variables.
$env:DATABASE_URL = $url
$env:DATABASE_USER = $user
$env:DATABASE_PASSWORD = $password
$env:SPRING_DATASOURCE_URL = $url
$env:SPRING_DATASOURCE_USERNAME = $user
$env:SPRING_DATASOURCE_PASSWORD = $password
$env:SPRING_FLYWAY_URL = $url
$env:SPRING_FLYWAY_USER = $user
$env:SPRING_FLYWAY_PASSWORD = $password
$env:CLUSTER_ENABLED = 'false'
$env:MANAGEMENT_HEALTH_REDIS_ENABLED = 'false'
Write-Host 'Starting CoDocs with Neon PostgreSQL (production branch).' -ForegroundColor Cyan
Write-Host $url
Write-Host 'Flyway may apply pending migrations to this branch.' -ForegroundColor Yellow
& mvn -pl backend spring-boot:run
exit $LASTEXITCODE
