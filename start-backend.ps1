# Inicia el backend en local leyendo las variables de backend\.env
# Uso: .\start-backend.ps1   (requiere: Docker con la base de datos arriba y el jar construido)
param([string]$Jar = "$env:TEMP\hostal-tools\api.jar")

$envFile = Join-Path $PSScriptRoot "backend\.env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.*)\s*$') {
            Set-Item -Path "env:$($Matches[1])" -Value $Matches[2]
        }
    }
} else {
    Write-Warning "No existe backend\.env (copia backend\.env.example)."
}

$java = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME "bin\java.exe" } else { "java" }
& $java -jar $Jar
