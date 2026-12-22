@echo off
chcp 65001 >nul
title Instalar Robo SIR no Windows
cd /d "%~dp0"

if not exist ".env" (
    echo Primeiro execute iniciar_robo.bat uma vez para informar seu usuario e senha do SIR e gerar o .env local.
    pause
    exit /b 1
)

for /f "delims=" %%P in ('where pythonw 2^>nul') do set "PYW=%%P" & goto :foundpy
for /f "delims=" %%P in ('where python 2^>nul') do set "PYW=%%P" & goto :foundpy

echo [ERRO] Python nao encontrado no PATH.
pause
exit /b 1

:foundpy
schtasks /Create /TN "GestaoRedeExterna_RoboSIR" /TR "\"%PYW%\" \"%~dp0robo_sir.py\"" /SC ONLOGON /RL LIMITED /F
if %errorlevel% equ 0 (
    echo.
    echo [OK] Tarefa agendada "GestaoRedeExterna_RoboSIR" criada!
    echo O robo sera iniciado automaticamente em segundo plano ao fazer login no Windows.
    schtasks /Run /TN "GestaoRedeExterna_RoboSIR"
) else (
    echo [ERRO] Nao foi possivel criar a tarefa agendada.
)
pause
