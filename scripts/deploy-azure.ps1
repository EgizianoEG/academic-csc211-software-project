<#
.SYNOPSIS
    Idempotent Azure deployment script for Netleft (CSC211).
.DESCRIPTION
    Validates Azure CLI login and target subscription, creates the resource group
    if missing, previews and applies infra/main.bicep, packages a clean ZIP artifact
    (excluding node_modules, .env, coverage, and test), deploys to Azure App Service
    (Linux, Node 24 LTS), and verifies /api/v1/health.
#>
[CmdletBinding()]
param(
    [string]$SubscriptionId = '9cdb1d5c-087d-4c1e-8ff4-c92bc7172c2a',

    [string]$Location = 'polandcentral',

    [string]$EnvironmentName = 'prod',

    [ValidatePattern('^$|^[a-z0-9]{1,5}$')]
    [string]$ResourceToken = '',

    [string]$ResourceGroup = '',

    [string]$DbAdminLogin = 'netleftadmin',

    [securestring]$DbAdminPassword,

    [securestring]$SessionSecret,

    [switch]$OtpTestFallback,

    [string]$AppTimezone = 'UTC',

    [string]$SmtpHost = '',

    [int]$SmtpPort = 587,

    [switch]$SmtpSecure,

    [string]$SmtpUser = '',

    [securestring]$SmtpPass,

    [string]$SmtpFrom = 'Netleft <no-reply@netleft.local>',

    [switch]$SkipWhatIf,

    [switch]$SkipCodeDeploy
)

Set-StrictMode -Version Latest
# Keep Continue during existence checks so non-zero az show probes do not abort prematurely.
$ErrorActionPreference = 'Continue'

