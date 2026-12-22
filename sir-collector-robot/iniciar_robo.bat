@echo off
chcp 65001 >nul
title Robo Coletor SIR - Gestao Rede Externa
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERRO] Python 3 nao encontrado no PATH.
    echo Instale o Python 3 em https://www.python.org/downloads/ marcando "Add Python to PATH".
    pause
    exit /b 1
)

python robo_sir.py
if %errorlevel% neq 0 (
    echo.
    echo O robo foi encerrado com erro. Verifique as mensagens acima.
    pause
)
