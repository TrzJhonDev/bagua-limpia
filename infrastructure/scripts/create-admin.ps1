$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$dni = Read-Host "DNI del administrador (8 dígitos)"
$fullName = Read-Host "Nombre completo"
$securePassword = Read-Host "Contraseña (mínimo 12 caracteres)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
  $env:BOOTSTRAP_ADMIN_DNI = $dni
  $env:BOOTSTRAP_ADMIN_NAME = $fullName
  $env:BOOTSTRAP_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)

  Push-Location $projectRoot
  try {
    pnpm --filter @bagua-limpia/api auth:create-admin
    if ($LASTEXITCODE -ne 0) { throw "No fue posible crear el administrador." }
  }
  finally {
    Pop-Location
  }
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  Remove-Item Env:BOOTSTRAP_ADMIN_DNI -ErrorAction SilentlyContinue
  Remove-Item Env:BOOTSTRAP_ADMIN_NAME -ErrorAction SilentlyContinue
  Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
