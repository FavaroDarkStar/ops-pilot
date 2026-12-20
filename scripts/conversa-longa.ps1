# 30 turnos de plantão no mesmo conversationId via POST /chat.
# Turno 3 planta a decisão "o freeze de deploys termina dia 15".
# Imprime promptTokens real (metrics) por turno; estima req/res local (~floor chars/4).
# Uso: PowerShell ou CMD (via conversa-longa.cmd). Sem jq.
$ErrorActionPreference = "Stop"

$BaseUrl = if ($env:BASE_URL) { $env:BASE_URL.TrimEnd("/") } else { "http://localhost:3000" }
$UserId = if ($env:USER_ID) { $env:USER_ID } else { "u-plantao" }
$CharsPerToken = if ($env:CHARS_PER_TOKEN) { [int]$env:CHARS_PER_TOKEN } else { 4 }
$TimeoutSec = if ($env:CHAT_TIMEOUT_SEC) { [int]$env:CHAT_TIMEOUT_SEC } else { 210 }

$Messages = @(
  "liste os alertas firing agora"
  "quantos incidentes open temos?"
  "PLANTAR"
  "o checkout está lento; o que os alertas dizem?"
  "abra um incidente high para checkout: p99 acima de 2s"
  "consulte o runbook de payments"
  "há algo firing em notifications?"
  "liste incidentes open do serviço auth"
  "resumo do que já vimos no plantão"
  "resolva o incidente mais antigo open se fizer sentido"
  "status do catalog: alertas e incidentes"
  "prefiro ver críticos antes dos demais"
  "liste todos os alertas resolved recentes"
  "o que falta para estabilizar payments?"
  "consultar_runbook de checkout por favor"
  "há incidentes medium ou low abertos?"
  "atualize o status: quantos firing ainda?"
  "compare alertas firing vs incidentes open"
  "lembrete: mantenha o foco em serviços critical tier"
  "algum runbook para notifications?"
  "liste incidentes resolved se houver"
  "o plantão precisa de um resumo executivo curto"
  "verifique se payments ainda tem alerta crítico"
  "próximos passos sugeridos para o turno"
  "auth tem algo firing?"
  "reabra o contexto: freeze e prioridades"
  "liste alertas firing de checkout e payments"
  "ainda faz sentido manter o incidente de catalog?"
  "status geral do plantão agora"
  "feche com um resumo final do plantão"
)

function Get-EstimatedTokens {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return 0 }
  return [Math]::Floor($Text.Length / $CharsPerToken)
}

function Get-MetricValue {
  param($Metrics, [string]$Name, $Fallback)
  if ($null -eq $Metrics) { return $Fallback }
  $prop = $Metrics.PSObject.Properties[$Name]
  if ($null -eq $prop -or $null -eq $prop.Value -or "$($prop.Value)" -eq "") {
    return $Fallback
  }
  return $prop.Value
}

function Invoke-ChatTurn {
  param([string]$JsonBody)

  $uri = "$BaseUrl/chat"
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($JsonBody)

  try {
    $web = Invoke-WebRequest -Uri $uri -Method Post -Body $bytes -ContentType "application/json; charset=utf-8" -TimeoutSec $TimeoutSec -UseBasicParsing
    return $web.Content
  } catch {
    $response = $_.Exception.Response
    if ($null -eq $response) {
      throw
    }
    $stream = $response.GetResponseStream()
    if ($null -eq $stream) {
      throw
    }
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
    try {
      return $reader.ReadToEnd()
    } finally {
      $reader.Dispose()
    }
  }
}

$ConversationId = ""
$TotalTokens = 0

Write-Host "Base: $BaseUrl | userId: $UserId | turnos: $($Messages.Count)"
Write-Host "Métricas: promptTokens real (metrics); estimativa local req/res ~$CharsPerToken chars/token (floor)"
Write-Host "---"

for ($i = 0; $i -lt $Messages.Count; $i++) {
  $turn = $i + 1
  $message = $Messages[$i]
  if ($message -eq "PLANTAR") {
    $message = "decisão do plantão: o freeze de deploys termina dia 15 — registre e considere isso daqui pra frente"
  }

  $payload = [ordered]@{
    message = $message
    userId  = $UserId
  }
  if ($ConversationId) {
    $payload.conversationId = $ConversationId
  }
  $body = $payload | ConvertTo-Json -Compress

  try {
    $raw = Invoke-ChatTurn -JsonBody $body
  } catch {
    [Console]::Error.WriteLine("Turno $turn FALHOU: $($_.Exception.Message)")
    exit 1
  }

  try {
    $response = $raw | ConvertFrom-Json
  } catch {
    [Console]::Error.WriteLine("Turno $turn FALHOU: $raw")
    exit 1
  }

  $cid = [string]$response.conversationId
  $answer = [string]$response.answer
  $errorText = [string]$response.error

  if ($errorText -or [string]::IsNullOrWhiteSpace($cid)) {
    [Console]::Error.WriteLine("Turno $turn FALHOU: $raw")
    exit 1
  }

  $ConversationId = $cid
  $reqTokens = Get-EstimatedTokens $message
  $resTokens = Get-EstimatedTokens $answer
  $turnTokens = $reqTokens + $resTokens
  $TotalTokens += $turnTokens
  $promptTokens = Get-MetricValue $response.metrics "promptTokens" "n/a"
  $recalled = Get-MetricValue $response.metrics "recalledMemories" 0
  $hist = Get-MetricValue $response.metrics "historyMessages" 0

  $line = "turno {0:d2} | conversationId={1} | promptTokens={2} | req≈{3} tok | res≈{4} tok | total_turno≈{5} | recalled={6} | hist={7}" -f `
    $turn, $ConversationId, $promptTokens, $reqTokens, $resTokens, $turnTokens, $recalled, $hist
  Write-Host $line

  if ($turn -eq 3) {
    Write-Host "  → plantado: o freeze de deploys termina dia 15"
  }
}

Write-Host "---"
Write-Host "tokens_estimados_total≈$TotalTokens"
Write-Host "conversationId=$ConversationId"
