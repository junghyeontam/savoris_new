<#
.SYNOPSIS
  Creates the SAVORIS development database on this machine from database/seed/savoris_dev_seed.sql.
.DESCRIPTION
  Safe by design: it creates the database when missing and loads the seed only into an EMPTY database.
  A database that already has tables is never cleaned or overwritten - use -DbName to restore into a
  different, new database instead.
#>
param([string]$DbName)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')
Import-DotEnv

$container = Get-DbSetting 'DB_CONTAINER' 'savoris-postgres'
$user = Get-DbSetting 'DB_USERNAME' 'savoris'
if (-not $DbName) { $DbName = Get-DbSetting 'DB_NAME' 'savoris' }
if ($DbName -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') { throw "Invalid database name '$DbName'." }
$seedFile = Join-Path $PSScriptRoot 'seed\savoris_dev_seed.sql'
if (-not (Test-Path -LiteralPath $seedFile)) { throw "Seed file not found: $seedFile" }

Assert-PostgresContainer $container $user

$exists = (Invoke-Docker exec $container psql -U $user -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='$DbName'") -join ''
if ($exists.Trim() -ne '1') {
    Invoke-Docker exec $container psql -U $user -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $DbName" | Out-Null
    Write-Output "Created database $DbName"
}
$tables = (Invoke-Docker exec $container psql -U $user -d $DbName -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'") -join ''
if ([int]$tables.Trim() -gt 0) {
    Write-Output "Database '$DbName' already has $($tables.Trim()) tables - leaving it untouched (nothing restored)."
    Write-Output "To restore into another database run: .\database\restore-db.ps1 -DbName savoris_dev2"
    return
}
Invoke-Docker cp $seedFile "${container}:/tmp/savoris_dev_seed.sql" | Out-Null
try {
    Invoke-Docker exec $container psql -U $user -d $DbName -v ON_ERROR_STOP=1 -q -f /tmp/savoris_dev_seed.sql | Out-Null
} finally {
    docker exec $container rm -f /tmp/savoris_dev_seed.sql 2>$null | Out-Null
}
$staff = (Invoke-Docker exec $container psql -U $user -d $DbName -Atc "SELECT count(*) FROM staffs") -join ''
Write-Output "Restored '$DbName' from the seed ($($staff.Trim()) staff accounts). Flyway applies any newer migrations when the backend starts."
Write-Output "Shared dev password for every seeded account: see README.md (section 'Sample accounts')."
