$ErrorActionPreference = "Stop"

# Crea o actualiza una cuenta SINTÉTICA del personal en la base local de desarrollo.
# Puede ejecutarse varias veces para preparar cuentas de prueba con distintos roles.

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path

$roles = [ordered]@{
  "1" = @{ Code = "ADMIN"; Label = "Administrador (gestiona personal, categorías y todo el panel)" }
  "2" = @{ Code = "SUPERVISOR"; Label = "Supervisor (asigna responsables y cambia estados)" }
  "3" = @{ Code = "OPERATOR"; Label = "Operario (atiende lo que tiene asignado)" }
}

Write-Host "Rol de la cuenta:"
foreach ($key in $roles.Keys) { Write-Host "  [$key] $($roles[$key].Label)" }
$choice = Read-Host "Elige 1, 2 o 3 (Enter = 1)"
if ([string]::IsNullOrWhiteSpace($choice)) { $choice = "1" }
if (-not $roles.Contains($choice)) { throw "Opción de rol no válida." }
$role = $roles[$choice]

$dni = Read-Host "DNI de la persona (8 dígitos)"
$fullName = Read-Host "Nombre completo"
$securePassword = Read-Host "Contraseña (mínimo 12 caracteres)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
  $env:BOOTSTRAP_ADMIN_DNI = $dni
  $env:BOOTSTRAP_ADMIN_NAME = $fullName
  $env:BOOTSTRAP_ADMIN_ROLE = $role.Code
  $env:BOOTSTRAP_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)

  Push-Location $projectRoot
  try {
    pnpm --filter @bagua-limpia/api auth:create-admin
    if ($LASTEXITCODE -ne 0) { throw "No fue posible crear la cuenta." }
  }
  finally {
    Pop-Location
  }
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  Remove-Item Env:BOOTSTRAP_ADMIN_DNI -ErrorAction SilentlyContinue
  Remove-Item Env:BOOTSTRAP_ADMIN_NAME -ErrorAction SilentlyContinue
  Remove-Item Env:BOOTSTRAP_ADMIN_ROLE -ErrorAction SilentlyContinue
  Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
