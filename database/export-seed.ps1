<#
.SYNOPSIS
  Regenerates database/seed/savoris_dev_seed.sql from a running SAVORIS database, anonymised.
.DESCRIPTION
  Read-only for the source database: it is dumped (pg_dump), the dump is restored into a throw-away database
  (savoris_seed_tmp), database/sanitize.sql runs ONLY there, the sanitised result is dumped to the seed file
  and the throw-away database is dropped. The source database is never modified.
#>
param(
    [string]$SourceDb,
    [string]$DevPassword = 'Savoris@Dev2026'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')
Import-DotEnv

$container = Get-DbSetting 'DB_CONTAINER' 'savoris-postgres'
$user = Get-DbSetting 'DB_USERNAME' 'savoris'
if (-not $SourceDb) { $SourceDb = Get-DbSetting 'DB_NAME' 'savoris' }
$tmpDb = 'savoris_seed_tmp'
$seedFile = Join-Path $PSScriptRoot 'seed\savoris_dev_seed.sql'
if ($SourceDb -eq $tmpDb) { throw 'Source and temporary database must differ.' }

Assert-PostgresContainer $container $user
New-Item -ItemType Directory -Force -Path (Split-Path $seedFile) | Out-Null

try {
    Invoke-Docker exec $container sh -c "pg_dump -U $user -d $SourceDb -n public --no-owner --no-acl -f /tmp/savoris_src.sql && sed -i '/^CREATE SCHEMA public;$/d' /tmp/savoris_src.sql" | Out-Null
    Invoke-Docker exec $container psql -U $user -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $tmpDb" | Out-Null
    Invoke-Docker exec $container psql -U $user -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $tmpDb" | Out-Null
    Invoke-Docker exec $container psql -U $user -d $tmpDb -v ON_ERROR_STOP=1 -q -f /tmp/savoris_src.sql | Out-Null
    Invoke-Docker cp (Join-Path $PSScriptRoot 'sanitize.sql') "${container}:/tmp/savoris_sanitize.sql" | Out-Null
    Invoke-Docker exec $container psql -U $user -d $tmpDb -v ON_ERROR_STOP=1 -v "dev_password=$DevPassword" -q -f /tmp/savoris_sanitize.sql | Out-Null
    Invoke-Docker exec $container sh -c "pg_dump -U $user -d $tmpDb -n public --no-owner --no-acl -f /tmp/savoris_seed.sql && sed -i '/^CREATE SCHEMA public;$/d' /tmp/savoris_seed.sql" | Out-Null
    Invoke-Docker cp "${container}:/tmp/savoris_seed.sql" $seedFile | Out-Null
    Write-Output "Seed written: $seedFile ($([math]::Round((Get-Item $seedFile).Length / 1KB)) KB)"
} finally {
    $ErrorActionPreference = 'Continue'
    docker exec $container psql -U $user -d postgres -c "DROP DATABASE IF EXISTS $tmpDb" 2>$null | Out-Null
    docker exec $container sh -c "rm -f /tmp/savoris_src.sql /tmp/savoris_seed.sql /tmp/savoris_sanitize.sql" 2>$null | Out-Null
}
