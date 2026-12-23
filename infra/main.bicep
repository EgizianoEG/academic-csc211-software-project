// Declares the Azure infrastructure needed to host Netleft, including App Service, PostgreSQL, secrets, identities and monitoring.

targetScope = 'resourceGroup'

@description('Primary Azure region for all resources (policy-verified: polandcentral, fallback: switzerlandnorth).')
param location string = resourceGroup().location

@description('Deployment environment name used in deterministic resource token derivation.')
param environmentName string = 'prod'

@description('PostgreSQL Flexible Server administrator login name (must not be a reserved name like postgres or admin).')
param dbAdminLogin string = 'netleftadmin'

@secure()
@description('PostgreSQL Flexible Server administrator password.')
param dbAdminPassword string

@secure()
@description('Server HMAC secret used for session signing and OTP verification.')
param sessionSecret string

@description('Enable dev/demo OTP fallback when SMTP_HOST is unset.')
param otpTestFallback bool = false

@description('IANA time zone for calendar month and upcoming-record date cutoffs.')
param appTimezone string = 'UTC'

@description('Optional SMTP host for password-reset OTP email delivery.')
param smtpHost string = ''

@description('Optional SMTP port.')
param smtpPort int = 587

@description('Use implicit TLS for SMTP connections (true for port 465).')
param smtpSecure bool = false

@description('Optional SMTP authentication username.')
param smtpUser string = ''

@secure()
@description('Optional SMTP authentication password.')
param smtpPass string = ''

@description('Sender header for password-reset OTP emails.')
param smtpFrom string = 'Netleft <no-reply@netleft.local>'

@description('Allowed CORS origins for the App Service Web App. Empty defaults to the Web App own origin.')
param corsAllowedOrigins array = []

// Derive stable resource names from the deployment scope so re-deployments target the same resources.
var resourceToken = toLower(uniqueString(subscription().id, resourceGroup().id, location, environmentName))
var managedIdentityName = 'azid${take(resourceToken, 14)}'
var logAnalyticsName = 'azlog${take(resourceToken, 12)}'
var appInsightsName = 'azai${take(resourceToken, 14)}'
var keyVaultName = 'azkv${take(resourceToken, 16)}'
var postgresServerName = 'azpg${take(resourceToken, 14)}'
var appServicePlanName = 'azasp${take(resourceToken, 13)}'
var webAppName = 'azapp${take(resourceToken, 13)}'
var diagnosticSettingName = 'azdg${take(resourceToken, 12)}'

// Built-in Azure RBAC role definition IDs for Key Vault secrets access
var keyVaultSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'
var keyVaultSecretsOfficerRoleId = 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7'

var effectiveCorsOrigins = empty(corsAllowedOrigins)
  ? [
      'https://${webAppName}.azurewebsites.net'
    ]
  : corsAllowedOrigins

resource managedIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: managedIdentityName
  location: location
}

resource logAnalyticsWorkspace 'Microsoft.OperationalInsights/workspaces@2025-02-01' = {
  name: logAnalyticsName
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
    publicNetworkAccessForIngestion: 'Enabled'
    publicNetworkAccessForQuery: 'Enabled'
  }
}

resource applicationInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: appInsightsName
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalyticsWorkspace.id
  }
}

resource keyVault 'Microsoft.KeyVault/vaults@2024-11-01' = {
  name: keyVaultName
  location: location
  properties: {
    tenantId: subscription().tenantId
    sku: {
      family: 'A'
      name: 'standard'
    }
    enableRbacAuthorization: true
    publicNetworkAccess: 'Enabled'
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
  }
}

resource kvSecretsUserRoleAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, managedIdentity.id, keyVaultSecretsUserRoleId)
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', keyVaultSecretsUserRoleId)
    principalId: managedIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource kvSecretsOfficerRoleAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, managedIdentity.id, keyVaultSecretsOfficerRoleId)
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', keyVaultSecretsOfficerRoleId)
    principalId: managedIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource postgresServer 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: postgresServerName
  location: location
  sku: {
    name: 'Standard_B1ms'
    tier: 'Burstable'
  }
  properties: {
    version: '17'
    administratorLogin: dbAdminLogin
    administratorLoginPassword: dbAdminPassword
    storage: {
      storageSizeGB: 32
    }
    backup: {
      backupRetentionDays: 14
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: {
      mode: 'Disabled'
    }
    authConfig: {
      activeDirectoryAuth: 'Disabled'
      passwordAuth: 'Enabled'
    }
    network: {
      publicNetworkAccess: 'Enabled'
    }
  }
}

resource postgresFirewallRule 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: postgresServer
  name: 'AllowAllAzureServicesAndResourcesWithinAzureIps'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource postgresDatabase 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: postgresServer
  name: 'netleft'
  properties: {
    charset: 'UTF8'
    collation: 'en_US.utf8'
  }
}

