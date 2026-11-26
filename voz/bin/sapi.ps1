# Voz de reserva no Windows (sem Kokoro): fala com a voz do sistema (SAPI).
#   -TextFile <arquivo UTF-8>  -Culture pt-BR   fala o texto (e apaga o arquivo)
#   -Parar                                      interrompe a fala anterior
# Uma fala nova interrompe a anterior.
param([string]$TextFile, [string]$Culture = '', [switch]$Parar)

$pidFile = Join-Path $env:TEMP 'claude-voz-sapi.pid'
if (Test-Path $pidFile) {
  $old = Get-Content $pidFile -ErrorAction SilentlyContinue
  if ($old -and "$old" -ne "$PID") { Stop-Process -Id ([int]$old) -Force -ErrorAction SilentlyContinue }
  Remove-Item $pidFile -ErrorAction SilentlyContinue
}
if ($Parar -or -not $TextFile) { exit 0 }

"$PID" | Set-Content $pidFile
try {
  # "$(...)" deixa só o texto: o Get-Content gruda notas (PSPath...) na string.
  $texto = "$(Get-Content -Raw -Encoding UTF8 $TextFile)"
  Add-Type -AssemblyName System.Speech
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  if ($Culture) {
    $todas = $s.GetInstalledVoices() | Where-Object { $_.Enabled }
    $v = $todas | Where-Object { $_.VoiceInfo.Culture.Name -eq $Culture } | Select-Object -First 1
    if (-not $v) {
      $lingua = $Culture.Split('-')[0]
      $v = $todas | Where-Object { $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $lingua } | Select-Object -First 1
    }
    if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
  }
  $s.Speak($texto)
  $s.Dispose()
} finally {
  Remove-Item $TextFile -ErrorAction SilentlyContinue
  if ((Get-Content $pidFile -ErrorAction SilentlyContinue) -eq "$PID") { Remove-Item $pidFile -ErrorAction SilentlyContinue }
}