function New-RandomSecret {
    param([int]$ByteLength = 24)
    $bytes = New-Object byte[] $ByteLength
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function ConvertFrom-SecureStringToPlainText {
    param([Parameter(Mandatory = $true)][securestring]$SecureValue)
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    }
    finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function New-RandomToken {
    param([int]$Length = 5)
    $chars = 'abcdefghijklmnopqrstuvwxyz'.ToCharArray()
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    $sb = New-Object System.Text.StringBuilder
    for ($i = 0; $i -lt $Length; $i++) {
        [void]$sb.Append($chars[$bytes[$i] % $chars.Length])
    }
    return $sb.ToString()
}

function New-CrossPlatformZip {
    param(
        [Parameter(Mandatory = $true)][string]$SourceDirectory,
        [Parameter(Mandatory = $true)][string]$DestinationZipPath
    )
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    if (Test-Path $DestinationZipPath) {
        Remove-Item -Path $DestinationZipPath -Force
    }

    $normalizedRoot = [System.IO.Path]::GetFullPath($SourceDirectory).TrimEnd('\', '/')
    $zip = [System.IO.Compression.ZipFile]::Open($DestinationZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        $files = Get-ChildItem -Path $normalizedRoot -Recurse -File
        foreach ($file in $files) {
            $fullPath = [System.IO.Path]::GetFullPath($file.FullName)
            $relativePath = $fullPath.Substring($normalizedRoot.Length).TrimStart('\', '/')
            $entryName = $relativePath -replace '\\', '/'
            [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip,
                $fullPath,
                $entryName,
                [System.IO.Compression.CompressionLevel]::Optimal
            )
        }
    }
    finally {
        $zip.Dispose()
    }
}

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$bicepFile = Join-Path $repoRoot 'infra\main.bicep'
$paramsFile = Join-Path $repoRoot 'infra\main.parameters.json'

if (-not (Test-Path $bicepFile)) {
    throw "Missing Bicep template: $bicepFile"
}
if (-not (Test-Path $paramsFile)) {
    throw "Missing Bicep parameters file: $paramsFile"
}

$allowedRegions = @('austriaeast', 'polandcentral', 'spaincentral', 'switzerlandnorth', 'germanywestcentral')
if ($allowedRegions -notcontains $Location) {
    throw "Location '$Location' is not in the subscription policy allowed regions: $($allowedRegions -join ', ')"
}

if ([string]::IsNullOrWhiteSpace($ResourceToken)) {
    $ResourceToken = New-RandomToken -Length 5
}
if ([string]::IsNullOrWhiteSpace($ResourceGroup)) {
    $ResourceGroup = "rg$ResourceToken"
}

Write-Host "Target Subscription : $SubscriptionId"
Write-Host "Target ResourceGroup: $ResourceGroup"
Write-Host "Target Location     : $Location"
Write-Host "Resource Token      : $ResourceToken"

# 1. Validate Azure CLI login & subscription
$null = az account show --only-show-errors 2>$null
if ($LASTEXITCODE -ne 0) {
    throw "Azure CLI is not logged in. Run 'az login' before executing this script."
}

az account set --subscription $SubscriptionId --only-show-errors
if ($LASTEXITCODE -ne 0) {
    throw "Failed to select Azure subscription '$SubscriptionId'."
}

$activeSub = az account show --query id -o tsv --only-show-errors
if ($activeSub.Trim() -ne $SubscriptionId) {
    throw "Active Azure subscription '$activeSub' does not match required '$SubscriptionId'."
}

# 2. Idempotent resource group check & creation
$rgExist = az group show --name $ResourceGroup --query name -o tsv 2>$null
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($rgExist)) {
    Write-Host "Creating resource group '$ResourceGroup' in '$Location'..."
    az group create --name $ResourceGroup --location $Location --only-show-errors | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to create resource group '$ResourceGroup'."
    }
}
else {
    Write-Host "Resource group '$ResourceGroup' already exists."
}

# 3. Resolve secure parameters (reuse existing Key Vault secrets when available for idempotent reruns)
$existingKvName = az keyvault list --resource-group $ResourceGroup --query "[0].name" -o tsv 2>$null

if ($null -ne $DbAdminPassword) {
    $plainDbPassword = ConvertFrom-SecureStringToPlainText -SecureValue $DbAdminPassword
}
else {
    $existingDbPass = $null
    if (-not [string]::IsNullOrWhiteSpace($existingKvName)) {
        $existingDbPass = az keyvault secret show --vault-name $existingKvName --name 'DB-ADMIN-PASSWORD' --query value -o tsv 2>$null
        if ($LASTEXITCODE -ne 0) { $existingDbPass = $null }
    }
    if (-not [string]::IsNullOrWhiteSpace($existingDbPass)) {
        $plainDbPassword = $existingDbPass.Trim()
        Write-Host "Reusing existing DB-ADMIN-PASSWORD from Key Vault '$existingKvName'."
    }
    else {
        $plainDbPassword = "Nl!$(New-RandomSecret -ByteLength 16)"
        Write-Host "Generated strong PostgreSQL administrator password."
    }
}

if ($null -ne $SessionSecret) {
    $plainSessionSecret = ConvertFrom-SecureStringToPlainText -SecureValue $SessionSecret
}
else {
    $existingSessionSecret = $null
    if (-not [string]::IsNullOrWhiteSpace($existingKvName)) {
        $existingSessionSecret = az keyvault secret show --vault-name $existingKvName --name 'SESSION-SECRET' --query value -o tsv 2>$null
        if ($LASTEXITCODE -ne 0) { $existingSessionSecret = $null }
    }
    if (-not [string]::IsNullOrWhiteSpace($existingSessionSecret)) {
        $plainSessionSecret = $existingSessionSecret.Trim()
        Write-Host "Reusing existing SESSION-SECRET from Key Vault '$existingKvName'."
    }
    else {
        $plainSessionSecret = New-RandomSecret -ByteLength 32
        Write-Host "Generated 64-hex SESSION-SECRET."
    }
}

$plainSmtpPass = ''
if ($null -ne $SmtpPass) {
    $plainSmtpPass = ConvertFrom-SecureStringToPlainText -SecureValue $SmtpPass
}

# 4. Write ephemeral override parameter file for secure/runtime params
$tempId = [System.Guid]::NewGuid().ToString('N').Substring(0, 8)
$tempParamsPath = Join-Path ([System.IO.Path]::GetTempPath()) "netleft-deploy-params-$tempId.json"
$stageDir = Join-Path ([System.IO.Path]::GetTempPath()) "netleft-stage-$tempId"
$zipPath = Join-Path ([System.IO.Path]::GetTempPath()) "netleft-pkg-$tempId.zip"

try {
    $overrideParams = @{
        '$schema'      = 'https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#'
        contentVersion = '1.0.0.0'
        parameters     = @{
            location        = @{ value = $Location }
            environmentName = @{ value = $EnvironmentName }
            dbAdminLogin    = @{ value = $DbAdminLogin }
            dbAdminPassword = @{ value = $plainDbPassword }
            sessionSecret   = @{ value = $plainSessionSecret }
            otpTestFallback = @{ value = $OtpTestFallback.IsPresent }
            appTimezone     = @{ value = $AppTimezone }
            smtpHost        = @{ value = $SmtpHost }
            smtpPort        = @{ value = $SmtpPort }
            smtpSecure      = @{ value = $SmtpSecure.IsPresent }
            smtpUser        = @{ value = $SmtpUser }
            smtpPass        = @{ value = $plainSmtpPass }
            smtpFrom        = @{ value = $SmtpFrom }
        }
    }
    $overrideJson = $overrideParams | ConvertTo-Json -Depth 5
    [System.IO.File]::WriteAllText($tempParamsPath, $overrideJson, (New-Object System.Text.UTF8Encoding($false)))

    $deploymentName = "netleft-$EnvironmentName-$ResourceToken"

    if (-not $SkipWhatIf) {
        Write-Host "Running Bicep deployment what-if preview..."
        az deployment group what-if `
            --name $deploymentName `
            --resource-group $ResourceGroup `
            --template-file $bicepFile `
            --parameters $paramsFile `
            --parameters $tempParamsPath `
            --only-show-errors
        if ($LASTEXITCODE -ne 0) {
            throw "az deployment group what-if failed."
        }
    }

    Write-Host "Deploying infrastructure via Bicep ($deploymentName)..."
    $deployJson = az deployment group create `
        --name $deploymentName `
        --resource-group $ResourceGroup `
        --template-file $bicepFile `
        --parameters $paramsFile `
        --parameters $tempParamsPath `
        --only-show-errors `
        -o json
    if ($LASTEXITCODE -ne 0) {
        throw "az deployment group create failed."
    }

    $deployResult = $deployJson | ConvertFrom-Json
    $outputs = $deployResult.properties.outputs
    $webAppName = $outputs.webAppName.value
    $webAppUrl = $outputs.webAppUrl.value
    $postgresFqdn = $outputs.postgresServerFqdn.value
    $keyVaultName = $outputs.keyVaultName.value

    Write-Host "Provisioned Web App   : $webAppName ($webAppUrl)"
    Write-Host "Provisioned PostgreSQL: $postgresFqdn"
    Write-Host "Provisioned Key Vault : $keyVaultName"

    if (-not $SkipCodeDeploy) {
        Write-Host "Packaging clean application artifact..."
        $packageJsonPath = Join-Path $repoRoot 'package.json'
        $packageLockPath = Join-Path $repoRoot 'package-lock.json'
        $srcDir = Join-Path $repoRoot 'src'
        $scriptsDir = Join-Path $repoRoot 'scripts'

        if (-not (Test-Path $packageJsonPath)) { throw "Missing package.json at $packageJsonPath" }
        if (-not (Test-Path $srcDir)) { throw "Missing src/ directory at $srcDir" }

        New-Item -ItemType Directory -Path $stageDir -Force | Out-Null
        Copy-Item -Path $packageJsonPath -Destination (Join-Path $stageDir 'package.json') -Force
        if (Test-Path $packageLockPath) {
            Copy-Item -Path $packageLockPath -Destination (Join-Path $stageDir 'package-lock.json') -Force
        }
        Copy-Item -Path $srcDir -Destination (Join-Path $stageDir 'src') -Recurse -Force
        if (Test-Path $scriptsDir) {
            Copy-Item -Path $scriptsDir -Destination (Join-Path $stageDir 'scripts') -Recurse -Force
        }

        # Enforce exclusion of dev/secret/test artifacts from deployment archive
        foreach ($excluded in @('node_modules', '.env', 'coverage', 'test')) {
            $candidate = Join-Path $stageDir $excluded
            if (Test-Path $candidate) {
                Remove-Item -Path $candidate -Recurse -Force
            }
        }
        Get-ChildItem -Path $stageDir -Recurse -Force | Where-Object {
            $_.Name -in @('.env', 'node_modules', 'coverage') -or $_.Extension -eq '.log'
        } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

        New-CrossPlatformZip -SourceDirectory $stageDir -DestinationZipPath $zipPath

        Write-Host "Deploying ZIP artifact to App Service '$webAppName'..."
        az webapp deploy `
            --resource-group $ResourceGroup `
            --name $webAppName `
            --src-path $zipPath `
            --type zip `
            --async false `
            --timeout 600 `
            --only-show-errors | Out-Null
        if ($LASTEXITCODE -ne 0) {
            throw "az webapp deploy failed for '$webAppName'."
        }

        $healthUrl = "$webAppUrl/api/v1/health"
        Write-Host "Verifying health endpoint: $healthUrl"
        $maxAttempts = 18
        $healthy = $false
        for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
            try {
                $health = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 15
                if ($null -ne $health -and $health.status -eq 'ok' -and $health.db -eq 'connected') {
                    Write-Host "Health check passed on attempt ${attempt}: status=$($health.status), db=$($health.db)"
                    $healthy = $true
                    break
                }
                Write-Host "Attempt $attempt returned non-ready health payload; retrying in 10s..."
            }
            catch {
                Write-Host "Attempt $attempt health check not ready yet ($($_.Exception.Message)); retrying in 10s..."
            }
            Start-Sleep -Seconds 10
        }

        if (-not $healthy) {
            throw "Application health verification failed at $healthUrl after $maxAttempts attempts."
        }
    }

    Write-Host "Deployment completed successfully."
}
finally {
    if (Test-Path $tempParamsPath) { Remove-Item -Path $tempParamsPath -Force -ErrorAction SilentlyContinue }
    if (Test-Path $stageDir) { Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue }
    if (Test-Path $zipPath) { Remove-Item -Path $zipPath -Force -ErrorAction SilentlyContinue }
}
