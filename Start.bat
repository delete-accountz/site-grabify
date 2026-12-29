@echo off
setlocal enabledelayedexpansion

title Site-Grabify - Start Local
cd /d "%~dp0"

echo ==========================================
echo   Site-Grabify - Setup ^& Start Local
echo ==========================================
echo.

:: 1. Verifica se o Node.js esta instalado
where node >nul 2>nul
if errorlevel 1 (
    echo [ERRO] Node.js nao encontrado no PATH.
    echo Instale o Node.js LTS em: https://nodejs.org/
    echo Depois feche e abra este .bat novamente.
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VERSION=%%v
for /f "tokens=*" %%v in ('npm -v') do set NPM_VERSION=%%v
echo [OK] Node.js %NODE_VERSION% ^| npm %NPM_VERSION%
echo.

:: 2. Cria .env.local a partir do .env.example se ainda nao existir
if not exist ".env.local" (
    if exist ".env.example" (
        echo [INFO] Criando .env.local a partir de .env.example...
        copy /y ".env.example" ".env.local" >nul
        echo [AVISO] Edite o arquivo .env.local e configure NEXT_PUBLIC_DISCORD_WEBHOOK
        echo         com a URL real do seu webhook do Discord.
    ) else (
        echo [AVISO] .env.example nao encontrado. Crie manualmente o .env.local
    )
    echo.
)

:: 3. Instala dependencias (se node_modules nao existir)
if not exist "node_modules" (
    echo [INFO] Instalando dependencias com npm install...
    call npm install
    if errorlevel 1 (
        echo [ERRO] Falha ao instalar dependencias.
        pause
        exit /b 1
    )
    echo [OK] Dependencias instaladas.
) else (
    echo [INFO] node_modules ja existe. Pulando npm install.
    echo        (Apague a pasta node_modules se quiser reinstalar.)
)
echo.

:: 4. Inicia o servidor de desenvolvimento
echo [INFO] Iniciando servidor Next.js em http://localhost:3000
echo        Pressione CTRL+C para encerrar.
echo.
call npm run dev

echo.
echo [INFO] Servidor encerrado.
pause
endlocal