resource sessionSecretKvSecret 'Microsoft.KeyVault/vaults/secrets@2024-11-01' = {
  parent: keyVault
  name: 'SESSION-SECRET'
  properties: {
    value: sessionSecret
  }
}

resource dbAdminPasswordKvSecret 'Microsoft.KeyVault/vaults/secrets@2024-11-01' = {
  parent: keyVault
  name: 'DB-ADMIN-PASSWORD'
  properties: {
    value: dbAdminPassword
  }
}

resource databaseUrlKvSecret 'Microsoft.KeyVault/vaults/secrets@2024-11-01' = {
  parent: keyVault
  name: 'DATABASE-URL'
  properties: {
    value: 'postgresql://${uriComponent(dbAdminLogin)}:${uriComponent(dbAdminPassword)}@${postgresServer.properties.fullyQualifiedDomainName}:5432/netleft'
  }
}

resource appServicePlan 'Microsoft.Web/serverfarms@2024-11-01' = {
  name: appServicePlanName
  location: location
  kind: 'linux'
  sku: {
    name: 'B1'
    tier: 'Basic'
  }
  properties: {
    reserved: true
  }
}

resource webApp 'Microsoft.Web/sites@2024-11-01' = {
  name: webAppName
  location: location
  kind: 'app,linux'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${managedIdentity.id}': {}
    }
  }
  dependsOn: [
    kvSecretsUserRoleAssignment
    kvSecretsOfficerRoleAssignment
    dbAdminPasswordKvSecret
    postgresFirewallRule
    postgresDatabase
  ]
  properties: {
    serverFarmId: appServicePlan.id
    httpsOnly: true
    keyVaultReferenceIdentity: managedIdentity.id
    siteConfig: {
      linuxFxVersion: 'NODE|24-lts'
      alwaysOn: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      healthCheckPath: '/api/v1/health'
      appCommandLine: 'node src/server.js'
      cors: {
        allowedOrigins: effectiveCorsOrigins
        supportCredentials: true
      }
      appSettings: [
        {
          name: 'NODE_ENV'
          value: 'production'
        }
        {
          name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
          value: applicationInsights.properties.ConnectionString
        }
        {
          name: 'DATABASE_URL'
          value: '@Microsoft.KeyVault(SecretUri=${databaseUrlKvSecret.properties.secretUriWithVersion})'
        }
        {
          name: 'SESSION_SECRET'
          value: '@Microsoft.KeyVault(SecretUri=${sessionSecretKvSecret.properties.secretUriWithVersion})'
        }
        {
          name: 'DB_SSL'
          value: 'true'
        }
        {
          name: 'DB_SSL_REJECT_UNAUTHORIZED'
          value: 'true'
        }
        {
          name: 'COOKIE_SECURE'
          value: 'true'
        }
        {
          name: 'TRUST_PROXY'
          value: '1'
        }
        {
          name: 'APP_TIMEZONE'
          value: appTimezone
        }
        {
          name: 'RATE_LIMIT_MAX'
          value: '100'
        }
        {
          name: 'BCRYPT_ROUNDS'
          value: '12'
        }
        {
          name: 'SCM_DO_BUILD_DURING_DEPLOYMENT'
          value: 'true'
        }
        {
          name: 'OTP_TEST_FALLBACK'
          value: otpTestFallback ? 'true' : 'false'
        }
        {
          name: 'SMTP_HOST'
          value: smtpHost
        }
        {
          name: 'SMTP_PORT'
          value: string(smtpPort)
        }
        {
          name: 'SMTP_SECURE'
          value: smtpSecure ? 'true' : 'false'
        }
        {
          name: 'SMTP_USER'
          value: smtpUser
        }
        {
          name: 'SMTP_PASS'
          value: smtpPass
        }
        {
          name: 'SMTP_FROM'
          value: smtpFrom
        }
      ]
    }
  }
}

resource webAppDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: diagnosticSettingName
  scope: webApp
  properties: {
    workspaceId: logAnalyticsWorkspace.id
    logs: [
      {
        category: 'AppServiceHTTPLogs'
        enabled: true
      }
      {
        category: 'AppServiceConsoleLogs'
        enabled: true
      }
      {
        category: 'AppServiceAppLogs'
        enabled: true
      }
    ]
    metrics: [
      {
        category: 'AllMetrics'
        enabled: true
      }
    ]
  }
}

output webAppName string = webApp.name
output webAppUrl string = 'https://${webApp.properties.defaultHostName}'
output postgresServerName string = postgresServer.name
output postgresServerFqdn string = postgresServer.properties.fullyQualifiedDomainName
output keyVaultName string = keyVault.name
output managedIdentityName string = managedIdentity.name
output managedIdentityClientId string = managedIdentity.properties.clientId
output applicationInsightsName string = applicationInsights.name
output logAnalyticsWorkspaceName string = logAnalyticsWorkspace.name
output resourceGroupName string = resourceGroup().name
