$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$dni = Read-Host "DNI del personal (8 dígitos)"
$securePassword = Read-Host "Nueva contraseña (mínimo 12 caracteres)" -AsSecureString
$secureConfirmation = Read-Host "Repite la nueva contraseña" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
$confirmationPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureConfirmation)

try {
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  $confirmation = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($confirmationPointer)

  if ($password -cne $confirmation) {
    throw "Las contraseñas no coinciden. No se realizó ningún cambio."
  }

  $env:RESET_WORKER_DNI = $dni
  $env:RESET_WORKER_PASSWORD = $password

  Push-Location $projectRoot
  try {
    pnpm --filter @bagua-limpia/api auth:reset-password
    if ($LASTEXITCODE -ne 0) { throw "No fue posible restablecer la contraseña." }
  }
  finally {
    Pop-Location
  }
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($confirmationPointer)
  Remove-Variable password, confirmation -ErrorAction SilentlyContinue
  Remove-Item Env:RESET_WORKER_DNI -ErrorAction SilentlyContinue
  Remove-Item Env:RESET_WORKER_PASSWORD -ErrorAction SilentlyContinue
}
