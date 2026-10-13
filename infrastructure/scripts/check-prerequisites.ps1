$ErrorActionPreference = 'Stop'

$requirements = @(
    @{ Name = 'Node.js'; Command = 'node'; Argument = '--version' },
    @{ Name = 'pnpm'; Command = 'pnpm'; Argument = '--version' },
    @{ Name = 'PostgreSQL'; Command = 'psql'; Argument = '--version' },
    @{ Name = 'Python'; Command = 'python'; Argument = '--version' }
)

foreach ($requirement in $requirements) {
    try {
        $version = & $requirement.Command $requirement.Argument 2>&1
        Write-Host "[OK] $($requirement.Name): $version" -ForegroundColor Green
    }
    catch {
        Write-Host "[FALTA] $($requirement.Name)" -ForegroundColor Yellow
    }
}
